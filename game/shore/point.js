import {UNIT} from '../channel.js';

// Bennett's Point, in metres. Along the wharf toward the public ramp is
// positive u, into Mosquito Creek is positive v. The footprint and deck
// edges follow the state aerial, with room between pilings for the boat.
export const pointAngle=.976;
const x0=-9500.2,z0=-6382.6,c=Math.cos(pointAngle),s=Math.sin(pointAngle);
export const atPoint=(u,v)=>[x0+c*u+s*v,z0-s*u+c*v];
export function pointUV(x,z,margin=0){
  if(Math.abs(x-x0)>175+margin||Math.abs(z-z0)>175+margin)return;
  x-=x0;z-=z0;
  return [c*x-s*z,s*x+c*z];
}
// The public ramp opens onto a gravel yard. Trees are concentrated
// along its access road, with open lawns around the adjoining cottages.
export const pointHomes=[
  [-89,-17,2,1.08,.10],[-109,-80,1,.86,-.19],[-70,-69,0,.88,.31],
  [102,-9,4,.86,.04],[133,-9,3,1.13,-.13],[161,-1,7,1.08,-.13]
].map(([u,v,style,scale,a])=>{
  const [x,z]=atPoint(u,v);
  const dx=-Math.sin(pointAngle+a),dz=-Math.cos(pointAngle+a);
  return {x,z,dx,dz,setback:0,style,scale,creek:true,slip:false,length:0};
});
export const yardTrees=[
  // u, v, height and atlas species. Leave the ramp and the lanes open.
  [-131,11,8,2],[-121,-13,9,7],[-113,-20,12,0],[-125,-70,11,2],
  [-90,-89,14,4],[-71,-32,12,1],[-66,-14,7,7],[-44,1,8,2],
  [-38,-8,10,1],[-23,-48,13,4],[-19,-69,10,2],[-4,-59,12,1],
  [18,-62,11,4],[30,-91,16,3],[41,-117,19,1],[61,-57,15,0],
  [75,-47,19,1],[87,-34,16,0],[101,-41,18,6],[83,5,9,2],
  [86,12,11,1],[115,1,12,7],[145,2,10,1]
].map(([u,v,h,kind])=>[...atPoint(u,v),h,kind]).concat([
  // Shade trees on the lodge lawn, by chart position.
  [-1455.5,-1006.5,12,1],[-1451.8,-1008.6,11,4],[-1446.9,-1006.6,13,0],[-1458.6,-1001.6,12,1],[-1443.4,-1008.4,10,2]
].map(([x,z,h,kind])=>[x*UNIT,z*UNIT,h,kind]));
export const parking=[
  [26,-15,.26,1],[30,-16,.26,0],[49,-4,.07,2],[54,-3,.09,1],
  [56,-16,.36,3],[18,-18,.26,0],[-14,-7,-.27,2]
];
export const slipAtPoint=([u,v])=>Math.abs(u-40)<6.9&&v>=-10&&v<=39;
export const rampLevel=v=>1.038-Math.max(0,v-14)*.09;
export function yardAt(p){
  return !!p&&p[0]>-25&&p[0]<83&&p[1]>-34&&p[1]<39;
}
export const jetties=[
  [8.29,8.72,8.29,28,2.3],[-37,28,11,28,2.42],
  [47,7,47,39,2.1],[60,7,60,37,1.6],[60,37,75,37,2.18]
];
export const tiedUp=[
  {u:1,v:32.82,len:20.5,beam:6.31,heading:1},
  {u:65.5,v:41.25,len:16.3,beam:5.03,heading:-1}
];
const blocks=[...jetties,...tiedUp.map(({u,v,len,beam})=>[u-len/2,v,u+len/2,v,beam])]
  .map(([a,b,x,z,w])=>[(a+x)/2,(b+z)/2,Math.max(w,Math.abs(x-a))/2+.22,Math.max(w,Math.abs(z-b))/2+.22]);
export function pointClearance(x,z){
  const p=pointUV(x,z);
  if(!p)return Infinity;
  let d=Infinity;
  for(const [u,v,w,h] of blocks){
    const dx=Math.max(0,Math.abs(u-p[0])-w),dz=Math.max(0,Math.abs(v-p[1])-h);
    d=Math.min(d,dx*dx+dz*dz);
  }
  return Math.sqrt(d);
}
