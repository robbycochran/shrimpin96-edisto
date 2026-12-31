import {land as coast,water} from './plot-ink.js';
import {RES,CELL,shoreReader} from './shore-grid.js';
import {clamp,mix} from './math.js';

// At 45 degrees the square plotter needs the full diagonal of the dial.
// Keep that much chart on every side of the boat between tile updates.
export const dialReach=220*Math.SQRT2;
const N=128;
export function chartBase({field,cover,res=RES,cell=CELL},cellBottom){
  const half=N*cell/2,shoreAt=shoreReader(field);
  const tile=document.createElement('canvas');
  tile.width=tile.height=N;
  const ctx=tile.getContext('2d'),img=ctx.createImageData(N,N),rgba=img.data;
  let cx=Infinity,cz=Infinity,tide=Infinity;
  function rebuild(x,z,level){
    tide=level;
    // Align tile origins to integer grid cells even for odd resolutions,
    // then derive the world-space tile centre from those exact indices.
    const shift=(res-N)/2;
    const left=Math.round(x/cell+shift),top=Math.round(z/cell+shift);
    cx=(left-shift)*cell;cz=(top-shift)*cell;
    for(let row=0,k=0;row<N;row++){
      const off=clamp(top+row,0,res-1)*res;
      for(let j=0;j<N;j++,k+=4){
        const i=off+clamp(left+j,0,res-1),d=shoreAt(i);
        if(d>0){
          // Match the large map using the same packed bed under the
          // boat. Interpolate a small palette for the 128-cell dial.
          const metres=Math.max(0,level+cellBottom(i));
          const u=metres<6?metres/3:Math.min(4,2+(metres-6)/5);
          const band=Math.min(3,u|0),a=water[band],b=water[band+1];
          const shoal=clamp((53-d)/54);
          rgba[k]=mix(a[0],b[0],u-band)+12*shoal;
          rgba[k+1]=mix(a[1],b[1],u-band)+32*shoal;
          rgba[k+2]=mix(a[2],b[2],u-band)+28*shoal;
        }else{
          const rgb=coast[cover(i)];
          const grain=((Math.imul(i^(i>>6),1597334677)>>>27)-15)*.13;
          const edge=Math.max(0,1+d*.12);
          rgba[k]=rgb[0]+grain+29*edge;
          rgba[k+1]=rgb[1]+grain+18*edge;
          rgba[k+2]=rgb[2]+grain+9*edge;
        }
        rgba[k+3]=255;
      }
    }
    ctx.putImageData(img,0,0);
  }
  return (dial,x,z,scale,level)=>{
    const margin=half-dialReach/scale;
    if(Math.abs(x-cx)>margin||Math.abs(z-cz)>margin||Math.abs(level-tide)>.1)rebuild(x,z,level);
    dial.drawImage(tile,-scale*(half+x-cx),-scale*(half+z-cz),scale*2*half,scale*2*half);
  };
}
