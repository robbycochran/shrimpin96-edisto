// Light from the lamps ashore on whatever stands near them: boards, pilings,
// walls, moored boats and your own when it is tied alongside. The lamps are
// gathered into a box of cells, so a pixel reads once however many reach it.
import * as T from 'three/webgpu';
import {Fn,If,diffuseColor,dot,materialEmissive,max,normalWorld,positionWorld,select,texture3D,uniform,vec3} from 'three/tsl';
import {PEAK,TALL,WIDE,boxesOfLight,findLamps,floorAt,lampField} from '../shore/dock-lamps.js';
import {lighting} from '../sky.js';
import {deckLight} from './finishes.js';

const cells=new T.Data3DTexture(new Uint8Array(WIDE*WIDE*TALL*8),WIDE,TALL,WIDE*2);
cells.minFilter=cells.magFilter=T.LinearFilter;
cells.needsUpdate=true;
const corners=boxesOfLight.map(()=>uniform(new T.Vector2()));
const tint=uniform(new T.Vector3());
let found,boat,field,last=0,looked=0,glowing=0;
export function dockLamps(model,coast,sets){boat=model.position;found=findLamps(coast,sets);field=null}
export const douse=()=>{found=field=null;glowing=0};
// Runs before each picture. By day it does nothing and the light is off.
export function lampsLit(now=performance.now()){
  if(!found||!(lighting.night.value>0))return 0;
  field??=lampField(found);
  const gap=now-last;
  if(gap>6){
    last=now;
    if(now-looked>1000){looked=now;field.check()}
    if(field.step(boat,field.ready?.7:3)){
      cells.image.data=field.data;cells.needsUpdate=true;
      field.levels.forEach(({x,z},k)=>{if(!Number.isNaN(x))corners[k].value.set(x,z)});
      tint.value.fromArray(field.tint);
    }
    if(field.ready)glowing=Math.min(1,glowing+Math.min(gap,50)/600);
  }
  return field.lit?glowing*lighting.night.value:0;
}
const level=uniform(0).onRenderUpdate(()=>lampsLit());

const glow=Fn(()=>{
  const sum=vec3(0).toVar();
  If(level.greaterThan(0),()=>{
    const n=normalWorld,p=positionWorld;
    // Read a little off the surface, clear of the dark behind it.
    const within=(k,off)=>{
      const {size,tall}=boxesOfLight[k],q=p.add(n.mul(off));
      return vec3(q.x.sub(corners[k].x).div(size),q.y.sub(floorAt).div(tall).clamp(.5,TALL-.5),q.z.sub(corners[k].y).div(size));
    };
    const inside=at=>at.x.greaterThan(1).and(at.x.lessThan(WIDE-1),at.z.greaterThan(1),at.z.lessThan(WIDE-1));
    const fine=within(0,.25).toVar(),far=within(1,.6).toVar(),close=inside(fine).toVar();
    If(close.or(inside(far)),()=>{
      const at=select(close,fine,far.add(vec3(0,0,WIDE)));
      const cell=texture3D(cells,at.div(vec3(WIDE,TALL,WIDE*2))).level(0);
      // A little wrap stands in for the bounce off the boards.
      const facing=max(0,dot(cell.yzw.mul(2).sub(1),n).mul(.82).add(.18));
      sum.assign(tint.mul(cell.x.mul(cell.x).mul(facing,level,PEAK)));
    });
  });
  return sum;
})();

const shining=materialEmissive.add(diffuseColor.rgb.mul(glow));
let inside;
const over=new WeakMap();
// A cockpit keeps the shade its liner already casts on the sky.
export function lampLit(m,cockpit=false){
  const own=m.emissiveNode;
  if(own&&!over.has(own))over.set(own,vec3(own).add(diffuseColor.rgb.mul(glow)));
  m.emissiveNode=own?over.get(own):cockpit?inside??=materialEmissive.add(diffuseColor.rgb.mul(glow,deckLight())):shining;
}
