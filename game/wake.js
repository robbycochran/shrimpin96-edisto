import {drawInto} from './passes.js';
import {uploadRange} from './placement.js';
import * as T from 'three';
import {clamp,randomSeed} from './math.js';
const LENGTH=144;
const extent=112;
// The edge and end fades in the rolling shader use these same distances.
export const rollingStrip={halfWidth:4.8,spread:.54,reach:51};

// Measure how deep each chine is running just ahead of the transom.
// Use the wave clock for contact and the running clock for the age of
// the foam. The two differ when taking the wheel from the film.
function immersion(b,s,c,x,seaTime){
  const z=1.8;
  const water=b.levelAt(b.x+c*x-s*z,b.z+s*x+c*z,seaTime);
  const hull=b.swell+(b.heave||0)-z*(b.surge+(b.pitch||0))+x*b.bank;
  return clamp((water-hull+.43)/.58);
}

// Both renderers consume the exact same keel history, ring storage and
// droplet trajectories. Only the target and drawable types change.
export function makeWake(scene,port,host=globalThis) {
  const {Target}=port;
  const {material,cam,rolling,compact}=port.ribbon(extent);
  // Keep the physical footprint. Performance shades 39% as many texels
  // and retains the stock spray pool and emission rate.
  const size=compact?320:512;
  const rt=new Target(size,size,{type:T.HalfFloatType,depthBuffer:false});
  const history=[], verts=new Float32Array(LENGTH*2*3), data=new Float32Array(LENGTH*2*4);
  const geometry=new T.BufferGeometry();
  const p=new T.BufferAttribute(verts,3);
  const f=new T.BufferAttribute(data,4);
  geometry.setAttribute('position',p);geometry.setAttribute('flow',f);
  const indices=[];
  for(let i=0;i<(LENGTH-1)*2;i+=2)indices.push(i,i+1,i+2,i+2,i+1,i+3);
  geometry.setIndex(indices);
  const pass=new T.Scene();pass.userData.kept=true;
  // A few values per station instead of another full-size render target.
  const run=rolling?new T.BufferAttribute(new Float32Array(LENGTH*2*4),4):null;
  if(run)geometry.setAttribute('run',run);
  const ribbon=new T.Mesh(geometry,material);
  ribbon.frustumCulled=false;pass.add(ribbon);
  const spray=makeSpray(scene,port.spray,host,rolling,compact);
  // The live bow and up to LENGTH-1 previous points. A point leaves the
  // history before its slot is reused, even at sustained planing speed.
  const samples=Array.from({length:LENGTH},()=>({})),head={};
  let blank=false,cursor=0,cold=true;
  const flow={},contact={};
  function update(renderer,b,t,dt,currentAt,sea=0,seaTime=t) {
    const v=b.airborne||b.air>.12?0:clamp(b.speed/14), s=Math.sin(b.yaw),c=Math.cos(b.yaw);
    head.x=b.x;head.z=b.z;head.c=c;head.s=s;head.t=t;head.strength=v;head.dist=0;
    // Store the load at release. A landing should spread down the trail
    // with that patch of water, never brighten the whole wake at once.
    const rough=clamp((sea-.55)/.35)*clamp((b.speed-4)/10);
    head.spread=1;head.drift=0;
    contact.rough=0;
    if(rough&&v&&b.levelAt){
      const portLoad=immersion(b,s,c,-.93,seaTime),starboardLoad=immersion(b,s,c,.93,seaTime);
      contact.rough=rough;contact.port=portLoad;contact.starboard=starboardLoad;
      const load=(portLoad+starboardLoad)*.5,hit=clamp(b.slam||0);
      head.strength*=1+rough*(load*1.31+hit*.84-.82-.15*(b.vent||0));
      head.spread+=rough*(load*.34+hit*.31-.12);
      head.drift=rough*(starboardLoad-portLoad)*1.21;
    }
    if(run){
      head.load=Math.tanh(b.slip||0);
      head.jet=Math.abs(b.throttle||0)*(1-(b.vent||0));
      head.fast=clamp((b.speed-15)/7);
    }
    // Drift each old wake point where it was laid. The local fluid pass
    // already moves foam, so only translate the separate keel ribbon.
    if(currentAt&&dt>0)for(const m of history){
      if(t>=m.nextFlow){
        const current=currentAt(m.x,m.z,flow);
        m.u=current?.u||0;m.v=current?.v||0;m.nextFlow=t+.25;
      }
      m.x+=dt*m.u;m.z+=dt*m.v;
    }
    head.nextFlow=0;
    if((v>.01||b.air>.12) && (!history.length||Math.hypot(b.x-history[0].x,b.z-history[0].z)>.6)){
      history.unshift(Object.assign(samples[cursor],head));
      cursor=(cursor+1)%LENGTH;
      if(history.length>=LENGTH)history.pop();
    }
    while(history.length && t-history.at(-1).t>9) history.pop();
    // Clear once when the last ribbon has gone. A stationary engine
    // doesn't need another half-float target write each frame.
    if(!history.length&&blank){spray.update(b,t,dt);return}
    // Retain one sample past the fade for interpolation. Skip the rest of
    // the strip, even when an old turn brings it back inside the map.
    let distance=0,prev=head,stations=0;
    for(const m of history){
      distance+=Math.hypot(prev.x-m.x,prev.z-m.z);m.dist=distance;prev=m;
      stations++;
      if(rolling&&distance>=rollingStrip.reach)break;
    }
    let i=0;
    for(let j=stations-1;j>=-1;j--){
      const m=j<0?head:history[j];
      const width=rolling?rollingStrip.halfWidth+m.dist*rollingStrip.spread:3.35+m.dist*.35;
      // Stretch the same cross-section for both the displaced ridge and
      // its foam. A side that bites harder throws water farther out.
      const shift=m.drift*clamp(m.dist/5);
      for(let sign=-1;sign<=1;sign+=2){
        const side=sign*width*m.spread+shift;
        verts[i*3]=m.x-b.x+side*m.c;
        verts[i*3+2]=m.z-b.z+side*m.s;
        if(run)run.setXYZW(i,m.t,m.load,m.jet,m.fast);
        data[i*4]=sign*width;data[i*4+1]=m.dist;data[i*4+2]=t-m.t;data[i*4+3]=m.strength;
        i++;
      }
    }
    // Use the first clear to prepare the real ribbon pipeline. Collapse
    // one triangle to a point so it writes no pixels to the blank texture.
    const prime=cold&&!history.length;
    if(prime)verts.fill(0,0,9);
    uploadRange(p,prime?Math.max(i,3):i);
    uploadRange(f,i);
    if(run)uploadRange(run,i);
    ribbon.visible=prime||history.length>0;
    geometry.setDrawRange(0,prime?3:stations*6);
    blank=false;
    drawInto(renderer,rt,pass,cam,true);
    cold=false;blank=!history.length;
    spray.update(b,t,dt,prime,contact);
    return contact;
  }
  return {texture:rt.texture,update,reset(){history.length=0;blank=false;spray.reset()}};
}

function makeSpray(scene,create,host,rolling,compact) {
  const count=rolling&&!compact?2400:1300, points=new Float32Array(count*3), life=new Float32Array(count);
  const velocity=new Float32Array(count*3);
  const rand=randomSeed(5319);
  const {cloud,vertices,lives,height}=create(points,life);
  cloud.frustumCulled=cloud.visible=false;
  scene.add(cloud);
  let cursor=0,active=false;
  function update(b,t,dt,prime=false,contact){
    const slam=b.slam||0,k=b.airborne||b.air>.12?0:clamp((b.speed-1)/16+slam);
    // The first clear also submits zero-life spray, ready for instant
    // throttle. Stay hidden and skip all particle work on later idle frames.
    if(!k&&!active){cloud.visible=prime;return}
    const sn=Math.sin(b.yaw),cs=Math.cos(b.yaw);
    height.value=host.innerHeight;
    let live=false;
    for(let j=0;j<count;j++) {
      if(life[j]<=0) continue;
      const n=j*3;
      for(let r=0;r<3;r++) points[n+r]+=dt*velocity[n+r];
      velocity[n+1]-=dt*10;
      life[j]=points[n+1]<-2.9?0:life[j]-dt*1.3;
      if(life[j]>0)live=true;
    }
    // Stop feeding a string of droplets into thin air over a trough.
    const rough=contact?.rough||0;
    const wet=rough?1-rough*(1-(contact.port+contact.starboard)*.5):1;
    const rate=(rolling&&!compact?4560:2500)*wet;
    const pulse=rolling ? .96+.21*Math.sin(t*13.1)+.14*Math.sin(t*28) : 1;
    for(let j=0;j<Math.floor(rate*dt*k);j++){
      const i=cursor++%count,n=i*3;
      const side=rand()<.5?1:-1,stern=rand()<.31*(1.-slam);
      const x=side*(stern?rand()*.64:1.038), z=stern?3.23+rand():-.77+rand()*3-(b.speed>0?1.48*slam:0);
      points[n]=b.x+cs*x-sn*z;
      points[n+1]=.044+b.swell-b.surge*z+b.bank*x;
      points[n+2]=b.z+sn*x+cs*z;
      const carry=rolling?b.speed*(stern ? .61 : .41):rough*b.speed*.34;
      const forward=carry+(stern?-rand()*5:k*(rand()*6+1.9));
      const out=side*(.54+rand()*3.46)*k*(rolling?2.13*pulse:1+rough*.67);
      velocity[n]=cs*out+sn*forward;velocity[n+1]=k*(rand()*(2.82+1.9*slam)+.32)*(rolling?(stern?1.02:1.42)*pulse:1);velocity[n+2]=sn*out-cs*forward;
      life[i]=.41+rand()*.59;live=true;
    }
    vertices.needsUpdate=lives.needsUpdate=true;
    cloud.visible=active=k>0||live;
  }
  return {update,reset(){life.fill(0);cloud.visible=active=false}};
}
