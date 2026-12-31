// Radial displacement in display space. Encode the offset from neutral
// grey into an SVG lookup texture once, never sample the live canvas in JS.
export function lensMap(data,width,height){
  for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++,i+=4){
    const u=(x+.5)*2/width-1,v=(y+.5)*2/height-1;
    const radius=u*u+.5625*v*v;
    const bend=radius-.72;
    // A few lines of horizontal tearing under the timestamp.
    const tracking=v>.893&&v<.916?.13*Math.sin(y*4):0;
    data[i]=128+140*u*bend+255*tracking;
    data[i+1]=128+105*v*bend;
    data[i+3]=255;
  }
}

function pattern(width,height,fill){
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(width,height);
  fill(pixels.data,width,height);
  ctx.putImageData(pixels,0,0);
  return canvas.toDataURL();
}

function grain(data){
  for(let i=0;i<data.length;i+=4){
    data[i]=data[i+1]=data[i+2]=Math.random()*255;
    data[i+3]=255;
  }
}

export function eyepiece(glass){
  const map=document.getElementById('ocularMap');
  const distortion=document.getElementById('ocularBend');
  const zoom=document.getElementById('zoomMark');
  let last;
  return {
    fit(){
      if(!map.hasAttribute('href')){
        map.setAttribute('href',pattern(256,192,lensMap));
        glass.style.setProperty('--grain','url('+pattern(160,128,grain)+')');
      }
      const width=glass.clientWidth;
      distortion.setAttribute('scale',width*.084);
      return width;
    },
    meter(power){
      const step=Math.round(42*Math.log(Math.max(1,power))/Math.log(58));
      if(last===step)return;
      last=step;
      zoom.setAttribute('x',12+step);
    }
  };
}
