import {slipway} from '../channel.js';

// A local frame measured on the 2023 SC RGB aerial at Live Oak. Positive
// u goes across the ramp to its south edge, v downhill into Big Bay Creek.
// Lengthen the approach above water to allow room for a backing maneuver.
// The playable strip is the north lane. No web tiles are used in the game.
export const oakAngle=-1.382;
const c=Math.cos(oakAngle),s=Math.sin(oakAngle);
export const atOak=(u,v)=>[slipway.x+c*u+s*v,slipway.z-s*u+c*v];
export const oakU=(x,z)=>c*(x-slipway.x)-s*(z-slipway.z);
export const oakV=(x,z)=>s*(x-slipway.x)+c*(z-slipway.z);
export const landingPier=[
  [6.64,-5.2,17,-5.2,1.59],
  [17,-5.2,17,29.3,1.72],
  [17,29.3,25.91,29.3,1.68],
  [25.91,29.3,41.32,29.3,3.04]
];
// At drop-in the camera is behind the boat. Fit the north ramp edge and
// outer end of the floating dock from that eye, not from the skipper.
// A wider display leaves extra room to see the way out to the right.
const edge=atOak(-5.95,0),end=atOak(42.1,30.3);
export function landingView(boat,aspect){
  const a=Math.atan2(edge[0]-boat.x,boat.z-edge[1]);
  const b=Math.atan2(end[0]-boat.x,boat.z-end[1]);
  const spread=Math.min(1,Math.max(0,(aspect-.63)/.99));
  const yaw=a+(b-a)*(.49+.3*spread);
  const distance=10.65*(1+.44*Math.max(0,1.33-aspect));
  const sin=Math.sin(yaw),cos=Math.cos(yaw);
  function tangent([x,z]){
    const dx=x-boat.x,dz=z-boat.z;
    return Math.abs(dx*cos+dz*sin)/(distance+dx*sin-dz*cos);
  }
  const half=Math.max(tangent(edge),tangent(end));
  const fov=Math.min(82,360/Math.PI*Math.atan(half*1.075/aspect));
  return {yaw,aspect,x:boat.x,z:boat.z,fov:Math.max(fov,49)};
}

export const staging={x:1.82,z:-57.8,heading:.025,trailer:.025,speed:0,steer:0};
export const crest=18.43;
// The turnout fans out at the end of a tree-lined, single lane drive.
export function oakVerge(u,k){
  const w=k<14?5.27:k<20?5.27+(k-14)*.86:k<34?10.43:
    k<45?10.43-(k-34)*.43:k<54?5.7+(k-45)*1.08:15.42;
  const border=Math.max(Math.abs(u-2.12)-w,k-86,-15-k);
  return k<44?border:Math.min(border,
    Math.max(Math.abs(k-73.5-.113*u)-4.07,Math.abs(u+23)-25),
    Math.max(Math.abs(u+46+.126*(k-72))-3.65,Math.abs(k-72)-36));
}
export function oakDistance(x,z){
  if(Math.abs(x-slipway.x)>120||Math.abs(z-slipway.z)>92)return 200;
  return oakVerge(oakU(x,z),-oakV(x,z));
}
export function oakClearance(x,z){
  if(Math.abs(x-slipway.x)>78||Math.abs(z-slipway.z)>74)return Infinity;
  const u=oakU(x,z),v=oakV(x,z);
  let d=Math.hypot(Math.max(0,Math.abs(u-2.12)-4.58),Math.max(0,v-9.1,-38-v));
  for(const [a,b,e,dock,width] of landingPier){
    d=Math.min(d,Math.hypot(Math.max(0,a-u,u-e),Math.max(0,b-v,v-dock))-width*.5);
  }
  return d;
}
export const shadeTrees=[
  [-8,-10,12,2],[-9,-17,11,0],[-12,-25,14,4],[-9,-35,10,3],
  [15,-10,12,3],[14,-17,12,1],[17,-29,14,7],[13,-40,11,3],
  [13,-45,13,6],[-11,-47,16,7],[-14,-54,12,1],[22,-54,16,7],
  [-19,-69,13,1],[23,-72,13,0],[9,-90,15,2],[-8,-92,14,7],
  [-18,-88,12,1],[17,-91,12,0],[-33,-53,14,4],[-37,-72,14,7]
].map(([u,v,h,k])=>[...atOak(u,v),h,k]);
