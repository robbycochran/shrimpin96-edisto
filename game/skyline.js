// The bank seen from the boat, one texel per bearing. R is the inverse
// distance to the waterline. G and B place the tallest thing behind it:
// its slope from the tide plane, and how much that drops per metre of eye.
import {DataTexture,DataUtils,HalfFloatType,LinearFilter,RGBAFormat,RepeatWrapping} from 'three';

export const BEARINGS=64,REED=1.7;
const eye=.8,near=6,far=800,turn=2*Math.PI;

// distance(x,z) is water-positive metres. canopy(x,z) is metres of tree or roof.
export function lookout(distance,canopy,x,z,angle){
  const dx=Math.sin(angle),dz=Math.cos(angle);
  // On the ramp the yard is underfoot. Only a far bank has a waterline.
  let afloat=distance(x,z)>0,shore=0,rise=0,inverse=0;
  for(let t=2;t<far;t+=Math.max(2,t*.02)){
    const u=x+dx*t,v=z+dz*t,d=distance(u,v);
    if(d>0){
      if(!shore)afloat=true;
      if(!shore&&d>12)t+=d*.8;
      continue;
    }
    if(afloat&&!shore){shore=t;rise=(REED-eye)/(t+3);inverse=1/(t+3)}
    if(t<near)continue;
    const s=(canopy(u,v)-eye)/t;
    if(s>rise){rise=s;inverse=1/t}
  }
  return [shore?1/shore:0,rise+eye*inverse,inverse];
}

export function skyline(distance,canopy){
  const data=new Uint16Array(BEARINGS*4),goal=new Float32Array(BEARINGS*4),shown=new Float32Array(BEARINGS*4);
  const map=new DataTexture(data,BEARINGS,1,RGBAFormat,HalfFloatType);
  map.wrapS=RepeatWrapping;map.minFilter=map.magFilter=LinearFilter;map.needsUpdate=true;
  let x=NaN,z=NaN,seen,next=BEARINGS,moving=false;
  function look(k){
    const a=lookout(distance,canopy,x,z,(k-.25)*turn/BEARINGS),b=lookout(distance,canopy,x,z,(k+.25)*turn/BEARINGS);
    for(let c=0;c<3;c++)goal[k*4+c]=(a[c]+b[c])/2;
  }
  return {map,update(boat,version){
    const jump=!(Math.hypot(boat.x-x,boat.z-z)<16);
    if(next===BEARINGS&&(jump||version!==seen||Math.hypot(boat.x-x,boat.z-z)>2)||jump){
      x=boat.x;z=boat.z;seen=version;next=0;
    }
    if(next<BEARINGS){
      // A quarter turn per frame, all of it after a cut.
      const stop=jump?BEARINGS:next+16;
      while(next<stop)look(next++);
      moving=true;
    }
    if(!moving)return;
    let change=0;
    for(let i=0;i<goal.length;i++){
      const step=goal[i]-shown[i];
      change=Math.max(change,Math.abs(step));
      shown[i]+=step*(jump?1:.25);
      data[i]=DataUtils.toHalfFloat(shown[i]);
    }
    map.needsUpdate=true;
    moving=next<BEARINGS||change>1e-4;
  }};
}
