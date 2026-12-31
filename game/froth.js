import * as T from 'three';
import {randomSeed,clamp,mix} from './math.js';

// A repeating nine-metre patch of broken cordgrass. Red is coverage,
// green is the sun-bleached part of that coverage. Filtering both together
// keeps the little straw tips from flashing white as they recede.
export const wrackSpan=9;
export function wrackTexture(){
  const n=512,pixels=new Uint8Array(n*n*2),rand=randomSeed(9357);
  function stalk(x,y,angle,half,width,light=1){
    const c=Math.cos(angle),s=Math.sin(angle),bend=(rand()-.5)*half*.29;
    const shade=light*(.08+.92*rand()**1.4);
    const r=Math.ceil(half+width+Math.abs(bend)+1);
    for(let j=Math.floor(y)-r;j<=y+r;j++)for(let i=Math.floor(x)-r;i<=x+r;i++){
      const along=((i-x)*c+(j-y)*s)/half;
      if(Math.abs(along)>1)continue;
      const across=(j-y)*c-(i-x)*s+bend*along*along;
      const edge=width*(1-.52*along*along)-Math.abs(across);
      // A dark wet rim helps separate the stalk from a bright reflection.
      const a=clamp(.5+edge),wet=Math.max(a,.38*clamp(1.38+edge));
      const k=2*((j+n)%n*n+(i+n)%n);
      if(wet*255<=pixels[k])continue;
      pixels[k]=255*wet;
      pixels[k+1]=255*a*shade*(.85+.15*along);
    }
  }
  for(let i=0;i<86;i++){
    const x=rand()*n,y=rand()*n,angle=rand()*Math.PI;
    const count=1+Math.floor(14*rand()**3);
    for(let j=0;j<count;j++){
      const half=1.2+rand()**2*10;
      stalk(x+(rand()-.5)*34,y+(rand()-.5)*24,angle+(rand()-.5)*1.7,half,.38+rand()*.52);
    }
  }
  for(let i=0;i<420;i++)stalk(rand()*n,rand()*n,rand()*Math.PI,.6+rand()*1.6,.31+rand()*.62);
  // Reserve the centre for one tangle. Lay sunlit stems across the knot
  // first, then fill the gaps with shorter, waterlogged pieces.
  for(let i=0;i<150;i++){
    const along=(rand()-rand())*31,across=(rand()-rand())*18+along*along*.009;
    const top=i<38;
    stalk(n/2+along,n/2+across,along*.035+(rand()-.5)*(top?2.1:1.2),
      top?9+rand()*12:3+rand()*10,.46+.55*rand(),top?1:.34);
  }
  const tex=new T.DataTexture(pixels,n,n,T.RGFormat);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
  tex.generateMipmaps=true;tex.anisotropy=2;tex.needsUpdate=true;
  return tex;
}

// Two periodic cellular fields. F2-F1 makes the films where neighboring
// bubbles meet. F1 supplies the broken centers and small beads of spray.
let froth;
export function frothTexture(){
  // Every caller draws the same bubbles, so they share one copy.
  if(froth)return froth;
  const n=384,pixels=new Uint8Array(n*n*4),rand=randomSeed(6041);
  for(const [size,channel] of [[23,0],[68,2]]){
    const nuclei=Float32Array.from({length:size*size*2},()=>.08+.84*rand());
    // Wrap the one-cell border once so all nine neighbours are contiguous
    // within their rows, even at a seam in the repeating texture.
    const stride=(size+2)*2,sites=new Float64Array(stride*(size+2));
    for(let y=-1;y<=size;y++)for(let x=-1;x<=size;x++){
      const src=((y+size)%size*size+(x+size)%size)*2,at=(y+1)*stride+(x+1)*2;
      sites[at]=x+nuclei[src];sites[at+1]=y+nuclei[src+1];
    }
    for(let y=0;y<n;y++){
      const v=size*y/n,j=Math.floor(v);
      for(let x=0;x<n;x++){
        const u=size*x/n,i=Math.floor(u);
        let first=8,second=8;
        for(let b=j;b<j+3;b++){
          const row=b*stride+2*i;
          for(let at=row;at<row+6;at+=2){
            const du=sites[at]-u,dv=sites[at+1]-v,d=du*du+dv*dv;
            if(d<first){second=first;first=d}else if(d<second)second=d;
          }
        }
        const at=(x+y*n)*4+channel;
        pixels[at]=255*clamp(1-(Math.sqrt(second)-Math.sqrt(first))*5.4);
        pixels[at+1]=255*clamp(1-first*2.76);
      }
    }
  }
  const tex=new T.DataTexture(pixels,n,n);
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.generateMipmaps=true;
  tex.anisotropy=2;tex.needsUpdate=true;
  return froth=tex;
}

export function waveTexture() {
  const n=512, rand=randomSeed(414);
  const h=new Float32Array(n*n), pixels=new Uint8Array(n*n*4);
  // Each octave spans an integral number of pixels per cell. Interpolate
  // a grid row once, then reuse it on both sides of the next strip. Keep
  // the intermediate values at JS precision until the original float sum.
  let top=new Float64Array(n),bottom=new Float64Array(n);
  for(const [k,w] of [[8,.48],[16,.35],[32,.27],[64,.172],[128,.089],[256,.041]]){
    const grid=new Float32Array(k*k),span=n/k;
    for(let i=0;i<grid.length;i++)grid[i]=rand()-.5;
    const ease=Float64Array.from({length:span},(_,i)=>{
      const f=i/span;
      return f*f*(3-2*f);
    });
    function row(out,start){
      for(let x=0;x<k;x++){
        const a=grid[start+x],b=grid[start+(x+1)%k];
        for(let i=0;i<span;i++)out[x*span+i]=mix(a,b,ease[i]);
      }
    }
    row(top,0);
    let at=0;
    for(let y=0;y<k;y++){
      row(bottom,(y+1)%k*k);
      for(let j=0;j<span;j++){
        const v=ease[j];
        for(let i=0;i<n;i++)h[at++]+=w*mix(top[i],bottom[i],v);
      }
      [top,bottom]=[bottom,top];
    }
  }
  for(let i=0;i<n*n;i++){
    const a=i%n,b=i-a;
    pixels[i*4]=255*clamp(.5+(h[b+(a+1)%n]-h[b+(a+n-1)%n])*2.82);
    pixels[i*4+1]=255*clamp(.5+(h[(i+n)%(n*n)]-h[(i+n*n-n)%(n*n)])*2.82);
    pixels[i*4+2]=255*clamp(.5+h[i]*1.48);
    pixels[i*4+3]=rand()*255;
  }
  const tex=new T.DataTexture(pixels,n,n);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.generateMipmaps=true;
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
  tex.anisotropy=4;tex.needsUpdate=true;
  return tex;
}
