import {clamp} from '../math.js';
import {transit} from '../missions/patrol.js';
import {surfaceAt} from '../swell.js';

// Pick a path once, then swim independently of the camera and helm.
// Reject the whole encounter if a pod would cut through land or docks.
export function crossing(boat,bearing,clearance,isTurtle,random=Math.random){
  const n=isTurtle?1:1+Math.floor(random()*3);
  const length=isTurtle?9:34, side=random()>.5?1:-1;
  const f=clamp(Math.abs(boat.speed)*1.72,0,38)+(isTurtle?5:11);
  const sx=Math.sin(bearing),sz=-Math.cos(bearing);
  attempt: for(const dir of [side,-side]){
    const group=[];
    for(let i=0;i<n;i++){
      const along=f+2.25*i,across=-dir*(length*.5+i*1.04);
      const x=boat.x+sx*along-sz*across,z=boat.z+sz*along+sx*across;
      const dx=-sz*dir*length,dz=sx*dir*length;
      for(let s=0;s<=16;s++)if(clearance(x+dx*s/16,z+dz*s/16)<4)continue attempt;
      group.push({x,z,dx,dz,yaw:bearing+dir*Math.PI*.5,delay:i*.38});
    }
    return group;
  }
  return null;
}

// Three reusable pose slots. A turtle occupies the lead ripple and uses
// its own model. Contacts are returned once to the caller of this step.
export function crossings(basin,random=Math.random){
  const distance=basin.distance??basin.clearance;
  const poses=Array.from({length:3},()=>({visible:false}));
  let path,next=12,appeared=0,turtle=false,blocked=false;
  function reset(t){
    next=t+12;path=null;turtle=blocked=false;
    for(const p of poses)p.visible=false;
  }
  function advance(boat,t,bearing,storm,depthAt,seaTime=t){
    if(t<next)return;
    if(!path){
      path=crossing(boat,bearing,basin.clearance,turtle,random);
      blocked=!path;
      if(blocked){next=t+5;return}
      appeared=t;
    }
    let done=true,strike;
    for(let i=0;i<path.length;i++){
      const p=path[i],pose=poses[i];
      const age=t-appeared-p.delay,u=age/(turtle?13:8);
      done=done&&u>=1;
      pose.visible=u>0&&u<1;
      if(!pose.visible)continue;
      const x=p.x+p.dx*u,z=p.z+p.dz*u;
      const margin=Math.min(u,1-u);
      const wave=surfaceAt(x,z,seaTime,(boat.bed?.gap??distance)(x,z),storm,depthAt);
      const phase=age*2.46+.71*i;
      const y=turtle?-.032+.032*Math.sin(2.3*age):-.295-.39*Math.cos(phase);
      const touch=transit(p,boat,x,z,t,y-.9*(1-clamp(margin*10))**2,turtle);
      if(touch.hit)strike=turtle?'Sea turtle strike':'Dolphin strike';
      pose.x=x;pose.y=touch.y+wave;pose.z=z;
      pose.turtle=turtle;pose.age=age;pose.yaw=p.yaw;
      pose.pitch=turtle?.046*Math.sin(age):.211*Math.sin(phase);
      pose.roll=.07*Math.sin(age);
      pose.ripple=clamp((touch.y+.44)*2.45)*(turtle?.4:1);
    }
    if(done){
      path=null;turtle=!turtle;next=t+30+random()*29;
    }
    return strike;
  }
  // Let the scene look ahead without picking a path, advancing the clock
  // or rolling the next animal's position.
  function approaching(t,lead){
    // Five-second retries in the marsh must not keep a pod loaded.
    if(!blocked&&t+lead>=next)return turtle?'turtle':'dolphin';
  }
  return {poses,advance,reset,approaching};
}
