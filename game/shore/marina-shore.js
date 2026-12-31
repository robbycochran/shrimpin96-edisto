import {insideOf} from '../shore-outline.js';
import {UNIT} from '../channel.js';

// The bank west of Edisto Marina, traced from NOAA's 2003 aerial like the
// docks in creekside.js. Seven long private docks cross a strip of marsh to
// a row of houses, then a cut and an open marsh lie beside the marina.
// Two more houses in the second row are hidden by the first, so they are left out.
// Docks: float x, z, land x, z, float length, roof.
export const westDocks=[
  [145,67.2,141.1,74.5,13,1],[148.9,69.8,144,77.3,15,1],[152.1,71.8,147.8,79,12,3],
  [154.1,75.7,151,81,14,0],[158.4,76.5,155,82.6,10,1],[160.7,78.6,156.5,84.1,11,1],
  [163.3,81.2,155.8,91.5,11,2]
];
export const westHouses=[
  [140.2,76.8,2],[146.8,80.7,5],[149.5,83.9,7],[153,85.3,1],[156.2,87.2,4],
  [138,88.2,6],[144.5,91.5,0]
];

// Open marsh, from the water back to the lawns and round to the condos.
const marsh=[[138.5,62],[139.5,72],[142.5,76],[147.5,79.4],[151.5,82.2],[155.5,84.8],[157.6,88],
  [157.6,92],[155,97],[152,102],[158,107],[167,111],[178.2,112],[178.2,97],[184,97],[180,84],[162,72],[147,62]];

// The cut west of the marina and the narrow ditch behind its boardwalk, in the
// format of creekGullies. The chart has no water there, so they are painted.
// A first figure of -1 marks the cut, which is about 10 m across.
export const marinaGullies=[
  [-1,164.6,86.8,163.2,89,161.4,91.4,158.6,95,156.2,99.5,154.6,102.6],
  [1,172.6,91,172.8,94.5,172.6,99,173,104,172.7,110.5],
  [1,172.7,97.5,169.4,99.4,167.2,102.6,164.8,104.2]
];

// Metres to the edge of that marsh, positive inside. NaN away from it.
export function marinaMarsh(x,z){
  const u=x/UNIT,v=z/UNIT;
  if(u<138||u>185||v<61||v>113)return NaN;
  return insideOf(marsh,u,v);
}
