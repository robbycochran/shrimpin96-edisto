import {drawInto} from './passes.js';
import * as T from 'three';
import {rollerField} from './rollers.js';

const {maxCount}=rollerField;

export function rollerMap(field,mobile,port){
  const {Target}=port;
  const size=mobile?288:384;
  const rt=new Target(size,size,{type:T.HalfFloatType,depthBuffer:false});
  const geo=new T.InstancedBufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-3.7,0,1,-3.7,0,1,2.3,0,-1,2.3,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  const pose=new T.InstancedBufferAttribute(new Float32Array(maxCount*4),4);
  const sizeAmp=new T.InstancedBufferAttribute(new Float32Array(maxCount*2),2);
  geo.setAttribute('pose',pose);geo.setAttribute('sizeAmp',sizeAmp);
  const {mat,cam}=port.roller();
  const mesh=new T.Mesh(geo,mat),pass=new T.Scene();
  mesh.frustumCulled=false;pass.add(mesh);pass.userData.kept=true;
  let clear=false,cold=true;
  return {texture:rt.texture,invalidate(){clear=false},draw(renderer,b){
    const n=field.visible.length;
    if(!n&&clear)return;
    // Compile in the initial clear. Zero direction collapses the quad
    // to a point. Keep the slope divisor valid and wave height zero.
    const prime=cold&&!n;
    if(prime){pose.setXYZW(0,0,0,0,0);sizeAmp.setXY(0,1,0)}
    mesh.visible=prime||n>0;
    geo.instanceCount=prime?1:n;
    for(let j=0;j<n;j++){
      const p=field.visible[j];
      pose.setXYZW(j,p.x-b.x,p.z-b.z,p.s,p.c);
      sizeAmp.setXY(j,p.side*p.width,p.height);
    }
    if(n){
      pose.clearUpdateRanges();pose.addUpdateRange(0,n*4);
      sizeAmp.clearUpdateRanges();sizeAmp.addUpdateRange(0,n*2);
      pose.needsUpdate=sizeAmp.needsUpdate=true;
    }
    clear=false;
    drawInto(renderer,rt,pass,cam,true);
    cold=false;clear=!n;
  }};
}
