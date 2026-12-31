// Dried spray. Water beads, runs and evaporates, and leaves its rim behind.
// Three marks are baked into one small tile: rings, runs and a patchy film.
import * as T from 'three';
import {abs,clamp,faceDirection,float,fwidth,instanceIndex,length,materialColor,materialOpacity,materialRoughness,max,min,mix,normalGeometry,
  normalViewGeometry,positionGeometry as p,positionWorld,select,smoothstep,texture,uniform,vec2,vec3,vertexColor} from 'three/tsl';
import {randomSeed} from '../math.js';
import {raised,wet} from './air.js';
import {fall} from './shore.js';

// How crusted and how wet the boat is. A number in the address, such as
// ?salt=.6 or ?spray=1, holds one level for comparison.
const query=new URLSearchParams(globalThis.location?.search);
const hold=name=>{const set=query.get(name);return set&&Number.isFinite(Number(set))?Math.min(1,Math.max(0,Number(set))):null};
const held=hold('salt'),soaking=hold('spray');
export const amount=uniform(held??0),spray=uniform(soaking??0);
export const crust=(level,wetness=0)=>{amount.value=held??level;spray.value=soaking??wetness};
const SIDE=256;
let tile;
export function marks(){
  if(tile)return tile;
  const roll=randomSeed(9604),ring=new Float32Array(SIDE*SIDE),run=new Float32Array(SIDE*SIDE);
  const put=(map,x,y,v)=>{const i=(y&255)*SIDE+(x&255);map[i]=Math.max(map[i],v)};
  for(let k=0;k<2600;k++){
    const x=roll()*SIDE,y=roll()*SIDE,r=.35+roll()**5*4.2,strength=.35+.65*roll();
    for(let j=-Math.ceil(r+2);j<=r+2;j++)for(let i=-Math.ceil(r+2);i<=r+2;i++){
      const d=Math.hypot(i,j*.86)-r;
      put(ring,Math.round(x+i),Math.round(y+j),strength*Math.max(Math.exp(-d*d*1.4),d<0?.24:0));
    }
  }
  for(let k=0;k<34;k++){
    let x=roll()*SIDE,y=roll()*SIDE;
    const long=40+roll()*150,w=.5+roll()*1.1,strength=.4+.6*roll();
    for(let j=0;j<long;j++){
      x+=(roll()-.5)*.7;
      const age=Math.min(1,j/14)*(.45+.55*j/long);
      for(let i=-4;i<=4;i++){const d=Math.abs(i)-w;put(run,Math.round(x+i),Math.round(y-j),strength*age*Math.max(Math.exp(-d*d*1.8),d<0?.3:0))}
    }
  }
  const grids=[4,9,21,47].map(n=>({n,v:Float32Array.from({length:n*n},roll)}));
  const film=(x,y)=>grids.reduce((sum,{n,v},o)=>{
    const u=x/SIDE*n,w=y/SIDE*n,i=Math.floor(u),j=Math.floor(w),s=t=>t*t*(3-2*t),a=s(u-i),b=s(w-j);
    const at=(a0,b0)=>v[(b0%n)*n+a0%n];
    return sum+[.42,.28,.18,.12][o]*((at(i,j)*(1-a)+at(i+1,j)*a)*(1-b)+(at(i,j+1)*(1-a)+at(i+1,j+1)*a)*b);
  },0);
  const data=new Uint8Array(SIDE*SIDE*4);
  for(let y=0;y<SIDE;y++)for(let x=0;x<SIDE;x++){
    const i=y*SIDE+x;
    data.set([ring[i],run[i],Math.max(0,Math.min(1,(film(x,y)-.25)*2)),roll()].map(v=>v*255),i*4);
  }
  tile=new T.DataTexture(data,SIDE,SIDE);
  Object.assign(tile,{wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,magFilter:T.LinearFilter,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true,anisotropy:4,needsUpdate:true});
  return tile;
}

let shared;
function deposit(){
  if(shared)return shared;
  const n=normalGeometry,flat=smoothstep(.6,.8,abs(n.y));
  const side=select(abs(n.x).greaterThan(abs(n.z)),vec2(p.z,p.y),vec2(p.x,p.y));
  // Motors are copies of one part. Shift each so that no two match.
  const st=select(flat.greaterThan(.5),p.xz,side).add(vec2(.37,.61).mul(float(instanceIndex))).toVar();
  // Two turns of the same tile, crossfaded by a third at another scale. No
  // period lines up, so a long topside never shows the repeat.
  const turned=vec2(st.x.mul(.8).sub(st.y.mul(.6)),st.x.mul(.6).add(st.y.mul(.8)));
  const wide=texture(marks(),turned.mul(.23).add(vec2(.37,.11)));
  const pick=smoothstep(.38,.62,wide.b);
  const upright=texture(marks(),st.mul(2.1)).toVar();
  const angled=texture(marks(),turned.mul(2.9).add(.43)).toVar();
  const near=mix(upright,angled,pick).toVar();
  // A broad patch would show the tile of either one alone.
  const grit=upright.b.add(angled.b).mul(.5);
  // Spray lands on what faces up and ahead. The wet band dissolves it.
  const facing=float(.55).add(max(0,n.y).mul(.35),max(0,n.z.negate()).mul(.45)).min(1);
  // Underway, spray streams off the bow, the topsides and the motors. Up on
  // the T-top it only reaches the leading edge. The film decides which patches
  // dry out last. Measure up from the boat, or a jump would dry it in the air.
  const low=fall(.7,2.2,p.y),ahead=fall(-1.2,.35,p.z);
  const reach=low.mul(.8).add(ahead.mul(.55),max(0,n.z.negate()).mul(.2),.08).min(1);
  const last=wide.b.mul(.3).add(near.b.mul(.14),.08);
  const soaked=smoothstep(last,last.add(.2),spray.mul(reach)).toVar();
  const dry=smoothstep(.05,.3,positionWorld.y).mul(wet.oneMinus(),soaked.mul(.93).oneMinus());
  const coat=amount.mul(facing,wide.b.mul(.7).add(.65)).toVar();
  // Runs stay on the upright tile, since water only falls one way. They fade
  // out before a corner or a shoulder, where the projection switches.
  // The strongest marks show first. The rest fill in between as it builds.
  const layer=(mark,start)=>{const edge=mix(1.05,start,coat.min(1));return smoothstep(edge,edge.add(.3),mark)};
  const drops=layer(near.r,.48),runs=layer(upright.g,.2).mul(smoothstep(.35,.65,abs(n.y)).oneMinus(),smoothstep(.03,.25,abs(abs(n.x).sub(abs(n.z)))));
  const cake=smoothstep(.45,1.05,coat.add(near.b.mul(.35))).toVar();
  // Puddles on canvas shrink as they dry and leave a thin line at each stop.
  // Navy is so dark that a little white goes a long way.
  const basin=wide.b.mul(.5).add(grit.mul(.75)),brim=mix(1.05,.5,amount);
  const line=(at,w)=>fall(0,w,abs(basin.sub(at)));
  const pool=smoothstep(brim.sub(.12),brim.add(.3),basin),tide=max(line(brim,.022),line(brim.add(.1),.017).mul(.55),line(brim.add(.2),.014).mul(.35)).mul(near.a.mul(.5).add(.5));
  const height=drops.mul(.6).add(runs.mul(.5),cake.mul(near.a.mul(.35).add(.3))).mul(dry).toVar();
  // Once a drop is smaller than a pixel, its relief becomes roughness.
  const fine=smoothstep(.001,.006,length(fwidth(st))).oneMinus();
  const on=dry.mul(smoothstep(0,.12,amount));
  shared={
    white:clamp(drops.mul(.075).add(runs.mul(.085),cake.mul(near.a.mul(.045).add(.03),near.b.mul(.9).add(.35))).mul(on),0,.6),
    dull:clamp(cake.mul(.6).add(drops.mul(.4),runs.mul(.3),coat.mul(.18),fine.oneMinus().mul(coat,.15)).mul(on),0,1),
    height:height.mul(fine,.0005),soaked,
    bloom:clamp(tide.mul(.06).add(pool.mul(grit.mul(.04).add(.014)),drops.mul(.035)).mul(on,amount.mul(.9).add(.25)),0,.2),
    // Spots on a windshield, thin enough to steer through.
    veil:clamp(drops.mul(.34).add(runs.mul(.2),cake.mul(.07)).mul(on),0,.4)
  };
  return shared;
}

// One set of nodes for each finish below. A visiting hull then reuses the
// player's program instead of building its own.
const over=new Map();
function once(m,build){
  const key=[build.name,m.colorNode?.id,m.roughnessNode?.id,m.normalNode?.id,m.vertexColors,m.side].join();
  if(!over.has(key))over.set(key,build(m));
  Object.assign(m,over.get(key));
}
function crusted(m){
  const {white,dull,height,soaked}=deposit(),nodes={};
  let base=m.colorNode??materialColor;
  // Three tints after colorNode. Salt has to land on top of the tint.
  if(m.vertexColors){base=vec3(base.rgb??base).mul(vertexColor().rgb);nodes.vertexColors=false}
  nodes.colorNode=mix(vec3(base.rgb??base).mul(soaked.mul(-.07).add(1)),vec3(.80,.81,.79),white);
  // A film of water is smoother than the paint under it.
  const bare=m.roughnessNode??materialRoughness;
  nodes.roughnessNode=mix(mix(bare,min(bare,.1),soaked.mul(.85)),.82,dull);
  // Replacing the normal also drops Three's flip for the back of a face. The
  // cowlings are wound that way.
  const facing=m.side===T.FrontSide?normalViewGeometry:normalViewGeometry.mul(faceDirection);
  nodes.normalNode=raised(m.normalNode??facing,height);
  return nodes;
}
function caked(m){
  const {bloom,soaked,height}=deposit();
  return {
    colorNode:mix((m.colorNode??materialColor.rgb).mul(soaked.mul(-.3).add(1)),vec3(.80,.81,.79),bloom),
    roughnessNode:mix(materialRoughness,.45,soaked.mul(.8)),
    normalNode:raised(m.normalNode??normalViewGeometry.mul(faceDirection),height)
  };
}
function spotted(){
  const {veil}=deposit();
  return {
    colorNode:mix(materialColor.rgb,vec3(.80,.81,.79),veil.mul(2.5)),
    opacityNode:mix(materialOpacity,1,veil),
    roughnessNode:mix(materialRoughness,.8,veil.mul(2.5))
  };
}
export const salt=m=>once(m,crusted);
export const saltedCanvas=m=>once(m,caked);
export const saltedGlass=m=>once(m,spotted);
