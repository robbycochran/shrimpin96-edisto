import {insideOf} from '../shore-outline.js';
import {UNIT} from '../channel.js';

// The tip of the island at Fenwick Cut, traced from NOAA's 2003 aerial and
// checked against the 2011 federal farm aerial. Inside a low dike is an open
// field where dredged mud was pumped. A bare salt flat lies behind it, and a
// strip of marsh and shell faces the cut. Sand runs along the south shore,
// widest near the tip. The land cover has solid woods on all of it.
const field=[[-854.5,-656],[-846,-650.5],[-838,-645],[-837,-636],[-842,-630],[-851.5,-628.5],
  [-857,-621],[-862,-627],[-866,-636],[-866,-643],[-861,-649]];
const flat=[[-877,-656],[-875,-663],[-866,-668],[-853,-659],[-856,-654],[-861,-648],[-866,-646],[-871,-650]];
const strip=[[-852,-629],[-841,-632],[-838,-626],[-843,-613],[-850,-604],[-856,-606],[-855,-613],[-857,-620]];

// Along the south shore: u, v of the game's bank and the width of the sand
// in metres. By 2011 most of this sand had washed away.
const beach=[[-926,-631,6],[-908,-623.7,8],[-898,-619.5,9],[-889,-613.1,14],[-880,-609.1,20],[-868,-605.5,21],[-857,-604,12]];

// Trunks on that sand: u, v, height, lean, bearing.
export const fenwickTrunks=[[-921,-629.65,8.5,1.5,1.3],[-905.5,-623.7,7.6,1.52,1.9],[-896,-619.6,8,1.5,1.2],[-881,-609.5,6.8,1.52,1.7]];

function southSand(u,v){
  if(u<=beach[0][0]||u>=beach.at(-1)[0]||v<-640||v>-598)return 0;
  let i=1;
  while(beach[i][0]<u)i++;
  const [a,p,m]=beach[i-1],[b,q,n]=beach[i],t=(u-a)/(b-a);
  // Ignore the marsh side of the island, which has its own bank.
  return v>p+(q-p)*t-5?m+(n-m)*t:0;
}

const near=(u,v)=>u>-880&&u<-836&&v>-670&&v<-602;

// Metres to the edge of the open ground. NaN away from it.
export function fenwickOpen(x,z,d){
  const u=x/UNIT,v=z/UNIT,sand=southSand(u,v);
  if(sand>d)return sand-d;
  if(!near(u,v))return NaN;
  let open=NaN;
  for(const outline of [field,flat,strip]){
    const depth=insideOf(outline,u,v);
    if(depth>=0&&!(open>depth))open=depth;
  }
  return open;
}

// Bare salt and shell, brightest away from the edges. The beach goes to 2,
// so no grass grows through it.
export function fenwickPale(x,z,d){
  const u=x/UNIT,v=z/UNIT,sand=southSand(u,v);
  if(sand>d)return Math.min(2,(sand-d)*.5);
  if(!near(u,v))return 0;
  const salt=insideOf(flat,u,v),shell=insideOf(strip,u,v),mud=insideOf(field,u,v);
  return Math.max(0,Math.min(1,salt*.12)||0,Math.min(.8,(shell-4)*.1)||0,Math.min(.45,(mud-12)*.03)||0);
}

// Height of the dike in metres. It is one long bank just inside the field.
export function fenwickDike(x,z){
  const u=x/UNIT,v=z/UNIT;
  if(!near(u,v))return 0;
  const d=insideOf(field,u,v);
  return d<14?1.7*Math.max(0,1-Math.abs(d-7)/7):0;
}
