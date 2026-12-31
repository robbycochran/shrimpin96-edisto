import * as T from 'three';
import {clamp} from '../math.js';
import {contactsAt} from '../water-contacts.js';
import {finish,mesh,pipe,rod} from '../shapes.js';

// Marks are real objects on the water. A ring means the thing inside it
// matters now: gold is the next stop, blue a place picked on the chart.
// Nothing pulses. The size on screen comes from how far away it is.
const gold=0xffc21c,blue=0x4fb8f5;
const reach=400;
export const seen=(at,boat)=>Math.hypot(at.x-boat.x,at.z-boat.z)<reach;

// On a phone held sideways, a metre of flag gets about two thirds of the
// pixels it has upright. A tall view and a desktop window have room already.
const roomy=880;
export const shortView=(camera,height)=>camera.aspect>1?
  clamp(2*roomy/(height*camera.projectionMatrix.elements[5]),1,1.9):1;

// The numbered floats of a Saturday run. Real size up close. Farther off one
// grows, slower than the distance, so the next reads from the helm and still
// gets bigger all the way in.
export const farSize=(distance,near,power,view=1)=>Math.max(1,view*(distance/near)**power);

// A flagged buoy keeps one size. Growing with distance made it shrink beside
// the shore as you drove up. This reads from afar and stays inside its ring.
export const buoySize=2.4;

// Give way under a hull that actually crosses the mooring.
export const ducked=range=>4.6*(1-clamp((range-2.5)/2.8));

// What to mark for this moment of a run, or null when nothing on the water
// is the next stop. The slalom floats show their own sides, and a chase,
// a cast and a jump have no spot to steer to.
export function runMark(run,nearest){
  if(!run||run.result||run.chase)return null;
  const {kind,marks,finish:end}=run.course;
  if(run.course.schoolSize&&!run.haul||kind==='errand')return null;
  if(run.remaining||run.cans&&nearest)return {kind:'ring',at:nearest};
  const mark=kind==='beans'||kind==='slalom'||kind==='jump'?marks[run.index]:undefined;
  if(mark)return kind==='slalom'?null:{kind:'ring',at:mark};
  return kind==='jump'?null:{kind:'finish',at:end};
}

function buoy(kind,{burgee,crust,weather}){
  const g=new T.Group(),orange=finish(0xf05d17),white=finish(0xfff6d8),iron=finish(0x655346,.5,.58);
  const rubber=finish(0x232827),rope=finish(0xbea57a,.91);
  g.name=kind[0].toUpperCase()+kind.slice(1)+' buoy';
  const rim=(mat,r,t,y)=>{mesh(g,new T.TorusGeometry(r,t,8,32),mat,0,y).rotation.x=Math.PI/2};
  const section=(m,r,b,y,h)=>mesh(g,new T.CylinderGeometry(r,b,h,32),m,0,y);
  section(rubber,.897,.71,-.088,.67);
  section(orange,.68,.88,.532,.65);
  section(white,.734,.789,.594,.17);
  section(iron,.603,.694,.881,.092);
  section(orange,.28,.615,1.062,.284);
  rim(rubber,.858,.097,.217);rim(rope,.846,.034,.337);
  rim(iron,.68,.044,.881);rim(iron,.302,.043,1.178);
  crust(g,.884,.069,9);
  for(let i=0;i<8;i++){
    const a=i*tau/8,x=Math.sin(a),z=Math.cos(a);
    rod(g,iron,[x*.553,.92,z*.553],[x*.074,1.665,z*.074],.029,.023,6);
    rod(g,white,[x*.602,.916,z*.602],[x*.602,.979,z*.602],.041,.042,6);
    const line=[];
    for(let j=0;j<=8;j++){
      const u=j/8,b=(i+u)*tau/8,r=.79+.256*Math.sin(u*Math.PI);
      line.push([r*Math.sin(b),.579-.349*Math.sin(u*Math.PI),r*Math.cos(b)]);
    }
    pipe(g,rope,line,.024,10,false,6);
  }
  rod(g,white,[0,1.18,0],[0,4.21,0],.091,.053,12);
  for(const h of [1.54,2.594,4.142])section(iron,.093,.093,h,.078);
  section(iron,.148,.142,4.232,.096);
  section(white,.173,.18,4.296,.043);
  rod(g,rope,[-.086,1.478,0],[-.067,4.149,0],.012,.012,5);
  for(let j=0;j<5;j++)rim(rope,.094,.014,1.75+j*.025);
  rod(g,iron,[-.193,1.81,0],[.179,1.73,0],.026);
  weather(g);
  burgee(g,kind,4.096,2.58,1.512);
  for(const part of g.children)part.castShadow=false;
  return g;
}
const tau=2*Math.PI;

// The first haul brings up a gold ring for the next spot, so queue its
// paint behind the catch. See turns in gpu/warm.js.
const ringTurn=-1.5;

// The queue starts before the ring's surface has loaded. Hold the ring's
// place there with an empty mesh, and fill it in once the surface is here.
export function saveRingTurn(stage){
  const blank=new T.Mesh(new T.BufferGeometry());
  blank.geometry.userData.sculpt=true;
  blank.userData.turn=ringTurn;
  stage(blank);
  return loop=>{
    blank.material=loop.material;
    blank.castShadow=loop.castShadow;
    blank.receiveShadow=loop.receiveShadow;
    for(const [name,data] of Object.entries(loop.geometry.attributes))blank.geometry.setAttribute(name,data);
    blank.geometry.setIndex(loop.geometry.index);
    blank.geometry.dispatchEvent({type:'sculpted'});
  };
}

export function waterMarks(scene,gear){
  const {ring,uncover,shorebird}=gear;
  const group=new T.Group(),rings={},buoys={};
  group.name='Water marks';
  group.userData.urgent=1;
  group.visible=false;
  scene.add(group);
  let bird,key,lifted,angle;
  const draw=(mark,boat,surface,time=0)=>{
    const at=mark?.at,range=at?Math.hypot(at.x-boat.x,at.z-boat.z):Infinity;
    group.visible=range<reach;
    if(!group.visible){key=null;return}
    uncover();
    const color=mark.kind==='place'?blue:gold;
    const loop=rings[color]??=ring(2.82,color,.55);
    const post=mark.kind==='ring'?null:buoys[mark.kind]??=buoy(mark.kind,gear);
    for(const part of [loop,post])if(part&&part.parent!==group)group.add(part);
    for(const part of group.children)part.visible=part===loop||part===post;
    const water=surface(at.x,at.z);
    loop.position.set(at.x,water+.096,at.z);
    if(!post){key=null;return}
    // Anchor the flag in world space on approach. A camera orbit can see
    // the stitching on its reverse and the slack in the halyard.
    if(!key||key.x!==at.x||key.z!==at.z||key.kind!==mark.kind){
      key={x:at.x,z:at.z,kind:mark.kind};
      lifted=undefined;
      angle=Math.atan2(boat.x-at.x,boat.z-at.z);
    }
    post.scale.setScalar(buoySize);
    post.position.set(at.x,water-ducked(range)*buoySize,at.z);
    post.rotation.set(.037*Math.cos(time*1.51),angle,.058*Math.sin(time*1.13),'YXZ');
    contactsAt(scene)?.add(at.x,at.z,.88*post.scale.x,clamp(1-ducked(range)/1.15));
    post.userData.wind(time);
    if(!bird){bird=shorebird(false,gear);bird.name='Flag gull';group.add(bird)}
    if(range<16)lifted??=time;
    const age=time-lifted;
    bird.visible=lifted===undefined||age<4;
    if(!bird.visible)return;
    if(lifted===undefined){
      post.updateMatrix();
      bird.position.set(0,4.318,0).applyMatrix4(post.matrix);
      bird.rotation.set(0,angle-1.73,0);
      bird.userData.pose(time,2);
    }else{
      bird.position.set(at.x+age*7*Math.cos(angle),water+4.32*buoySize-.43*Math.sin(age*2.1)+age*.79,
        at.z-age*7*Math.sin(angle));
      bird.rotation.set(.08,angle-Math.PI/2,.28*Math.sin(age*2.37));
      bird.userData.pose(time,2,age);
    }
  };
  draw.prepare=stage=>{
    const loop=rings[gold]??=ring(2.82,gold,.55);
    loop.userData.turn=ringTurn;
    stage(loop);
  };
  return draw;
}
