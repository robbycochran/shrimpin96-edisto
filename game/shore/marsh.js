import * as T from 'three';
import {randomSeed,clamp} from '../math.js';
import {paint} from '../shapes.js';

// Repeat a 128 m patch of wind- and drainage-shaped variation. A single
// lookup drives both the close 3D grass and its distant silhouettes.
export function makeMarsh() {
  const n=512;
  const field=new Float32Array(n*n*4);
  // Precomputed column indices and Hermite weights reused across every layer.
  const ix=new Int32Array(n),ik=new Int32Array(n),iu=new Float64Array(n);
  // Same Numerical Recipes LCG as math.js randomSeed(710937), kept in a register.
  let s=710937>>>0;
  function layer(nx,ny,channel,weight) {
    if(nx===n&&ny===n){
      // At 1:1 resolution the bilinear offsets are zero, so each grid sample
      // lands directly on its pixel without allocating a temporary 512² grid.
      for(let idx=channel,end=n*n*4;idx<end;idx+=4){
        s=(Math.imul(1664525,s)+1013904223)>>>0;
        field[idx]+=weight*Math.fround(s*(1/4294967296)-.5);
      }
      return;
    }
    const grid=new Float32Array(nx*ny);
    for(let i=0;i<grid.length;i++){
      s=(Math.imul(1664525,s)+1013904223)>>>0;
      grid[i]=s*(1/4294967296)-.5;
    }
    for(let i=0;i<n;i++){
      const tx=i*nx/n,x=tx|0,b=tx-x;
      ix[i]=x;
      ik[i]=x+1===nx?0:x+1;
      iu[i]=b*b*(3-2*b);
    }
    for(let j=0;j<n;j++){
      const ty=j*ny/n, y=ty|0, a=ty-y, v=a*a*(3-2*a);
      const p=y*nx,q=(y+1===ny?0:y+1)*nx;
      for(let i=0,dst=j*n*4+channel;i<n;i++,dst+=4){
        const x=ix[i],k=ik[i],u=iu[i];
        const g0=grid[p+x],g1=grid[q+x];
        const top=g0+(grid[p+k]-g0)*u;
        const bot=g1+(grid[q+k]-g1)*u;
        field[dst]+=weight*(top+(bot-top)*v);
      }
    }
  }
  // Growth, green versus dry patches, dappled illumination and fine debris.
  for(const [x,y,w] of [[6,9,.78],[17,23,.57],[42,34,.31],[126,82,.22],[512,512,.115]])layer(x,y,0,w);
  for(const [x,y,w] of [[5,6,.9],[16,9,.53],[36,43,.28],[128,160,.21]])layer(x,y,1,w);
  for(const [x,y,w] of [[8,5,.54],[29,19,.56],[72,92,.3],[271,307,.19]])layer(x,y,2,w);
  layer(n,n,3,1);
  // Preserve the original truncation and skip the intermediate list of floats.
  const data=new Uint8Array(field.length);
  for(let i=0;i<data.length;i++){
    const v=field[i]+.5;
    data[i]=255*(v<0?0:v>1?1:v);
  }
  const texture=new T.DataTexture(data,n,n);
  texture.minFilter=texture.magFilter=T.LinearFilter;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.needsUpdate=true;
  return texture;
}

export function reedsAtlas(){
  const rand=randomSeed(6493);
  return paint(1536,1152,c=>{
    for(let n=0;n<8;n++){
      c.save();c.translate(n%4*384,Math.floor(n/4)*384);
      c.beginPath();c.rect(2,1,380,383);c.clip();
      const bend=(n%3-1)*34;
      const stride=18+rand()*47;
      const phase=rand()*7;
      for(let i=0;i<1330;i++){
        const x=rand()*346+19,y=384;
        const envelope=Math.min(1,(x-9)/58,(374-x)/58);
        const wave=.789+.072*Math.sin(x/stride+phase)+.068*Math.sin(x/17.6+phase);
        const h=(129+rand()*237)*wave*envelope;
        const dx=(rand()-.47)*79+bend*wave+19*Math.sin(x/36);
        const value=rand(),dark=clamp(46+value*55,0,255)|0;
        const top=clamp(159+value*87,0,255)|0;
        const gradient=c.createLinearGradient(x,y,x,y-h);
        gradient.addColorStop(0,'rgb(31,28,26)');
        gradient.addColorStop(.41,'rgb('+dark+','+dark+','+dark+')');
        gradient.addColorStop(1,'rgb('+top+','+top+','+top+')');
        c.fillStyle=gradient;c.beginPath();c.moveTo(x-1.9,y);
        const u=x+dx*.15, v=y-h*.73;
        c.quadraticCurveTo(u-1.7,v,x+dx,y-h);
        c.quadraticCurveTo(u+1.9,v,x+1.8,y);c.fill();
        if(i%19===0 && h>181) {
          c.strokeStyle='#d3cabb';c.lineWidth=.94;
          c.beginPath();c.moveTo(x+dx,y-h);
          const tip=x+dx*1.17;
          c.quadraticCurveTo(x+dx*1.12,y-h-31,tip+8,y-h-35);c.stroke();
          for(let k=0;k<4;k++){
            c.beginPath();c.ellipse(tip+k*2,y-h-27-k*2,1.4,3.1,-.36,0,6.29);c.fill();
          }
        }
      }
      c.restore();
    }
    // Sea oats on the seaward slope. Let the thinner wind-blown stems
    // rise through the matted sand grass and carry separate seed heads.
    for(let n=0;n<4;n++){
      c.save();c.translate(n*384,768);
      c.beginPath();c.rect(1,1,382,383);c.clip();
      const lean=rand()*66-22;
      for(let k=0;k<14;k++){
        const root=62+rand()*246,base=384+16*rand();
        const height=(.32+.66*rand())*(1-.5*Math.abs(root-192)/128);
        const value=44+rand()*74;
        for(let i=0;i<51;i++){
          const y=base-13*rand(),x=root+38*rand()-19;
          const h=height*(61+143*rand());
          const bend=(rand()-.5)*164+lean;
          const a=value+rand()*102;
          c.strokeStyle='rgb('+a+','+a+','+a+')';c.lineWidth=1+rand()*2.7;
          c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+bend*.09,y-h,x+bend,y-h*(.42+rand()*.59));c.stroke();
        }
        for(let i=0;i<6;i++){
          const x=root+rand()*21-11,h=height*(150+176*rand());
          const b=lean*1.45+rand()*64-32;
          c.lineWidth=1.2;c.strokeStyle='#cbc4ab';c.beginPath();c.moveTo(x,base);
          c.quadraticCurveTo(x+b*.16,base-h*.71,x+b,base-h);c.stroke();
          for(let j=0;j<10;j++){
            c.fillStyle=j%2?'#bcb39b':'#f9edc8';c.beginPath();
            c.ellipse(x+b+j*b*.014+(j%2)*4,base-h-j*3.6,1.73,4.66,.43-j%2,0,Math.PI*2);c.fill();
          }
        }
      }
      c.restore();
    }
  });
}
