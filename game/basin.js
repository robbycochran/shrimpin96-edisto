import {siteClearance} from './sites.js';
import {rocksClearance} from './strand.js';
import {waterfront} from './shore/lots.js';
import {oakClearance} from './shore/live-oak.js';
import {UNIT,bankLine,launch} from './channel.js';
import * as chart from './soundings.js';
import {makeCover} from './cover.js';
import {slipClearance} from './shore/marina.js';
import {pointClearance} from './shore/point.js';
import {placeName} from './locality.js';
import {SIZE,RES,CELL,edistoShore,chartField as sweep} from './shore-grid.js';
import {createCoast,reconcileDepth,unpackDepth,dockClearance} from './coast.js';
export {SIZE,RES,CELL,reaches} from './shore-grid.js';
export {clamp,mix,damp,angle,randomSeed} from './math.js';
export {createCoast,reconcileDepth,unpackDepth,dockClearance};
export {launch,placeName};

// Edisto Island map preset. The map-agnostic coast contract and runtime factory
// live in `game/coast.js`; this module binds Edisto's chart, docks, landmarks,
// and obstacle clearances into `edistoCoast` / `makeBasin`.

export const locationOf=(x,z)=>({lon:-80.3535+.143*x/(2048*UNIT),lat:32.50-.12*z/(2048*UNIT)});

// Release builds ship the already reconciled depth bands. The source
// server and chart tools can still build them directly from NOAA and ESA.
export function chartDepth(cover,source=chart.depthRows??chart.ranges,res=RES){
  if(!source)throw Error('The chart belongs to another release');
  if(typeof source==='string')return unpackDepth(source,res);
  return reconcileDepth(source,cover??makeCover(res),res);
}

export function chartField(cover){
  return sweep(chartDepth(cover));
}

/** @type {import('./coast.js').Dock[]} */
const dockSites=[
 [346,330,-148,true,1],[308,285,-220,false,0]
];
/** @type {import('./coast.js').Dock[]} */
export const docks=dockSites.map(([a,b,z,...rest])=>[a*UNIT,b*UNIT,z*UNIT,...rest]);

/** @type {import('./coast.js').CoastSpec} */
export const edistoCoast={
  res:RES,
  unit:UNIT,
  cell:CELL,
  size:SIZE,
  cover:makeCover,
  depth:chartDepth,
  shore:edistoShore,
  bankLine,
  waterfront,
  residential:(x,z)=>{
    const u=x/UNIT,v=z/UNIT;
    return u>110&&u<444&&v<173&&v>Math.min(117,55+(u-140)*.56,112-.72*(u-393));
  },
  docks,
  obstacles:[oakClearance,siteClearance,rocksClearance,slipClearance,pointClearance],
  launch,
  locationOf,
  placeName
};

export function makeBasin(prepared){
  return createCoast(edistoCoast,prepared);
}
