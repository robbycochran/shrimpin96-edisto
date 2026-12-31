import {clamp} from './math.js';

// An oblique rain band crossing the Sea Islands to the northwest.
// Distances here and in the sky shader are metres, +x east and +z south.
// Each passage gets a position in a dry interval so a new skipper needn't
// agree on a camera, local time or frame count to see the same system.
export const stormSlot=t=>2*Math.floor(t/540)+Number(t%540>=180);
export const spinsUp=t=>Math.floor(t/540)%2===0;
export const along=.81,across=-Math.sqrt(1-along*along);
export const bandSpeed=t=>t%540<180?17:19;
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};

export function band(schedule,t,power){
  const auto=schedule.mode==='auto',at=t%540;
  const small=auto?at<180:schedule.mode==='shower';
  // The lower edge arrives well before the column of maximum rainfall.
  // Manual weather holds the front nearby so the skipper can explore it.
  const shift=auto?(at-(small?113:310))*bandSpeed(t):101*Math.sin(.021*t);
  return {
    x:schedule.x+shift*across,z:schedule.z-shift*along,power,
    width:small?1310:2280,depth:small?880:1220
  };
}

// The pressure plateau spans several boat lengths. Outward from it the
// front is scalloped. The radar samples this same shape in normalized space.
export function field(u,v){
  const r=Math.hypot(u,v);
  if(r<=.42)return 0;
  const edge=.073*Math.sin(8*u+3*v)+.051*Math.cos(7*v-4*u)+.031*Math.sin(28*u+13*v);
  return r+edge*smooth(.42,.72,r);
}
export function exposureAt(cell,x,z){
  const dx=x-cell.x,dz=z-cell.z;
  const r=field((dx*along+dz*across)/cell.width,(dx*across-dz*along)/cell.depth);
  return 1-smooth(.43,1.07,r);
}
