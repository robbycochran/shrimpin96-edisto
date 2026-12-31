// World X and Z are east and south. The varying shoreline lowers or
// raises the wet threshold as the tide crosses beaches and marsh.
import {If,abs,clamp,dot,float,length,max,min,mix,sin,smoothstep,vec2} from 'three/tsl';
import {beachSlope,mudSlope,tideDatum,tideScale,minOffset,maxOffset} from '../channel.js';

export const tideHeight=level=>clamp(float(tideDatum).sub(level).mul(tideScale),minOffset,maxOffset);
export const fall=(a,b,t)=>smoothstep(a,b,t).oneMinus();
export function hullDistance(p){
  const x=abs(p.x),z=p.y;
  const side=x.sub(.957).add(max(0,z.sub(1.65)).mul(.061));
  const bow=max(x.mul(.955).sub(z.mul(.295),1.09),x.mul(.714).sub(z.mul(.7),1.71));
  const aft=vec2(side,z.sub(2.815)).add(.122);
  const stern=length(max(aft,vec2(0))).add(min(max(aft.x,aft.y),0)).sub(.122);
  return max(stern,max(bow,z.negate().sub(2.41)));
}
export function beach(p){
  const q=p.div(6.5),x=q.x,z=q.y,sand=float(0).toVar();
  If(z.greaterThan(919),()=>{
    const d=x.sub(float(-1170).sub(z.sub(2128).mul(.355)));
    sand.assign(smoothstep(1820,1923,z).mul(fall(2341,2460,z),smoothstep(-19,-6,d),fall(44,175,d)));
  }).ElseIf(x.greaterThan(2170).and(z.lessThan(-414),z.greaterThan(-992)),()=>{
    sand.assign(smoothstep(2170,2218,x).mul(fall(2656,2750,x),smoothstep(-992,-944,z),fall(-586,-414,z)));
  }).ElseIf(x.greaterThan(47).and(x.lessThan(1940)),()=>{
    const spit=max(58,x.mul(2.19).sub(152));
    const ocean=float(562).sub(x.mul(.8)).add(fall(720,870,x).mul(20));
    sand.assign(fall(117,337,z.sub(ocean)).mul(smoothstep(47,91,x),fall(1870,1940,x),
      smoothstep(0,14,z.sub(min(min(spit,244),ocean)))));
  }).ElseIf(x.lessThanEqual(-39).and(x.greaterThan(-1040)),()=>{
    const otter=min(min(x.add(925).mul(1.9).add(302),437),
      min(float(427).sub(x.add(700).mul(.49)),max(195,float(249).sub(x.add(524).mul(4)))));
    const pine=min(177,float(-146).sub(x));
    const hook=float(193).sub(max(0,x.add(275)).mul(.69));
    const outside=max(smoothstep(-260,-248,x),smoothstep(hook,hook.add(10),z));
    sand.assign(fall(568,812,z).mul(max(
      smoothstep(-1040,-956,x).mul(fall(-483,-461,x),smoothstep(0,21,z.sub(otter))),
      smoothstep(-487,-465,x).mul(fall(-99,-39,x),smoothstep(0,25,z.sub(pine)),outside))));
  });
  return sand;
}
export const decodeDistance=r=>r.mul(255).sub(48).mul(.4);

function edge(p,d,level,sand){
  If(abs(d).lessThan(12),()=>{
    const lip=sin(dot(p,vec2(.337,.165)).add(sin(p.y.mul(.426)).mul(1.45))).mul(.64)
      .add(sin(dot(p,vec2(-.623,.784))).mul(.32));
    d.addAssign(lip.mul(abs(d).div(12).oneMinus()));
  });
  const h=tideHeight(level);
  d.subAssign(mix(max(0,h.div(mudSlope)),h.div(beachSlope),sand));
}

export function bankDistance(p,bed,level,sand){
  const d=decodeDistance(bed.r).toVar();
  // The short-range solver only needs the tide near the bank. Visible
  // waves use the full tidal reach, out to the last offshore breaker.
  if(sand)edge(p,d,level,sand);
  else If(d.lessThan(21),()=>edge(p,d,level,beach(p)));
  return d;
}
