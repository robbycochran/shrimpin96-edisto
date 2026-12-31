// @ts-check
import {Creel,aboard} from './creel.js';
import {clamp} from '../math.js';
export const CAPACITY=48;
export const sizes=[12,24,CAPACITY,72];
export const defaults={cooler:String(CAPACITY),trim:'auto',flag:'USA',canopy:'Navy',hp:'150',helm:'1',troll:'1.55',net:'2.09',gap:'auto',boat:'montauk',model:'190',bait:'meal',poles:'cane',nav:'plotter'};

export const SOAK=8, TOSS=.82, FLIGHT=1.16, SINK=1.52, HAUL=2.65;
// The lip of the net and the bait touch first. Crossing a cue belongs
// to the advancing local trip, never a mirror pass or a remote boat.
export const SWING=.124,waterTouch=phase=>(phase==='bait'?TOSS:FLIGHT)-.087;
export function netCue({phase,elapsed},dt){
  if(!dt||phase==='idle')return;
  const crossed=t=>elapsed>=t-1e-9&&elapsed-dt<t-1e-9;
  if(phase==='bait'&&crossed(waterTouch('bait')))return 'cake';
  if(phase==='net'){
    if(crossed(SWING))return 'swing';
    if(crossed(waterTouch('net')))return 'spread';
  }
  if(phase==='hauling'){
    if(crossed(.56*HAUL))return 'drain';
    if(crossed(.965*HAUL))return 'tray';
  }
}
// A good throw nearly fills the stock cooler. About one in eight comes up
// so heavy that most of it ends on the deck. A giant school is already that.
export const plenty=4,mega={odds:1/8,times:4,quality:.3};
const gap=16,reach=8.8;
export const TARGET_WIDTH=.3,SWEEP=1.6;

// One pass takes 1.6 s of play time at any tide-clock rate. The same
// position drives the needle, the text cue and the result of the tap.
function timing(passes){
  const position=1-Math.abs(1-passes%2);
  const error=Math.max(0,Math.abs(position-.5)-TARGET_WIDTH/2);
  return {position,green:error<1e-6,score:clamp(1-error*2/(1-TARGET_WIDTH))};
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function bow(b){
  return {x:b.x+1.86*Math.sin(b.yaw),z:b.z-1.86*Math.cos(b.yaw)};
}

// The pole marks the spot. Leave a net radius between the lead line and
// the pole. Test both sides against the same banks and piers as the hull.
function setLine(b,clearance,limit=5,gapMetres=gap){
  const s=Math.sin(b.yaw), c=Math.cos(b.yaw);
  let best=[];
  for(const side of [1,-1]){
    const line=[];
    for(let i=0;i<limit;i++){
      const along=2.8+i*gapMetres;
      const at=d=>({x:b.x+s*along+side*c*d,z:b.z-c*along+side*s*d});
      const pole=at(7.3),bait=at(4.7);
      if([pole,bait,at(0),at(2.35)].some(p=>clearance(p.x,p.z)<3.3))break;
      if(i && [.25,.5,.75].map(f=>gapMetres*f).some(d=>clearance(pole.x-s*d,pole.z+c*d)<1.6 ||
        clearance(bait.x-s*d,bait.z+c*d)<3 || clearance(b.x+s*(along-d),b.z-c*(along-d))<3.5))break;
      line.push({...pole,bait,number:i+1,dropped:null,casts:0});
    }
    if(line.length>best.length)best=line;
  }
  return best;
}
export class ShrimpTrip{
  constructor(clearance,finds=Math.random,crew=Math.random,luck=()=>1){
    this.water={};
    this.luck=luck;
    this.crew=crew;
    this.finds=finds;
    this.clearance=clearance;
    this.rig={...defaults};
    this.flow={wind:.4,tide:.28,u:.07,v:.26,clarity:.5,depth:1.65,feed:.85};
    this.reset();
  }
  get radius(){return Number(this.rig.net)}
  get capacity(){return Number(this.rig.cooler)}
  get poles(){return this.contest?.poles||this.borrowed?.poles||this.own}
  set poles(line){
    this.own=line;
    this.lineId=((this.lineId??Math.floor(this.crew()*65535))%65535)+1;
    this.nextPole=0;this.picked=0;this.plantedAt=this.now;
  }
  cancelWork(){
    this.contest=null;
    this.target=this.borrowed=null;
    this.active=this.done=this.offered=false;
    this.phase='idle';this.elapsed=0;
  }
  // The film's net shot hands over a boat already at its poles. Whoever pushes
  // the throttle before baiting one came to drive, and the trolling motor would
  // look like a broken boat.
  declines(throttle){
    if(this.phase!=='idle')this.offered=false;
    if(!this.offered||throttle<=.5)return;
    this.cancelWork();
    this.poles=[];
  }
  reset(){
    this.now=0;this.cancelWork();
    this.poles=[];
    this.target=null;
    this.total=0;
    this.hauls=0;
    this.creel=new Creel();this.haulQuality=0;
    this.latestHaul=null;
    this.ride=this.crew()<.5?'aft':'forward';
    this.won=this.topped=this.mega=false;
    this.finishedAt=null;
    this.best=0;
    this.spread=1;this.castRadius=this.radius;
    this.report='';
    this.castTiming=null;
    this.haulTiming=null;
    this.phase='idle';
    this.elapsed=0;
    this.lastCatch=null;
  }
  // A single local, pre-baited pole. Keep the skipper's real line (and
  // its fleet ID, bait and locks) intact even when a throw is abandoned.
  prepareThrow(origin,schoolSize,time,delivery=false){
    const poles=setLine(origin,this.clearance,1);
    if(!poles.length)return;
    this.workPole(poles[0],'bait','meal',time-SOAK);
    poles[0].potency=schoolSize;
    return {poles,plantedAt:time-SOAK,started:false,delivery};
  }
  // E lets the skipper lay individual markers along a self-chosen track.
  // Preserve existing bait when a position is unsuitable.
  plant(b){
    if(this.phase!=='idle')return 'Finish the throw first';
    if(Math.abs(b.speed)>2.5)return 'Slow below 5 knots to set a pole';
    if(this.borrowed)return 'Work this line or switch back to Drive';
    if(this.poles.length>=10)return 'Ten poles down · work the line';
    const p=setLine(b,this.clearance,1)[0];
    if(!p)return 'Find open water either side';
    if(this.poles.some(q=>distance(p,q)<6 || distance(p.bait,q.bait)<4.5))return 'Move at least 6 m from the last pole';
    p.number=this.poles.length+1;
    p.glow=this.rig.poles==='glow';
    this.poles.push(p);this.picked=this.poles.length;this.plantedAt=this.now;
    this.active=true;
    return '';
  }
  nearby(b){
    const start=bow(b);
    return this.poles.reduce((best,p)=>!best||distance(start,p.bait)<distance(start,best.bait)?p:best,null);
  }
  toggle(b){
    if(this.active){
      if(this.phase!=='idle')return 'Finish the throw first';
      this.cancelWork();
      return 'Outboard engaged';
    }
    if(Math.abs(b.speed)>2.5)return 'Slow below 5 knots to lower the trolling motor';
    const own=this.nearby(b);
    const guest=this.lines?.nearby(b,own?Math.min(25,distance(bow(b),own.bait)):25);
    if(guest){
      this.borrowed=guest;this.active=true;this.lastCatch=null;
      return 'Working '+guest.name+'’s poles';
    }
    if(!this.poles.length || distance(b,this.nearby(b).bait)>85){
      const glow=this.rig.poles==='glow',manual=this.rig.poles==='hand';
      const poles=setLine(b,this.clearance,manual?1:glow?10:5,this.rig.gap==='auto'?(glow?10:gap):Number(this.rig.gap));
      for(const p of poles)p.glow=glow;
      if(poles.length<(manual?1:2))return 'Find more open water ahead to set the poles';
      this.poles=poles;
    }
    this.active=true;
    this.lastCatch=null;
    return '';
  }
  // Prefer the next marker once we have motored past the previous bait.
  approach(b){
    const from=bow(b),sn=Math.sin(b.yaw),cs=Math.cos(b.yaw);
    let nearest=null,best=Infinity;
    for(const p of this.poles){
      const ahead=(p.bait.x-from.x)*sn-(p.bait.z-from.z)*cs;
      const d=distance(from,p.bait);
      const cost=d+(ahead< -2.45 && b.speed>=0?17:0);
      if(cost<best){nearest=p;best=cost}
    }
    return nearest;
  }
  // A wide, level opening depends on boat speed, turning and crosswind.
  opening(b,dist){
    const {windX=1,windZ=0,wind}=this.flow;
    const cross=Math.abs(windX*Math.cos(b.yaw)+windZ*Math.sin(b.yaw))*wind/Math.max(.01,Math.hypot(windX,windZ));
    const motion=.19*Math.abs(b.speed)+.18*Math.abs(b.steer);
    return clamp(1.06-motion-.106*cross-.075*Math.max(0,dist-5.2),.38,1);
  }
  soak(p,time){
    if(p.dropped===null)return 0;
    return clamp((time-p.dropped)/p.wait);
  }
  // The scent reaches farther during a running tide. Waiting longer and
  // rotating between poles give a depleted spot time to refill.
  plume(p,time){
    const age=p.dropped===null?0:time-p.dropped;
    const run=clamp(age,0,27);
    return this.carry(p.bait,run);
  }
  // Follow the local current for scent and sinking gear, even when the
  // boat has left the pole. End at a bank instead of crossing it.
  carry(point,seconds){
    if(!this.currentAt)return {x:this.flow.u*seconds,z:this.flow.v*seconds};
    let {x,z}=point;
    while(seconds>0){
      const p=this.currentAt(x,z,this.water);
      if(!p)break;
      const dt=Math.min(seconds,3,2/Math.max(.01,Math.hypot(p.u,p.v)));
      const a=x+p.u*dt,b=z+p.v*dt;
      if(this.clearance(a,b)<=0||this.clearance(a,z)<=0||this.clearance(x,b)<=0)break;
      x=a;z=b;seconds-=dt;
    }
    return {x:x-point.x,z:z-point.z};
  }
  school(p,time,plume=this.plume(p,time)){
    const far=Math.hypot(plume.x,plume.z);
    const recovery=p.lastHaul===undefined?1:clamp(.56+(time-p.lastHaul)/55);
    return (.84+.29*clamp(far/8))*recovery;
  }
  // Aiming assistance is limited to the forward half of the boat.
  guidance(b,time,pole=this.target||this.approach(b),soak=this.soak(pole,time)){
    const p=pole.bait;
    const from=bow(b),dist=distance(from,p);
    const dx=p.x-from.x,dz=p.z-from.z;
    const ahead=dx*Math.sin(b.yaw)-dz*Math.cos(b.yaw);
    const side=dx*Math.cos(b.yaw)+dz*Math.sin(b.yaw);
    const aim=side>=0?'right':'left';
    const response=(label,action='',progress=0,meter=null,retry='')=>({pole,label,action,progress,dist,side,meter,retry});
    if(this.contest?.rigging)return response('Getting the net ready');
    if(this.done)return response('Checking line…');
    if(this.phase==='bait')return response('Tossing bait','',this.elapsed/TOSS);
    if(this.phase==='hauling')return response('Hauling in','',this.elapsed/HAUL);
    if(this.phase==='net'){
      if(this.elapsed<FLIGHT)return response('Casting','',this.elapsed/FLIGHT);
      // The first green window starts when the lead line hits bottom.
      // After that the needle keeps returning. No expiry or extra press.
      const bottom=this.elapsed-FLIGHT-this.sink,edge=(1-TARGET_WIDTH)/2;
      const depth=clamp(1+bottom/this.sink);
      const meter=timing(depth*edge+Math.max(0,bottom)/SWEEP);
      if(bottom< -1e-6)return response('Let it sink','Haul early',depth,{...meter,green:false});
      return response(meter.green?'Haul now!':'Haul on green','Haul net',1,meter);
    }
    if(pole.lock&&(!this.borrowed||pole.lock!==this.lines.seat))return response('Pole in use · #'+pole.lock);
    const id='Pole '+pole.number;
    const retry=(label,hint)=>response(label,pole.dropped===null?'Drop bait':'',0,null,hint);
    if(dist>85)return response('Drive → Shrimp to reset line','',0,null,'Too far from pole · set a new line');
    if(ahead< -2.45)return retry('Turn '+aim,'Pole behind you · turn '+aim+' and try again');
    if(dist>reach){
      const direction=Math.abs(side)<5?'ahead':aim;
      return retry(Math.ceil(dist)+' m '+direction,'Too far from pole · move closer and try again');
    }
    if(dist<2.65||(ahead<1.1&&Math.abs(side)<2.75))
      return retry('Back up','Too close to pole · back up and try again');
    if(pole.dropped===null)return response(id+' · In range','Drop bait');
    if(soak<1)return response('Soaking · '+Math.ceil((1-soak)*pole.wait)+' s','',soak);
    const meter=timing(Math.max(0,time-pole.dropped-pole.wait)/SWEEP);
    return response(meter.green?'Cast now!':'Cast on green','Cast net',1,meter);
  }
  act(b,time){
    if(!this.active)return;
    const g=this.guidance(b,time);
    if(g.retry)return g.retry;
    if(!g.action)return;
    const p=g.pole;
    if(!this.contest){
      this.lastCatch=null;
      this.report='';
    }
    if(this.phase==='net'){
      const depth=clamp((this.elapsed-FLIGHT)/this.sink);
      const drift=distance(this.start,bow(b));
      const coverage=this.spread**2*(this.castRadius/2.09)**1.6*clamp(1-this.offset/(this.castRadius*this.spread));
      this.haulTiming=g.meter;
      const quality=depth*coverage*(1-.66*clamp(drift/5))*(.55+.45*g.meter.score);
      const patch=.86+.14*Math.sin(p.bait.x*.43+p.bait.z*.15+time*.041);
      this.haulQuality=quality;
      this.mega=quality>mega.quality&&!((p.potency??1)>1)&&this.luck()<mega.odds;
      this.pending=Math.min(9999,Math.round(quality*patch*20*plenty*(this.mega?mega.times:1)*this.feed));
      if(!this.contest)this.report=this.mega?'Mega haul':depth<.99?'Early haul':drift>2.2?'Too much drift':this.opened<.82?'Folded net':
        this.castTiming.green?(g.meter.green?'Perfect cast & haul':'Good cast · late haul'):
          g.meter.green?'Narrow cast · good haul':'Off the mark';
      this.phase='hauling';
    }else{
      this.target=p;
      this.claim=p.rev||0;
      this.start=bow(b);
      this.side=Math.sign(g.side)||1;
      this.phase=p.dropped===null?'bait':'net';
      if(this.phase==='net'){
        if(this.contest)this.contest.started=true;
        const f=this.flow;
        this.castRadius=this.radius;
        this.castTiming=g.meter;
        this.haulTiming=null;
        this.opened=this.opening(b,g.dist);
        this.spread=this.opened*(.74+.26*g.meter.score);
        const depth=this.currentAt&&this.depthAt?this.depthAt(p.bait.x,p.bait.z):f.depth;
        this.sink=SINK*Math.sqrt(this.castRadius/2.09)*clamp(depth/1.9,.68,1.47);
        this.feed=f.feed*this.school(p,time)*(p.potency??1);
        // Current carries the lead line while it sinks. A sounder allows
        // the caster to lead the target and compensate for part of the drift.
        const lead=this.rig.nav==='sounder'?.72:this.rig.nav==='paper'?0:.17;
        this.sweep=this.carry(p.bait,this.sink*.59);
        const cross=.22*f.wind/Math.max(.01,Math.hypot(f.windX??1,f.windZ??0));
        this.landing={x:p.bait.x-this.sweep.x*lead+cross*(f.windX??1),z:p.bait.z-this.sweep.z*lead+cross*(f.windZ??0)};
        this.offset=distance({x:this.landing.x+this.sweep.x,z:this.landing.z+this.sweep.z},p.bait);
      }
    }
    this.elapsed=0;
  }
  workPole(p,phase,recipe,time,seat=0){
    if(phase==='bait'){
      const firm=recipe==='clay';
      p.wait=firm?12:recipe==='quick'?4:SOAK;
      p.remaining=firm?3:1;
      p.potency=recipe==='quick'?.72:1;
      p.dropped=time;
    }else{
      p.lastHaul=time;p.casts++;
      p.dropped=--p.remaining>0?time:null;
      if(p.remaining>0)p.wait=4;
    }
    p.lock=0;p.ack=seat;p.rev=((p.rev||0)+1)%16;
  }
  update(b,time,dt){
    this.now=time;
    const result=this.borrowed&&this.lines.result();
    if(result==='left'){this.cancelWork();return 'Line gone · Tap Shrimp for your own poles'}
    if(result==='lost'||result==='timeout'){
      this.target=null;this.done=false;this.phase='idle';this.elapsed=0;
      return result==='lost'?'Pole in use · Try the next one':'No reply · Try again';
    }
    if(this.phase==='idle')return;
    this.elapsed+=dt;
    const p=this.target;
    if(this.contest&&this.phase==='net'&&this.elapsed>=waterTouch('net')){
      this.contest.pancake??=this.castTiming.green&&this.opened>=.82;
    }
    if(this.borrowed&&result!=='ok'&&((this.phase==='bait'&&this.elapsed>=TOSS)||(this.phase==='hauling'&&this.elapsed>=HAUL))){
      this.done=true;return;
    }
    if(this.phase==='bait' && this.elapsed>=TOSS){
      if(!this.borrowed)this.workPole(p,'bait',this.rig.bait,time);
    }else if(this.phase==='net' && distance(bow(b),p.bait)>11){
      this.pending=this.haulQuality=0;this.mega=false;
      if(!this.contest)this.report='Line pulled tight';
      this.phase='hauling';
      this.elapsed=0;
      return 'Line pulled tight · hauling empty';
    }else if(this.phase==='hauling' && this.elapsed>=HAUL){
      if(this.contest){
        this.contest.caught=this.pending;this.contest.mega=this.mega;
        // Ice Run carries a separate order. Neither that load nor an empty
        // net replaces the trip's last haul or adds to the regular cooler.
        if(this.contest.delivery||!this.pending){this.phase='idle';this.elapsed=0;this.target=null;return}
        this.report=this.mega?'Mega haul':'Mission catch';
      }
      this.hauls++;
      this.best=Math.max(this.best,this.pending);
      const before=this.total;
      this.total=Math.min(this.capacity,before+this.pending);
      this.latestHaul={number:this.hauls,before,caught:this.pending,stored:this.total-before};
      this.creel.load(this.latestHaul,this.haulQuality,this.flow.depth,this.finds,!!this.contest);
      // Only the haul that fills the cooler ends the count. Later ones go
      // on the deck.
      this.topped=!this.won&&this.total>=this.capacity;
      if(this.topped){this.won=true;this.finishedAt=time}
      if(!this.borrowed&&!this.contest)this.workPole(p,'hauling',null,time);
      this.lastCatch=this.pending;
    }else return;
    this.phase='idle';this.done=false;
    this.target=null;
    this.elapsed=0;
    if(!this.contest&&this.lastCatch!==null)return this.lastCatch?this.report+'  +'+this.lastCatch+' shrimp · '+aboard(this)+' aboard':(this.report||'Empty net')+' · let it settle over the bait';
  }
}
