import {field,smooth,along,across} from './squall.js';

// Draw a small cached radar sweep under routes and chart symbols. The
// sampling cost is independent of zoom and of the device pixel ratio.
const sweeps=new Map();
function image(slice){
  if(sweeps.has(slice))return sweeps.get(slice);
  const canvas=document.createElement('canvas'),w=240,h=132;
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(w,h),data=pixels.data;
  for(let y=0,p=0;y<h;y++)for(let x=0;x<w;x++,p+=4){
    const u=2.6*((x+.5)/w-.5),v=2.6*(.5-(y+.5)/h);
    const r=field(u,v);
    const wet=(1-smooth(.43,1.07,r))*slice/8;
    if(wet<.097)continue;
    const echo=wet*(.82+.126*Math.cos(8*v-3*u)+.064*Math.sin(u*18+8*v)+.034*Math.sin(x+y*2));
    const color=echo>.83?0xf35138:echo>.65?0xff922d:echo>.48?0xffd13d:echo>.29?0x35e675:0x93e7ae;
    data[p]=color>>16;data[p+1]=color>>8&255;data[p+2]=color&255;
    data[p+3]=(90+85*echo)*smooth(.096,.22,wet);
  }
  ctx.putImageData(pixels,0,0);sweeps.set(slice,canvas);return canvas;
}
export function radar(ctx,cell,x,y,scale,mini=false){
  if(!cell||cell.power<.08)return;
  const w=cell.width*scale*2.6,h=cell.depth*scale*2.6;
  ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(across,along));
  ctx.globalAlpha*=(mini?.39:.81)*smooth(.08,.28,cell.power);
  ctx.drawImage(image(Math.max(2,Math.round(8*cell.power))),-w/2,-h/2,w,h);
  ctx.restore();
}
