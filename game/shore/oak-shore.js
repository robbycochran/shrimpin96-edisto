import {UNIT} from '../channel.js';
import {marinaMarsh} from './marina-shore.js';
import {pointLawn} from './point-shore.js';
import {landingOpen,landingPaved} from './dawhoo-shore.js';
import {fenwickOpen,fenwickPale} from './fenwick-shore.js';

// The east bank of Big Bay Creek from B5 up past Live Oak. An open strip of
// marsh and pale shell lies between the water and the woods, narrowest at the
// ramp. Its width in metres was measured on the 2003 NOAA aerial at each
// design-grid row. The game's bank sits farther east there, so keep the
// width and not the position.
const strip=[[-66,81],[-60,55],[-55,36],[-50,26],[-45,20],[-40,16],[-30,18],[-25,20],[-20,29],
  [-15,39],[-10,47],[-5,50],[0,62],[5,85],[9.5,117]];
const shell=[[-66,50],[-60,22],[-55,16],[-50,8],[-40,8],[-30,10],[-22,20],[-16,26],[-9,18],[-3,12],
  [4,20],[10,26],[20,45],[28,58],[38,55],[45,49],[50,23],[60,26],[65,49],[76,49],[85,56],[92,65],[96,26]];
// Rows where bare shell runs right down to the water.
const rakes=[[-22,9],[27,41],[57,75]];
function width(line,v){
  let i=1;
  while(i<line.length-1&&line[i][0]<v)i++;
  const [a,p]=line[i-1],[b,q]=line[i];
  return p+(q-p)*(v-a)/(b-a);
}
// A loop, not some(). This runs at every point of every tile, and each call
// to some() leaves a function behind to clean up.
function raked(v){
  for(let i=0;i<rakes.length;i++)if(v>rakes[i][0]&&v<rakes[i][1])return true;
  return false;
}
const clamp=n=>Math.max(0,Math.min(1,n));

// Metres to the tree line for a point d metres inland, negative inside the
// woods. NaN away from this shore, the marsh beside the marina, the island at
// Fenwick Cut and the lodge at Bennett's Point.
export function woodsEdge(x,z,d){
  const v=z/UNIT;
  if(v<=strip[0][0]||v>=strip.at(-1)[0]||x<415*UNIT||x>456*UNIT)return x>=0?z< -2000*UNIT?landingOpen(x,z):marinaMarsh(x,z):x< -1000*UNIT?pointLawn(x,z):fenwickOpen(x,z,d);
  return width(strip,v)-d;
}

// How much pale shell and sand shows through the marsh behind the bank.
export function paleFlat(x,z,d){
  if(x<0)return d<.4?0:fenwickPale(x,z,d);
  if(z< -2000*UNIT)return landingPaved(x,z);
  const v=z/UNIT;
  if(v<=shell[0][0]||v>=shell.at(-1)[0]||x<400*UNIT||x>450*UNIT||d<.4)return 0;
  const rake=raked(v);
  return clamp((d-(rake?.4:5))*(rake?.8:.2))*clamp((width(shell,v)-d)*.17);
}

// Storm-felled oaks lying from the tree line toward the water:
// u, v, height, lean, bearing.
export const felled=[[437.4,-31,8.5,1.5,3.4],[432.6,-51,8,1.49,3.8],[438.6,-20.5,9,1.52,2.7],
  [439.1,-25,7.4,1.53,3.9],[426.1,-61,7,1.5,3.6],[438.2,-36.5,6.1,.3,2.9]];

// The long boardwalk out to a dock north of the ramp.
export const oakDocks=[[417,-70.5,427,-84.5,9,1]];
