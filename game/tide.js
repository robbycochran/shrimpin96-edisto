import {clamp} from './math.js';
import {reliefPlane,side} from './seabed.js';
import {unpackPlane} from './packed.js';
import {sampleBottom} from './depth.js';
export {depthSpan,encodeBottom,decodeBottom} from './depth.js';

// The importer encodes water as round(sqrt(1900 * metres)). Undo
// that curve once before interpolation. Zero marks an unsampled bank.
const unpackFloor=()=>Uint16Array.from(unpackPlane(reliefPlane,side,side*side),byte=>byte*byte);
export const soundings={floor:unpackFloor(),side};
export const bottomAt=sampleBottom(soundings);

// Synthetic runoff over the preceding three days. Blend between days
// so accelerated time changes turbidity smoothly, including at midnight.
export function runoff(ms){
  const day=ms/86400000,d=Math.floor(day),u=day-d;
  const rain=i=>{
    const n=Math.sin(i*39.163)*41215.48;
    return (n-Math.floor(n))**2;
  };
  const recent=i=>.55*rain(i)+.3*rain(i-1)+.15*rain(i-2);
  return recent(d-1)+(recent(d)-recent(d-1))*u*u*(3-2*u);
}

// Accelerated game conditions. The tide lags the change in water level.
// Bank tangents steer the flow into the bends of the closest channel.
export function conditions(time,x,z,distance,light=0,prediction,band=0,ms,depthAt){
  const d=distance(x,z);
  const gx=distance(x+3,z)-distance(x-3,z),gz=distance(x,z+3)-distance(x,z-3);
  const angle=.45*Math.sin(z*.014)+.22*Math.sin(x*.019);
  let u=Math.sin(angle),v=Math.cos(angle);
  const dot=(gx*u+gz*v)/(gx*gx+gz*gz+.5)*clamp(1-d/56);
  u-=gx*dot;v-=gz*dot;
  const phase=time*Math.PI/106+.92;
  const tide=prediction?.flow??.48*Math.sin(phase);
  const wind=.39+.24*Math.sin(.052*time+.8)+.14*Math.sin(.123*time+.3);
  const rain=Number.isFinite(ms)?runoff(ms):.33;
  const turbidity=(rain-.33)*(.48-.22*clamp(d/90));
  const clarity=clamp(.4-turbidity+Math.min(d,46)*.011-wind*.29+.13*Math.sin(.018*z+.009*x));
  const level=prediction?.level??1;
  const depth=prediction?Math.max(.1,depthAt?depthAt(x,z):level+bottomAt(d,band,x,z))
    :.73+.046*Math.min(55,Math.max(d,0))+.29*Math.cos(phase+.4);
  const shade=[.96,.86,.54,.91,1][light];
  return {level,tide,wind,clarity,rain,depth,u:u*tide+wind*.068,v:v*tide-wind*.023,
    feed:clamp(.64+Math.abs(tide)*.54+(shade-.78)*.46+(.56-clarity)*.4)};
}
