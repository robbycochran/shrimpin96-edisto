import * as T from 'three';
import {clamp,randomSeed} from '../math.js';
import {docks} from '../basin.js';
import {noise} from '../bank.js';
import {beachAt} from '../channel.js';
import {oakClearance} from './live-oak.js';
import {nearSlips,slipClearance} from './marina.js';
import {pointClearance} from './point.js';

// A narrow cut has little room for open water even off the nearest
// bank. Probe the chart in eight directions so the heading doesn't matter.
const probes=Array.from({length:8},(_,i)=>[68*Math.cos(i*Math.PI/4),68*Math.sin(i*Math.PI/4)]);
export function grassClearance(basin,x,z){
  let gap=Math.min(basin.shore.clearance(x,z),oakClearance(x,z),slipClearance(x,z),pointClearance(x,z));
  for(const [a,b,t] of basin.docks??docks){
    const dx=Math.max(0,Math.min(a,b)-x,x-Math.max(a,b));
    gap=Math.min(gap,Math.hypot(dx,z-t)-5);
  }
  return gap;
}
export function grassWeight(basin,x,z){
  if(Math.abs(basin.distance(x,z))>20||beachAt(x,z)||nearSlips(x,z))return 0;
  const gap=grassClearance(basin,x,z);
  if(gap<10)return 0;
  let open=0;
  for(const [dx,dz] of probes)open=Math.max(open,basin.distance(x+dx,z+dz));
  const narrow=clamp((70-open)/49);
  const patch=noise(x/19,z/19);
  return clamp((patch+.22*narrow-.80)*6)*clamp((gap-10)/16);
}

// Try a single tussock at an intertidal bed sample. An independent seed
// keeps all the surrounding plant and tree placements unchanged.
export function tussockSize(basin,x,z){
  const seed=Math.imul(x,39163)^Math.imul(z,15797)^137;
  const rand=randomSeed(seed);
  const chance=rand();
  if(chance>.16||chance>=.16*grassWeight(basin,x,z))return 0;
  return .62+rand()*.48;
}

// A 96 m square covers the 32 m fade even between cell crossings. Snap
// to the world grid so a camera turn or a tile refresh cannot move a patch.
const side=16,step=6;
export const wrackExtent=side*step;
export function wrackMap(basin){
  const data=new Uint8Array(side*side),prior=new Uint8Array(side*side),origin=new T.Vector2();
  const texture=new T.DataTexture(data,side,side,T.RedFormat);
  texture.magFilter=texture.minFilter=T.LinearFilter;
  let initialized=false;
  function update(x,z){
    const a=Math.floor(x/step)*step,b=Math.floor(z/step)*step;
    if(initialized&&a===origin.x&&b===origin.y)return;
    const di=initialized?(a-origin.x)/step:side,dj=initialized?(b-origin.y)/step:side;
    origin.set(a,b);
    let changed=!initialized;
    const overlap=initialized&&Math.abs(di)<side&&Math.abs(dj)<side;
    if(overlap)prior.set(data);
    for(let j=0;j<side;j++){
      const sj=j+dj,rowOk=overlap&&sj>=0&&sj<side;
      for(let i=0;i<side;i++){
        const si=i+di,k=j*side+i;
        const value=rowOk&&si>=0&&si<side?prior[sj*side+si]:
          Math.round(255*grassWeight(basin,a+(i+.5-side/2)*step,b+(j+.5-side/2)*step));
        if(data[k]!==value){data[k]=value;changed=true}
      }
    }
    initialized=true;
    if(changed)texture.needsUpdate=true;
  }
  return {texture,origin,update};
}

// The bed map holds height and density at the four corners of a cell. The
// shader drops blades below the mud line, above the bank or on bare ground,
// so skip a cell where no blade can pass.
export function growsGrass(bed,k){
  let low=255,high=0,cover=0;
  for(const i of [k,k+2,k+256,k+258]){
    low=Math.min(low,bed[i]);high=Math.max(high,bed[i]);
    cover=Math.max(cover,bed[i+1]);
  }
  return cover>=15&&high>=66&&low<=171;
}

// A test for patches of grass a camera can't see, behind it or off to the
// side. The reflected eye has the same heading, so both usually agree and
// share one upload. Allow for the eye's height, pitch and roll.
export function grassView(camera,reach=4.2){
  const e=camera.matrixWorld.elements,p=camera.projectionMatrix.elements;
  const flat=Math.hypot(e[8],e[10]);
  // Looking almost straight down there is no useful heading.
  if(flat<.35)return ()=>true;
  const fx=-e[8]/flat,fz=-e[10]/flat;
  const roll=Math.min(1,Math.abs(e[1])/flat),drop=Math.abs(e[13])+3;
  const spread=(1/Math.abs(p[0])+roll/Math.abs(p[5]))/Math.max(.2,Math.sqrt(1-roll*roll));
  const edge=reach*Math.hypot(1,spread);
  return (x,z)=>{
    const dx=x-e[12],dz=z-e[14],ahead=dx*fx+dz*fz;
    return ahead>-reach-drop&&Math.abs(dx*fz-dz*fx)<spread*Math.max(0,ahead+drop)+edge;
  };
}
