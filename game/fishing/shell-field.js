// Shared chart for the carapace followed by the six abdominal plates.
// Both the full catch and the reduced net mesh use these texel boundaries.
import * as T from 'three';
import {clamp,mix,randomSeed} from '../math.js';

export const bounds=[0,154,205,256,310,365,421,512];
const tau=Math.PI*2;
const smooth=t=>{const x=clamp(t);return x*x*(3-2*x)};
const bell=x=>Math.exp(-x*x);

// Skin and tangent-space relief are built once. The faint oblique muscle
// fans and amber organ bed are painted through the shell for stable sorting
// in a pile. No transparent overdraw or extra capture of the entire scene.
export function whiteShell(){
  const random=randomSeed(11),w=bounds.at(-1),h=256;
  const pixels=new Uint8Array(w*h*4),normals=new Uint8Array(pixels.length);
  const height=new Float32Array(w*h);
  const lattice=new Float32Array(65536);
  for(let i=0;i<lattice.length;i++)lattice[i]=random();
  const hash=(x,y)=>lattice[(x&255)+256*(y&255)];
  function noise(x,y){
    const a=Math.floor(x),b=Math.floor(y),u=smooth(x-a),v=smooth(y-b);
    return mix(mix(hash(a,b),hash(a+1,b),u),mix(hash(a,b+1),hash(a+1,b+1),u),v)-.5;
  }
  // Matched to a cooler of fresh white shrimp. Grey glass, never blue.
  const back=[82,90,92],side=[121,126,121],belly=[170,158,128];
  const muscleTint=[164,161,143],organ=[136,108,72],gill=[196,178,138],shine=[34,41,44];
  // Reuse each dorsoventral gradient across all seven plates.
  for(let y=0;y<h;y++){
    const a=Math.min(y+.5,h-.5-y)/(h/2),row=y*w;
    const s1=smooth(a*2.29),s2=smooth((a-.45)*1.92);
    const b0=mix(mix(back[0],side[0],s1),belly[0],s2);
    const b1=mix(mix(back[1],side[1],s1),belly[1],s2);
    const b2=mix(mix(back[2],side[2],s1),belly[2],s2);
    const crest=.059*bell((a-.08)/.088);
    const a31=1.04*(a-.31)+.56*(a-.39)**2,aFan=bell((a-.56)/.217),aOrg=bell((a-.52)/.189),aFil=bell((a-.72)/.081);
    for(let j=0;j<bounds.length-1;j++){
      const begin=bounds[j],end=bounds[j+1],invSpan=1/(end-begin);
      const tint=j?muscleTint:organ,t0=tint[0],t1=tint[1],t2=tint[2];
      for(let x=begin;x<end;x++){
        const t=(x+.5-begin)*invSpan;
        const k=row+x,i=4*k;
        const fleck=noise(x*.59,y*.71),tide=noise(x*.05,y*.07),grain=noise(x*.19,y*.12);
        const muscle=t-.21-a31+.058*tide;
        const strands=noise(muscle*37+11*j,a*4.8);
        const fan=aFan*bell((muscle-.18)/.426);
        const lip=bell((t-.953)/.031),shade=bell((t-.885)/.059);
        const vein=bell((a-.378-.014*grain)/.017);
        const band=bell((a-.6+.097*Math.sin(3*t)+.013*tide)/.015);
        const light=1+.108*tide+.093*grain+.108*fleck+.21*lip-.185*shade+
          .116*band-.104*vein+crest;
        const amount=j?fan*(.18+.32*strands+.074*Math.sin(52*muscle)):
          bell((t-.61)/.255)*aOrg*(.67+.37*grain);
        const filaments=j?0:aFil*(.49+.14*Math.sin(96*t));
        // Water sits unevenly along the back and breaks up the long highlight.
        const film=1.5*noise(x*.037,y*.06)+.34*noise(x*.11,y*.13);
        const glint=bell((a-.27+.047*t)/.055)*(.62+.72*tide);
        const m0=mix(mix(b0,t0,amount),gill[0],filaments);
        const m1=mix(mix(b1,t1,amount),gill[1],filaments);
        const m2=mix(mix(b2,t2,amount),gill[2],filaments);
        pixels[i]=Math.round(clamp(m0*light+glint*shine[0],0,255));
        pixels[i+1]=Math.round(clamp(m1*light+glint*shine[1],0,255));
        pixels[i+2]=Math.round(clamp(m2*light+glint*shine[2],0,255));
        pixels[i+3]=255;
        height[k]=.56*lip-.29*shade+.15*band+.037*grain+.046*fleck+.027*tide+.025*strands+film;
      }
    }
  }
  const amber=[181,105,50],brown=[82,39,17],dark=[33,45,47];
  function dot(cx,cy,r,color,strength){
    const y0=Math.max(0,Math.floor(cy-r)),y1=Math.min(h,cy+r+1);
    const x0=Math.max(0,Math.floor(cx-r)),x1=Math.min(w,cx+r+1);
    const c0=color[0],c1=color[1],c2=color[2],r2=r*r;
    for(let y=y0;y<y1;y++){
      const rawDy=y-cy,dy2=rawDy*rawDy,row=y*w;
      if(dy2>=r2)continue;
      const dy=rawDy/r;
      for(let x=x0;x<x1;x++){
        const rawDx=x-cx;
        if(rawDx*rawDx+dy2>=r2)continue;
        const d=Math.hypot(rawDx/r,dy);
        const s=strength*smooth((1-d)*2.63);
        const i=(row+x)*4;
        pixels[i]=mix(pixels[i],c0,s);
        pixels[i+1]=mix(pixels[i+1],c1,s);
        pixels[i+2]=mix(pixels[i+2],c2,s);
      }
    }
  }
  for(let i=0;i<4170;i++){
    const x=random()*w,y=random()*h;
    if(Math.abs(y-h*.5)<random()*68)continue;
    const r=.44+random()**3*1.43;
    const color=random()<.68?brown:dark;
    dot(x,y,r*1.88,amber,.22);
    dot(x,y,r,color,.52+random()*.47);
    if(r>1.6)dot(x+1.34*r,y-r,.83,color,.66);
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const k=x+y*w,i=4*k;
    const a=(height[x?k-1:k]-height[x<w-1?k+1:k])*1.6;
    const b=(height[y?k-w:k]-height[y<h-1?k+w:k])*2;
    const l=127/Math.hypot(a,b,1);
    normals[i]=128+l*a;normals[i+1]=128+l*b;normals[i+2]=128+l;normals[i+3]=255;
  }
  const map=texture(pixels,w,h,true);
  wear(map);
  return {map,normalMap:texture(normals,w,h,false)};
}

// A photographed white shrimp, flattened onto this chart. It replaces the
// painted pixels in place, so no material or shader changes when it lands.
// An offline trip or an older client keeps the painted shell.
function wear(map){
  if(typeof document==='undefined')return;
  const photo=new Image();
  photo.onload=()=>{
    const {width:w,height:h,data}=map.image,canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    const pen=canvas.getContext('2d',{willReadFrequently:true});
    if(!pen)return;
    pen.drawImage(photo,0,0,w,h);
    data.set(pen.getImageData(0,0,w,h).data);
    map.needsUpdate=true;
  };
  photo.src=new URL('../catch/shell.webp',import.meta.url).href;
}

// What lies under the clear shell, on the same chart at half size. Red is
// the one dark organ in the head, green the faint vein along the back and
// blue how cloudy the muscle is. gpu/flesh.js looks through the shell at it.
export function shellInside(){
  const w=256,h=128,data=new Uint8Array(w*h*4),random=randomSeed(29);
  const grain=new Float32Array(1024);
  for(let i=0;i<1024;i++)grain[i]=random();
  const noise=(x,y)=>{
    const a=Math.floor(x),b=Math.floor(y),u=smooth(x-a),v=smooth(y-b);
    const at=(i,j)=>grain[(i&31)+32*(j&31)];
    return mix(mix(at(a,b),at(a+1,b),u),mix(at(a,b+1),at(a+1,b+1),u),v);
  };
  for(let j=0;j<h;j++){
    const a=Math.min(j+.5,h-.5-j)/(h/2),row=j*w;
    let plate=0;
    for(let i=0;i<w;i++){
      const x=2*i+1;
      while(plate+1<bounds.length&&bounds[plate+1]<=x)plate++;
      const t=(x-bounds[plate])/(bounds[plate+1]-bounds[plate]);
      const soft=noise(x*.06,a*5),fine=noise(x*.21,a*17);
      const organ=bell((x-124)/11)*bell((a-.33)/.13)*(.75+.5*fine)+.25*bell((x-60)/17)*bell((a-.27)/.12);
      const path=.02+.03*(noise(x*.035,3)-.5);
      const vein=bell((a-path)/.042)*clamp((x-118)/30)*clamp((506-x)/40)*(.55+.6*noise(x*.09,9));
      const muscle=(plate?.5:.34)+.34*(soft-.5)+.2*(fine-.5)+.06*Math.sin(tau*(t+.5*a));
      const off=4*(row+i);
      data[off]=255*clamp(organ);data[off+1]=255*clamp(vein);
      data[off+2]=255*clamp(muscle);data[off+3]=255;
    }
  }
  const map=texture(data,w,h,false);
  map.wrapT=T.RepeatWrapping;return map;
}

function texture(data,w,h,srgb){
  const t=new T.DataTexture(data,w,h);
  if(srgb)t.colorSpace=T.SRGBColorSpace;
  t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.generateMipmaps=true;
  t.needsUpdate=true;return t;
}

// A shared chart for the transparent-looking vanes. Leave one strip
// unpainted for the tubes. Fine rays converge at each paddle's base.
export function finRays(){
  const w=128,h=128,rgba=new Uint8Array(w*h*4),random=randomSeed(123);
  for(let i=0;i<w*h;i++){
    const x=(i%w+.5)/w,t=(Math.floor(i/w)+.5)/h;
    const u=(x-.16)/.84;
    const rib=(u-.5)*(16+2*t)+.28*Math.sin(5*t+u*5);
    const stripe=.58+.36*Math.sin(tau*rib)+.15*Math.sin(2*tau*rib);
    const spine=bell((u-.38-.092*t)/.035);
    const pigment=bell((t-.72+.07*Math.sin(4*u))/.076);
    const edge=bell((t-.92)/.023)+bell((u-.94)/.05)+bell((u-.06)/.05);
    const s=x<.15?1:clamp(.80+.14*stripe+.116*spine-.23*pigment+.14*edge+.106*(random()-.5)-(random()<.022?.33:0));
    const v=255*s,off=i*4;
    rgba[off]=v;rgba[off+1]=v;rgba[off+2]=v;rgba[off+3]=255;
  }
  return texture(rgba,w,h,true);
}
