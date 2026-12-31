import {insideOf} from '../shore-outline.js';
import {UNIT,worldLine} from '../channel.js';

// The public landing beside the Dawhoo Bridge, traced from NOAA's 2003 aerial
// and checked against the 2011 federal farm aerial. Two ramp lanes share one
// floating dock. The lot stands on what is left of the old causeway, and a
// power line crosses the river on two platforms.
export const landingFloat=worldLine([[176.2,-2322.2],[178.2,-2319.1]]);
export const powerPlatforms=worldLine([[159.9,-2339],[164.6,-2314.1]]);
// Loose piles that keep boats off each platform, in metres from its middle.
export const guardPiles=powerPlatforms.flatMap(([x,z])=>[[-6,1.2],[-4,4.6],[4.4,-3]].map(([a,b])=>[x+a,z+b]));
// Left and right edges of the pavement from the ramp back to the road.
export const lot=[[[178,-2316.8],[180.2,-2317.8]],[[176.3,-2315],[181.5,-2316]],[[175.8,-2312],[181.7,-2311]],
  [[175.4,-2308.7],[181.3,-2308.7]],[[174.7,-2300],[179.6,-2300]],[[174.5,-2296],[175.8,-2296]],[[173.6,-2289],[174.9,-2289]]];
const pavement=[...lot.map(r=>r[0]),...lot.map(r=>r[1]).reverse()];
// Mown grass around the pavement.
const cleared=[[176,-2318],[181,-2319],[184,-2315],[183.6,-2306],[181,-2297],[176.6,-2288],[172,-2288],[173,-2300],[173.6,-2310]];
const near=(u,v)=>u>171&&u<185&&v>-2320&&v<-2287;
// Metres to the edge of the clearing. NaN away from it.
export function landingOpen(x,z){
  const u=x/UNIT,v=z/UNIT;
  return near(u,v)?insideOf(cleared,u,v):NaN;
}
// No grass grows up through the pavement.
export function landingPaved(x,z){
  const u=x/UNIT,v=z/UNIT;
  return near(u,v)&&insideOf(pavement,u,v)>0?2:0;
}
