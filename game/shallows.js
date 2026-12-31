// Metres per e-fold of visibility at medium clarity. The clear wash over
// sand carries less sediment than the sheltered mud and oyster banks.
import {atOak,oakAngle,oakU,oakV} from './shore/live-oak.js';
import {slope} from './oak-drift.js';
import {atPoint,pointAngle,pointUV,rampLevel} from './shore/point.js';

export const clarityRange={mud:.119,concrete:.24,sand:.384};
export const oakHeight=.982;

// The 4 m terrain grid sits below the ramp meshes. Supply the water shader
// with the actual cross-section of the nearby slab, including the tide at
// Bennett's Point. The launch rig and pavement at Live Oak stay fixed.
const oak=atOak(2.14,0),point=atPoint(40,14);
const oakGrade=Math.tan(slope),oakRun=18.5*Math.cos(slope),oakWidth=4.35;
const pointGrade=(rampLevel(14)-rampLevel(39))/25,pointRun=25,pointWidth=4.75;

// Use the same slab as the refracted view for soundings and drift.
// A missing slab leaves the query on the underlying shore.
export function rampBed(x,z,offset){
  if(Math.abs(x-oak[0])<24&&Math.abs(z-oak[1])<24){
    const v=oakV(x,z);
    if(v>=0&&v<=oakRun&&Math.abs(oakU(x,z)-2.14)<=oakWidth)return oakHeight-v*oakGrade;
  }else if(Math.abs(x-point[0])<32&&Math.abs(z-point[1])<32){
    const [u,v]=pointUV(x,z);
    if(v>=14&&v<=14+pointRun&&Math.abs(u-40)<=pointWidth)return rampLevel(v)+offset;
  }
}

export function rampSection(x,z,offset,axis,profile){
  if(Math.hypot(x-oak[0],z-oak[1])<85){
    axis.set(...oak,Math.sin(oakAngle),Math.cos(oakAngle));
    profile.set(oakHeight,oakGrade,oakWidth,oakRun);
  }else if(Math.hypot(x-point[0],z-point[1])<85){
    axis.set(...point,Math.sin(pointAngle),Math.cos(pointAngle));
    profile.set(rampLevel(14)+offset,pointGrade,pointWidth,pointRun);
  }else profile.set(0,0,0,0);
}
