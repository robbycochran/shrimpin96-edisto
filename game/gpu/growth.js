// One small tile of what grows and runs on anything left standing in a tidal
// creek. Red is shell height, green hanging weed, blue a soft patchy film and
// alpha fine grit. Every weathered surface reads it at several scales.
import * as T from 'three';
import {randomSeed} from '../math.js';

export const SIDE=256;
// What each channel blurs to from far away.
export const average=[.125,.128,.583,.5];
let tile;
export function growth(){
  if(tile)return tile;
  const roll=randomSeed(4127),shell=new Float32Array(SIDE*SIDE),weed=new Float32Array(SIDE*SIDE);
  const put=(map,x,y,v)=>{const i=(y&255)*SIDE+(x&255);map[i]=Math.max(map[i],v)};
  const grids=[3,7,17,39].map(n=>({n,v:Float32Array.from({length:n*n},roll)}));
  const film=(x,y)=>grids.reduce((sum,{n,v},o)=>{
    const u=x/SIDE*n,w=y/SIDE*n,i=Math.floor(u),j=Math.floor(w),s=t=>t*t*(3-2*t),a=s(u-i),b=s(w-j);
    const at=(a0,b0)=>v[(b0%n)*n+a0%n];
    return sum+[.4,.3,.18,.12][o]*((at(i,j)*(1-a)+at(i+1,j)*a)*(1-b)+(at(i,j+1)*(1-a)+at(i+1,j+1)*a)*b);
  },0);
  // Barnacles settle against each other. Each is a steep cone with a pit.
  for(let k=0;k<1500;k++){
    const x=roll()*SIDE,y=roll()*SIDE,r=1.6+roll()**2*3.6;
    if(film(x,y)<.44+roll()*.14)continue;
    const tall=.45+.55*roll();
    for(let j=-6;j<=6;j++)for(let i=-6;i<=6;i++){
      const d=Math.hypot(i,j)/r;
      if(d<1)put(shell,Math.round(x+i),Math.round(y+j),tall*(d<.34?.42:Math.min(1,(1-d)*1.9)));
    }
  }
  for(let k=0;k<150;k++){
    let x=roll()*SIDE;
    const y=roll()*SIDE,long=24+roll()**2*120,w=.6+roll()*1.6,thick=.35+.65*roll();
    for(let j=0;j<long;j++){
      x+=(roll()-.5)*.5;
      const thin=Math.min(1,j/6)*(1-(j/long)**2);
      for(let i=-4;i<=4;i++)put(weed,Math.round(x+i),Math.round(y-j),thick*thin*Math.exp(-((i/w)**2)));
    }
  }
  const data=new Uint8Array(SIDE*SIDE*4);
  for(let i=0;i<SIDE*SIDE;i++){
    const v=film(i%SIDE,Math.floor(i/SIDE));
    data.set([shell[i]*255,weed[i]*255,Math.min(255,Math.max(0,(v-.2)/.6*255)),roll()*255],i*4);
  }
  tile=new T.DataTexture(data,SIDE,SIDE);
  Object.assign(tile,{wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,magFilter:T.LinearFilter,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true,anisotropy:4,needsUpdate:true});
  return tile;
}

