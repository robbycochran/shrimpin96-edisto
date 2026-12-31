import {WATER,WOODS,BUILT} from './cover.js';
import {unpackRuns} from './packed.js';
import {mix,randomSeed} from './math.js';
import {RES,CELL,index,shoreGrid,shoreReader} from './shore-grid.js';

// Map-agnostic coast runtime and contract. Any navigable coastline supplies a
// `CoastSpec` (depth bands, optional land cover, shore options, docks, and
// obstacle clearances) to `createCoast`, while Edisto Island's specific chart
// and landmarks live separately in `game/basin.js`.

// Reconcile run-length depth bands against a land-cover classifier so
// uncharted creek mouths and drying shoals resolve cleanly.
export function reconcileDepth(source,cover,res=RES){
  const depth=new Uint8Array(res*res);
  let k=0;
  for(const run of source){
    const end=k+(run>>3);depth.fill(run%8,k,end);k=end;
  }
  // The ENC stops at many creek mouths and includes drying shoals in
  // its shallowest band. Resolve those cells against Sentinel land cover.
  // Retain charted channels and drop isolated one-pixel classification noise.
  for(let i=res+1;i<depth.length-res-1;i++){
    if(depth[i]>=3)continue;
    const habitat=cover(i);
    if((habitat===WATER)===(depth[i]>=2))continue;
    const wet=Number(cover(i+1)===WATER)+Number(cover(i-1)===WATER)+
      Number(cover(i+res)===WATER)+Number(cover(i-res)===WATER);
    if(habitat===WATER&&wet>=2)depth[i]=2;
    if(habitat!==WATER&&wet<=1)depth[i]=habitat===WOODS||habitat===BUILT?0:1;
  }
  return depth;
}

export function unpackDepth(encoded,res=RES){
  const depth=new Uint8Array(res*res);
  unpackRuns(encoded,res,8,(band,start,end)=>{depth.fill(band,start,end)});
  return depth;
}

/** @typedef {[number,number,number,boolean,number]} Dock */

// Signed distance to a set of walkway + T-head docks in metres.
export function dockClearance(x,z,list){
  let d=Infinity;
  for(const [a,b,t] of list){
    if(Math.abs(z-t)>12)continue;
    const dx=Math.max(0,Math.abs(x-(a+b)*.5)-Math.abs(b-a)*.5);
    d=Math.min(d,Math.hypot(dx,Math.max(0,Math.abs(z-t)-1.15)),
      Math.hypot(Math.max(0,Math.abs(x-b)-2.6),Math.max(0,Math.abs(z-t)-5.1)));
  }
  return d;
}

// Bands run from 0 to 7. Two fit in a byte, as in the land cover.
function packBands(depth){
  const packed=new Uint8Array((depth.length+1)>>1);
  for(let i=0,k=0;i<packed.length;i++)packed[i]=depth[k++]|((depth[k++]??0)<<4);
  return i=>(packed[i>>1]>>((i&1)*4))&7;
}

/**
 * Declarative specification for any navigable coastline built by `createCoast`.
 * @typedef {{
 *   res?: number,
 *   unit?: number,
 *   cell?: number,
 *   size?: number,
 *   margin?: number,
 *   cover?: (res: number) => ((index: number) => number),
 *   depth?: Uint8Array | ((cover: (index: number) => number) => Uint8Array),
 *   shore?: import('./shore-grid.js').ShoreOptions,
 *   bankLine?: ((x: number, z: number, distance: number) => number) | null,
 *   waterfront?: ((distance: (x: number, z: number) => number, rand: () => number) => {clearance: (x: number, z: number) => number, [key: string]: any}) | null,
 *   residential?: ((x: number, z: number) => boolean) | null,
 *   docks?: readonly Dock[],
 *   obstacles?: readonly ((x: number, z: number) => number)[],
 *   launch?: {x: number, z: number, yaw?: number},
 *   locationOf?: (x: number, z: number) => {lon: number, lat: number},
 *   placeName?: (x: number, z: number) => string,
 *   terrain?: Record<string, any>,
 * }} CoastSpec
 */

const emptyShore={clearance:()=>Infinity};
const noResidential=()=>false;
const zeroLocation=()=>({lon:0,lat:0});
const noPlace=()=>'';

/**
 * Construct a map-agnostic coast runtime from a `CoastSpec` (and optional
 * precomputed `{field, depth, seed}` grid).
 * @param {CoastSpec} spec
 * @param {{field: Float32Array|Int16Array, depth: Uint8Array, seed: number}} [prepared]
 */
export function createCoast(spec,prepared){
  const res=spec.res??RES;
  const unit=spec.unit??(spec.cell?spec.cell/2:spec.size?spec.size/(2*res):CELL/2);
  const cell=spec.cell??2*unit;
  const size=spec.size??res*cell;
  const half=size/2,margin=spec.margin??6;
  const cover=spec.cover?spec.cover(res):()=>WATER;
  const grid=prepared??shoreGrid(
    typeof spec.depth==='function'?spec.depth(cover):spec.depth,
    null,
    {res,unit,paths:[],octaves:[],shapers:[],...spec.shore}
  );
  const {field,depth,seed}=grid,shoreAt=shoreReader(field);
  const cellBand=packBands(depth),rand=randomSeed(seed);
  const refineBank=spec.bankLine??null;
  function distance(x,z){
    const u=(x+half)/cell-.5,v=(z+half)/cell-.5;
    if(u<0||v<0||u>=res-1||v>=res-1)return -96;
    const i=Math.floor(u),j=Math.floor(v),n=j*res+i;
    const d=mix(mix(shoreAt(n),shoreAt(n+1),u-i),mix(shoreAt(n+res),shoreAt(n+res+1),u-i),v-j);
    return refineBank?refineBank(x,z,d):d;
  }
  const shore=spec.waterfront?spec.waterfront(distance,rand):emptyShore;
  const residential=spec.residential??noResidential;
  const coastDocks=spec.docks??[];
  const obstacles=spec.obstacles??[];
  function clearance(x,z){
    let d=Math.min(distance(x,z),half-margin-Math.max(Math.abs(x),Math.abs(z)));
    if(coastDocks.length)d=Math.min(d,dockClearance(x,z,coastDocks));
    d=Math.min(d,shore.clearance(x,z));
    for(const obstacle of obstacles)d=Math.min(d,obstacle(x,z));
    return d;
  }
  // Rendering, soundings and habitat queries take metres.
  const cellAt=(x,z)=>index(x/unit,res)+index(z/unit,res)*res;
  const band=(x,z)=>cellBand(cellAt(x,z));
  const habitat=(x,z)=>cover(cellAt(x,z));
  return {
    size,res,cell,unit,
    docks:coastDocks,
    launch:spec.launch??{x:0,z:0},
    locationOf:spec.locationOf??zeroLocation,
    placeName:spec.placeName??noPlace,
    field,cellBand,band,cover,habitat,distance,clearance,shore,residential,
    ...(spec.terrain?{terrain:spec.terrain}:{})
  };
}
