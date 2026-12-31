// Distance fields in an animal's rest pose, in metres. Extract a surface
// once when its habitat comes into range. No ray marching on small actors.
import * as T from 'three';
import {clamp} from './math.js';

import {extract} from './isofield.js';
export {egg,limb} from './isofield.js';

let worker,ticket=0,fallback=typeof Worker==='undefined';
const jobs=new Map();

function localBuild(){
  worker?.terminate();worker=null;fallback=true;
  for(const [id,{parts,step,fill}] of jobs){
    jobs.delete(id);fill(extract(parts,step));
  }
}
function queue(parts,step,fill){
  if(fallback){fill(extract(parts,step));return}
  const id=++ticket;
  jobs.set(id,{parts,step,fill});
  try{
    if(!worker){
      worker=new Worker(new URL('./sculpt-worker.js',import.meta.url),{type:'module'});
      worker.onerror=event=>{event.preventDefault();localBuild()};
      worker.onmessage=({data})=>{
        const item=jobs.get(data.id);
        if(item){jobs.delete(data.id);item.fill(data.geometry)}
      };
    }
    worker.postMessage({id,parts,step});
  }catch{localBuild()}
}

export function sculpt(parts,step,paint){
  // Instances share the same immutable geometry. Preserve indices when
  // the surrounding eye, feather or hoof details are batched separately.
  const geo=new T.BufferGeometry();
  geo.userData.sculpt=true;
  geo.setAttribute('position',new T.BufferAttribute(new Float32Array(0),3));
  geo.setDrawRange(0,0);
  queue(parts,step,({position,normal,uv,index})=>{
    geo.setAttribute('position',new T.BufferAttribute(position,3));
    geo.setAttribute('normal',new T.BufferAttribute(normal,3));
    geo.setAttribute('uv',new T.BufferAttribute(uv,2));
    if(paint){
      const colors=new Float32Array(position.length),color=new T.Color();
      for(let i=0;i<position.length;i+=3){
        paint(color,position[i],position[i+1],position[i+2]);
        color.toArray(colors,i);
      }
      geo.setAttribute('color',new T.BufferAttribute(colors,3));
    }
    geo.setIndex(new T.BufferAttribute(index,1));
    geo.boundingBox=geo.boundingSphere=null;
    geo.setDrawRange(0,index.length);
    geo.dispatchEvent({type:'sculpted'});
  });
  return geo;
}

// Repeatable height relief, with the same fine detail controlling brightness.
// Height is filtered in the mip chain to avoid a flickering outline at range.
export function relief(size,frequency,shade){
  const data=new Uint8Array(size*size*4);
  for(let j=0,n=0;j<size;j++)for(let i=0;i<size;i++){
    const v=clamp(Math.floor(255*shade(i/size,j/size)),0,255);
    data[n++]=v;data[n++]=v;data[n++]=v;data[n++]=255;
  }
  const map=new T.DataTexture(data,size,size);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.repeat.set(frequency,frequency);map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

// The amount of light that can travel through a thin edge is independent
// of its pigment. Bake both into the rest pose so they follow moving parts.
export function pigment(part,paint){
  const geo=part.geometry,{position,uv}=geo.attributes;
  const colors=new Float32Array(position.count*3),thin=new Float32Array(position.count);
  const color=new T.Color();
  for(let i=0;i<position.count;i++){
    thin[i]=clamp(paint(color,uv.getX(i),uv.getY(i),position.getX(i),position.getY(i),position.getZ(i)));
    color.toArray(colors,i*3);
  }
  geo.setAttribute('color',new T.BufferAttribute(colors,3));
  geo.setAttribute('thin',new T.BufferAttribute(thin,1));
  return part;
}
