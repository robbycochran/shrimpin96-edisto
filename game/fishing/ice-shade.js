import * as T from 'three';
import {bed} from './ice.js';

// A small map of the ice seen from above, redrawn as things move. Red is
// the height of whatever is on top, green is where shrimp lie. The shaders
// in gpu/ice.js use it to darken gaps and contacts and to look through a
// cube at what is behind it, which would otherwise take traced rays.
export const span={w:96,h:50,low:bed.top-.22,high:bed.top+1.18};
export function bedShade(){
  const {w,h,low,high}=span,data=new Uint8Array(w*h*4);
  const map=new T.DataTexture(data,w,h,T.RGBAFormat);
  map.magFilter=map.minFilter=T.LinearFilter;map.name='Ice heights';map.needsUpdate=true;
  const cw=2*bed.x/w,ch=2*bed.z/h,level=y=>255*(y-low)/(high-low);
  // Round things fall away toward their rims. Cubes stay flatter on top.
  function stamp(x,y,z,r,shrimp){
    const i0=Math.max(0,Math.ceil((x-r+bed.x)/cw-.5)),i1=Math.min(w-1,Math.floor((x+r+bed.x)/cw-.5));
    const j0=Math.max(0,Math.ceil((z-r+bed.z)/ch-.5)),j1=Math.min(h-1,Math.floor((z+r+bed.z)/ch-.5));
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const d=(((i+.5)*cw-bed.x-x)**2+((j+.5)*ch-bed.z-z)**2)/(r*r);
      if(d>=1)continue;
      const k=4*(j*w+i),top=level(y+r*(shrimp?Math.sqrt(1-d):.92*(1-d*d*d)));
      if(top>data[k])data[k]=Math.min(255,top);
      if(shrimp)data[k+1]=Math.max(data[k+1],Math.min(255,420*(1-d)));
    }
  }
  const floor=Math.round(level(bed.top-.03));
  return {map,stamp,
    clear(){for(let k=0;k<data.length;k+=4){data[k]=floor;data[k+1]=0}},
    // Three beads and the flesh between them.
    shrimp([a,b,c],r){
      for(const p of [a,b,c])stamp(p.x,p.y,p.z,r,true);
      for(const p of [a,c])stamp((p.x+b.x)/2,(p.y+b.y)/2,(p.z+b.z)/2,r,true);
    },
    // The top of the pile at one spot, read between cells.
    height(x,z){
      const u=Math.max(0,Math.min(w-1.001,(x+bed.x)/cw-.5)),v=Math.max(0,Math.min(h-1.001,(z+bed.z)/ch-.5));
      const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,k=4*(j*w+i),n=4*w;
      const t=(data[k]*(1-a)+data[k+4]*a)*(1-b)+(data[k+n]*(1-a)+data[k+n+4]*a)*b;
      return low+t/255*(high-low);
    },
    finish(){map.needsUpdate=true}
  };
}
