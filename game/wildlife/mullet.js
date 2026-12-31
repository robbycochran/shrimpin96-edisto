import {clamp,mix} from '../math.js';
import {exposure} from '../swell.js';

// A short run of baitfish moving across the angler's field of view.
// Test several bearings before giving up. Reject the entire run if its
// landings could cross a dock, a shell bank or the outer edge of the bar.
export function schoolSite(b,basin,depthAt,random){
  const side=random()<.5?-1:1;
  for(const off of [side*.21,-side*.24,0,side*.46,-side*.47]){
    const dir=b.yaw+off,range=14.6+random()*1.9;
    const x=b.x+range*Math.sin(dir),z=b.z-range*Math.cos(dir);
    if(exposure(x,z)>.58)continue;
    const ax=Math.cos(dir),az=Math.sin(dir);
    let clear=true;
    for(let j=-4;j<=4;j++){
      const a=x+ax*j,c=z+az*j;
      if((b.bed?.clearance??basin.clearance)(a,c)<2.4||depthAt(a,c)<.48){clear=false;break}
    }
    if(clear)return {x,z,ax,az,dir};
  }
  return null;
}

export function jumps(random){
  const path=[];
  const side=random()<.5?-1:1;
  let t=0;
  for(let i=0;i<10;i++){
    const height=.42+random()*.51;
    const span=Math.sqrt(8*height/9.81);
    path.push({t,height,span,
      length:.308+random()*.17,
      speed:side*(1.9+random()*.86),bank:(random()-.5)*1.74,
      cross:(random()-.5)*1.28,offset:(random()-.5)*1.36});
    t+=span+(i%3===2?1.37:.34)*random()+.14;
  }
  return path;
}

// Ballistic flight. Interpolating the two contact heights
// pins the exit and re-entry to moving waves without bending the arc.
export function leap(a,t,exit,entry){
  const u=(t-a.t)/a.span,travel=(u-.5)*a.span*a.speed;
  const height=4*a.height*u*(1-u);
  const vy=(4*a.height*(1-2*u)+entry-exit)/a.span;
  return {y:mix(exit,entry,u)+height,side:a.offset+travel,
    pitch:Math.atan2(vy,Math.abs(a.speed)),
    roll:a.bank*Math.sin(Math.PI*u),height};
}

export function onBait(site,x,z){
  if(!site)return 0;
  const dx=x-site.x,dz=z-site.z;
  const along=(dx*site.ax+dz*site.az)/4.3,across=(dz*site.ax-dx*site.az)/3.4;
  return clamp(1.46-1.36*(along*along+across*across));
}

// The school changes the next rod bite. Keep that state on the local
// outing clock even if a camera, chart or lost device skips the mesh.
export function shoal(basin,random,playJump){
  let next=4,start=0,path;
  const sample={site:null,age:0,flight:null,level:null};
  function reset(time){
    sample.site=sample.flight=null;next=time+3.3;
  }
  function advance(b,time,storm,depthAt){
    if(!depthAt||!b.levelAt){if(sample.site)reset(time);return}
    if(Math.abs(b.speed)>3.5||b.disabled||b.airborne||storm>.69){
      if(sample.site)reset(time);
      next=Math.max(next,time+2.5);return;
    }
    if(!sample.site){
      if(time<next)return;
      next=time+7.5;
      sample.site=schoolSite(b,basin,depthAt,random);
      if(!sample.site)return;
      path=jumps(random);
      start=time+.65;
      sample.age=time-start;
    }
    const age=time-start,last=path[path.length-1],site=sample.site;
    const distance=Math.hypot(b.x-site.x,b.z-site.z);
    if(age>last.t+last.span+.84||distance>37){
      reset(time);next+=15+random()*23;return;
    }
    // Only advance the sound on the outing clock. Drawing the same frame
    // again or resuming after a long gap must not replay an old splash.
    const before=sample.age;
    if(playJump&&age>before&&age-before<.25){
      for(const {t,span,length} of path){
        if(t>age)break;
        if(before<t)playJump(length,false,distance);
        if(before<t+span&&age>=t+span)playJump(length,true,distance);
      }
    }
    sample.level=b.levelAt;
    sample.age=age;
    sample.flight=path.findLast(item=>age>=item.t-.085);
  }
  return {sample,advance,reset,bite(x,z){return onBait(sample.site,x,z)}};
}
