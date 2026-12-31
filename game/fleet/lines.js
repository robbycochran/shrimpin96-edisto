import {bow,HAUL,TOSS} from '../fishing/shrimp.js';
import {range as distance} from '../missions/distress.js';

// Multiplayer pole-line arbitration: each line has a single arbiter (the boat
// that planted it). A guest claims a pole by sending its current `rev`, then
// repeats `done` until the owner advances `rev` and records the winning seat in
// `ack`. Only the named winner credits their cooler.
const PEER_LINE_TTL_MS = 4200;
const CLAIM_TTL_MS = 2600;
const CLAIM_RANGE = 14;
const MIN_HAUL_SOAK = .91;
const NEARBY_RANGE = 25;
const DROP_JITTER_S = .4;
const REV_MODULO = 16;
const ACK_TIMEOUT_GRACE = 7;

const BERTH_SLOTS = 12;
const BERTH_RADIUS = 7.45;
const BERTH_CLEARANCE = 9;
const PEER_BOAT_CLEARANCE = 6.5;
const BERTH_BOW_OFFSET = .39;

export class Lines {
  constructor(trip){
    this.trip = trip;
    trip.lines = this;
    this.live = new Map();
    this.seat = 0;
  }

  clear(){
    this.live.clear();
    this.seat = 0;
    for(const pole of this.trip.own)pole.lock = 0;
  }

  // Find the nearest complete peer pole line within `range` metres of the bow.
  nearby(boat,range=NEARBY_RANGE){
    let best;
    for(const line of this.live.values()){
      if(line.poles.length!==line.count)continue;
      for(const pole of line.poles){
        const d = distance(bow(boat),pole.bait);
        if(d<range){
          range = d;
          best = line;
        }
      }
    }
    return best;
  }

  // Mirror live peer lines from presence snapshots and arbitrate guest claims on our own line.
  sync(seat,peers,now){
    this.seat = seat;
    const t = this.trip, active = new Set(), requests = [];
    for(const [peerSeat,peer] of peers){
      const {target,seen} = peer, work = target.work;
      if(now-seen>PEER_LINE_TTL_MS||!work)continue;

      if(work.count){
        active.add(peerSeat);
        let line = this.live.get(peerSeat);
        if(!line||line.id!==work.id){
          line = {seat:peerSeat,id:work.id,poles:[]};
          this.live.set(peerSeat,line);
        }
        // A stationary observer may poll after the short overhand pole-setting
        // animation finishes; replay that edge once on first sight.
        if(line.count!==work.count){
          line.plantedAt = t.now-(work.since<2?Math.min(.18,work.since):work.since);
        }
        line.count = work.count;
        line.name = target.badge.name;
        line.picked = work.picked;
        for(const data of work.poles){
          let pole = line.poles.find(q=>q.number===data.number);
          if(!pole){
            pole = {};
            line.poles.push(pole);
          }
          const stamp = data.age===null?null:t.now-data.age-(work.paused?0:Math.max(0,now-seen)*.001);
          if(pole.rev!==undefined&&pole.rev!==data.rev&&pole.dropped!==null)pole.lastHaul = t.now;
          // Keep the soak needle steady across minor network jitter on the same bait revision.
          const steady = pole.rev===data.rev&&stamp!==null&&pole.dropped!==null&&Math.abs(pole.dropped-stamp)<DROP_JITTER_S;
          Object.assign(pole,data,{dropped:steady?pole.dropped:stamp});
        }
        line.poles.sort((a,b)=>a.number-b.number);
      }

      if(work.owner===seat&&work.line===t.lineId&&work.phase!=='idle'&&now-seen<CLAIM_TTL_MS){
        const pole = t.own[work.number-1];
        if(!pole||pole===t.target||work.claim!==(pole.rev||0)||distance(bow(target),pole.bait)>CLAIM_RANGE)continue;
        if((work.phase==='bait')!==(pole.dropped===null))continue;
        if(work.phase!=='bait'&&t.soak(pole,t.now)<MIN_HAUL_SOAK)continue;
        requests.push({pole,work,seat:peerSeat});
      }
    }

    for(const peerSeat of this.live.keys())if(!active.has(peerSeat))this.live.delete(peerSeat);

    // Keep the incumbent lock holder if still claiming; otherwise lowest seat wins.
    for(const pole of t.own){
      const claims = requests.filter(r=>r.pole===pole).sort((a,b)=>a.seat-b.seat);
      const winner = claims.find(r=>r.seat===pole.lock)||claims[0];
      pole.lock = winner?.seat||0;
      if(winner?.work.done&&winner.work.phase!=='net'){
        t.workPole(pole,winner.work.phase,winner.work.recipe,t.now,winner.seat);
      }
    }
  }

  // Evaluate outcome of an in-flight guest claim on a borrowed peer line.
  result(){
    const t = this.trip, line = t.borrowed;
    if(!line)return;
    if(line!==this.live.get(line.seat))return 'left';
    const pole = t.target;
    if(!pole)return;
    if(pole.rev!==t.claim)return t.done&&pole.ack===this.seat&&pole.rev===(t.claim+1)%REV_MODULO?'ok':'lost';
    if(pole.lock&&pole.lock!==this.seat)return 'lost';
    if(t.done&&t.elapsed>(t.phase==='bait'?TOSS:HAUL)+ACK_TIMEOUT_GRACE)return 'timeout';
    return 'pending';
  }
}

// Pick an open boat berth positioned for a full cast across a peer's pole bait,
// preferring already-baited poles and sweeping outward from the pole's open side.
export function fishingBerth(line,clearance,peers,seat){
  const posts = [...line.poles].sort((a,b)=>Number(a.dropped===null)-Number(b.dropped===null));
  for(const pole of posts){
    if(pole.lock&&pole.lock!==seat)continue;
    const base = Math.atan2(pole.z-pole.bait.z,pole.x-pole.bait.x);
    for(let i = 0;i<BERTH_SLOTS;i++){
      const angle = base+(i%2?-1:1)*Math.ceil(i/2)*Math.PI/6;
      const x = pole.bait.x+BERTH_RADIUS*Math.cos(angle);
      const z = pole.bait.z+BERTH_RADIUS*Math.sin(angle);
      if(clearance(x,z)<BERTH_CLEARANCE)continue;
      if([...peers.values()].some(b=>distance(b,{x,z})<PEER_BOAT_CLEARANCE))continue;
      return {
        name:line.name+'’s poles',
        crewLine:line,
        x,
        z,
        yaw:Math.atan2(pole.bait.x-x,z-pole.bait.z)+BERTH_BOW_OFFSET
      };
    }
  }
}
