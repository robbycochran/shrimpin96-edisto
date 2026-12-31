import * as T from 'three';
import {clamp} from '../math.js';
import {contactsAt} from '../water-contacts.js';
import {batch,finish,rod,surface} from '../shapes.js';
import {creekBoat} from '../creek-boat.js';
import {placeSkiff} from '../skiff.js';
import {showLamps} from '../whaler-fittings.js';

// Keep the mission gear entirely separate from the local and shared
// bait lines. One skiff for the owner, one reusable pattern for his poles.
// In free boating they stay out of sight until introduce() has their shaders
// ready, so the first look at them doesn't hold up a frame.
export function poleLine(scene,introduce){
  const contacts=contactsAt(scene);
  const group=new T.Group(),hull=new T.Group(),pole=new T.Group();
  group.name='Shrimp pole line';group.userData.apart=true;
  // After a jump the poles come before any scenery, and a mission waits for
  // them. His skiff can follow. See gpu/gather.js.
  pole.userData.urgent=1;hull.userData.urgent=2;
  scene.add(group);
  group.add(hull);
  const orange=finish(0xff570a,.6,0,{side:T.DoubleSide,emissive:0xe54302,emissiveIntensity:.46});
  const tape=finish(0xfff9d8,.41,0,{emissive:0xffeab5,emissiveIntensity:.32});
  const lamps=creekBoat(hull,2,finish(0x20262a));
  // A pair of matching spares rake out over the transom.
  for(const s of [-1,1]){
    rod(hull,orange,[.79*s,.41,2.23],[1.18*s,3.04,2.71],.045,.032);
    rod(hull,tape,[1.11*s,2.57,2.62],[1.14*s,2.77,2.66],.042);
  }
  batch(hull);
  hull.traverse(o=>{o.castShadow=false});
  rod(pole,orange,[0,-.64,0],[0,2.64,0],.079,.057);
  for(const y of [1.55,1.91])rod(pole,tape,[0,y,0],[0,y+.19,0],.071);
  surface(pole,orange,[[[0,2.58,0],[.42,2.61,.08],[.86,2.49,-.04]],
    [[0,2.18,0],[.42,2.24,.08],[.86,2.34,-.04]]]);
  batch(pole);
  const poles=[],moored={speed:0};
  let ready=!introduce;
  introduce?.(scene,[...hull.children,...pole.children].filter(o=>o.isMesh))
    .catch(error=>console.warn('The pole line will compile on demand',error)).finally(()=>{ready=true});
  showLamps(hull,lamps);
  return (run,t,gap,depthAt,storm,player)=>{
    // A mission needs him at once.
    group.visible=!!run&&(ready||!run.loose);
    if(!group.visible)return;
    const {course,splash}=run;
    // Water motion writes to the pose, never to the catalogue.
    const ship=run.chase??Object.assign(moored,course.skiff);
    hull.name=course.skiff.owner;
    hull.userData.anchored=!run.chase;
    hull.visible=Math.hypot(player.x-ship.x,player.z-ship.z)<380;
    if(hull.visible){
      placeSkiff(hull,ship,t,gap,depthAt,storm);
      contacts?.vessel(ship,2.96,1.05);
    }
    while(poles.length<course.marks.length){
      const post=pole.clone();
      poles.push(post);
      group.add(post);
    }
    for(let i=0;i<poles.length;i++){
      const post=poles[i],p=course.marks[i];
      const hit=splash?.slot===i;
      const fall=hit?clamp((run.elapsed-splash.divedAt)/.7):0;
      post.visible=!!p&&fall<1&&Math.hypot(player.x-p.x,player.z-p.z)<310;
      if(!post.visible)continue;
      post.position.set(p.x,-.6*fall*fall,p.z);
      contacts?.add(p.x,p.z,.079,.55*(1-fall));
      post.rotation.set(-1.58*clamp(fall*1.7),-(hit?splash.yaw:course.start.yaw),.038*Math.cos(p.x),'YXZ');
    }
  };
}
