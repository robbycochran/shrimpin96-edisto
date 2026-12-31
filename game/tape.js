// The simulated clock owns the instant. Only the camcorder's display
// is stuck in '96. The weekday, tide and daylight still use the trip date.
import {panelType} from './echo.js';
import {eastern} from './almanac.js';

const months='JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
export function tapeStamp(ms){
  const local=eastern(ms),hour=Number(local.slice(11,13));
  const date=months[Number(local.slice(5,7))-1]+' '+local.slice(8,10).replace(/^0/,' ')+' 1996';
  return (hour%12||12)+local.slice(-3)+(hour<12?' AM':' PM')+'\n'+date;
}

// Three pixels per depth-finder dot. Widen the characters for the
// camcorder raster and keep a single right edge for both rows.
export function lettering(ctx,stamp){
  ctx.clearRect(0,0,268,72);
  ctx.save();
  panelType(ctx,48);
  ctx.scale(1.25,1);
  for(const [row,line] of stamp.split('\n').entries()){
    ctx.fillText(line,210,31+row*36,208);
  }
  ctx.restore();
}

// Limit the analog pass to a small raster, even on a Retina capture.
// Keep the luminance edge sharper than the slower color signal. Carry
// chroma to the right and reset it before scanning the next row.
export function tapeSignal(data,width,height){
  let seed=96;
  for(let y=0;y<height;y++){
    const band=Math.abs(y-height*.949)<Math.max(1,height*.003);
    let r=0,g=0,b=0;
    for(let x=0,i=y*width*4;x<width;x++,i+=4){
      const red=data[i],green=data[i+1],blue=data[i+2];
      const luma=.299*red+.587*green+.114*blue;
      const blend=x ? .38 : 0;
      r=(red-luma)*(1-blend)+r*blend;
      g=(green-luma)*(1-blend)+g*blend;
      b=(blue-luma)*(1-blend)+b*blend;
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const noise=(seed/4294967296-.5)*(band?60:6);
      const yOut=luma*.974+4+noise+(band?10:y%2?-1:1);
      data[i]=yOut+r*.95;data[i+1]=yOut+g*.95;data[i+2]=yOut+b*.95;
    }
  }
}

// Run once after a shutter press. Never read pixels for a live preview.
export function tapePrint(image,stamp){
  const {width:w,height:h}=image;
  const frame=document.createElement('canvas');
  const scale=Math.min(1,840/Math.max(w,h),520/Math.min(w,h));
  const width=frame.width=Math.max(1,Math.round(w*scale*.84));
  const height=frame.height=Math.max(1,Math.round(h*scale));
  const ctx=frame.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0,width,height);
  const pixels=ctx.getImageData(0,0,width,height);
  tapeSignal(pixels.data,width,height);
  ctx.putImageData(pixels,0,0);
  const output=image.getContext('2d');
  output.drawImage(frame,0,0,w,h);
  frame.width=268;frame.height=72;
  lettering(ctx,stamp);
  const size=Math.round(w*.26);
  const tall=Math.round(size*72/268);
  // Keep the character generator crisp even at a fractional raster scale.
  output.imageSmoothingEnabled=false;
  output.drawImage(frame,Math.round(w*.955)-size,Math.round(h*.94)-tall,size,tall);
}
