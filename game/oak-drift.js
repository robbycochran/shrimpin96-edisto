import {atOak,oakAngle} from './shore/live-oak.js';
import {clamp} from './math.js';

// Keep the launch pose in the same sloping local frame as the trailer.
// The pivot at the bow initially holds while the stern floats free.
export const slope=.144,cradleHeight=1.025,cradleZ=4.62;
export const rollOff=(s,t)=>(s.soft?.97:1.24)*Math.min(2.8,t);
export function floatPose(s,t){
  const travel=cradleZ+rollOff(s,t);
  const u=s.x+Math.sin(s.trailer)*travel;
  const v=(s.z+Math.cos(s.trailer)*travel)*Math.cos(slope)+cradleHeight*Math.sin(slope);
  const [x,z]=atOak(u,v);
  return {x:x+(s.setX||0),z:z+(s.setZ||0),yaw:-oakAngle-s.trailer+(s.swing||0)};
}
export function floatFree(s,t,dt,current){
  if(!current||!s.afloat)return;
  const freed=clamp(t/1.5);
  s.setX=(s.setX||0)+current.u*dt*freed;
  s.setZ=(s.setZ||0)+current.v*dt*freed;
  const yaw=-oakAngle-s.trailer;
  const cross=current.u*Math.cos(yaw)+current.v*Math.sin(yaw);
  s.swing=(s.swing||0)-cross/3.8*freed*(1-freed)*dt;
}
