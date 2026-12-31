// Wind wavelets for Fidelity's water. Footage of the Edisto and Port Royal
// Sound shows crisp crests a hand to a stride apart, from the hull to the far
// bank. The shared wave texture is smooth noise, so up close it reads as
// blotches, and far off it averages away and leaves a mirror.
import * as T from 'three/webgpu';
import {cameraPosition,dot,length,max,min,mix,smoothstep,sqrt,texture,vec2} from 'three/tsl';
import {randomSeed} from '../math.js';
import {fall} from './shore.js';
import {rotate} from './ripples.js';

export const tile=6.4; // metres
const size=256,count=72,span=.75;

// Slopes in red and green, and their squared length in blue. The mip chain
// averages all three, so blue less the averaged slope squared is exactly the
// roughness a distant pixel can no longer draw.
export function waveletPixels(n=size){
  const rand=randomSeed(1996),h=new Float32Array(n*n),pixels=new Uint8Array(n*n*4);
  const cx=new Float32Array(n),sx=new Float32Array(n);
  for(let i=0;i<count;i++){
    // Even steps in octaves, 1.6 m down to 13 cm. Crests run mostly along x.
    const k=4*2**(3.6*(i+rand())/count),angle=(rand()+rand()+rand()-1.5)*.95;
    const kx=Math.round(k*Math.sin(angle)),ky=Math.max(1,Math.round(k*Math.cos(angle)));
    const phase=rand()*2*Math.PI,amp=1/Math.hypot(kx,ky);
    for(let x=0;x<n;x++){
      const a=2*Math.PI*kx*x/n+phase;
      cx[x]=amp*Math.cos(a);sx[x]=amp*Math.sin(a);
    }
    for(let y=0,at=0;y<n;y++){
      const b=2*Math.PI*ky*y/n,c=Math.cos(b),s=Math.sin(b);
      for(let x=0;x<n;x++)h[at++]+=cx[x]*c-sx[x]*s;
    }
  }
  let sum=0;
  for(const v of h)sum+=v*v;
  // Pinch the crests and flatten the troughs, as short wind waves are.
  const pinch=.5/Math.sqrt(sum/h.length);
  for(let i=0;i<h.length;i++)h[i]=Math.exp(h[i]*pinch);
  const slopes=new Float32Array(n*n*2);
  sum=0;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const at=(y*n+x)*2;
    const dx=h[y*n+(x+1)%n]-h[y*n+(x+n-1)%n],dy=h[(y+1)%n*n+x]-h[(y+n-1)%n*n+x];
    slopes[at]=dx;slopes[at+1]=dy;sum+=dx*dx+dy*dy;
  }
  // Three and a third standard deviations fit in a byte.
  const scale=.3/Math.sqrt(sum/(n*n));
  for(let i=0;i<n*n;i++){
    const a=Math.max(-1,Math.min(1,slopes[i*2]*scale)),b=Math.max(-1,Math.min(1,slopes[i*2+1]*scale));
    pixels[i*4]=Math.round(127.5+127.5*a);
    pixels[i*4+1]=Math.round(127.5+127.5*b);
    pixels[i*4+2]=Math.round(255*Math.min(1,(a*a+b*b)/span));
    pixels[i*4+3]=255;
  }
  return pixels;
}

let map;
function waveletMap(){
  if(map)return map;
  map=new T.DataTexture(waveletPixels(),size,size);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
  map.generateMipmaps=true;map.anisotropy=4;map.needsUpdate=true;
  return map;
}

// Two unequal sizes travel at their own speeds, and never line up again.
export function wavelets({t},p,dist,{gain,gust,chop},deriv){
  const field=texture(waveletMap()),sway=gust.rg.sub(.5).mul(.35);
  const long=field.sample(p.add(sway).div(tile).sub(vec2(.012,.094).mul(t)));
  const short=field.sample(rotate(p).add(sway).div(tile*.41).add(vec2(.031,-.118).mul(t)));
  const force=gain.mul(gust.b.mul(.5).add(.72),mix(.27,.38,chop)).toVar();
  const a=long.rg.mul(2).sub(1),b=short.rg.mul(2).sub(1);
  deriv.addAssign(a.add(vec2(b.x.mul(.857).add(b.y.mul(.515)),b.y.mul(.857).sub(b.x.mul(.515))).mul(.62)).mul(force));
  // From a low eye the near faces hide the far ones. What a pixel can no
  // longer resolve leans toward the camera and reflects higher sky.
  const lost=max(0,long.b.mul(span).sub(dot(a,a))).add(max(0,short.b.mul(span).sub(dot(b,b))).mul(.38)).mul(force.mul(force),.5);
  const eye=cameraPosition.xz.sub(p).div(max(.01,length(cameraPosition.xz.sub(p))));
  const low=cameraPosition.y.div(max(.01,dist));
  deriv.subAssign(eye.mul(min(lost.div(max(.012,low)),sqrt(lost).mul(.8)),smoothstep(5,30,dist).mul(fall(500,1400,dist).mul(.6).add(.4))));
}
