import {angle,clamp} from '../math.js';
import {liveSignal} from '../missions/distress.js';
import {motion} from '../swell.js';

// Paused packets carry zero speed to stop position prediction. Hold the
// last riding pose and seed a fresh velocity sample on the first live frame.
export function followCrew(pose,target,dt,first){
  const {speed,work:w}=target,m=pose.crewMotion;
  if(first){m.reset();pose.speed=speed}
  const response=first?1:1-Math.exp(-12*dt);
  pose.steer+=((w?.steer||0)-pose.steer)*response;
  pose.throttle+=((w?.throttle||0)-pose.throttle)*response;
  m.receive(w?.crewHit);
  if(w?.paused){m.speed=undefined;return}
  // Ease the steps between live packet speeds before differentiating.
  pose.speed=m.speed===undefined?speed:pose.speed+(speed-pose.speed)*response;
  m.step(pose,dt,target.active?'bow':w?.ride);
}

export function smooth(peer,now,dt){
  const p=peer.target;
  // Predict only a fraction of a second past a stale report, then coast to rest.
  const lead=Math.min(.65,p.age+(now-peer.received)/1000);
  const x=p.x+Math.sin(p.yaw)*p.speed*lead,z=p.z-Math.cos(p.yaw)*p.speed*lead;
  const mix=Math.hypot(peer.x-x,peer.z-z)>28?1:1-Math.exp(-11*dt);
  peer.x+=(x-peer.x)*mix;peer.z+=(z-peer.z)*mix;
  peer.yaw+=angle(p.yaw-peer.yaw)*mix;
  // Project all three axes to the same instant. A boosted hull can cover
  // over 20 metres and climb several metres between two fleet updates.
  const w=p.work;
  let height=w?.air||0;
  if(Number.isFinite(w?.vy)&&!w.paused)
    height=clamp(height+lead*(w.vy-4.905*lead),0,12.75);
  peer.air=(peer.air||0)+(height-(peer.air||0))*mix;
  peer.airPitch=(peer.airPitch||0)+((p.work?.airPitch||0)-(peer.airPitch||0))*mix;
  peer.velocity=lead<.65?Math.max(0,p.speed):0;
}

// A signal's origin and age belong to the sampled trip. Holding the
// camera still or repainting a label cannot fire a second flare.
export function signalFlight(slot,peer,now,dt){
  const s=liveSignal(peer,now);
  if(s?.kind!=='sos'||slot.distance>1400||s.age>9.4){
    slot.flight=null;
    return;
  }
  const age=s.age-.41+Math.min(.45,Math.max(0,(now-peer.seen)*.001));
  if(age<0)return;
  if(s.key!==slot.flight?.key){
    const {x,z,yaw}=peer.target,sn=Math.sin(yaw),cs=Math.cos(yaw);
    slot.flight={key:s.key,age,x:x+.94*cs-1.75*sn,y:(peer.swell||0)+2.38,
      z:z+.94*sn+1.75*cs,yaw,side:s.side,distance:slot.distance};
  }
  slot.flight.age=Math.max(age,slot.flight.age+dt);
}

// Called once at the end of a trip step, after local physics and the wake
// record have read the previous smoothed sample. Keep the same peer object
// as the track key until a seat goes away, even across packet updates.
export function peerPoses(peers,boat,trip,waterGap){
  const slots=new Map();
  let sampled=0;
  function advance(seconds,dt,now){
    sampled=now;
    for(const [i,slot] of slots){
      if(peers.get(i)===slot.peer)continue;
      slot.peer=slot.flight=null;
    }
    for(const [i,b] of peers){
      smooth(b,now,dt);
      let slot=slots.get(i);
      if(!slot){slot={};slots.set(i,slot)}
      slot.peer=b;
      slot.distance=Math.hypot(boat.x-b.x,boat.z-b.z);
      signalFlight(slot,b,now,dt);
      if(slot.distance<=440&&slot.distance>=2.8){
        motion(b,seconds,waterGap(b.x,b.z),0,trip.weather.sea,null,null,trip.depthAt,b.target.model);
      }
    }
  }
  return {slots,advance,get now(){return sampled}};
}
