import {onBar,reefSlope} from './big-bay.js';
import {CELL,RES,SIZE,shoreReader} from './shore-grid.js';
import {clamp,mix} from './math.js';
import {WOODS,BUILT,MEADOW,BARE} from './cover.js';
import {beachAt,beachSlope,mudSlope,UNIT} from './channel.js';
import {oakDistance,oakV} from './shore/live-oak.js';
import {paleFlat,woodsEdge} from './shore/oak-shore.js';
import {fenwickDike} from './shore/fenwick-shore.js';
import {nearSlips,marinaUV} from './shore/marina.js';
import {pointUV,slipAtPoint,rampLevel,yardAt} from './shore/point.js';

// Seed grass, shell beds and small changes of slope in a common world space.
// The streams move, but the edge keeps its shape as tiles come and go.
function hash(x,z){
  let v=Math.imul(x,1597334677)^Math.imul(z,3812015801);
  v=Math.imul(v^(v>>>16),2246822519);
  return ((v^(v>>>13))>>>0)/4294967296;
}
export function noise(x,z){
  const i=Math.floor(x),j=Math.floor(z),a=x-i,b=z-j;
  const u=a*a*(3-2*a),v=b*b*(3-2*b);
  return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v);
}

export function onSlipway(x,z,margin=0){
  return oakDistance(x,z)<margin;

}

const noFeature=()=>false,farAway=()=>Infinity,noEdge=()=>NaN,noZone=()=>0,noPoint=()=>null;
const edistoTerrain={
  onBar,onSlipway,beachAt,oakDistance,oakV,nearSlips,marinaUV,
  pointUV,yardAt,slipAtPoint,rampLevel,woodsEdge,paleFlat,fenwickDike,
  fenwickZone:(x,z)=>x< -4860&&x> -6010&&z< -3550&&z> -4520,
  wildShore:(x,unit)=>x<0||x>1000*unit
};
const neutralTerrain={
  onBar:noFeature,onSlipway:noFeature,beachAt:noFeature,oakDistance:farAway,oakV:noZone,
  nearSlips:noFeature,marinaUV:noPoint,pointUV:noPoint,yardAt:noFeature,slipAtPoint:noFeature,
  rampLevel:noZone,woodsEdge:noEdge,paleFlat:noZone,fenwickDike:noZone,
  fenwickZone:noFeature,wildShore:noFeature
};
const terrainCache=new WeakMap();
function terrainFor(basin){
  const custom=basin?.terrain;
  if(!custom)return edistoTerrain;
  let resolved=terrainCache.get(custom);
  if(!resolved){
    const derivedBeach=!custom.beachAt&&custom.coastWeight
      ?{beachAt:(x,z)=>custom.coastWeight(x,z)>.45}:{};
    resolved={...neutralTerrain,...derivedBeach,...custom};
    terrainCache.set(custom,resolved);
  }
  return resolved;
}

// One intertidal field for both visible oyster clusters and the rod.
// A negative value means no possible shells, zero is eligible bare mud.
export function shellDensity(basin,u,v,d,rib){
  const t=terrainFor(basin);
  const bar=rib??t.onBar(u,v);
  const lot=t.pointUV(u,v);
  if((d< -1.24&&!bar)||d>4.15||t.onSlipway(u,v,1)||t.beachAt(u,v)||
     t.nearSlips(u,v)||(lot&&t.yardAt(lot))||basin.habitat(u,v)===BARE)return -1;
  const patch=noise(u*.071,v*.062),tangle=noise(u*.36,v*.39);
  const band=Math.abs(d-.39-1.8*(tangle-.42));
  const abundance=.84*patch+.61*tangle+.59*noise(u*.024,v*.033)-.26*band;
  return bar?clamp((.38+.79*patch+.65*tangle-.113*Math.max(0,d))*.73):clamp((abundance-.52)*1.91);
}

// Sample continuous tree cover and bare substrate from the four closest
// land classes. Interpolating the raw class IDs would plant trees on sand.
function weight(a,b,c,d,u,v,type){
  return mix(mix(+(a===type),+(b===type),u),mix(+(c===type),+(d===type),u),v);
}

// No marsh geometry or reed seeds exist seaward of the widest beach.
// Test every source cell that can enter the tile's bilinear samples. Even
// one dry corner or a single-cell island keeps the detailed path. At this
// range bankLine() is the identity. Stay conservative at the chart edge.
const beachReach=34;
export const openBed=-1.62;
const submerged=Object.freeze({y:openBed,land:0,sand:0,reeds:0});
export function beyondBanks(field,x,z,span,grid){
  if(!field)return false;
  const shoreAt=shoreReader(field);
  const res=grid?.res??RES,cell=grid?.cell??CELL,size=grid?.size??SIZE;
  const left=Math.floor((x+size/2)/cell-.5),right=Math.floor((x+span+size/2)/cell-.5)+1;
  const top=Math.floor((z+size/2)/cell-.5),bottom=Math.floor((z+span+size/2)/cell-.5)+1;
  if(left<0||top<0||right>=res||bottom>=res)return false;
  for(let j=top;j<=bottom;j++){
    const end=j*res+right;
    for(let i=j*res+left;i<=end;i++)if(!(shoreAt(i)>beachReach))return false;
  }
  return true;
}

// Planting a tile asks for over a thousand points. Pass `out` to have each
// answer written over the last one, so phones have less to clean up.
export function bankAt(basin,x,z,d=-basin.distance(x,z),out={}){
  const t=terrainFor(basin);
  const res=basin.res??RES,cell=basin.cell??CELL,size=basin.size??SIZE,unit=basin.unit??UNIT;
  const wild=t.wildShore(x,unit);
  const strand=d> -beachReach&&(!wild||d<57)&&t.beachAt(x,z);
  if(d< -9&&!strand)return submerged;
  const {cover}=basin;
  const tx=clamp((x+size/2)/cell-.5,0,res-1.001),tz=clamp((z+size/2)/cell-.5,0,res-1.001);
  const i=tx|0,j=tz|0,k=j*res+i,u=tx-i,v=tz-j;
  const a=cover(k),b=cover(k+1),c=cover(k+res),f=cover(k+res+1);
  // Inside a contiguous patch every corner contributes the same weight.
  const uniform=a===b&&a===c&&a===f;
  let land=uniform?+(a===WOODS):weight(a,b,c,f,u,v,WOODS);
  let bare=uniform?+(a===BARE):weight(a,b,c,f,u,v,BARE);
  let urban=uniform?+(a===BUILT):weight(a,b,c,f,u,v,BUILT);
  const meadow=uniform?+(a===MEADOW):weight(a,b,c,f,u,v,MEADOW);
  const verge=t.oakDistance(x,z),ramp=verge<2.1;
  const lot=t.pointUV(x,z),yard=!!lot&&t.yardAt(lot),quay=t.nearSlips(x,z),slips=quay||yard;
  const hollow=noise(x*.021+73,z*.031);
  const patch=noise(x*.075,z*.08);
  const detail=noise(x*.219,z*.216);
  if(slips||ramp)land=0;
  const woodland=t.woodsEdge(x,z,d);
  if(!Number.isNaN(woodland)){
    // The land cover puts the woods at the water. The aerial does not.
    if(woodland>0)land=urban=0;
    else if(woodland>-70&&!ramp&&!slips)land=Math.max(land,.88);
  }
  const pale=t.paleFlat(x,z,d);
  // Up to 1 the grass breaks it up. Above that it closes into a beach.
  if(pale)bare=Math.max(bare,Math.min(1,pale)*Math.max(pale-1,clamp((patch*.9+detail*.55-.4)*2.4))*.86);
  const drift=hollow*5+patch*6+detail*3;
  // Narrow, eroding beach at the tree line and wider aprons of wash
  // beside the spits. The relief recedes into low marsh behind the berm.
  const edge=wild?11+1.61*drift-8.3*land+8.5*bare:18+drift;
  // Dune sand behind the breakers, shell bars on upland points, pluff
  // mud under cordgrass and low hummocks with small flooded depressions.
  const fenwick=t.fenwickZone(x,z);
  const point=land*clamp((9+patch*4-d)*.14)*clamp((hollow-.35)*3.8)*(fenwick?.87:.34);
  const sand=yard?clamp((d-1.2)*.138)*(.36+.29*patch):strand?clamp((edge+4-d)*.154):Math.max(point,bare);
  const elevation=clamp((d-2-hollow*3)*.08);
  const growth=clamp(land+.14*meadow+.43*urban);
  const plateau=.26+hollow*.186+patch*.135+detail*.054;
  const clay=clamp(d*(.057+patch*.127+detail*.063),0,plateau);
  let y=d<0?Math.max(openBed,d*mudSlope):clay+growth*elevation*(1.13+hollow*.86+patch*.27);
  if(fenwick&&d>0)y+=t.fenwickDike(x,z);
  if(strand){
    // The same gentle foreshore slope sets the run of a falling tide,
    // the depth sounder and the point where incoming waves start to curl.
    const crest=clamp(1-Math.abs(d-edge-8)/14);
    const dune=Math.min(d*beachSlope,1.12)+crest*(.42+.72*patch)*(wild?.54:1)+
      clamp((d-13)*.077)*(.13*hollow+.11*detail+.47*growth);
    y=wild?mix(dune,y,clamp((d-35)/21)):dune;
  }
  if(t.onBar(x,z)){
    // The crest is mostly shell and mud. It submerges at high water.
    const top=.035+.107*detail+.049*patch;
    return answer(out,Math.max(openBed,Math.min(d*reefSlope,top)),0,.07,0,patch,hollow,undefined,undefined,true,undefined,true);
  }
  if(d>0&&yard)y=Math.min(.82,.13*d)+patch*.065;
  if(lot&&t.slipAtPoint(lot))y=Math.min(y,t.rampLevel(lot[1])-.074);
  if(d>0&&verge<13){
    // Grade along the slip, then roll the tree line up to the lot.
    // The bank moves with the tide. Pavement stays at a fixed level.
    const climb=-t.oakV(x,z);
    const grade=clamp(.002+climb*.144,-.38,2.57);
    const outer=clamp((verge-.5)/11);
    const fill=grade+.32*clamp(verge/3)*detail;
    y=mix(fill,y,outer*outer*(3-2*outer));
    if(ramp)y=Math.min(grade,y);
  }
  const wrack=clamp((.25-detail*.074-patch*.14-hollow*.26)*8);
  let reeds=(1-sand)*(1-.91*growth)*(1-.82*urban);
  reeds*=1-wrack*clamp(1-(d-2)*.19);
  const slip=quay?t.marinaUV(x,z):null;
  if(slip){
    const [su,sv]=slip;
    // In the aerial the strip behind the western fingers is a marsh,
    // divided by a little tidal gut, all the way to the tree line.
    const marsh=clamp((105+11*patch-su+sv*.088)/16);
    const seam=Math.abs(su-36-sv*.13+patch*7);
    const gut=marsh*clamp(1-seam/6);
    y=Math.min(y,.39+.18*hollow+.08*detail)-.57*gut;
    reeds=(.13+.84*marsh)*(.78+.26*detail)*(1-.93*gut);
  }
  if(yard)reeds*=.37;
  if(strand)reeds*=wild?clamp((d-28)/18):0;
  if(yard&&d>3)reeds=0;
  if(verge<7)reeds=clamp((verge-.21)*.82)*(.39+.48*detail)*clamp((4-t.oakV(x,z))*.21);
  return answer(out,y,land,sand,reeds,patch,hollow,strand,ramp,slips,urban);
}
function answer(out,y,land,sand,reeds,patch,hollow,strand,ramp,slips,urban,reef){
  out.y=y;out.land=land;out.sand=sand;out.reeds=reeds;out.patch=patch;out.hollow=hollow;
  out.strand=strand;out.ramp=ramp;out.slips=slips;out.urban=urban;out.reef=reef;
  return out;
}
