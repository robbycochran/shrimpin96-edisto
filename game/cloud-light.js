import {DataTexture,LinearFilter,RGFormat,Vector3,Vector4} from 'three';
import {ease} from './marsh-weather.js';

// A fixed lattice in the moving cloud field. Put both complete forecasts
// at the same coordinates so one filtered texture read can blend them.
const size=32,cell=32;
const split=n=>2+Math.floor(n*(size-4)/6);
// Minimum time to change the sun angle at the fastest clock setting.
export const response=.42;
export const span=size*cell;

export function cloudField(period,trace){
  const pixels=new Uint8Array(size*size*2),rows=new Float32Array(size*size);
  const map=new DataTexture(pixels,size,size,RGFormat);
  map.magFilter=map.minFilter=LinearFilter;
  const uv=new Vector4(),upper=new Vector3(),lower=new Vector3();
  const previous=new Uint8Array(size*size);
  let left,top,cx,cz,face,cutoff,clear,last,progress=1;
  function begin(at,direction){
    cx=Math.round(at.x*period/cell);
    cz=Math.round(at.y*period/cell);
    cutoff=at.z;clear=at.w;
    // At grazing angles the disk covers more than a cell at cloud
    // height. Alternate its upper and lower halves. Each output gets
    // equal weight from both, without a second ray per sample.
    const {x,y,z}=direction,angle=.00235*(1-ease(.055,.16,y));
    upper.set(x,y+angle,z).normalize();
    lower.set(x,y-angle,z).normalize();
    face=0;
  }
  // Draw a checkerboard of rays over the six sky faces. Keep its parity
  // fixed in weather space so a one-cell move cannot change the filter.
  // Only the inner cells and their one-cell filter border need a ray.
  function strip(){
    const start=split(face),end=split(++face);
    for(let j=start;j<end;j++){
      const z=(cz+j+.5-size/2)*cell/period;
      const ray=(cz+j)&1?upper:lower;
      for(let i=2+((cx+cz+j)&1);i<size-2;i+=2){
        const x=(cx+i+.5-size/2)*cell/period;
        rows[j*size+i]=1-trace(x,z,ray,cutoff,clear);
      }
    }
  }
  // Both stencils have half a cell squared of variance on each axis.
  // Soften direct transmittance, leaving the reflected sky sharp.
  function filtered(i,j,k){
    if((cx+cz+i+j)&1)return (rows[k-size]+rows[k-1]+rows[k+1]+rows[k+size])*.25;
    return rows[k]*.5+(rows[k-size-1]+rows[k-size+1]+rows[k+size-1]+rows[k+size+1])*.125;
  }
  function publish(reset){
    // Copy the overlapping rows of the outgoing map, shifted by whole
    // texels. The wind moves by at most 48 m per normal forecast. Leave
    // two clear cells on each side so no clamped shade leaks past it.
    if(!reset){
      // At fast clock rates another forecast can arrive mid-blend.
      // Continue from the light actually shown, including the last fade.
      for(let k=0;k<previous.length;k++){
        previous[k]=Math.round(pixels[2*k]*(1-progress)+pixels[2*k+1]*progress);
      }
      const dx=cx-left,dz=cz-top;
      for(let j=1;j<size-1;j++)for(let i=1;i<size-1;i++){
        const x=i+dx,z=j+dz;
        pixels[2*(i+j*size)]=x<0||z<0||x>=size||z>=size?0:previous[x+z*size];
      }
    }
    for(let j=3;j<size-3;j++)for(let i=3;i<size-3;i++){
      const k=j*size+i;
      const edge=ease(2,6,Math.min(i,j,size-1-i,size-1-j));
      pixels[2*k+1]=Math.round(255*edge*filtered(i,j,k));
    }
    left=cx;top=cz;
    progress=reset?1:0;last=undefined;
    map.needsUpdate=true;
  }
  function blend(t,seconds){
    // Wind always moves at full speed. When the clock races, carry the
    // change in sun angle through the next six faces instead of squeezing
    // it into as few as four frames at the end of this forecast.
    const dt=last===undefined?0:Math.max(0,seconds-last);
    progress=Math.min(t,progress+dt/response);
    last=seconds;
  }
  function follow(x,z,cover){
    const strength=1-.78*cover;
    uv.set(.5+(x-left*cell)/span,.5+(z-top*cell)/span,(1-progress)*strength,progress*strength);
  }
  // Match hardware bilinear filtering including the half-texel offset.
  function shade(x,z){
    const u=(x/span+uv.x)*size-.5,v=(z/span+uv.y)*size-.5;
    const i=Math.floor(u),j=Math.floor(v);
    if(i<0||j<0||i>=size-1||j>=size-1)return 0;
    const a=u-i,b=v-j,k=(i+j*size)*2;
    const at=p=>pixels[p]*uv.z+pixels[p+1]*uv.w;
    const row=p=>at(p)*(1-a)+at(p+2)*a;
    return (row(k)*(1-b)+row(k+size*2)*b)/255;
  }
  return {map,uv,begin,strip,publish,follow,shade,blend};
}
