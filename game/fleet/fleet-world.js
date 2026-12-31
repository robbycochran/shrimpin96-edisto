import {first,last,toUTC} from '../almanac.js';
import {angle,clamp} from '../math.js';
import {weatherModes,findSpout} from '../weather.js';
import {stormSlot} from '../squall.js';

// Multiplayer world synchronization without cross-device Date.now() comparisons.
// Every boat relays one timetable and its arrival order:
//   - `at` measures elapsed fleet passage time in milliseconds.
//   - `epoch` gives Edisto calendar time at `at = 0` for the current `rate`.
//   - `since` / `from` / `(x, z)` anchor the active weather cell and transition.
const MODES = ['auto','clear','shower','rain','thunder','spout'];
const RATES = [0,1,6,12,30,60,120,300];
const EARLIEST = toUTC(first+'T00:00');
const LATEST = toUTC(last+'T23:59');

const MAX_WIRE_LENGTH = 66;
const WIRE_PATTERN = /^w1(?:\.-?[0-9a-z]+){9}$/;
const MAX_ORDER = 4294967295;
const MAX_ELAPSED_MS = 1e11;
const MAX_COORD = 19000;
const CALENDAR_GRACE_MS = 600000;

const PEER_FRESH_MS = 5500;
const MAX_HALF_RTT_MS = 240;
const SLEW_RATE = .04;
const CLOCK_JUMP_MS = 950;
const JUMP_CONFIRM_MS = 250;
const GOAL_STEP_MS = 150;
const GOAL_GAIN = .35;

// Base-36 wire format leaves room for a full UTF-8 callsign AND a live rescue
// inside the 320-byte presence JSONB limit. Older clients skip this field.
export function encodeWorld({order,at,epoch,rate,mode,since,from,x,z}){
  return 'w1.'+[order,at,epoch,rate,MODES.indexOf(mode),since,from,x,z]
    .map(n=>n.toString(36))
    .join('.');
}

export function readWorld(value){
  if(typeof value!=='string'||value.length>MAX_WIRE_LENGTH||!WIRE_PATTERN.test(value))return;
  const fields = value.split('.').slice(1).map(s=>parseInt(s,36));
  if(!fields.every(Number.isSafeInteger))return;
  const [order,at,epoch,rate,modeIndex,since,from,x,z] = fields;
  const calendarAt = epoch+rate*at;
  if(order<1||order>MAX_ORDER||at<0||at>MAX_ELAPSED_MS||since<0||since>at||from<0||from>100||
    !RATES.includes(rate)||modeIndex<0||modeIndex>=MODES.length||
    Math.abs(x)>MAX_COORD||Math.abs(z)>MAX_COORD||
    calendarAt<EARLIEST||epoch>LATEST||calendarAt>LATEST+CALENDAR_GRACE_MS)return;
  return {order,at,epoch,rate,mode:MODES[modeIndex],since,from,x,z};
}

/**
 * Coordinates the shared passage clock, tide calendar, and weather timetable
 * across a multiplayer room, electing the lowest arrival-order boat as host.
 */
export class FleetWorld {
  constructor(clock,weather,boat){
    this.clock = clock;
    this.weather = weather;
    this.boat = boat;
    this.seat = this.owner = 0;
    this.seconds = 0;
    this.upload = 0;
  }

  get live(){return !!this.owner}
  get guest(){return this.live&&this.seat!==this.owner}
  get notice(){
    if(!this.live)return '';
    return this.guest
      ? '#'+this.owner+' '+this.name+' sets fleet weather and time. Switch to Solo in Radio to change yours.'
      : 'You set weather and time for the fleet. The clock keeps running in menus.';
  }

  leave(){
    this.seat = this.owner = this.upload = 0;
    if(this.schedule)this.weather.recenter();
    this.schedule = null;
    this.lastSeen = this.pendingOffset = null;
    this.provisional = false;
  }

  // Slew local clock offset toward `goal` at most 4% per second to absorb small
  // network jitter smoothly; new arrivals and resumed tabs jump directly.
  ticks(now){
    const limit = Math.max(0,now-this.adjusted)*SLEW_RATE;
    this.offset += clamp(this.goal-this.offset,-limit,limit);
    this.adjusted = Math.max(now,this.adjusted);
    return Math.max(0,now+this.offset);
  }

  // Anchor the active storm/spout cell over navigable water near the host boat.
  center(){
    const b = this.boat;
    const p = findSpout({x:b.x,z:b.z,yaw:angle(b.yaw)},this.weather.distance);
    this.schedule.x = Math.round(p?.x??0);
    this.schedule.z = Math.round(p?.z??0);
  }

  // Claim room leadership and seed the shared timetable from the local clock/weather.
  start(now){
    const {clock,weather,seconds} = this;
    this.owner = this.seat;
    this.order = 1;
    const at = Math.round(seconds*1000);
    this.offset = this.goal = at-now;
    this.adjusted = now;
    const since = Math.round(Math.max(0,at-weather.time*1000));
    this.schedule = {
      epoch:Math.round(clock.ms-at*clock.rate),
      rate:clock.rate,
      mode:weather.mode,
      since,
      from:Math.round(weather.strength*100)
    };
    this.center();
    this.cell = stormSlot((at-since)/1000);
  }

  // Reconcile room leadership and clock offset against the freshest peer snapshots.
  sync(seat,peers,now,rtt,underway){
    const joining = !this.seat;
    this.seat = seat;
    if(!joining){
      const half = clamp(rtt/2,0,MAX_HALF_RTT_MS);
      this.upload = this.upload ? .83*this.upload+.17*half : half;
    }

    // Seat numbers can be reused before all followers notice a departure, so
    // leadership follows monotonically increasing arrival order (ties break by seat).
    const boats = [...peers.values()].filter(p=>p.target.world&&now-p.seen<PEER_FRESH_MS);
    if(this.live)boats.push({seat,target:{world:{order:this.order}}});
    boats.sort((a,b)=>a.target.world.order-b.target.world.order||a.seat-b.seat);

    const lead = boats[0];
    if(!lead){
      if(underway)this.start(now);
      return;
    }
    if(lead.seat===seat){
      this.owner = seat;
      this.provisional = false;
      this.lastSeen = this.pendingOffset = null;
      return;
    }

    if(!this.live)this.order = Math.min(MAX_ORDER,boats.at(-1).target.world.order+1);
    const data = lead.target.world;
    const changed = this.owner!==lead.seat;
    if(!changed&&!this.provisional&&this.lastSeen===data.at)return;

    const estimated = data.at-lead.seen;
    // Admission may include a cold server or shader compilation; replace that
    // provisional reading on the first normal round trip even if the host has not
    // posted a second pose yet. Within the same passage, require two consistent
    // readings before accepting a >950 ms jump so one delayed packet cannot rewind boats.
    const jump = Math.abs(this.offset-estimated)>CLOCK_JUMP_MS;
    const confirmed = this.pendingOffset!=null&&Math.abs(this.pendingOffset-estimated)<JUMP_CONFIRM_MS;
    this.pendingOffset = null;
    if(!this.live||this.provisional||jump&&(changed||confirmed)){
      this.offset = this.goal = estimated;
      this.adjusted = now;
    }else if(jump){
      this.pendingOffset = estimated;
    }else{
      this.ticks(now);
      this.goal += clamp(estimated-this.goal,-GOAL_STEP_MS,GOAL_STEP_MS)*GOAL_GAIN;
    }

    this.provisional = joining;
    this.owner = lead.seat;
    this.name = lead.target.badge.name;
    this.schedule = data;
    this.lastSeen = data.at;
    this.cell = stormSlot((data.at-data.since)/1000);
  }

  // Encode our timetable for outgoing presence snapshots, compensated by estimated upload delay.
  wire(now){
    if(!this.live)return;
    const s = {...this.schedule};
    // A follower's clock can momentarily trail a host change; readers reject
    // timestamps earlier than the active weather start or calendar opening.
    const opens = s.rate?Math.ceil((EARLIEST-s.epoch)/s.rate):0;
    const at = Math.max(s.since,opens,Math.round(this.ticks(now)+this.upload));
    if(s.epoch+at*s.rate>=LATEST){
      s.rate = 0;
      s.epoch = LATEST;
    }
    return encodeWorld({...s,order:this.order,at});
  }

  // Single commit path shared by keyboard shortcuts and the weather/time panel.
  // Changing clock rate does not reset the storm; changing weather does not reset the tide.
  change({mode,ms,rate},now=performance.now()){
    if(this.guest)return false;
    const {clock,weather,schedule:s} = this;
    if(!this.live){
      if(ms!==undefined)clock.ms = ms;
      if(rate!==undefined)clock.rate = rate;
      if(mode!==undefined)weather.select(mode);
      return true;
    }
    const at = Math.round(this.ticks(now));
    const date = ms??s.epoch+at*s.rate;
    s.rate = rate??s.rate;
    s.epoch = Math.round(clamp(date,EARLIEST,LATEST)-at*s.rate);
    if(mode!==undefined&&mode!==s.mode&&Object.hasOwn(weatherModes,mode)){
      s.mode = mode;
      s.since = at;
      s.from = Math.round(weather.strength*100);
      this.cell = stormSlot(0);
      this.center();
    }
    this.sample(now);
    return true;
  }

  // Evaluate the shared passage clock and weather schedule at monotonic time `now`.
  sample(now){
    const at = this.ticks(now), s = this.schedule;
    this.seconds = at/1000;
    const ms = this.clock.ms = Math.min(LATEST,s.epoch+at*s.rate);
    this.clock.rate = ms===LATEST?0:s.rate;
    // Freeze the calendar at its upper bound until the host chooses a new rate.
    if(ms===LATEST&&!this.guest){
      s.rate = 0;
      s.epoch = LATEST;
    }
    const phase = Math.max(0,(at-s.since)/1000);
    // Anchor each new auto storm cell over water near the host before its first
    // strike; afterwards it stays fixed on the chart even if the host leaves.
    if(!this.guest&&s.mode==='auto'&&stormSlot(phase)>this.cell){
      this.cell = stormSlot(phase);
      this.center();
    }
    this.weather.sample(this.boat,phase,s);
  }

  advance(now,dt,underway){
    if(this.seat&&!this.live&&underway)this.start(now);
    if(this.live){
      this.sample(now);
    }else{
      this.seconds += dt;
      if(underway){
        this.clock.advance(dt);
        this.weather.step(this.boat,dt);
      }
    }
  }
}
