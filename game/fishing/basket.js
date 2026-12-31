import * as T from 'three';
import {finish,mesh,pipe,rod,batch} from '../shapes.js';

// Edisto catch basket. One perforation and the small raised lip around
// it repeat around the wall. The mip chain closes the holes at distance.
function drain(){
  const n=64,rgba=new Uint8Array(n*n*4);
  for(let i=0;i<n*n;i++){
    const x=(i%n+.5)/n-.5,y=(Math.floor(i/n)+.5)/n-.5;
    const d=Math.hypot(x,y)-.343;
    const rim=Math.exp(-Math.abs(d)*28);
    const scuff=4*Math.sin(1.2*i)*Math.sin(3.6*i);
    const light=1+(y*1.5-.26)*rim+.027*Math.cos(2*Math.PI*y);
    rgba.set([Math.min(255,227*light+scuff),58*light+scuff,26*light,
      Math.round(255*Math.min(1,Math.max(0,d*n+.5)))],i*4);
  }
  const t=new T.DataTexture(rgba,n,n);
  t.colorSpace=T.SRGBColorSpace;
  t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(52,13);
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
  t.generateMipmaps=true;t.needsUpdate=true;
  return t;
}

// The rim center is the origin in both scenes. Geometry and the punched
// plastic material can be shared by the whole fleet.
let stock;
export function catchBasket(){
  if(stock)return stock.clone();
  const basket=new T.Group();
  basket.name='Shrimp pail';
  const plastic=finish(0xe13917,.39),grip=finish(0xe9e6d5,.51);
  const wall=finish(0xffffff,.51,0,{map:drain(),alphaTest:.41,side:T.DoubleSide});
  mesh(basket,new T.CylinderGeometry(.98,.785,1.59,48,1,true),wall,0,-.832,0);
  rod(basket,plastic,[0,-1.683,0],[0,-1.611,0],.783,.793,40);
  for(const [y,r]of [[0,.057],[-.113,.028],[-.80,.016],[-1.574,.021]]){
    mesh(basket,new T.TorusGeometry(.986+y*.122,r,7,48),plastic,0,y,0).rotation.x=Math.PI/2;
  }
  for(const s of [-1,1]){
    pipe(basket,grip,[[.947*s,-.13,-.235],[.964*s,.115,-.222],[.969*s,.138,0],
      [.964*s,.115,.222],[.947*s,-.13,.235]],.034,20);
    rod(basket,grip,[.965*s,.132,-.168],[.965*s,.132,.168],.046,.046);
    for(const z of [-.225,.225])rod(basket,plastic,[.949*s,-.196,z],[.949*s,.02,z],.055);
  }
  stock=batch(basket);
  return stock.clone();
}
