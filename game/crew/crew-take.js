// Only selected outfits load these reduced curves. The game drives the
// cast meter, planted boots, line, contact points and scoring.
import {MathUtils} from 'three';
import {castKeys} from './crew-keys.js';
import {uploadRange} from '../placement.js';
import {TOSS,SWING,FLIGHT,HAUL} from '../fishing/shrimp.js';

const {degToRad,lerp,smoothstep,clamp}=MathUtils;
const release=207,ready=192,landing=227;
function sample(frame,pose){
  let lo=0,hi=castKeys.length-1;
  while(hi-lo>1){
    const i=(lo+hi)>>1;
    if(castKeys[i][0]<frame)lo=i;
    else hi=i;
  }
  const a=castKeys[lo],b=castKeys[hi],t=clamp((frame-a[0])/(b[0]-a[0]),0,1);
  pose.pitch=degToRad(lerp(a[1],b[1],t));
  pose.yaw=degToRad(lerp(a[2],b[2],t));
  pose.roll=degToRad(lerp(a[3],b[3],t));
  pose.jaw=lerp(a[4],b[4],t)*.01;
  pose.coilX=lerp(a[5],b[5],t)*.001;
  pose.coilY=lerp(a[6],b[6],t)*.001;
  pose.coilZ=lerp(a[7],b[7],t)*.001;
}

// Map the actor's movements to events. A quick bait gets four seconds
// to soak, regular bait eight, clay twelve. Hold the ready pose until an
// actual throw, even if the player waits through multiple green windows.
export function performCast(cue,id,pose={}){
  const {phase,elapsed:t,side}=cue;
  const earl=id==='earl',biscuit=id==='biscuit';
  const rest=earl?.91:0;
  let frame=0,mix=0,effort=0;
  pose.unfurl=0;pose.watch=0;
  if(phase==='bait'){
    mix=smoothstep(t,0,TOSS*.71);
    frame=19*clamp(t/TOSS,0,1);
  }else if(phase==='soak'){
    mix=1;
    frame=lerp(19,ready,clamp(t/Math.max(1,cue.wait),0,1));
    effort=smoothstep(frame,133,171)*(1-.64*smoothstep(frame,171,ready));
  }else if(phase==='net'){
    const flight=clamp((t-SWING)/(FLIGHT-SWING),0,1);
    frame=t<SWING?lerp(ready,release,smoothstep(t,0,SWING)):
      lerp(release,landing,flight)+12*smoothstep(t,FLIGHT,FLIGHT+.5);
    mix=1-smoothstep(t,FLIGHT*.65,FLIGHT);
    effort=(.36+.64*smoothstep(t,0,SWING+.054))*(1-smoothstep(t,.24,FLIGHT));
    pose.unfurl=smoothstep(t,SWING-.04,SWING+.135)*(1-smoothstep(t,.41,.83));
    pose.watch=1-smoothstep(t,FLIGHT*.68,FLIGHT);
  }else if(phase==='hauling'){
    effort=smoothstep(t,0,HAUL*.29)*(1-smoothstep(t,HAUL*.73,HAUL));
  }
  sample(frame,pose);
  // The player retains the handline on the throwing side. The other
  // wrist follows the take up to the angler's reach and belly clearance.
  pose.weight=smoothstep(frame,19,47)*(1-smoothstep(frame,213,226))*(earl?.39:biscuit?.48:.64);
  pose.coilX=pose.weight?side*clamp(pose.coilX,-.42,.046):0;
  pose.coilY=pose.weight?clamp(pose.coilY,.115,.63):0;
  pose.coilZ=pose.weight?clamp(pose.coilZ,-.553,earl?-.316:-.236):0;
  // The take faces one rail. Reflect the relative angles for the
  // other side and leave room for the boat's authored follow-through.
  const blend=mix*(earl?.29:biscuit?.42:.61);
  pose.pitch=lerp(cue.pitch,pose.pitch,blend);
  pose.yaw=lerp(cue.yaw,-side*pose.yaw,blend);
  pose.roll=lerp(cue.roll,-side*pose.roll,blend);
  if(id==='slick')pose.jaw=phase==='hauling'?.17*effort:pose.jaw*mix;
  else pose.jaw=rest+effort*(earl?-.77:.63);
  return pose;
}

// Three fingers unroll around the knuckles. The index and thumb keep
// holding the handline. Rotate the original links one by one instead of
// extending the fingertips along a straight path and stretching the skin.
export function lineHand(grip,side,keepLine=true){
  const mesh=grip.children[0],first=grip.userData.firstFinger;
  const geometry=mesh.geometry=mesh.geometry.clone();
  const {position,normal}=geometry.attributes,p=position.clone(),n=normal.clone();
  const step=10,rows=9;
  const rings=[];
  const angles=[0,0,7,24,51,81,115,139,151].map(degToRad);
  // The comparison take can put the coil in the opposite hand.
  // In that case the whole throwing hand is free after release.
  for(let digit=keepLine?1:0;digit<4;digit++){
    const centers=[];
    for(let j=0;j<rows;j++){
      const base=first+(digit*rows+j)*step;
      let x=0,y=0,z=0;
      // Each circle repeats its first point at the UV seam.
      for(let k=base;k<base+step-1;k++){x+=p.getX(k);y+=p.getY(k);z+=p.getZ(k)}
      centers.push({base,x:x/(step-1),y:y/(step-1),z:z/(step-1)});
    }
    rings.push(centers);
  }
  let prior=0;
  return amount=>{
    if(prior===amount)return;
    prior=amount;
    if(!amount){
      position.copyArray(p.array);normal.copyArray(n.array);
    }else for(const [i,finger] of rings.entries()){
      let {x,y,z}=finger[1];
      // The little finger lags slightly and retains a deeper curl. Rotate
      // the whole chain away from its neighbors as it leaves the palm.
      const digit=keepLine?i+1:i;
      const ease=amount*(1+(.24-.21*digit)*(1-amount));
      const stretch=-side*ease*(1-.023*digit-.008*digit*digit);
      const fan=(keepLine?.7:1.5)-digit;
      const cos=Math.cos(fan*.084*ease),sin=Math.sin(fan*.084*ease);
      for(let j=2;j<rows;j++){
        const prev=finger[j-1],ring=finger[j],dx=ring.x-prev.x,dy=ring.y-prev.y,dz=ring.z-prev.z;
        const a=angles[j]*stretch;
        x+=dx*Math.cos(a)+dz*Math.sin(a);
        const reach=dz*Math.cos(a)-dx*Math.sin(a);
        y+=dy*cos-reach*sin;
        z+=reach*cos+dy*sin;
        const b=.5*(angles[j]+angles[Math.min(j+1,rows-1)])*stretch;
        const c=Math.cos(b),s=Math.sin(b);
        for(let k=ring.base;k<ring.base+step;k++){
          const u=p.getX(k)-ring.x,v=p.getY(k)-ring.y,w=p.getZ(k)-ring.z;
          const q=w*c-u*s;
          position.setXYZ(k,x+u*c+w*s,y+v*cos-q*sin,z+q*cos+v*sin);
          const nx=n.getX(k),ny=n.getY(k),nz=n.getZ(k),nz2=nz*c-nx*s;
          normal.setXYZ(k,nx*c+nz*s,ny*cos-nz2*sin,nz2*cos+ny*sin);
        }
      }
    }
    const start=rings[0][2].base,count=first+4*rows*step-start;
    uploadRange(position,count,start);
    uploadRange(normal,count,start);
    geometry.computeBoundingSphere();
  };
}

export function bindTake(actor,head){
  const cue=actor.userData.castCue={active:false},pose={};
  // Run before the geometry update, so the line, sleeve and arm read
  // the same live wrist. The dominant hand and planted feet stay put.
  cue.guide=point=>{
    const {weight,coilX,coilY,coilZ}=performCast(cue,actor.userData.outfit,pose);
    if(weight){
      point.x=lerp(point.x,coilX,weight);
      point.y=lerp(point.y,coilY,weight);
      point.z=lerp(point.z,coilZ,weight);
    }
    return weight;
  };
  const hand=name=>actor.getObjectByName(name+' grip').getObjectByName('Line fingers');
  const port=lineHand(hand('Port'),-1),starboard=lineHand(hand('Starboard'),1);
  return id=>{
    if(!cue.active){port(0);starboard(0);return null}
    performCast(cue,id,pose);
    head.rotation.set(pose.pitch,pose.yaw,pose.roll);
    if(cue.blend)head.quaternion.slerp(cue.balance.look,cue.blend);
    port(cue.side<0?pose.unfurl:0);
    starboard(cue.side>0?pose.unfurl:0);
    return pose;
  };
}
