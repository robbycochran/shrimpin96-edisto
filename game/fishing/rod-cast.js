import {clamp,mix} from '../math.js';

// SI units. Effective tackle mass and linear air resistance include the
// trailing leader. The cork presents more area than either compact jig.
const rigs={
  flat:{grams:9,resistance:3,loft:0},
  marsh:{grams:14,resistance:6.3,loft:.075},
  deep:{grams:28,resistance:4.2,loft:-.06}
};
const gravity=9.81;
export const releaseTime=.20;

// Solve dv/dt = k (wind - v) + gravity analytically. Calibrate the launch
// velocity to the requested still-air carry, so a tap still hits familiar
// spots. The same arc drives the aim ring, airborne rig and impact clock.
export function planCast(range,rig,{windX=0,windZ=0}={},yaw=0){
  const {grams,resistance,loft}=rigs[rig];
  const k=resistance/grams,air=.64+.028*range+loft;
  const impulse=-Math.expm1(-k*air)/k;
  const vx=Math.sin(yaw)*range/impulse,vz=-Math.cos(yaw)*range/impulse;
  const dx=vx*impulse+windX*(air-impulse),dz=vz*impulse+windZ*(air-impulse);
  const drag=k*impulse;
  const impactX=mix(vx,windX,drag),impactZ=mix(vz,windZ,drag);
  const impactYaw=Math.atan2(impactX,-impactZ);
  const splash=clamp(.44+Math.hypot(impactX,impactZ)*.032*Math.sqrt(grams/14),.66,1.12);
  return {rig,range,windX,windZ,k,air,impulse,dx,dz,impactYaw,splash,duration:releaseTime+air};
}

// Write into a reusable sample. Wind starts pushing at release and keeps
// carrying the tackle after the initial forward speed has decayed.
export function sampleCast(arc,elapsed,out){
  const {windX,windZ,k,air,impulse}=arc;
  const t=clamp(elapsed-releaseTime,0,air);
  const u=-Math.expm1(-k*t)/k;
  const f=u/impulse,bend=air*f-t;
  out.progress=f;
  out.x=arc.dx*f-windX*bend;
  out.z=arc.dz*f-windZ*bend;
  out.payout=Math.hypot(out.x,out.z);
  out.height=2.45*(1-f)+gravity*bend/k;
  return out;
}

// Capture the actual backswing on release. Even a quick tap has a short
// loading stroke. The tip lags the grip, then rings down past neutral.
export function castStroke(pose,elapsed,power){
  const t=elapsed-releaseTime,load=.54+.46*power;
  if(t<0){
    const u=elapsed/releaseTime;
    const wind=clamp(u/.29),snap=clamp((u-.29)/.71);
    const lift=mix(pose.startLift,.54+.4*power,wind*wind*(3-2*wind));
    pose.lift=mix(lift,.125,snap*snap*(3-2*snap));
    pose.flex=mix(pose.startFlex,.3*load,wind)-load*.85*Math.sin(snap*Math.PI);
  }else{
    const decay=load*Math.exp(-6.5*t);
    pose.lift=.179-.054*Math.exp(-5*t)-.13*decay*Math.sin(16*t);
    pose.flex=decay*(.30*Math.cos(28*t)+.42*Math.sin(28*t));
  }
}
