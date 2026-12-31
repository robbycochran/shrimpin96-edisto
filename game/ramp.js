import {describe} from './finishes.js';
import {haulOut,runoff,trailerWear} from './ramp-art.js';
import {hazed} from './air.js';
import {expedition,frontAxle,rearAxle} from './shore/expedition.js';
import {pointAngle,atPoint,rampLevel} from './shore/point.js';
import {oakAngle,crest,staging} from './shore/live-oak.js';
import {oakHeight} from './shallows.js';
import {fitted} from './boats.js';
import {slope,cradleHeight,cradleZ,rollOff} from './oak-drift.js';
import {pave,pointTrack} from './shore/slipway.js';
import {slipway} from './channel.js';
import * as T from 'three';
import {clamp,damp} from './math.js';
import {finish,box,mesh,rod,pipe,batch,compactParts} from './shapes.js';
import {tee,portrait,oval,skipperSkin,casterSkin} from './crew/crew.js';
import {requestCrewFaces} from './crew/crew-art.js';
import {camo,pants} from './crew/workwear.js';

// x and z are measured on the concrete from the hitch. Positive travel is
// downhill in reverse. The trailer axle may roll but cannot slip sideways.
// The truck steers as if its axles were a little closer together than they
// look. Every launch, score and automatic run is tuned to these two lengths,
// and the difference moves a tire by a few centimetres at most.
const hitch=1.32,wheelbase=3.023;

const pullUpLimit=-10.5;
export const zone={start:7.46,end:9.58};
export const laneLimit=1.04;
export const lane=s=>s.x+7.7*Math.sin(s.trailer);
export function towStart(crooked=false){
  // A 1.55-degree start is enough for the trailer to drift across the
  // paint. The tougher lane starts on the opposite side with more kink.
  const line=crooked?{x:-.24,heading:-.034,trailer:-.043}:{x:.115,heading:.024,trailer:.027};
  return {...line,crooked,z:-9,speed:0,steer:0,failed:false,afloat:false,seconds:0,
    pullUps:0,command:0,stars:0,score:0,centered:false,soft:false};
}
// At pickup the winch holds the bow on the bunks even with the axle
// submerged. Start straight, with the truck in Park.
export function pickupStart(){
  return {...towStart(),x:0,z:8.7,heading:0,trailer:0,retrieving:true};
}

// Pull the whole rig back up the same slab, then give the driver another
// try in Park. Keep the hitch continuous while the trailer straightens.
export function pullForward(state){
  const from={...state},to=towStart(state.crooked);
  const duration=Math.max(3.6,(from.z-to.z)/3.25);
  let elapsed=0;
  return dt=>{
    elapsed+=dt;
    if(elapsed>=duration){
      Object.assign(state,to);
      return true;
    }
    const t=clamp((elapsed-.28)/(duration-.28)),u=t*t*(3-2*t);
    for(const key of ['x','z','heading','trailer','steer'])state[key]=from[key]+(to[key]-from[key])*u;
    state.command=-1;
    state.speed=(to.z-from.z)*6*t*(1-t)/(duration-.28);
    return false;
  };
}

// Steer the same hitch and put it in Park as soon as the stern floats.
export function launchWheel(state){
  return clamp(-.8*predictedLane(state),-1,1);
}

export function rateLaunch(s){
  const error=Math.abs(lane(s)),kink=Math.abs(s.trailer-s.heading);
  s.soft=s.z<zone.end&&Math.abs(s.speed)<.29;
  s.centered=error<.55;
  s.stars=1+Number(s.centered)+Number(s.soft);
  s.score=Math.round(35+30*clamp(1-error/laneLimit)+10*clamp(1-kink/.48)+
    20*Number(s.soft)+5*clamp(1-s.pullUps*.5));
}
export function backDown(s,dt,reverse,wheel,parkOnRelease=false){
  if(s.afloat||s.failed)return;
  if(parkOnRelease&&!reverse)s.speed=0;
  if(reverse<0&&s.command>=0&&s.z>-9)s.pullUps++;
  s.command=reverse;
  const steps=Math.ceil(dt*120);
  for(let i=0;i<steps&&!s.afloat&&!s.failed;i++)step(s,dt/steps,reverse,wheel);
}
function step(s,dt,reverse,wheel){
  if(reverse||s.seconds)s.seconds+=dt;
  // Low gear near the water gives touch players a fair release window.
  const max=2.86-1.11*clamp((s.z-4.8)/2);
  s.speed=damp(s.speed,reverse>0?max*reverse:1.95*reverse,4.2,dt);
  // Fine steering high on the ramp. A brief correction there has nearly
  // 18 metres to grow, so reserve full lock for the last part of the run.
  const lock=.055+.193*clamp((s.z+6.6)/9);
  s.steer=damp(s.steer,wheel*lock,6.3,dt);
  const travel=dt*s.speed;
  const turn=-travel*Math.tan(s.steer)/wheelbase;
  const dx=travel*Math.sin(s.heading)+hitch*turn*Math.cos(s.heading);
  const dz=travel*Math.cos(s.heading)-hitch*turn*Math.sin(s.heading);
  s.trailer+=(dz*Math.sin(s.trailer)-dx*Math.cos(s.trailer))/4.87;
  s.heading+=turn;s.x+=dx;s.z+=dz;
  if(s.z<pullUpLimit){s.z=pullUpLimit;s.speed=0}
  const front=s.x-5.07*Math.sin(s.heading);
  s.failed=Math.abs(lane(s))>laneLimit||Math.abs(s.x)>1.21||Math.abs(front)>1.41||Math.abs(s.trailer-s.heading)>.61;
  s.afloat=!s.retrieving&&!s.failed&&(s.z>=zone.end||(s.z>=zone.start&&Math.abs(s.speed)<.29&&!reverse));
  if(s.afloat)rateLaunch(s);
}

// Predict the stern after letting go of the wheel now. Include steering
// return, then integrate the unsteered hitch equation analytically.
export function predictedLane(s){
  if(s.failed||s.afloat||s.z>7.9)return lane(s);
  const p={...s};
  while(Math.abs(p.steer)>.0001&&p.z<7.9&&!p.failed)step(p,1/60,1,0);
  if(p.failed)return lane(p);
  const run=(7.9-p.z)/Math.max(.7,Math.cos(p.heading));
  const endAngle=p.heading+2*Math.atan(Math.tan((p.trailer-p.heading)/2)*Math.exp(run/4.87));
  return p.x+run*Math.sin(p.heading)+7.7*Math.sin(endAngle);
}

const trim=finish(0x202328,.6,.22),rubber=finish(0x16191d,.84);
const chrome=finish(0xbac3c5,.2,.86),galv=finish(0x9da3a2,.55,.67);
const tail=finish(0xb1120a,.26,.18,{emissive:0x610302});
function wheel(g,x,z,r){
  const w=new T.Group();w.name='Trailer wheel';g.add(w);w.position.set(x,r,z);
  const s=Math.sign(x);
  function disk(x,r,width,mat){
    mesh(w,new T.CylinderGeometry(r,r,width,32),mat,x).rotation.z=Math.PI/2;
  }
  disk(0,r,r*.68,rubber);
  disk(r*.32*s,r*.682,.043,chrome);
  disk(r*.36*s,r*.56,.044,trim);
  disk(r*.44*s,r*.21,.062,chrome);
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3;
    box(w,galv,r*.42*s,r*.37*Math.cos(a),r*.37*Math.sin(a),.034,r*.48,.065,.012).rotation.x=a;
    diskBolt(w,r*.52*s,.058*Math.cos(a),.058*Math.sin(a));
  }
  for(let j=-1;j<=1;j++)mesh(w,new T.TorusGeometry(r,.006,5,35),trim,r*j*.18).rotation.y=Math.PI/2;
  return batch(w,{palette:true});
}
function diskBolt(w,x,y,z){
  mesh(w,new T.CylinderGeometry(.012,.012,.022,6),trim,x,y,z).rotation.z=Math.PI/2;
}

// One set of shapes serves every ramp. Each trailer keeps its own frame
// and rolling wheels.
let trailerPattern;
function hauler(parent){
  trailerPattern??=buildTrailer();
  const frame=trailerPattern.clone();parent.add(frame);
  return {frame,wheels:frame.getObjectsByProperty('name','Trailer wheel')};
}
function buildTrailer(){
  const frame=new T.Group();
  // The hitch is in the foreground of the liftgate camera. Put the
  // coupler over the ball and keep the latch in line with the tongue.
  box(frame,galv,0,.407,1.46,.126,.136,2.5);
  box(frame,trim,0,.427,.149,.17,.132,.424,.047);
  box(frame,chrome,0,.496,.143,.16,.027,.41,.012);
  rod(frame,rubber,[-.105,.519,.053],[.105,.519,.053],.024);
  box(frame,galv,0,.55,.114,.078,.041,.192,.012).rotation.x=-.21;
  box(frame,tail,0,.583,.19,.094,.046,.112,.014);
  for(const side of [-1,1]){
    rod(frame,trim,[side*.052,.5,.29],[side*.052,.524,.29],.014,.014,6);
    // Short slack chains from the receiver to the tongue.
    for(let j=0;j<=16;j++){
      const t=j/16;
      const link=mesh(frame,new T.TorusGeometry(.027,.009,4,10),trim,
        side*(.106+.13*(1-t)),.379-.61*t*(1-t),-.12+.642*t);
      link.scale.x=1.42;
      link.rotation.set(Math.atan(.95*(1-2*t)),Math.PI/2-.2*side,0);
      if(j%2)link.rotateX(Math.PI/2);
    }
  }
  pipe(frame,rubber,[[-.29,.4,-.145],[-.36,.306,.258],[-.24,.437,.51],[-.06,.45,.715]],.014,12,false,5);
  // Winch, strap and short hand crank under the bow stop.
  rod(frame,trim,[-.199,1.18,1.37],[.236,1.18,1.37],.04);
  rod(frame,rubber,[-.1,1.18,1.37],[.1,1.18,1.37],.121);
  for(const side of [-1,1]){
    rod(frame,galv,[side*.1,1.18,1.37],[side*.134,1.18,1.37],.154);
  }
  rod(frame,chrome,[.219,1.18,1.37],[.219,1.001,1.285],.026);
  rod(frame,rubber,[.219,1.001,1.285],[.403,1.001,1.285],.038);
  // Camera post just outboard of the starboard tail light.
  rod(frame,galv,[.94,.42,7.26],[1.035,.97,7.26],.024);
  box(frame,rubber,1.035,.97,7.29,.112,.099,.144,.014);
  rod(frame,chrome,[1.035,.97,7.35],[1.035,.97,7.368],.034);
  for(const s of [-1,1]){
    rod(frame,galv,[0,.414,1.33],[s*.89,.421,3.5],.081,.081,6);
    box(frame,galv,s*.891,.422,5.235,.116,.148,4.117);
    box(frame,rubber,s*.534,.819,5.24,.109,.104,4.42,.024);
    for(const z of [3.53,4.91,6.44]){
      rod(frame,galv,[s*.61,.412,z],[s*.534,.808,z],.046);
    }
    wheel(frame,s*1.036,4.87,.334);
    box(frame,galv,s*1.046,.713,4.87,.297,.058,.877,.026);
    for(const side of [-1,1])box(frame,galv,s*1.047,.561,4.87+.538*side,.292,.061,.42).rotation.x=side*.98;
    box(frame,tail,s*.891,.423,7.362,.152,.102,.07);
    rod(frame,galv,[s*.117,.42,.78],[s*.118,1.547,1.756],.046);
  }
  for(const z of [3.6,4.92,6.45,7.045])box(frame,galv,0,.385,z,1.85,.113,.122);
  rod(frame,rubber,[-.17,1.45,1.718],[.17,1.45,1.718],.108);
  // Tag the batched frame only. The wheels, spotter boots and the
  // cheaper parked rig also borrow these materials.
  compactParts(batch(frame));
  for(const part of frame.children){
    if(!part.isMesh)continue;
    const kind=part.material===galv?'rail':part.material===tail?'tail':part.material===rubber?'bunk':null;
    if(kind&&(trailerWear||runoff&&kind!=='tail'))part.material=describe(hazed(part.material.clone()),{trailer:kind});
  }
  return frame;
}

function spectatorLimbs(){
  const person=new T.Group(),jeans=pants(false),arms=[];
  for(const s of [-1,1]){
    const knee=[.15*s,.458,s*.095-.031],foot=[s*.166,.094,s*.137];
    rod(person,jeans,[s*.101,.88,0],knee,.117,.095,14);
    rod(person,skipperSkin,knee,foot,.076,.054,14);
    oval(person,jeans,...knee,.094,.084,.094);
    box(person,trim,s*.166,.056,s*.137-.051,.134,.102,.274,.05);
    const arm=new T.Group();arm.name='Spotter arm';arms.push(arm);
    arm.position.x=.208*s;
    rod(arm,camo,[0,.019,0],[s*.063,-.208,0],.085,.081,14);
    oval(arm,camo,0,0,0,.084,.068,.081);
    rod(arm,skipperSkin,[s*.061,-.184,0],[s*.065,-.389,-.027],.065,.053);
    rod(arm,skipperSkin,[s*.065,-.373,-.025],[s*.043,-.557,-.136],.053,.036);
    oval(arm,skipperSkin,s*.04,-.57,-.15,.047,.068,.046);
    batch(arm);
  }
  batch(person);
  return {person,jeans,arms};
}

let limbs;
function spectator(parent,x,z,variant){
  limbs??=spectatorLimbs();
  const person=limbs.person.clone(),arms=limbs.arms.map(arm=>arm.clone());
  parent.add(person);
  person.position.set(x,.083,z);
  person.scale.setScalar(variant?.98:1.043);
  const body=new T.Group();person.add(body);body.position.y=.843;
  tee(body,variant);
  body.traverse(o=>{if(o.material?.setPrint){o.material.setPrint(2);o.material.color.set(variant?0x5a6769:0x887153)}});
  const head=new T.Group();body.add(head);head.position.y=variant?.665:.616;
  portrait(head,variant);
  for(const arm of arms){
    arm.position.y=variant?.534:.465;
    body.add(arm);
  }
  // Both builds use the same cuts. Only the denim and skin change.
  if(variant){
    const jeans=pants(true);
    for(const group of [person,...arms])for(const part of group.children){
      if(part.material===limbs.jeans)part.material=jeans;
      if(part.material===skipperSkin)part.material=casterSkin;
    }
  }
  return (s,t)=>{
    person.rotation.y=Math.atan2(x-s.x,z-s.z-4);
    head.rotation.y=.17*Math.sin(t*.8+z);
    body.rotation.z=.047*Math.sin(t+z);
    arms.forEach((a,i)=>{
      const stop=s.failed||s.z>zone.start-.48,side=i*2-1;
      const guide=lane(s)*side*(x>0?1:-1)>.55;
      a.rotation.x=s.afloat?2.52+.24*Math.sin(13*t):stop?2.01:guide?.9:(i===0?.28:1+.48*Math.sin(3*t+z));
      a.rotation.z=side*(stop?.31:guide?.93+.21*Math.sin(t*5):.14);
    });
  };
}

// Static silhouette for the view from the water. Keep the same hitch,
// axle, bunks and trailer dimensions without building a driver, interior,
// animated wheels, plate textures or spotters on the first moving frame.
function parkedRig(pad){
  const rig=new T.Group();
  rig.name='Live Oak waiting trailer';pad.add(rig);
  const body=finish(0x6b1317),band=finish(0xc9c3b2),glass=finish(0x223744),brake=finish(0xe3341c);
  // Square slabs with a pale band under a cab that narrows to the roof.
  box(rig,body,0,.8,-2.925,1.98,.62,5.29);
  box(rig,band,0,.848,-2.925,2.01,.29,5.31);
  box(rig,body,0,1.13,-4.87,1.82,.08,1.4);
  const cab=new T.BoxGeometry(1,1,1),p=cab.attributes.position;
  for(let i=0;i<p.count;i++){
    const top=p.getY(i)>0;
    p.setXYZ(i,p.getX(i)*(top?1.55:1.78),top?1.8:1.1,p.getZ(i)>0?(top?-.58:-.33):top?-3.81:-4.3);
  }
  cab.computeVertexNormals();
  mesh(rig,cab,glass);
  box(rig,body,0,1.81,-2.18,1.58,.09,3.26,.03);
  for(const [z,h] of [[-5.63,.575],[-.19,.52]])box(rig,chrome,0,h,z,1.98,.18,.13);
  box(rig,chrome,0,.914,-5.575,1.86,.28,.06);
  box(rig,trim,0,.914,-5.605,1.22,.22,.02);
  box(rig,band,-.5,.52,-.12,.3,.15,.012);
  box(rig,body,0,1.24,-.35,1.72,.1,.05);
  box(rig,galv,0,.406,1.19,.13,.14,3);
  for(const s of [-1,1]){
    box(rig,brake,s*.87,.86,-.265,.122,.235,.05);
    box(rig,galv,s*.87,.68,-.255,.122,.1,.05);
    box(rig,chrome,s*1.105,1.315,-4.035,.19,.15,.06);
    rod(rig,chrome,[s*.63,1.9,-2.75],[s*.63,1.9,-.85],.014,.014,4);
    for(const [low,high,r] of [[-4.25,-3.81,.04],[-3.22,-3.22,.055],[-2.245,-2.245,.06],[-.4,-.62,.075]])
      rod(rig,body,[s*.875,1.14,low],[s*.77,1.8,high],r,r,6);
    for(const z of [frontAxle,rearAxle,4.87]){
      const trailer=z>0,r=trailer?.334:.4,x=trailer?1.04:.9;
      rod(rig,rubber,[s*(x-.13),r,z],[s*(x+.13),r,z],r,r,12);
      rod(rig,galv,[s*(x+.13),r,z],[s*(x+.15),r,z],r*.57,r*.57,10);
    }
    rod(rig,galv,[0,.414,1.33],[s*.89,.421,3.5],.081,.081,6);
    box(rig,galv,s*.891,.422,5.235,.116,.148,4.117);
    box(rig,rubber,s*.534,.819,5.24,.109,.104,4.42);
    box(rig,galv,s*1.046,.713,4.87,.297,.058,.877);
    box(rig,brake,s*.891,.423,7.362,.152,.102,.07);
    rod(rig,galv,[s*.117,.42,.78],[s*.118,1.547,1.756],.046);
  }
  for(const z of [3.6,4.92,6.45,7.045])box(rig,galv,0,.385,z,1.85,.113,.122);
  rod(rig,rubber,[-.17,1.45,1.718],[.17,1.45,1.718],.108);
  return compactParts(batch(rig,{palette:true}));
}

export function liveOak(scene,shore){
  const pad=new T.Group();scene.add(pad);pad.name='Live Oak launch';pad.userData.vital=true;
  pad.position.set(slipway.x,oakHeight,slipway.z);
  pad.rotation.set(slope,oakAngle,0,'YXZ');
  const {ground,prepare,clearTrack}=pave(pad,shore);
  compactParts(pad).updateMatrixWorld();
  let parked;
  return {pad,ground,prepare,clearTrack,
    wait(s,t){
      parked??=parkedRig(pad);parked.visible=true;
      parked.position.set(s.x,0,s.z);
      ground(s,false,t,true);
    },
    clear(){if(parked)parked.visible=false}
  };
}
// The concrete at Bennett's Point moves with the bank. Keep the three
// axles on the 25 m slope, even at full pull-up. Only the displayed
// distance changes. Steering, scoring and the release window stay shared.
export function bennettsPoint(scene,shore){
  const pad=new T.Group(),[x,z]=atPoint(40,24.1);
  const grade=Math.atan2(rampLevel(14)-rampLevel(39),25);
  const height=rampLevel(24.1),drop=Math.sin(grade);
  const start=-5; // Leave room for the front axle below the crest.
  pad.name='Bennett’s Point launch';pad.userData.vital=true;
  pad.position.set(x,height,z);
  pad.rotation.set(grade,pointAngle,0,'YXZ');
  scene.add(pad);
  const pose={},ball=new T.Vector3();
  return {pad,spotters:[[3.04,-3.5],[4,-5.4],[3.45,-6.5]],
    ground(){
      pad.position.y=height+shore.y;
      // Camera and cradle read world coordinates before the scene draw.
      pad.updateWorldMatrix(false,false);
    },
    clearTrack(){pointTrack.value.set(0,0,0,0)},
    // A dry hull stays on its bunks until it slides off the trailer.
    // At high water the boat can lift before the winch lets go.
    lift(keel,seconds){
      const dry=T.MathUtils.smoothstep(keel,.04,.25);
      return 1-dry*(1-T.MathUtils.smoothstep(seconds,.9,2.8));
    },
    project(state,seconds=0){
      Object.assign(pose,state);
      // Stop with water near the rear hubs. At low tide the trailer
      // axle must still stop short of the submerged end of the slab.
      const wet=(pad.position.y+.51)/drop;
      const end=Math.min(zone.end,wet);
      const fraction=clamp((state.z-pullUpLimit)/(zone.end-pullUpLimit));
      pose.z=start+(end-start)*fraction;
      // The ramp ends before the water at low tide. Leave the trailer
      // parked and slide the hull across the last stretch as it floats.
      // At high tide the water can cover the bank collision boundary.
      // Carry the bow clear of it before the player takes the helm.
      pose.slide=clamp(Math.max(wet,1.8)-pose.z,0,5.1)*T.MathUtils.smoothstep(seconds,0,2.8);
      ball.set(pose.x,0,pose.z).applyMatrix4(pad.matrixWorld);
      pointTrack.value.set(ball.x,ball.z,pointAngle+pose.heading,pointAngle+pose.trailer);
      return pose;
    }
  };
}
// The last rendered hull includes tide, trailer angle and any free drift.
export function takeHelm(boat,model,solo){
  // Fleet admission may still be pending. Keep the boat at its home
  // position so the server can assign an unoccupied slip on arrival.
  if(!solo)return false;
  boat.x=model.position.x;
  boat.z=model.position.z;
  boat.yaw=-model.rotation.y;
  boat.speed=0;
  boat.rampExit={x:boat.x,z:boat.z};
  return true;
}

export function makeRamp({pad,ground,project,lift,clearTrack,spotters=[[3.04,-2],[5.51,2.41],[4.92,3.6]]}){
  const ramp=new T.Group(),guides=new T.Group();pad.add(ramp,guides);
  const parkPosition={...staging,z:staging.z+crest};
  const truck=expedition(ramp),trailer=hauler(ramp);
  let audience,water;
  const cradle=new T.Object3D();trailer.frame.add(cradle);
  cradle.position.set(0,cradleHeight,cradleZ);
  const eye=new T.Vector3(),look=new T.Vector3();
  const up=new T.Vector3(0,1,0),level=new T.Quaternion();
  function place(s,model,parked,finish){
    requestCrewFaces();
    ramp.visible=true;guides.visible=!parked;
    // Pivot the whole rig at the crest. Wheel, trailer and hitch spacing
    // stay identical in the level parking lot and on the sloping ramp.
    ramp.position.z=parked?-crest:0;
    ramp.rotation.x=parked?-pad.rotation.x:0;
    const body=truck(s,s.command??0);
    trailer.frame.userData.runoff=model?.userData.runoff??0;
    trailer.frame.position.set(s.x,0,s.z);trailer.frame.rotation.y=s.trailer;
    for(const w of trailer.wheels)w.rotation.x=s.z/.334;
    // Shallower runners settle lower between the same bunks.
    cradle.position.y=cradleHeight-(model?fitted(model).settle+fitted(model).sink:0);
    cradle.position.z=cradleZ+rollOff(s,finish)+(s.slide??0);
    ramp.updateMatrixWorld();
    if(model)cradle.matrixWorld.decompose(model.position,model.quaternion,model.scale);
    return body;
  }
  function park(t,model){
    water?.clear();
    ground(null,true,t,true);
    // Bennett’s Point has its own shorter slab. Inspect the boat right
    // where the driver finished pulling up, clear of the launch crew.
    if(project){
      place(project(towStart()),model,false,0);
      guides.visible=false;
    }else place(parkPosition,model,true,0);
    model.updateMatrixWorld();
  }
  function show(s,t,camera,model,view=2,finish=0,monitor=null){
    ground(s,false,t,true);
    const pose=project?project(s,finish):s;
    const body=place(pose,model,false,finish);
    audience??=spotters.map(([x,z],i)=>spectator(guides,x,z,i!==1));
    for(const watch of audience)watch(s,t);
    let buoy=T.MathUtils.smoothstep(s.z+1.6*finish,6.1,9.41);
    // Work from the hull's own waterline, wherever the model's origin rides.
    const {sink}=fitted(model);
    model.position.y+=sink;
    if(lift)buoy*=lift(model.position.y,finish);
    const splash=finish>0?Math.sin(7*finish)*Math.exp(-1.52*finish)*(s.soft?.064:.21):0;
    model.position.y=Math.max(.014,model.position.y)*(1-buoy)+.035*buoy*Math.sin(2*t)+splash-sink;
    // Take the pitch out as the hull rises. Keep the heading of this ramp.
    model.quaternion.slerp(level.setFromAxisAngle(up,pad.rotation.y+s.trailer),buoy);
    model.rotateX(-splash*.32);
    if(s.afloat&&s.setX!==undefined){
      model.position.x+=s.setX;model.position.z+=s.setZ;
      model.rotateOnWorldAxis(up,-s.swing);
    }
    model.updateMatrixWorld();
    if(runoff&&s.retrieving){
      water??=haulOut(ramp);
      water.update(s,pose,t,model);
    }else water?.clear();
    monitor?.aim(body,trailer.frame);
    const tall=camera.aspect<1,wide=camera.aspect>1.84;
    camera.fov=tall?61:wide?44:48;
    const drift=Math.min(1,finish*.64);
    const slide=pose.slide??0,z=pose.z+slide;
    if(view===1){
      // Look straight over the hitch with the stern pointing up the lane.
      eye.set(.005,tall?16.6:wide?21:19.35,z-(tall?6.4:7.82));
    }else if(view===2){
      eye.set(tall?3.1:6.8,tall?7.1:3.76,z+(tall?15.65:12.38));
    }else{
      eye.set(tall?-4.2:wide?-8.4:-8.95,tall?9.2:wide?4.6:4.8,z+(tall?-12.9:wide?-7.43:-8.16));
    }
    look.set(0,1.05,z+1.41+drift*2.23+.55*slide);
    if(view===1&&!tall)look.z-=1.12;
    if(tall){
      camera.fov=Math.min(85,61+Math.max(0,.49-camera.aspect)*110);
      look.y-=.52;
    }
    camera.position.copy(eye.applyMatrix4(ramp.matrixWorld));
    camera.lookAt(look.applyMatrix4(ramp.matrixWorld));camera.updateProjectionMatrix();
  }
  // The boat is now driven by the player. Leave the actual rig on the
  // grade without reparenting the hull or moving the chase camera.
  function wait(s,t){
    ground(s,false,t,true);
    place(project?project(s):s,null,false,0);
    for(const watch of audience)watch(s,t);
  }
  return {park,show,wait,hide(){water?.clear();ramp.visible=guides.visible=false;clearTrack()}};
}
