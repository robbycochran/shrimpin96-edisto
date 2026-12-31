import {clamp,mix,damp} from '../math.js';
import {measured,schools,species} from './creel.js';
import {exposure} from '../swell.js';
import {shellDensity} from '../bank.js';
import {wrecks,reef} from '../sites.js';
import {buoys} from '../place-data.js';
import {UNIT} from '../channel.js';
import {planCast,sampleCast} from './rod-cast.js';

// Bow cast origin relative to boat centre (metres ahead along heading).
const BOW_OFFSET=2.57;
const MIN_CAST_RANGE=4;
const CAST_CLEARANCE=1.25;
const CAST_MIN_DEPTH=.3;
const CORK_SLACK=.75;
const CORK_CLEARANCE=.52;

const STRUCTURE_RADIUS_SQ=63**2;
const OYSTER_PROBES=[0,-1,1,-3,3,-5,5];

const WINDUP_DELAY=.18;
const WINDUP_SPAN=1.1;
const MIN_RANGE=12;
const CHARGE_RANGE=15;
const HOOKSET_TENSION=.21;
const MIN_TENSION=.043;
const MAX_SLACK_SEC=6.4;
const MAX_LINE_EXTRA=5;

const COBIA_RUSH_RANGE=2.6;
const COBIA_RUSH_DURATION=1.18;

// ---------------------------------------------------------------------------
// Habitat zoning, water features & catch odds
// ---------------------------------------------------------------------------

export const grounds={
  flat:{name:'Shallows',rig:'Shrimp jig',example:'Pine Island'},
  marsh:{name:'Tidal marsh',rig:'Popping cork',example:'Fenwick Cut'},
  deep:{name:'Deep sea',rig:'Heavy jig',example:'Edisto Forty Reef'},
};

export function habitat(x,z,bank,depth,band){
  if(exposure(x,z)>.56&&depth>5.4&&bank>106)return 'deep';
  return bank<32||depth<1.65||band<=2&&depth<3.25?'flat':'marsh';
}

const floats=buoys.map(([x,z])=>({x:x*UNIT,z:z*UNIT}));

// Probe a short strip of the nearest bank using the same intertidal field as
// the visible shells, including when the bed is submerged.
function oysterEdge(basin,x,z,bankDist){
  if(bankDist>16||!basin.habitat)return false;
  const dx=basin.distance(x+1,z)-basin.distance(x-1,z);
  const dz=basin.distance(x,z+1)-basin.distance(x,z-1);
  const mag=Math.hypot(dx,dz);
  if(mag<.1)return false;
  for(const along of OYSTER_PROBES){
    const u=x-((bankDist-.5)*dx+along*dz)/mag;
    const v=z-((bankDist-.5)*dz-along*dx)/mag;
    if(shellDensity(basin,u,v,basin.distance(u,v))>.28)return true;
  }
  return false;
}

// Readable water structure lifts heavyweight odds without excluding small fish.
function feature(basin,x,z,bank,depth,zone){
  if(zone==='flat'&&oysterEdge(basin,x,z,bank))return 'Oyster bank';
  if(zone==='marsh'&&bank>92&&depth>2.75)return 'Open channel';
  if(zone==='deep'){
    const near=point=>(point.x-x)**2+(point.z-z)**2<=STRUCTURE_RADIUS_SQ;
    if(near(reef))return 'Reef';
    if(wrecks.some(near))return 'Wreck';
    if(floats.some(near))return 'Buoy';
  }
  return '';
}

export function quarry(mark,roll){
  const pool=schools[mark.zone];
  const bait=mark.zone==='marsh'?clamp(mark.school||0):0;
  const heavyweightChance=(mark.zone==='marsh'?.105:.185)+(mark.feature?.27:0)+bait*.22;
  const ordinary=1-heavyweightChance;
  return pool[roll<ordinary*.55?0:roll<ordinary?1:2];
}

// ---------------------------------------------------------------------------
// Cast targeting & floating cork drift
// ---------------------------------------------------------------------------

const bowX=boat=>boat.x+BOW_OFFSET*Math.sin(boat.yaw);
const bowZ=boat=>boat.z-BOW_OFFSET*Math.cos(boat.yaw);

// Sweep through clear water from the bow, shortening the cast when the line
// or wind-curved flight would cross a pier, shoal, or bank.
export function castTarget(boat,offset,range,basin,depthAt,flow){
  const yaw=boat.yaw+offset;
  const dx=Math.sin(yaw),dz=-Math.cos(yaw);
  const x=bowX(boat),z=bowZ(boat);

  // Pick the rig at the aimed spot; actual landing still decides depth & zone.
  const tx=x+dx*range,tz=z+dz*range;
  const rig=habitat(tx,tz,basin.distance(tx,tz),depthAt(tx,tz),basin.band(tx,tz));
  const clearanceFn=boat.bed?.clearance??basin.clearance;
  const isClear=(a,b)=>clearanceFn(a,b)>=CAST_CLEARANCE&&depthAt(a,b)>=CAST_MIN_DEPTH;

  while(range>=MIN_CAST_RANGE){
    const arc=planCast(range,rig,flow,yaw);
    const {air,impulse,k,windX,windZ,dx:ax,dz:az}=arc;
    const dist=Math.hypot(ax,az);
    if(dist<MIN_CAST_RANGE)return null;

    // Sample both the taut line and wind-curved flight at ~1 m intervals by
    // inverting the drag integral in distance rather than frame time.
    const steps=Math.ceil(Math.max(dist,range));
    let i=1;
    for(;i<=steps;i++){
      const f=i/steps,a=x+ax*f,b=z+az*f;
      if(!isClear(a,b))break;
      if(i<steps&&(windX||windZ)){
        const bend=air*f+Math.log1p(-k*impulse*f)/k;
        if(!isClear(a-windX*bend,b-windZ*bend))break;
      }
    }
    if(i<=steps){
      range=Math.min(range-1,range*(i-1)/steps);
      continue;
    }

    const u=x+ax,v=z+az,depth=depthAt(u,v);
    const bank=basin.distance(u,v);
    const zone=habitat(u,v,bank,depth,basin.band(u,v));
    return {x:u,z:v,yaw,dist,depth,zone,feature:feature(basin,u,v,bank,depth,zone),arc};
  }
  return null;
}

// Drift a floating cork with the current until it takes up the spare line.
export function driftCork(mark,boat,dt,read,clearance,scratch){
  const current=read(mark.x,mark.z,scratch);
  if(!current)return;
  const bx=bowX(boat),bz=bowZ(boat);
  const dx=mark.x+current.u*dt-bx,dz=mark.z+current.v*dt-bz;
  const scale=Math.min(1,(mark.dist+CORK_SLACK)/Math.max(.01,Math.hypot(dx,dz)));
  const x=bx+dx*scale,z=bz+dz*scale;
  if(clearance(x,z)>CORK_CLEARANCE){mark.x=x;mark.z=z}
}

// ---------------------------------------------------------------------------
// Rod & species-specific fight simulation
// ---------------------------------------------------------------------------

export class Rod{
  constructor(roll=Math.random){
    this.roll=roll;
    this.cast={};
    this.reset();
  }

  reset(){
    this.phase='ready';this.elapsed=0;this.held=false;
    this.tension=this.travel=this.charge=this.tired=0;
    this.bite=this.fighting=this.slack=0;
    this.fish=this.mark=this.arc=null;this.lost='';
    this.pullSide=this.sweep=this.runSide=this.tracked=0;
    this.cross=this.runBeat=this.jump=this.dig=0;
    this.lastRush=null;
  }

  get range(){return MIN_RANGE+CHARGE_RANGE*this.charge}
  change(phase){this.elapsed=0;this.phase=phase}

  press(){
    if(this.held)return;
    this.held=true;
    if(this.phase==='ready'){
      this.charge=0;this.change('windup');
    }else if(this.phase==='bite'){
      this.tension=HOOKSET_TENSION;this.change('fight');
    }else if(this.phase==='wait'){
      this.miss('Too soon · Wait for the strike');
    }else if(this.phase==='miss'||this.phase==='kept'){
      this.reset();
    }
  }

  release(mark,flow){
    const pressed=this.held;
    this.held=false;
    if(!pressed||this.phase!=='windup')return;
    if(!mark){this.miss('Blocked · Aim for open water');return}

    this.mark=mark;
    this.arc=mark.arc??planCast(mark.dist,mark.zone,flow,mark.yaw);
    sampleCast(this.arc,0,this.cast);

    const {roll}=this;
    const kind=quarry(mark,roll());
    const size=measured(kind,roll());
    this.fish={kind,size};
    this.pull=.82*species[kind].pull+.18*(size/species[kind].max);
    this.travel=mark.dist;
    this.pullSide=roll()<.5?-1:1;
    this.bite=1.63+roll()*1.67+.87*(1-clamp(flow.feed))+.4*(1-clamp(flow.clarity));
    this.bite*=1-.47*clamp(mark.school||0);
    this.change('flight');
  }

  miss(reason){
    this.lost=reason;
    this.held=false;
    this.change('miss');
  }

  tick(dt,follow=0){
    this.elapsed+=dt;
    if(this.phase==='windup')this.charge=clamp((this.elapsed-WINDUP_DELAY)/WINDUP_SPAN);
    if(this.phase==='flight'){
      sampleCast(this.arc,this.elapsed,this.cast);
      if(this.elapsed>=this.arc.duration){
        this.phase='wait';
        this.elapsed-=this.arc.duration;
      }
    }
    if(this.phase==='wait'&&this.elapsed>=this.bite)this.change('bite');
    if(this.phase==='bite'&&this.elapsed>2.38-.58*this.pull)this.miss('Missed the strike');
    if(this.phase!=='fight')return;
    return this._tickFight(dt,follow);
  }

  // Run bursts load the rod; pausing lets the drag pay out, while reeling on
  // calm beats gains line. Fish tire steadily over the fight.
  _tickFight(dt,follow){
    const p=this.pull,{kind}=this.fish;
    const drum=kind==='drum',tarpon=kind==='tarpon';
    this.tired=clamp((this.elapsed-6)*.061);

    const cycle=drum?3.98:tarpon?3.43:3.64-.41*p;
    const count=Math.floor((this.elapsed+.11)/cycle);
    const beat=(this.elapsed+.11)%cycle;
    const runStart=drum?1.09:1.82-.42*p;
    const runEnd=drum?2.87:3.02-.22*p;

    // A cobia sights the hull and makes one latched break away from the boat.
    if(kind==='cobia'&&this.travel<=COBIA_RUSH_RANGE&&!this.lastRush&&!this.fighting){
      this.lastRush={at:this.elapsed,side:this.pullSide*(count%2?-1:1)};
    }
    if(this.lastRush){
      this.runBeat=clamp((this.elapsed-this.lastRush.at)/COBIA_RUSH_DURATION);
      this.fighting=this.runBeat<1;
    }else{
      this.fighting=beat>runStart&&beat<runEnd&&this.tired<.94;
      this.runBeat=clamp((beat-runStart)/(runEnd-runStart));
    }

    // Species signatures: tarpon leap on a parabolic arc; drum pulse downward.
    const jumpArc=clamp((this.runBeat-.085)/.69);
    this.jump=tarpon&&this.fighting?4*jumpArc*(1-jumpArc):0;
    this.dig=drum&&this.fighting?Math.sin(15*beat)**2:0;

    // Alternate run sides across the fixed cast bearing; sweeping with the fish
    // reduces payout without replacing a pause on the reel.
    const side=this.lastRush?.side??this.pullSide*(count%2?-1:1);
    this.runSide=this.fighting?side:0;
    const surge=this.fighting?Math.sin(Math.PI*this.runBeat):0;
    const aim=this.fighting?side*(.45+.55*surge):.15*Math.sin(2*this.elapsed);
    this.cross=damp(this.cross,aim,this.fighting?4.7:2.8,dt);
    this.sweep=damp(this.sweep,clamp(follow,-1,1),11,dt);
    this.tracked=this.held?0:clamp(this.sweep*this.runSide*1.17);

    const tug=1+.28*this.dig+.56*this.jump;
    const effort=(.9+.17*p)*(1-.42*this.tired)*(this.fighting?tug:1);
    const pressure=this.fighting
      ?(this.held?.83*effort:-.393)-.25*this.tracked
      :(this.held?.137*effort:-.89);
    this.tension=clamp(this.tension+dt*pressure,MIN_TENSION,1);
    this.slack=this.held?0:this.slack+dt;

    if(this.tension>=1)return this.miss('Line snapped · Pause reeling when it runs');
    if(this.slack>=MAX_SLACK_SEC)return this.miss('Slack line · Reel between runs');

    const reelSpeed=this.held
      ?(this.fighting?.33:mix(3.86,2.72,p)+this.tired)
      :this.fighting?-(this.lastRush?2.36:1.37)*effort*(1-.84*this.tracked):-.19;
    this.travel=clamp(this.travel-dt*reelSpeed,0,this.mark.dist+MAX_LINE_EXTRA);
    if(!this.travel){
      this.change('kept');
      this.held=false;
      this.fighting=false;
      return this.fish;
    }
  }
}
