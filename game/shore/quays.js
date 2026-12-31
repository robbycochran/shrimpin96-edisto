import {atPoint,pointAngle,jetties,tiedUp,parking} from './point.js';
import {atMarina,quayAngle,walkways,berths,restaurant,shrimpDocks,shrimpSheds,trawlers,wings} from './marina.js';
import {landingPier,atOak,oakAngle} from './live-oak.js';
import {docks} from '../basin.js';

// Place low and tall occluders into the same sun projection as the trees.
// These simplified footprints shade mud, grass, the boats and water even
// beyond the small high-resolution shadow camera that follows the helm.
export function waterfrontShade(shore,dockList=docks){
  const footprints=[];
  function block([x,z],angle,width,length,height){
    footprints.push([x,z,Math.cos(angle),Math.sin(angle),width*.5,length*.5,height]);
  }
  function pier(local,angle,list){
    for(const [a,b,c,d,w] of list){
      block(local((a+c)*.5,(b+d)*.5),angle,Math.max(w,Math.abs(c-a)),Math.max(w,Math.abs(d-b)),2.5);
    }
  }
  pier(atMarina,quayAngle,walkways);
  pier(atMarina,quayAngle,shrimpDocks);
  pier(atPoint,-pointAngle,jetties);
  pier(atOak,-oakAngle,landingPier);
  for(const {u,v,style} of berths)block(atMarina(u,v),quayAngle,8.9,3,style>=3?3.7:2.35);
  for(const {u,v,len,beam} of tiedUp){
    block(atPoint(u,v),-pointAngle,len-.86,beam,3.48);
    block(atPoint(u,v),-pointAngle,len*.56,beam*.8,5.89);
  }
  for(const {u,v,len} of trawlers)block(atMarina(u,v),quayAngle,len*.8,len*.3,4.4);
  for(const [u,v,w,d,h] of shrimpSheds)block(atMarina(u,v),quayAngle,w,d,h+2);
  block(atMarina(restaurant.u,restaurant.v),quayAngle,17,16,9.22);
  block(atMarina(restaurant.u,restaurant.v+14),quayAngle,20,14,2.8);
  for(const [u,z,length,angle] of wings)block(atMarina(u,-z),quayAngle-angle,length,15,13.12);
  block(atPoint(0,0),-pointAngle,16,15,5.85);
  block(atPoint(17,-2.3),-pointAngle,8,13,4.61);
  block(atPoint(66,4),-pointAngle,10,14,5.63);
  for(const [u,v,a,kind] of parking)block(atPoint(u,v),-pointAngle-a,2.2,kind===3?7:5.23,kind===3?4.38:2.8);
  for(const [a,b,z,roof] of dockList){
    block([(a+b)*.5,z],0,Math.abs(b-a),1.91,2.4);
    block([b,z],0,4.3,9.1,roof?5.6:2.25);
  }
  for(const {x,z,dx,dz,setback,slip,moored,length,style,scale=1} of shore.lots){
    const angle=Math.atan2(-dx,dz);
    block([x+setback*dx,z+setback*dz],angle,14*scale,13,style%4?10.67:7.29);
    if(!slip)continue;
    block([x-length*.5*dx,z-length*.5*dz],angle,2.1,length,2.5);
    block([x-length*dx,z-length*dz],angle,10,3,2.18);
    if(moored)block([x-(length+3.57)*dx,z-(length+3.57)*dz],angle,6.6,2.2,2.47);
  }
  return shade=>{
    for(const b of footprints)shade(...b);
  };
}
