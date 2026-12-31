import {insideOf} from '../shore-outline.js';
import {UNIT} from '../channel.js';

// Private docks on both sides of the fish house at Bennett's Point, traced from
// the 2011 federal farm aerial. Same format as creekside.js: float x, z,
// land x, z, float length, roof. Two floats stand up to 9 m farther out than
// in the aerial, because the charted bank does.
export const pointDocks=[
  [-1438,-999.8,-1440.7,-1003.7,28,0],[-1449.1,-992.7,-1451.3,-994.4,8,0],
  [-1427.7,-1004.8,-1427.7,-1008.5,22,0],[-1422.8,-1005.1,-1422.8,-1008.3,12,0],
  [-1463.4,-968.2,-1467.3,-970.1,18,1],[-1467.1,-963.6,-1469.6,-964.6,10,2],
  [-1469.1,-956.9,-1472,-957.6,10,0]
];
// Their numbers start here, clear of the rows on Big Bay Creek.
export const firstPointDock=70;

// Lawn around the lodge north of the ramp. A thin line of trees stays on the
// bank in front of it.
const lawn=[[-1459,-1011],[-1462.5,-998],[-1457,-996.8],[-1452,-997.4],[-1446.5,-1000.8],
  [-1442,-1003.4],[-1437.5,-1005.6],[-1440,-1010],[-1449,-1013]];
export function pointLawn(x,z){
  const u=x/UNIT,v=z/UNIT;
  return u>-1463&&u<-1437&&v>-1014&&v<-996?insideOf(lawn,u,v):NaN;
}
