// One skinned draw per animal. The rig lives inside its existing camera target.
// The encounter owns the path, tide, dive, and contact with the hull.
import {BufferAttribute,DetachedBindMode,LoadingManager,Sphere,Vector3,Vector4} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {describe} from './finishes.js';
import {hazed,air} from './air.js';
import {clamp,randomSeed} from './math.js';

const {sin,cos}=Math;

// Resolve the named joints once per actor. A wing beat alone would
// otherwise rebuild and look up 22 bone names in each frame.
function jointsFor(skeleton,kind){
  const b=Object.fromEntries(skeleton.bones.map(bone=>[bone.name,bone]));
  if(kind==='gator'||kind==='dolphin'){
    b.spine=Array.from({length:kind==='gator'?9:7},(_,i)=>b['spine'+i]);
  }
  if(kind!=='gator')b.sides=[-1,1].map(s=>{
    if(kind==='dolphin')return {s,fin:b['pectoral'+s]};
    const arm=b['arm'+s];
    if(kind==='turtle')return {s,arm,hand:b['hand'+s],foot:b['foot'+s]};
    const quills=Array.from({length:6},(_,i)=>b['quill'+s*(i+1)]);
    return {s,arm,elbow:b['elbow'+s],wrist:b['wrist'+s],tip:b['tip'+s],fan:b['fan'+s],quills};
  });
  return b;
}

function gator(b,t,slot){
  // Lateral wave. The head stays quiet as the crest runs down the tail.
  const phase=3.27*t+slot*1.36;
  for(let i=0;i<b.spine.length;i++){
    const pulse=phase-i*.64;
    b.spine[i].rotation.y=(.019+.021*i)*sin(pulse)+.026*sin(phase*.31-i*.4);
  }
  b.body.rotation.y=.013*cos(phase);
}

const lengthOf=slot=>slot===2?.89:slot===1?.962:1;

function dolphin(b,t,slot){
  // Roll over the crest, then flick the flukes. Even between breaths the
  // peduncle is moving. The three swimmers have slightly different cadences.
  const phase=2.46*t+.71*slot,beat=t*(9.84+.24*slot)+1.87*slot;
  for(let i=0;i<b.spine.length;i++){
    const bend=(.051+.021*i)*sin(beat-.67*i);
    const arch=.077*cos(phase-.21*i);
    b.spine[i].rotation.x=bend-arch;
  }
  b.spine6.rotation.x+=.23*cos(beat-3.98);
  b.body.rotation.z=.038*sin(phase+slot);
  b.body.scale.setScalar(lengthOf(slot));
  for(const {s,fin} of b.sides){
    fin.rotation.z=s*(.11*cos(phase)+.067*sin(beat*.5+s));
    fin.rotation.y=s*(.095+.072*cos(phase-.2));
  }
}

function turtle(b,t){
  const lift=clamp(.44+.73*sin(2.3*t-.45)),breath=lift*lift*(3-2*lift);
  b.neck.rotation.x=.215*breath-.058;
  b.head.rotation.x=.172*breath-.063+.022*sin(4.6*t-.9);
  b.head.rotation.y=.149*sin(.93*t)+.044*cos(2.1*t);
  for(const {s,arm,hand,foot} of b.sides){
    // The longer power stroke sweeps back. Fold, pitch edge-on and
    // recover with the wrist following the upper arm through the turn.
    const phase=2.64*t+.087*s+.32*sin(1.43*t);
    const a=phase+.36*cos(phase);
    arm.rotation.set(.22*cos(a),s*(.15-.374*cos(a)),-s*(.351*sin(a)-.064),'YZX');
    hand.rotation.set(.19*cos(a-.6),s*.18*cos(a-.39),-s*(.189*sin(a-.83)-.067),'YZX');
    foot.rotation.x=.174*sin(phase-.57+s*.21);
  }
}

function eagle(b,t){
  // The leading edge drives the stroke. Flex and pitch travel outward,
  // then the wrist folds a little on recovery. Let the bird coast between
  // bursts, leveling its gaze while it banks.
  const beat=t*11.42,flap=clamp(.49+1.54*sin(t*1.28)),lift=.028*cos(3.25*t);
  b.head.rotation.set(-.133*sin(.267*t)-.06,-.135+.146*sin(t*1.28),-.12-.165*cos(t*.534));
  b.tail.rotation.x=.088*cos(1.32*t)+flap*.12*sin(beat-.6);
  b.tail.rotation.y=.067*sin(.96*t);
  // Wind combs the shorter neck feathers as the head moves against it.
  b.ruff.rotation.set(.052*sin(t*16.1)+.047*flap*sin(beat-1.7),.031*cos(t*13.3),.028*cos(9.45*t));
  for(const {s,arm,elbow,wrist,tip,fan,quills} of b.sides){
    const wind=lift+.015*sin(5.39*t+s);
    const fold=flap*(.5+.5*cos(beat-.39));
    arm.rotation.z=-s*(.028+wind+.411*flap*sin(beat));
    elbow.rotation.set(.08*flap*cos(beat),s*.178*fold,-s*(.104*flap*sin(beat-.71)-.013));
    wrist.rotation.set(.146*flap*cos(beat-.68),-s*.21*fold,-s*(.25*flap*sin(beat-1.74)-.064+wind));
    tip.rotation.z=-s*(.108*flap*sin(beat-2.28)+.041*cos(t*2.12));
    fan.rotation.y=s*(.038*lift+.104*fold+.054*sin(t*1.334));
    // Slots open under load. The outer primaries bend and recover one
    // after another, with a little independent motion at gliding speed.
    for(let i=0;i<quills.length;i++){
      const vane=quills[i],lag=beat-2.04-.207*i;
      const flutter=.041*sin(t*(14.5-i*.39)+1.42*i+.41*s);
      vane.rotation.z=s*(.051+flutter+.117*flap*sin(lag));
      vane.rotation.x=.052*cos(lag)*flap+.53*flutter;
      vane.rotation.y=s*(i-2.5)*(.014-.029*fold);
    }
  }
}
const motions={gator,dolphin,turtle,eagle};

// The crossing adds the dive to the local wave height. Recover that
// height in the animal's own time, including when the camera pauses.
const dip=(kind,t,slot)=>kind==='dolphin'?-.295-.39*cos(2.46*t+.71*slot):
  kind==='turtle'?-.032+.032*sin(2.3*t):0;

// Resolve just this loader's maps. A phone never downloads the large
// atlas before asking for the small one.
export function pictures(size){
  const manager=new LoadingManager();
  if(size)manager.setURLModifier(url=>url.replace(/\/specimens\/([\w-]+\.webp)$/,'/specimens/'+size+'/$1'));
  return new GLTFLoader(manager);
}

// The model's ordinary glTF index stays intact for editors. In the game
// append the light index once. Set the draw range per actor and per camera,
// even when the reflection and the viewfinder share this geometry.
async function ranges(mesh,parser){
  const g=mesh.geometry,index=g.userData.distant;
  if(index===undefined)return;
  const far=await parser.getDependency('accessor',index),near=g.index;
  const full=near.count,light=far.count;
  const both=new Uint16Array(full+light);
  both.set(near.array);both.set(far.array,full);
  g.setIndex(new BufferAttribute(both,1));
  g.setDrawRange(0,full);
  const origin=new Vector3(),eye=new Vector3();
  g.boundingBox.getSize(origin);
  const span=Math.max(origin.x,origin.y,origin.z);
  return function(renderer,scene,camera){
    // Use the lighter mesh below about one seventh of the frame height.
    // A narrower field of view brings the detail back.
    const range=3.5*span*camera.projectionMatrix.elements[5];
    origin.setFromMatrixPosition(this.matrixWorld);
    eye.setFromMatrixPosition(camera.matrixWorld);
    if(camera.isPerspectiveCamera&&origin.distanceToSquared(eye)>range*range)
      g.setDrawRange(full,light);
    else g.setDrawRange(0,full);
  };
}

// One geometry, one set of mipmaps and independent bone palettes for
// the pod and dock. Keep the same target while changing its contents.
export async function specimen(kind,introduce,loader=pictures()){
  const {scene,parser}=await loader.loadAsync(new URL('specimens/'+kind+'.glb',import.meta.url).href);
  const mesh=scene.getObjectByProperty('isSkinnedMesh',true);
  const {material,geometry}=mesh;
  const poses=new Map(),move=motions[kind];
  function release(){
    for(const [root,actor] of poses){
      actor.skin.removeFromParent();
      if(actor.original.length)root.add(...actor.original);
      actor.skeleton.dispose();
    }
    poses.clear();
    mesh.skeleton.dispose();
    geometry.dispose();
    material.dispose();
    for(const map of new Set([material.map,material.normalMap,material.roughnessMap,material.metalnessMap])){
      map?.dispose();
      map?.image?.close?.();
    }
  }
  let select;
  try{
    if(!material.map||!material.normalMap||!material.roughnessMap)throw Error('Incomplete wildlife surface');
    geometry.setAttribute('thin',geometry.getAttribute('_thin'));
    geometry.deleteAttribute('_thin');
    // glTF puts roughness and metalness in one picture. Nothing in this
    // material is metal, including the eyes.
    material.metalnessMap=null;
    describe(hazed(material),{flesh:'wildlife'});
    mesh.bindMode=DetachedBindMode;
    mesh.receiveShadow=true;
    // Keep the full sweep of a wing or the tail in view.
    mesh.boundingSphere=new Sphere(new Vector3(),kind==='gator'?2.1:1.52);
    select=await ranges(mesh,parser);
    await introduce([mesh]);
  }catch(error){
    release();
    throw error;
  }
  function pose(root,t,slot=0,water=root.position.y-dip(kind,t,slot)){
    let actor=poses.get(root);
    if(!actor){
      const skin=clone(scene).getObjectByProperty('isSkinnedMesh',true);
      const {skeleton}=skin;
      if(select)skin.onBeforeRender=select;
      const motion=skin.userData.motion=new Vector4();
      actor={skin,skeleton,motion,joints:jointsFor(skeleton,kind),original:root.children.slice()};
      poses.set(root,actor);
      root.clear();
      // Work in the animal's own coordinates. Three updates a skeleton
      // once per animation frame even if the game renders another pose
      // for a different view. Only the mesh follows the world transform.
      root.add(skin);
    }
    const {joints,skeleton}=actor;
    move(joints,t,slot);
    // Close briefly during a glance. The socket stays fixed to the skull.
    const glance=kind==='eagle'?3.67:kind==='turtle'?4.78:kind==='gator'?5.44:4.14;
    const blink=clamp(1-Math.abs((t+slot*.63)%glance-glance+.154)/.11);
    const closed=blink*blink*(3-2*blink);
    const membrane=kind==='eagle'||kind==='gator';
    joints.lid.scale.y=1-(membrane?.29:.934)*closed;
    actor.motion.set(t,water,closed,slot);
    joints.body.updateMatrixWorld(true);
    skeleton.update();
  }
  pose.dispose=release;
  return pose;
}

// The two lips of a dolphin's bow wave throw short arcs of spray. Solve
// each drop from the time it left the water so a paused photo stays still.
// A single instanced draw serves the entire pod and sits out between dives.
export function spray(scene,introduce,particles){
  const roll=randomSeed(458);
  const jets=Array.from({length:172},(_,i)=>({
    side:i%2?-1:1,delay:.46*roll(),speed:.41+.98*roll(),
    along:roll()*.68-.951,splay:.11+roll()*.82,size:.0034+.011*roll()**2
  }));
  const breath=Array.from({length:91},(_,i)=>({
    mist:i<25,delay:.144*roll(),speed:.72+.58*roll(),seed:1+roll()*63,
    dx:roll()-.5,dz:roll()-.5,size:.0023+.0047*roll()
  }));
  const limit=3*(jets.length+breath.length);
  const center=new particles.Attribute(new Float32Array(limit*3),3);
  const style=new particles.Attribute(new Float32Array(limit*3),3);
  const drops=particles.breath(center,style,air.night);
  drops.name='Bow spray';
  drops.visible=false;
  introduce([drops]).then(()=>scene.add(drops))
    .catch(error=>console.warn('Dolphin spray unavailable',error));
  // Keep a single emitter. Each pass sets its origin and heading to the
  // next swimmer, then writes the bow wave and the breath into one buffer.
  const origin=new Vector3(),across=new Vector3();
  let total=0;
  function drop(side,aft,h,width,opacity,cloud=0){
    const i=total++*3;
    center.array[i]=origin.x+across.x*side-across.z*aft;
    center.array[i+1]=origin.y+h;
    center.array[i+2]=origin.z+across.z*side+across.x*aft;
    style.array[i]=width;style.array[i+1]=opacity;style.array[i+2]=cloud;
  }
  return function update(poses=[]){
    total=0;
    for(let i=0;i<poses.length;i++){
      const p=poses[i];
      if(!p.visible||p.turtle||!p.ripple)continue;
      const {age,yaw}=p;
      across.set(cos(yaw),0,sin(yaw));
      // Remove the dive to recover the wave. The whole spray follows
      // the animal underwater on an impact or an early exit.
      const phase=2.46*age+.71*i,length=lengthOf(i);
      origin.set(p.x,p.y-dip('dolphin',age,i),p.z);
      for(const j of jets){
        const t=(age+j.delay+i*.076)%.46;
        const wave=phase-2.46*t;
        const power=clamp(.521-1.152*cos(wave));
        const rise=j.speed*power*(.82+.61*Math.abs(sin(wave)));
        const h=t*(rise-4.905*t);
        if(h<.001)continue;
        const aft=j.along*length+t*3.68+.196*cos(wave);
        const side=j.side*((.119+.077*power)*length+j.splay*t);
        drop(side,aft,h,j.size,.71*clamp(2*p.ripple)*clamp(h*109));
      }
      // A quick breath just after the blowhole clears the surface. The
      // fine mist loses forward speed sooner than the heavy droplets.
      const since=(phase%(Math.PI*2)-1.88)/2.46;
      if(since<=0||since>.61)continue;
      for(const j of breath){
        const t=since-j.delay;
        if(t<=0||t>=.453)continue;
        const birth=phase-2.46*t;
        const pitch=.211*sin(birth),tilt=.07*sin(age-t);
        const y=.239*cos(tilt);
        const above=dip('dolphin',age-t,i)+length*(y*cos(pitch)+.611*sin(pitch));
        if(above<.012)continue;
        const drag=j.mist?9:2.1;
        const airTime=(1-Math.exp(-drag*t))/drag;
        const rise=j.mist?3.68*j.speed*airTime:t*(2.42*j.speed-4.905*t);
        const side=-.239*length*sin(tilt)+j.dx*(.022+airTime*.89)+t*.143;
        const aft=length*(y*sin(pitch)-.611*cos(pitch))+4.25*(t-airTime)+j.dz*airTime;
        const fade=clamp(1-t/.453)*clamp(t*64);
        drop(side,aft,above+rise,j.mist?.047+.61*t:j.size,fade*(j.mist?.149:.72),j.mist?j.seed:0);
      }
    }
    drops.visible=total>0;
    drops.geometry.instanceCount=total;
    if(total)center.needsUpdate=style.needsUpdate=true;
  };
}
