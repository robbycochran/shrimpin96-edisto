import {chartDepth,RES} from '../game/basin.js';
import {beacons} from '../game/soundings.js';
import {packRuns} from './pack.mjs';

// Merge the ENC and land cover offline, so the browser needn't parse a huge
// array literal or compare the two maps.
export function chartAsset(){
  // Each format of the chart has its own export. A mixed release then stops
  // at startup and offers Retry instead of reading one format as another.
  return '// NOAA ENC Direct and ESA WorldCover 2021 v200 (CC BY 4.0). For gameplay only.\n'+
    'export const depthRows='+JSON.stringify(packRuns(chartDepth(),RES,8))+';\n'+
    'export const beacons='+JSON.stringify(beacons)+';\n';
}
