import * as T from 'three';
import {finish} from '../shapes.js';
import {contactsAt} from '../water-contacts.js';
import {inner,outer,gateWidth,drawSignal,matchRadius,bumperReach,boxReach,turnReach} from '../missions/errands.js';
import {farSize,shortView,seen} from './marks.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const buildTowline=()=>new T.Mesh(new T.CylinderGeometry(.062,.062,1,7),finish(0xf5cc68));

// Map a contacted waypoint to the visual float/rope kind that rebounds after impact.
function resolveStrikeKind(courseId,index){
  if(courseId==='pinball')return String(index+1);
  if(courseId==='ticket')return index?'17':'ticket';
  if(courseId==='stern'&&!index)return 'yellow';
  if(courseId==='butter')return index?'rose':'cake';
  if(courseId==='tow'&&!index)return 'rope';
  return undefined;
}

// Determine which side of the bow clipped the marker; fall back to alternating parity
// when the bow hits nearly dead-center.
function computeStrikeSide(at,player,index){
  const across=(at.x-player.x)*Math.cos(player.yaw)+(at.z-player.z)*Math.sin(player.yaw);
  return Math.abs(across)>.6?Math.sign(across):index%2?-1:1;
}

// Keep one reusable prop pool across restarts. Only active pieces are shown,
// and none becomes visible until introduce() finishes warming its shaders.
function createPropPool(scene,kit,introduce){
  const {uncover,shorebird,splash,couple,drawLine,gold,marker,party,ring,skiff}=kit;
  const root=new T.Group(),pieces=new Map(),ready=new Set(),queue=[],beats=[];
  root.name='Saturday jobs';
  root.userData.urgent=1;
  root.visible=false;
  scene.add(root);

  let busy=false,ahead=0;

  // Only the last struck float has birds in flight. Reuse three gull beats
  // and one cormorant beat across floats. Perched birds never advance them.
  function birdAt(diver,j){
    return shorebird(diver,kit,beats[diver?3:j]??=kit.wingBeat());
  }

  // Drain shader-warm requests one prop at a time so phone frames stay responsive.
  async function meet(){
    if(busy)return;
    busy=true;
    while(queue.length){
      const {obj,meshes}=queue.shift();
      await introduce(scene,meshes).catch(error=>console.warn('A Saturday prop will compile on demand',error));
      ready.add(obj);
    }
    busy=false;
  }

  function own(key,build,parent=root,soon=false){
    let obj=pieces.get(key);
    if(obj)return obj;
    obj=build();
    obj.name=key;
    pieces.set(key,obj);
    if(introduce){
      const meshes=[];
      obj.traverse(o=>{if(o.isMesh)meshes.push(o)});
      // Keep this draw ahead of old requests, in order: the current
      // buoy, its birds, then the next buoy. A stack showed them backwards.
      queue.splice(soon?ahead++:queue.length,0,{obj,meshes});
      void meet();
    }else ready.add(obj);
    parent.add(obj);
    return obj;
  }

  function show(key,build,parent=root){
    const obj=own(key,build,parent,true);
    obj.visible=ready.has(obj);
    return obj;
  }

  // Between them these use every kind of surface in the nine jobs. Build one
  // at a time while the player is free boating.
  const samples=[
    ['Saturday skiff',skiff],
    ['Float 1',()=>marker('1')],
    ['Gull 1',()=>birdAt(false,0)],
    ['Gull 1 mate 1',()=>birdAt(false,1)],
    ['Gull 1 mate 2',()=>birdAt(false,2)],
    ['Gull 2 mate 1',()=>birdAt(true,1)],
    ['Float rose',()=>marker('rose')],
    ['Wedding pennants',party,'Saturday skiff'],
    ['Towline',buildTowline],
    ['Float ticket',()=>marker('ticket')],
    ['Ring '+boxReach+' '+gold,()=>ring(boxReach,gold)],
    ['Fender spray',splash],
    ['Earl and Dot',()=>couple(false),'Saturday skiff'],
    ['Practice draw',drawLine],
    ['Open mic',()=>kit.radioAerial(),'Saturday skiff'],
    ['Ruthie on the front page',()=>kit.newspaper()]
  ];

  function prepare(){
    if(!introduce||busy||!samples.length)return;
    uncover();
    const [key,build,parent]=samples.shift();
    own(key,build,parent&&pieces.get(parent)).visible=false;
  }

  function beginFrame(){
    ahead=0;
    for(const piece of pieces.values())piece.visible=false;
  }

  return {
    root,
    birdAt,
    show,
    prepare,
    beginFrame,
    get:key=>pieces.get(key)
  };
}

// June lifts the finder for the last two seconds. Aim at the actual
// front bench in this boat and this tide, then ease back to the helm.
function framePhotoBench(ship,focus,camera,aim,span){
  if(!focus||!ship?.visible)return;
  const f=T.MathUtils.smoothstep(focus,0,1);
  ship.updateMatrix();
  span.set(0,1.26,-1.74).applyMatrix4(ship.matrix);
  const height=Math.max(2.28,2.56/camera.aspect);
  const lens=2*Math.atan(height/(2*span.distanceTo(camera.position)))*180/Math.PI;
  camera.fov*=Math.min(1,lens/camera.fov)**f;
  aim.lerp(span,f);
}

// Position a floating water target ring slightly above the local wave height.
function placeHalo(frame,at,r,color=frame.kit.gold,key='Ring',width){
  const loop=frame.pool.show(key+' '+r+' '+color,()=>frame.kit.ring(r,color,width));
  loop.position.set(at.x,frame.surface(at.x,at.z)+.105,at.z);
}

// Position gulls and cormorants either resting on the float board or flying
// outward in a staggered launch after a bow strike.
function placePerchedBirds(frame,prop,at,kind,seed,perch,count,angle,size,y,strike){
  const {pool,clock}=frame;
  const yellow=kind==='yellow';
  const age=strike?.age??0,yaw=strike?.yaw??0;
  prop.updateMatrix();
  for(let j=0;j<count;j++){
    const side=(seed+j)%2===0?-1:1,diver=(seed+j*3)%5===0;
    const bird=pool.show('Gull '+kind+(j?' mate '+j:''),()=>pool.birdAt(diver,j));
    const x=yellow?0:(j-(count-1)*.5)*(count===2?.92:.699);
    const phase=seed+j*7,air=age-.095*j;
    bird.scale.setScalar(size);
    if(!strike||air<0){
      if(!prop.visible)bird.visible=false;
      bird.position.set(x,perch,0).applyMatrix4(prop.matrix);
      bird.rotation.set(prop.rotation.x,-1.57*side+angle+.15*j,prop.rotation.z,'YXZ');
      bird.userData.pose(clock,phase);
      continue;
    }
    const depart=1-Math.exp(-air*4.8);
    const forward=air*(2.9+Math.min(15,strike.speed)*.72+j*.76);
    const out=side*air*(6.2+air*2.5+j*.82);
    bird.position.set(at.x+x*size*Math.cos(angle)+forward*Math.sin(yaw)+out*Math.cos(yaw),
      y+perch*size-.54*depart+air*(.52+.21*Math.sin(phase)+.39*air+.33*j)+.058*Math.sin(12.1*air),
      at.z-x*size*Math.sin(angle)-forward*Math.cos(yaw)+out*Math.sin(yaw));
    bird.rotation.set(.14*depart,-yaw-side*(1.64-.76*depart),side*.36*Math.sin(air*3),'YXZ');
    bird.userData.pose(clock,phase,air);
  }
}

// Render one floating errand marker (numbered float, ticket crate, yellow buoy,
// cake or rose), including approach heading latch, bow-clip recoil, flock and spray.
function placeFloat(frame,at,kind,strike,empty=false){
  const {pool,kit,player,camera,surface,scale,t,clock,heading}=frame;
  if(!seen(at,player))return;
  const yellow=kind==='yellow',crate=kind==='ticket'||kind==='17'||kind==='71';
  const perched=yellow||crate||Number(kind)>0;
  const key=kind==='rose'&&strike?'Spent rose':'Float '+kind;
  const prop=yellow?pool.show('Yellow float',()=>kit.buoy(kit.gold)):pool.show(key,()=>kit.marker(kind));
  if(kind==='cake')prop.userData.decorate(0);

  const d=distance(at,camera.position),y=surface(at.x,at.z);
  // Real size up close. Farther off it grows, so the next number reads from the helm.
  const size=farSize(d,yellow?58:36,.64,scale);
  // Face the approach once, then let the driver go around the back.
  if(!heading.has(at))heading.set(at,Math.atan2(player.x-at.x,player.z-at.z));
  const angle=heading.get(at);
  prop.userData.wind?.(clock);

  const age=strike?.age??0,bend=Math.sin(age*9)*Math.exp(-age*2.16);
  // The fender kicks to the side of the bow that clipped it, dips, then
  // rights itself. Don't let the camera pull a spent marker along.
  const recoil=(1-Math.exp(-age*8))*Math.exp(-age*.94);
  const shove=recoil*6.85*(strike?.side??1),yaw=strike?.yaw??0;
  const lift=strike?-.69*bend:.043*Math.sin(clock*2.56);
  prop.position.set(at.x+shove*Math.cos(yaw)+recoil*Math.sin(yaw),y+lift*size,
    at.z+shove*Math.sin(yaw)-recoil*Math.cos(yaw));
  prop.rotation.set(.052*Math.sin(t*1.4)+.21*bend,angle,
    .048*Math.sin(t*1.08)-bend*(strike?.side??1)*.86,'YXZ');
  prop.scale.setScalar(size);
  const {contacts}=frame;
  if(contacts&&prop.visible){
    const radius=yellow?.68:crate?.74:kind==='rose'?.55:kind==='cake'?1.29:1.34;
    const wet=1-T.MathUtils.smoothstep(lift,.08,crate?.35:.23);
    contacts.add(prop.position.x,prop.position.z,radius*size,wet,at,crate?.47*size:0,Math.PI/2-angle);
  }

  if(!perched||empty)return;
  const seed=Number(kind)||(yellow?6:kind==='ticket'?8:7);
  const perch=yellow?3.081:crate?2.889:2.81;
  // A cormorant sometimes claims a whole end of the board. The last
  // bird off pauses a beat, then banks in the other direction.
  const count=yellow?1:seed%3===1?3:2;
  placePerchedBirds(frame,prop,at,kind,seed,perch,count,angle,size,y,strike);
  if(strike&&age<1.85){
    const spray=pool.show('Fender spray',kit.splash);
    spray.position.set(at.x,y+.073,at.z);
    spray.userData.spread(age,camera);
  }
}

// Render the port/starboard buoy pair framing a gate waypoint.
function placeGatePosts(frame,at,color){
  const {pool,kit,camera,surface,scale,t}=frame;
  const cos=Math.cos(at.yaw),sin=Math.sin(at.yaw);
  for(const i of [-1,1]){
    const post=pool.show('Post '+i+' '+color,()=>kit.buoy(color));
    const x=at.x+i*gateWidth*cos,z=at.z+i*gateWidth*sin;
    post.position.set(x,surface(x,z),z);
    post.scale.setScalar(Math.min(3,farSize(distance(at,camera.position),70,.57,scale)));
    post.rotation.z=.07*Math.sin(t*1.67+i);
    if(post.visible)frame.contacts?.add(x,z,.68*post.scale.x);
  }
}

// Position the shared Saturday skiff and mount job-specific passengers or rigging.
function placeSkiff(frame,job,at,yaw,bow=false){
  const {pool,kit,surface,t}=frame;
  const {id,index,work}=job;
  const ship=pool.show('Saturday skiff',kit.skiff);
  const shift=bow?3.22:0;
  ship.position.set(at.x-shift*Math.sin(yaw),surface(at.x,at.z)+.048*Math.sin(1.92*t),at.z+shift*Math.cos(yaw));
  ship.rotation.set(.018*Math.cos(1.9*t),-yaw,.04*Math.sin(t*1.47),'YXZ');
  if(ship.visible)frame.contacts?.add(ship.position.x,ship.position.z,1.01,1,ship,1.92,yaw,5);

  if(id==='tow'){
    const dog=pool.show('Tater',kit.tater,ship);
    dog.position.set(-.191,.586,-2.01);
    dog.scale.setScalar(1.28);
    dog.rotation.y=.94+.16*Math.sin(1.6*t);
    dog.userData.wag(t,index>0);
  }
  if(id==='photo'||id==='wedding'){
    const wedding=id==='wedding';
    const people=pool.show(wedding?'Newlyweds':'Earl and Dot',()=>kit.couple(wedding),ship);
    people.userData.pose(work.hold);
  }
  if(id==='wedding')pool.show('Wedding pennants',kit.party,ship);
  if(id==='paper')pool.show('Sunday bundle',kit.sundayStack,ship);
  if(id==='radio'){
    const mast=pool.show('Open mic',kit.radioAerial,ship);
    mast.userData.keyed(work.heard||work.nextPing-t>1.34-1.32*work.signal);
  }
}

// Arc the Sunday front page from the delivery skiff across to the player's helm.
function placeNewspaperHandoff(frame,work){
  const {pool,kit,player,camera,surface,t}=frame;
  const page=pool.show('Ruthie on the front page',kit.newspaper);
  const amount=T.MathUtils.smoothstep(work.hold,.49,3);
  const a=work.boat;
  const x=T.MathUtils.lerp(a.x-1.07*Math.cos(a.yaw),player.x+1.19*Math.cos(player.yaw),amount);
  const z=T.MathUtils.lerp(a.z-1.07*Math.sin(a.yaw),player.z+1.19*Math.sin(player.yaw),amount);
  page.position.set(x,surface(x,z)+1.69+2.31*Math.sin(Math.PI*amount),z);
  const yaw=Math.atan2(camera.position.x-x,camera.position.z-z);
  page.rotation.set(.23*Math.cos(t*5.29),yaw+.24*Math.sin(t*4.6),-.36+.61*amount,'YXZ');
  page.scale.setScalar(1.04);
}

// Stretch and orient the towline cylinder between the ring and the towed skiff bow.
function placeTowline(frame,a,b){
  const {pool,surface,up,span}=frame;
  const line=pool.show('Towline',buildTowline);
  const ay=a.y+.12,by=surface(b.x,b.z)+.83;
  span.set(b.x-a.x,by-ay,b.z-a.z);
  line.position.set((a.x+b.x)/2,(ay+by)/2,(a.z+b.z)/2);
  line.scale.y=span.length();
  line.quaternion.setFromUnitVectors(up,span.normalize());
}

// Follow the cooler's lid, including hull trim and waves. The first
// bounce brings the cake aboard. Only a missed flag costs a flower.
function placeCarriedCake(frame,lost){
  const {pool,kit,player,surface,locker,hit,span}=frame;
  if(!locker)return;
  const cake=pool.show('Float cake',()=>kit.marker('cake'));
  const pickup=hit?.kind==='cake';
  const u=pickup?T.MathUtils.smoothstep(hit.age,0,1.04):1;
  cake.position.set(0,3.027,0).applyMatrix4(locker.matrixWorld);
  locker.getWorldQuaternion(cake.quaternion);
  if(pickup&&u<1){
    const a=hit.at;
    span.set(a.x,surface(a.x,a.z),a.z);
    cake.position.lerp(span,1-u);
    // Bring it over the port rail, clear of the bimini and the helm.
    const arc=4*u*(1-u);
    cake.position.x-=Math.cos(player.yaw)*2.96*arc;
    cake.position.z-=Math.sin(player.yaw)*2.96*arc;
    cake.position.y+=arc*2.38;
    cake.rotateZ(.13*Math.sin(2*Math.PI*u));
  }
  const settling=hit?.kind==='rose'?Math.sin(hit.age*12)*Math.exp(-hit.age*2.8):0;
  cake.rotateZ(settling*(hit?.scored?.16:.73));
  cake.scale.setScalar(1-.774*u);
  cake.userData.decorate(lost,hit?.kind==='rose'&&!hit.scored?hit.age:2);
}

// --- Per-errand scene drawers ---

function drawTicketErrand(frame,job){
  const {index,course,p}=job;
  if(!index){
    placeFloat(frame,p,'ticket');
    placeHalo(frame,p,boxReach);
    return;
  }
  placeFloat(frame,p,'17');
  placeFloat(frame,course.other,'71');
  placeHalo(frame,p,boxReach);
  placeHalo(frame,course.other,boxReach,frame.kit.gold,'Other');
}

function drawWeddingErrand(frame,job){
  const {start,p}=job;
  placeSkiff(frame,job,p,start.yaw+1.09);
  placeHalo(frame,p,outer,frame.kit.gold,'Outer',1.2);
  placeHalo(frame,p,inner,frame.kit.cream);
}

function drawButterErrand(frame,job){
  const {index,p,run}=job;
  if(index)placeCarriedCake(frame,index-run.score);
  placeFloat(frame,p,index?'rose':'cake');
  placeHalo(frame,p,14);
}

function drawSternErrand(frame,job){
  const {index,marks}=job;
  const at=marks[0];
  if(!frame.hit)placeFloat(frame,at,'yellow',null,index>0);
  placeHalo(frame,at,turnReach,index?frame.kit.cream:frame.kit.gold);
  placeGatePosts(frame,marks[1],index?frame.kit.mint:frame.kit.cream);
}

function drawPaperErrand(frame,job){
  const {work}=job;
  placeSkiff(frame,job,work.boat,work.boat.yaw);
  placeNewspaperHandoff(frame,work);
  placeHalo(frame,work.target,matchRadius);
}

function drawPinballErrand(frame,job){
  const {index,marks,p}=job;
  placeFloat(frame,p,String(index+1));
  placeHalo(frame,p,bumperReach);
  if(marks[index+1])placeFloat(frame,marks[index+1],String(index+2));
}

function drawBridgeErrand(frame,job){
  const {pool,kit,surface,t,clock}=frame;
  const {index,p}=job;
  const {open,lift}=drawSignal(t,index);
  for(const s of [-1,1]){
    const pile=pool.show('Draw tower '+s+' '+open,()=>kit.tower(open));
    const x=p.x+s*gateWidth*Math.cos(p.yaw),z=p.z+s*gateWidth*Math.sin(p.yaw);
    pile.position.set(x,surface(x,z),z);
    pile.rotation.y=-p.yaw;
    if(frame.contacts&&pile.visible)for(const dx of [-.57,.57])
      frame.contacts.add(x+dx*Math.cos(p.yaw),z+dx*Math.sin(p.yaw),.28,.65);
  }
  const line=pool.show('Practice draw',kit.drawLine);
  line.rotation.x=.092*Math.sin(clock*2.8);
  line.position.set(p.x,surface(p.x,p.z)+2.08+lift*6.1,p.z);
  line.rotation.y=-p.yaw;
}

function drawTowErrand(frame,job){
  const {pool,kit,player,surface,hit,t}=frame;
  const {index,marks,work,p}=job;
  // Lead the rope off the starboard quarter, clear of the motor.
  const sin=Math.sin(player.yaw),cos=Math.cos(player.yaw);
  const hitch={x:player.x-2.8*sin+.94*cos,z:player.z+2.8*cos+.94*sin};
  placeSkiff(frame,job,work.boat,work.boat.yaw,true);
  const u=index?(hit?.kind==='rope'?T.MathUtils.smoothstep(hit.age,0,.88):1):0;
  const lifering=pool.show('Tow ring',kit.floatRing);
  const x=T.MathUtils.lerp(marks[0].x,hitch.x,u),z=T.MathUtils.lerp(marks[0].z,hitch.z,u);
  lifering.position.set(x,surface(x,z)+.07+.61*u+Math.sin(Math.PI*u)*1.58,z);
  lifering.rotation.set(.074*Math.sin(t*2.1)+.59*u,-player.yaw,.133*Math.sin(t*1.7));
  lifering.scale.setScalar(1.44-u*1.027);
  if(lifering.visible&&u<.02)frame.contacts?.add(x,z,.82*lifering.scale.x,.5,lifering);
  placeTowline(frame,lifering.position,work.boat);
  if(index)placeGatePosts(frame,p,kit.gold);
  else placeHalo(frame,p,13);
}

function drawRadioErrand(frame,job){
  const {start,work,p}=job;
  if(seen(p,frame.player))placeSkiff(frame,job,p,start.yaw-.73);
  if(work.heard||frame.t>28)placeHalo(frame,p,19);
}

function drawPhotoErrand(frame,job){
  const {start,work,p,run}=job;
  placeSkiff(frame,job,work.boat,start.yaw+Math.PI-.42);
  if(run)placeHalo(frame,p,14,work.hold?frame.kit.mint:frame.kit.gold);
}

const ERRAND_DRAWERS={
  ticket:drawTicketErrand,
  wedding:drawWeddingErrand,
  butter:drawButterErrand,
  stern:drawSternErrand,
  paper:drawPaperErrand,
  pinball:drawPinballErrand,
  bridge:drawBridgeErrand,
  tow:drawTowErrand,
  radio:drawRadioErrand,
  photo:drawPhotoErrand
};

// Keep one pool across restarts. Only the pieces in use are submitted to the
// renderer, and none is shown until introduce() has its shaders ready. All of
// them together froze an iPhone 13 mini for seconds as the first job began.
export function errandMarks(scene,kit,introduce){
  const pool=createPropPool(scene,kit,introduce);
  const up=new T.Vector3(0,1,0),span=new T.Vector3(),heading=new Map();
  // Record the strike once, in simulation time. The last rebound outlives
  // the run so the fifth bird can take off under the result, even at idle.
  let hit,photo,focus=0,clock=0;
  // Reuse one frame-state record across draws to avoid per-frame allocations.
  const frame={
    pool,kit,up,span,heading,
    contacts:contactsAt(scene),
    player:null,camera:null,surface:null,locker:null,hit:null,scale:1,t:0,clock:0
  };
  const job={id:'',index:0,work:null,course:null,marks:null,start:null,p:null,run:null};

  function contact(run,index,player,scored=true){
    const {course,elapsed}=run;
    if(course.id==='photo'){
      photo={run,age:0};
      return;
    }
    const kind=resolveStrikeKind(course.id,index);
    if(!kind)return;
    const at=course.marks[index];
    const side=computeStrikeSide(at,player,index);
    hit={at,kind,yaw:player.yaw,side,speed:Math.abs(player.speed),elapsed,age:0,scored,lost:run.index-run.score};
  }

  function tick(dt,run){
    clock+=dt;
    if(hit&&(hit.age+=dt)>3.8)hit=null;
    if(photo&&(photo.age+=dt)>4.5)photo=null;
    const aim=run?.course.id==='photo'&&run.work.hold>0||photo&&photo.age<.14;
    focus=T.MathUtils.clamp(focus+(aim?dt/1.16:-dt/.52),0,1);
  }

  function clear(){
    hit=photo=null;
    focus=0;
    heading.clear();
  }

  function compose(camera,aim){
    framePhotoBench(pool.get('Saturday skiff'),focus,camera,aim,span);
  }

  function draw(run,player,camera,surface,height,locker){
    pool.root.visible=!!(run||hit||photo);
    if(!pool.root.visible)return;
    pool.beginFrame();
    kit.uncover();
    frame.player=player;
    frame.camera=camera;
    frame.surface=surface;
    frame.locker=locker;
    frame.hit=hit;
    frame.scale=shortView(camera,height);
    frame.t=run?.elapsed??(photo?photo.run.elapsed+photo.age:hit.elapsed+hit.age);
    frame.clock=clock;

    if(hit&&hit.kind!=='cake'&&hit.kind!=='rope')placeFloat(frame,hit.at,hit.kind,hit);
    if(!run&&hit?.kind==='rose')placeCarriedCake(frame,hit.lost);
    if(!run&&!photo)return;

    const active=run??photo.run;
    const {index,work,course}=active;
    job.id=course.id;
    job.index=index;
    job.work=work;
    job.course=course;
    job.marks=course.marks;
    job.start=course.start;
    job.p=course.marks[index];
    job.run=run;
    ERRAND_DRAWERS[course.id]?.(frame,job);
  }

  return {draw,prepare:pool.prepare,contact,clear,tick,compose};
}
