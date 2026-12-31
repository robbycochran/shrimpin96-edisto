import * as T from 'three';
import {waypoints,launch} from '../channel.js';
import {clamp,randomSeed} from '../math.js';
import {surfaceAt} from '../swell.js';
import {boostDuration} from '../drive.js';
import {approachCans} from '../jumps.js';
import {batch,finish,mesh,pipe} from '../shapes.js';
import {blueCooler} from '../fishing/blue-cooler.js';
import {canPop} from './can-pop.js';
import {el,setHidden} from '../hud.js';

import {vintage} from './tins.js';
import {flavors,firstSnack,snack} from './provisions.js';
export {flavors};
// Replace one in 25 valid free-drive spots, rotating through all five
// snacks. Keep the bean sequence and the seeded coordinates everywhere else.
function flavorAt(i){
  if(i%25!==12)return i%firstSnack;
  return firstSnack+Math.floor(i/25)%(flavors.length-firstSnack);
}
export function cans(clearance){
  const list=[],rng=randomSeed(1973);
  function add(x,z,flavor=flavorAt(list.length)){
    if(clearance(x,z)>4)list.push({x,z,flavor,taken:false});
  }
  add(launch.x+Math.sin(launch.yaw)*18,launch.z-Math.cos(launch.yaw)*18);
  add(launch.x+Math.sin(launch.yaw)*68,launch.z-Math.cos(launch.yaw)*68,vintage);
  for(let i=1;i<waypoints.length;i++){
    const [x,z]=waypoints[i-1],[dx,dz]=[waypoints[i][0]-x,waypoints[i][1]-z];
    const n=Math.ceil(Math.hypot(dx,dz)/220);
    for(let j=0;j<n;j++){
      const k=(.61+j)/n;
      add(x+dx*k+8*rng()-4,z+dz*k+8*rng()-4);
    }
  }
  // Alternate channels and the open Sound get small clusters.
  for(let i=0;i<3300;i++)add((rng()-.5)*28000,(rng()-.5)*24500);
  return list;
}

// Stage two tins along each run so lining up earns speed for the lip.
// Tow ramps round bends. Keep each pickup in the ramp's local frame,
// retaining its identity when a dredger moves or goes out of sight.
export function approaches(ramps){
  return ramps.flatMap((pad,i)=>(pad.towed?[68,31]:approachCans).map((back,j)=>({
    pad,back,x:0,z:0,flavor:(2*i+j+1)%firstSnack,taken:false
  })));
}
export function lineUp(can,clearance){
  const {pad,back}=can;
  if(!Number.isFinite(pad.x+pad.z+pad.yaw))return false;
  can.x=pad.x-back*Math.sin(pad.yaw);
  can.z=pad.z+back*Math.cos(pad.yaw);
  return clearance(can.x,can.z)>4;
}

export function pickup(b,can){
  if(can.taken||b.air>.12)return false;
  const dx=can.x-b.x,dz=can.z-b.z,s=Math.sin(b.yaw),c=Math.cos(b.yaw);
  // Sweep the actual distance over the frame without collecting across
  // a relocation from the chart or along the airborne part of a jump.
  const step=(b.x-b.prevX)*s-(b.z-b.prevZ)*c;
  const along=dx*s-dz*c;
  const swept=step>0&&step<10?step:0;
  if(Math.abs(dx*c+dz*s)>(can.pad?.towed?2.12:1.51)||along>2.61||along< -2.61-swept)return false;
  can.taken=true;b.cans++;b.pantry.push(can.flavor);b.boost=boostDuration;
  return true;
}

// Use the same lazy pool, bob and waterline ring as a can. The handle
// and white lid keep the pail legible against dark water at the helm.
const bucketSlot=flavors.length,coolerSlot=bucketSlot+1,CELL=256;
let ringGeometry;
const none=[];
const cellKey=(cx,cz)=>(cx+32768)*65536+(cz+32768);
function baitBucket(){
  const body=new T.Group(),white=finish(0xfff6df);
  body.name='Bait bucket';
  mesh(body,new T.CylinderGeometry(.62,.49,1.12,16),finish(0xff500d),0,.24);
  mesh(body,new T.CylinderGeometry(.61,.60,.16,16),white,0,.57);
  mesh(body,new T.CylinderGeometry(.66,.66,.1,16),white,0,.82);
  pipe(body,finish(0x2e3944),[[-.62,.63,0],[-.54,1.18,0],[0,1.4,0],[.54,1.18,0],[.62,.63,0]],.039,14);
  return batch(body,{palette:true});
}
function floatingPickup(i){
  const body=i===coolerSlot?blueCooler():i===bucketSlot?baitBucket():snack(i);
  body.scale.setScalar(.76);
  // The solid cylinder casts the silhouette. Its two paper labels
  // otherwise build a new depth graph for each flavor as we approach.
  if(i<firstSnack){
    for(const part of body.children)if(part.material.map)part.castShadow=false;
  }
  // The pickup ring is flat. Each camera can see only one face, even
  // when the mirror looks up at it from the opposite side.
  const halo=new T.MeshBasicMaterial({color:i===vintage?0xff7949:0xe3f1f5,transparent:true,
    opacity:.62,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
  // Share the shape but keep each ring's color and pulsing opacity.
  ringGeometry??=new T.RingGeometry(.64,.677,44);
  const ring=mesh(body,ringGeometry,halo);
  // Raise tall packages above the chop while leaving the ring at water level.
  const lift=i>=firstSnack&&i<bucketSlot?.136:0;
  ring.position.y=-.068-lift/body.scale.y;
  return {body,ring,lift};
}
export function makeSnacks(scene,basin,collect,ramps=[],onIce,waterContact){
  const items=cans(basin.clearance).concat(approaches(ramps)),indicator=el('snackCount');
  const pool=Array.from({length:coolerSlot+1},()=>[]),count=pool.map(()=>0);
  const canText=el('canText'),canTally=el('canTally');
  let shownTitle='';
  const pop=canPop(indicator);
  // Partition free-drive tins into 256 m buckets so advance() and update()
  // inspect only the 3x3 neighbourhood around the boat instead of all ~3,350.
  const cells=new Map(),mobile=[];
  function file(can){
    const key=cellKey(Math.floor(can.x/CELL),Math.floor(can.z/CELL));
    can._cell=key;
    let list=cells.get(key);
    if(!list)cells.set(key,list=[]);
    list.push(can);
  }
  function refile(can){
    const key=cellKey(Math.floor(can.x/CELL),Math.floor(can.z/CELL));
    if(key===can._cell)return;
    const old=cells.get(can._cell);
    if(old){
      const idx=old.indexOf(can);
      if(idx>=0){old[idx]=old[old.length-1];old.pop()}
    }
    file(can);
  }
  for(const can of items){
    if(can.pad)mobile.push(can);
    else file(can);
  }
  function reserve(i,slot){
    if(!pool[i][slot]){
      const model=floatingPickup(i);
      model.body.visible=false;model.body.userData.urgent=1;
      pool[i][slot]=model;scene.add(model.body);
    }
    return pool[i][slot];
  }
  // One wrapper covers all the regular tins. The prize animation has
  // different lights and a separate camera from the floating pickup.
  function prepare(stage,first=stage){
    first(reserve(0,0).body);
    pop.prepare(stage,scene.environment);
  }
  // Only the simulation may spend a can. A redraw, chart preview or
  // resize can move the camera over the same pickup many times.
  const water={},moved=[];
  function stepCan(can,boat,dt,currentAt){
    if(currentAt&&!can.taken&&!can.pad&&Math.abs(can.x-boat.x)<112&&Math.abs(can.z-boat.z)<112){
      const p=currentAt(can.x,can.z,water);
      if(p){
        const x=can.x+p.u*dt,z=can.z+p.v*dt;
        if(basin.clearance(x,z)>1.5){
          can.homeX??=can.x;can.homeZ??=can.z;
          can.x=x;can.z=z;
          if(cellKey(Math.floor(x/CELL),Math.floor(z/CELL))!==can._cell)moved.push(can);
        }
      }
    }
    if(can.taken||(can.pad&&!lineUp(can,basin.clearance))||Math.abs(can.x-boat.x)>14||Math.abs(can.z-boat.z)>14)return;
    if(!pickup(boat,can))return;
    pop.begin(can.flavor,onIce);
    collect(can.flavor===vintage);
  }
  function advance(boat,dt,currentAt){
    if(boat.disabled||boat.airborne)return;
    const cx=Math.floor(boat.x/CELL),cz=Math.floor(boat.z/CELL);
    for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
      const list=cells.get(cellKey(cx+dx,cz+dz));
      if(list)for(const can of list)stepCan(can,boat,dt,currentAt);
    }
    if(moved.length){
      for(const can of moved)refile(can);
      moved.length=0;
    }
    for(const can of mobile)stepCan(can,boat,dt,currentAt);
  }
  function placeCan(can,boat,time,storm,depthAt){
    const range=can.bucket||can.cooler||can.loose?245:106;
    if(can.taken||(can.pad&&!lineUp(can,basin.clearance))||Math.abs(can.x-boat.x)>range||Math.abs(can.z-boat.z)>range)return;
    const i=can.cooler?coolerSlot:can.bucket?bucketSlot:can.flavor,slot=count[i]++;
    const {body,ring,lift}=reserve(i,slot);
    const phase=2.23*time+can.x;
    body.visible=true;
    const h=surfaceAt(can.x,can.z,time,(boat.bed?.gap??basin.distance)(can.x,can.z),storm,depthAt);
    waterContact?.(can.x,can.z,can.cooler?.46:can.bucket?.4:.23,can.cooler||can.bucket?1:.7,can);
    body.position.set(can.x,.135+lift+.047*Math.sin(phase)+h,can.z);
    if(can.cooler)body.rotation.set(.08*Math.cos(phase),.25+.23*Math.sin(time*.63),.06*Math.sin(phase*.91));
    else body.rotation.set(.19*Math.cos(phase),time*.42,.24+.081*Math.sin(phase*.91));
    ring.quaternion.copy(body.quaternion).invert();
    ring.rotateX(-Math.PI/2);
    // Gold on the water means the mission. It rings the next stop itself.
    ring.visible=!can.radius||!!can.loose;
    ring.scale.setScalar(1.4+.35*Math.sin(phase));
    ring.material.opacity=.42+.25*Math.cos(phase);
  }
  function update(boat,time,storm,depthAt,visible=items,first=0,loose=none){
    count.fill(0);
    if(visible===items&&first===0){
      const cx=Math.floor(boat.x/CELL),cz=Math.floor(boat.z/CELL);
      for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
        const list=cells.get(cellKey(cx+dx,cz+dz));
        if(list)for(const can of list)placeCan(can,boat,time,storm,depthAt);
      }
      for(const can of mobile)placeCan(can,boat,time,storm,depthAt);
      for(const can of loose)placeCan(can,boat,time,storm,depthAt);
    }else{
      for(let j=first;j<visible.length+loose.length;j++){
        placeCan(visible[j]??loose[j-visible.length],boat,time,storm,depthAt);
      }
    }
    for(let i=0;i<pool.length;i++)for(let n=count[i];n<pool[i].length;n++)pool[i][n].body.visible=false;
    setHidden(indicator,!boat.cans||visible!==items);
    if(!indicator.hidden){
      const seconds=Math.ceil(boat.boost);
      const title=boat.cans+(boat.cans===1?' snack':' snacks')+(seconds?' · ⚡ '+seconds+'s':'');
      if(title!==shownTitle){
        canText.textContent=shownTitle=title;
        canTally.textContent=String(boat.cans);
        indicator.setAttribute('aria-label',flavors[boat.pantry.at(-1)]+' · '+title+' · '+indicator.title);
        indicator.classList.toggle('boosting',seconds>0);
      }
      if(seconds)indicator.style.setProperty('--boost',clamp(boat.boost/boostDuration)*100+'%');
    }
  }
  function reset(){
    pop.reset();indicator.hidden=true;
    // A new trip can start with a different flavor at the same boost time.
    canText.textContent=shownTitle='';
    for(const can of items){
      can.taken=false;
      if(can.homeX!==undefined){can.x=can.homeX;can.z=can.homeZ;if(!can.pad)refile(can)}
    }
  }
  return {advance,prepare,update,draw:pop.draw,get active(){return pop.active},
    coursePop:pop.begin,clearPop:pop.reset,reset};
}
