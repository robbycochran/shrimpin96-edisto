import * as T from 'three';
import {contactsAt} from '../water-contacts.js';
import {v3,mesh,finish,rod,batch} from '../shapes.js';
import {clamp,mix} from '../math.js';
import {spinningReel} from './spinning-reel.js';
import {sections} from './rod-load.js';
import {air} from '../air.js';
import {catchFish} from './fish-model.js';
import {MAIN_DETAIL} from '../mirror.js';

const tau=Math.PI*2;
function filament(g,n,color,opacity){
  const geo=new T.BufferGeometry(),v=new T.BufferAttribute(new Float32Array(n*3),3);
  geo.setAttribute('position',v);
  const thread=new T.Line(geo,new T.LineBasicMaterial({color,opacity,transparent:true,depthWrite:false}));
  g.add(thread);thread.frustumCulled=false;
  return v;
}
function spinningRod(root){
  const steel=finish(0xbac6c8,.22,.8),wind=spinningReel(root);
  const spans=4*sections,rings=spans+1,sides=9;
  const vertices=new T.BufferAttribute(new Float32Array(3*rings*sides),3);
  const normals=new T.BufferAttribute(new Float32Array(3*rings*sides),3);
  const index=[],colors=[],shade=new T.Color(),guides=[];
  const circle=Array.from({length:sides},(_,i)=>v3(Math.cos(tau*i/sides),Math.sin(tau*i/sides),0));
  const taper=Array.from({length:rings},(_,j)=>(j/spans)**1.69);
  for(let j=0;j<rings;j++){
    shade.setHex(j===spans?0xffe7a0:0x132731);
    for(let i=0;i<sides;i++){
      colors.push(shade.r,shade.g,shade.b);
      if(!j)continue;
      const a=j*sides+i,b=j*sides+(i+1)%sides;
      index.push(a-sides,b,b-sides,a-sides,a,b);
    }
    if(j%5===2||j===spans){
      const radius=.026-.017*j/spans;
      const guide=new T.Group();root.add(guide);
      const r=.014-.0107*j/spans;
      mesh(guide,new T.TorusGeometry(radius,.0024,6,20),steel);
      mesh(guide,new T.TorusGeometry(radius-.003,.0021,6,20),finish(0x152526,.21,.45));
      for(const sign of [-1,1]){
        rod(guide,steel,[sign*radius*.8,radius*.6,0],[0,radius,.027],.0019);
      }
      const wrap=finish(0xb44919,.32,.44),trim=finish(0xf5c56b,.2,.78),y=radius+r;
      rod(guide,wrap,[0,y,-.011],[0,y,.043],r+.001,r+.0012,14);
      for(const z of [-.009,.032,.039])rod(guide,trim,[0,y,z],[0,y,z+.003],r+.0016,r+.0016,14);
      batch(guide,{palette:true});guides.push({guide,radius,j});
    }
  }
  const graphite=new T.BufferGeometry();
  graphite.setIndex(index);
  graphite.setAttribute('position',vertices);
  graphite.setAttribute('normal',normals);
  graphite.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  mesh(root,graphite,finish(0xffffff,.24,.3,{vertexColors:true,side:T.DoubleSide})).frustumCulled=false;
  const wire=filament(root,guides.length+2,0xc4ebd4,.76);
  const center=v3(),normal=v3(),rotation=new T.Quaternion(),angles=new T.Euler(0,0,0,'YXZ');
  return (tip,state)=>{
    wind(state,wire);
    let pitch=0,yaw=0,slot=0;
    center.set(0,0,-.148);
    for(let j=0;j<rings;j++){
      const r=.014-.0107*j/spans;
      if(j){
        // Integrate the local bend along fixed-length graphite spans.
        // Each section carries the rotation of the ones below it.
        const joint=state.load.joints[Math.floor((j-1)/4)],weight=taper[j]-taper[j-1];
        const dp=-(.046+.68*joint.down.value)*weight,dy=-.27*joint.side.value*weight;
        normal.set(0,0,-1).applyEuler(angles.set(pitch+dp/2,yaw+dy/2,0));
        center.addScaledVector(normal,1.89/spans);
        pitch+=dp;yaw+=dy;
      }
      rotation.setFromEuler(angles.set(pitch,yaw,-.52*yaw));
      for(let i=0;i<sides;i++){
        normal.copy(circle[i]).applyQuaternion(rotation);
        normals.setXYZ(j*sides+i,normal.x,normal.y,normal.z);
        vertices.setXYZ(j*sides+i,center.x+r*normal.x,center.y+r*normal.y,center.z+r*normal.z);
      }
      if(j===guides[slot].j){
        const {guide,radius}=guides[slot];
        guide.quaternion.copy(rotation);
        const p=guide.position.set(0,-r-radius,0).applyQuaternion(rotation).add(center);
        wire.setXYZ(slot+2,p.x,p.y,p.z);
        if(j===spans)tip.copy(p);
        slot++;
      }
    }
    vertices.needsUpdate=normals.needsUpdate=wire.needsUpdate=true;
    root.localToWorld(tip);
  };
}

function bobber(root){
  const float=new T.Group();root.add(float);
  const orange=finish(0xff4b17,.37,0,{emissive:0xa61500});
  const white=finish(0xfffdea,.39,0,{emissive:0x444438});
  rod(float,white,[0,-.104,0],[0,.03,0],.046,.082);
  rod(float,orange,[0,.03,0],[0,.138,0],.082,.056);
  rod(float,white,[0,.138,0],[0,.174,0],.056,.018);
  rod(float,orange,[0,.174,0],[0,.269,0],.012);
  batch(float,{palette:true});return float;
}

// A single reusable fan of droplets, thrown in the direction of impact.
// The water shader handles the expanding rings after the spray falls.
function entrySpray(root){
  const count=18,geo=new T.BufferGeometry();
  const drops=new T.BufferAttribute(new Float32Array(count*9),3);
  geo.setAttribute('position',drops);
  const mist=mesh(root,geo,new T.MeshBasicMaterial({
    color:0xdffaff,transparent:true,side:T.DoubleSide,depthWrite:false
  }));
  mist.material.forceSinglePass=true;
  mist.name='Cast spray';mist.frustumCulled=false;
  return (t,force)=>{
    mist.visible=t>=0&&t<.56;
    if(!mist.visible)return;
    mist.material.opacity=.86*clamp((.56-t)*4);
    for(let i=0;i<count;i++){
      const a=i*2.4,speed=.55+1.4*(i%5)/4;
      const x=Math.cos(a)*speed*t,z=(Math.sin(a)*speed-1.08*force)*t;
      const up=(1.23+1.52*(i%7)/6)*force;
      const y=t*(up-4.905*t),w=y>0?.017+.014*(i%3):0;
      drops.setXYZ(i*3,x-w,y,z);
      drops.setXYZ(i*3+1,x+w,y,z);
      drops.setXYZ(i*3+2,x*1.13,y+.044*(up-9.81*t),z*1.13);
    }
    drops.needsUpdate=true;
  };
}

// World-space line from the tip to the cork. Use the same surface sample
// that supports the hull, including the wake of a passing boat.
export function tackle(scene,model,boat,camera,splash,basin,playJump){
  const contacts=contactsAt(scene);
  const group=new T.Group();group.name='Spinning tackle';scene.add(group);
  // A close lens for the tackle avoids clipping the handle against the
  // hull. Reuse the water's environment, and project the last eye back
  // into the world camera so the line and cork still live on the waves.
  const view=new T.Scene(),eye=new T.PerspectiveCamera(76,1,.01,4);
  // Part of the main picture, not of a reflection.
  eye.layers.enable(MAIN_DETAIL);
  const root=new T.Group();root.name='Rod and reel';view.add(root);
  view.environment=scene.environment;
  const key=new T.DirectionalLight(0xffedd3,2.76),rim=new T.DirectionalLight(0xc5eaff,2.3);
  key.position.set(-2,3,2);rim.position.set(2,1,-2);
  const fill=new T.HemisphereLight(0xfff6ea,0x979ba4,1.4);
  view.add(key,rim,fill);
  const grip=model.getObjectByName('Starboard grip');
  const bend=spinningRod(root),float=bobber(group),line=filament(group,36,0xefffe8,.81);
  const impact=new T.Group(),spray=entrySpray(impact);
  group.add(impact);
  const tip=v3(),aim=v3(),point=v3(),bob=v3(),hand=v3(),fishAim=v3();
  const ring=mesh(group,new T.RingGeometry(.51,.591,52),new T.MeshBasicMaterial({
    color:0xffd850,side:T.DoubleSide,transparent:true,opacity:.81,depthWrite:false
  }));
  ring.rotation.x=-Math.PI*.5;
  const pool=new Map();
  let current,prev,run=false,airborne=false;
  function close(){
    group.visible=false;prev=null;run=airborne=false;
    if(current)current.fish.visible=false;
  }
  function frameRod(state,angle,sweep,time,narrow,small){
    if(eye.aspect!==camera.aspect){eye.aspect=camera.aspect;eye.updateProjectionMatrix()}
    const half=Math.tan(eye.fov*Math.PI/360);
    const daylight=1-.75*air.night.value;
    view.environmentIntensity=.76*daylight;
    view.environmentRotation.y=angle;
    key.intensity=2.6*daylight*(1-.5*air.cloudCover.value);
    rim.intensity=2.1*daylight;fill.intensity=1.4*daylight;
    // At a fixed focal length keep the reel clear of the prompt and
    // reserve the middle of narrow displays for the fish.
    const depth=(narrow?Math.max(.403,.218/eye.aspect):small?.34:.271)/half;
    const x=narrow?-.75:small?-.67:-.714;
    const y=narrow?-.326:small?-.26:eye.aspect<1.35?-.37:-.515;
    root.position.set(x*eye.aspect*half*depth,y*half*depth+.082+.019*state.lift,-depth);
    const follow=narrow?sweep*Math.min(1,eye.aspect*1.45):sweep;
    root.rotation.set(.246+.54*state.lift+.067*state.flex,(narrow?.034:.11)-follow,
      .284+.036*Math.sin(time*1.73)-sweep*.42,'YXZ');
    bend(tip,state);
    tip.project(eye);
    const distance=2.35;
    tip.set(tip.x*distance/camera.projectionMatrix.elements[0],
      tip.y*distance/camera.projectionMatrix.elements[5],-distance).applyMatrix4(camera.matrixWorld);
  }
  function compose(state,mark,time,small){
    const {game,turn,load}=state,{phase,fish,elapsed,cast,arc}=game;
    const flight=phase==='flight',fight=phase==='fight',bite=phase==='bite';
    const ready=phase==='ready'||phase==='windup';
    const angle=boat.yaw+turn,s=Math.sin(angle),c=Math.cos(angle);
    const cx=boat.x+1.85*Math.sin(boat.yaw),cz=boat.z-1.85*Math.cos(boat.yaw);
    group.visible=phase!=='kept';
    grip.localToWorld(hand.set(0,.003,.004));
    const narrow=camera.aspect<.86;
    const sweep=fight?game.sweep*.213+game.cross*.064:0;
    if(current)current.fish.visible=false;
    if(fish&&!pool.has(fish.kind)){
      const entry=catchFish(fish.kind);
      group.add(entry.fish);pool.set(fish.kind,entry);
    }
    const end=flight||fight||bite||phase==='wait';
    const dist=mark?.dist||9;
    const pulling=fight?1-clamp(game.travel/Math.max(1,dist)):0;
    aim.set(mark?.x??cx+s*9,0,mark?.z??cz-c*9);
    let across=0;
    if(fight){
      // Measure lateral room against the same shoreline, docks and shell
      // bars as a cast. Leave the center of the view on the line of play.
      const away=Math.max(0,game.travel-dist);
      aim.x=mix(aim.x,cx+s*3.13,pulling);
      aim.z=mix(aim.z,cz-c*3.13,pulling);
      const room=Math.max(0,(boat.bed?.clearance??basin.clearance)(aim.x,aim.z)-.52);
      const span=clamp((game.travel+3.13)*.216,.69,4.2);
      const scale=Math.min(1,room/Math.max(.01,Math.hypot(span,away)));
      across=game.cross*span*scale;
      aim.x+=across*c+away*s*scale;
      aim.z+=across*s-away*c*scale;
    }
    const surface=boat.levelAt(aim.x,aim.z);
    aim.y=surface+.021;
    ring.visible=ready&&!!mark;
    ring.material.color.setHex(mark?.school>.19||mark?.feature?0x8affce:0xffd850);
    ring.position.copy(aim);ring.position.y+=.074;
    ring.scale.setScalar(clamp(dist/12,1,2.2)*(1+.043*Math.sin(3*time)));
    const broken=phase==='miss'&&game.tension>=1;
    float.visible=!broken;
    const side=narrow?.396+.87*Math.min(0,sweep):.562;
    const height=2.35+boat.swell+.36*boat.heave;
    // Look past the deckhand's arms when a fish dives by the rail.
    camera.position.set(cx+.23*s+c*side,height,cz-.23*c+s*side);
    // Keep the tip, splash and shoulder visible while aiming. Ease toward
    // the water as a hooked fish comes alongside.
    // Let the fish cross the screen instead of pinning it to the reticle.
    point.copy(aim);
    point.x-=across*c*.79;point.z-=across*s*.79;
    point.y=.21+mix(boat.swell*.52,surface,.62)+(fight?game.jump*.19:0);
    point.lerp(hand,narrow?.15:.064);
    camera.near=.075;camera.fov=(narrow?62:small?53:48)+8*pulling;
    camera.lookAt(point);camera.updateProjectionMatrix();camera.updateMatrixWorld();
    frameRod(state,angle,sweep,time,narrow,small);
    bob.copy(aim);
    const force=arc?.splash??1;
    let tilt=0;
    if(flight){
      // Work back from the fixed landing point, independent of the boat's
      // motion or the player's screen size. Bridge the two camera lenses
      // just as the cork leaves the last guide.
      bob.x+=cast.x-arc.dx;
      bob.z+=cast.z-arc.dz;
      bob.y+=cast.height;
      const near=1-clamp(cast.payout/5);
      // Clear the near plane in the direction of the throw before
      // blending the tip's projected position into the world trajectory.
      bob.x+=near*1.85*Math.sin(mark.yaw);
      bob.z-=near*1.85*Math.cos(mark.yaw);
      bob.lerp(tip,near);bob.y-=.56*near;
      tilt=(1-near)*(1.22-.65*cast.progress);
    }else if(broken){
      // The cork went with the fish. Let the loose end whip back.
      const recoil=Math.exp(-7*elapsed),whip=game.cross*recoil;
      bob.copy(tip);
      bob.y-=.28+.16*recoil;
      bob.x+=1.8*s*recoil+whip*c;
      bob.z-=1.8*c*recoil-whip*s;
    }else if(!end){bob.copy(tip);bob.y-=.56}
    else if(bite)bob.y+=-.19+.138*Math.sin(28*elapsed);
    else if(phase==='wait'){
      const settle=Math.exp(-5.6*elapsed);
      bob.y+=.024*Math.sin(8.4*time)*(1-settle)-.23*force*settle*Math.sin(17*elapsed)-.09*load.nibble;
      tilt=.57*settle*Math.cos(18*elapsed);
    }else bob.y+=.024*Math.sin(8.4*time);
    if(state.breach&&!prev)splash.z=-1; // A seek may have left a ring from the last shot.
    if(phase==='wait'&&prev==='flight'){
      impact.position.copy(aim);impact.rotation.y=-arc.impactYaw;
      splash.set(aim.x,aim.z,1.32,.108*force);
    }else if(bite&&prev!=='bite'||fight&&game.fighting&&!run&&!state.breach){
      splash.set(aim.x,aim.z,1.32,fight?.245:.061);
    }
    spray(phase==='wait'?elapsed:-1,force);
    if(fight){
      current=pool.get(fish.kind);
      const body=current.fish,length=fish.size*.0254;
      const jerk=game.fighting?game.runBeat*.942:elapsed%2.17;
      const skip=Math.sin(Math.PI*clamp(jerk/.66));
      let lift=skip*(.26+.36*length)+.18*pulling-.07;
      let pitch=.13+.46*skip*Math.cos(jerk*4.4);
      let yaw=-angle-1.49*game.cross-.28*Math.sin(elapsed*5.3);
      let roll=.22*Math.sin(elapsed*6.7);
      // Keep the mouth at the hook. Give large fish distinct body
      // movements without adding another timer or a second splash pass.
      const breach=state.breach;
      if(breach){
        lift=breach.height;
        pitch=breach.pitch;yaw=breach.yaw-angle;roll=breach.roll;
      }else if(fish.kind==='drum'){
        lift=.142*pulling-.061-.127*game.fighting+.046*Math.sin(15*elapsed);
        pitch=.04+.25*game.fighting;
        roll+=.31*pulling;
        yaw-=.63*game.pullSide;
      }else if(fish.kind==='tarpon'){
        lift=game.jump*(.72+.46*length)+.143*pulling-.058;
        pitch=.09+game.jump*(1.47-3.21*game.runBeat+.131*Math.sin(35*elapsed));
        yaw-=.38*game.jump*Math.sin(26*elapsed);
        roll+=.93*game.jump*Math.sin(17*elapsed);
      }else if(fish.kind==='cobia'){
        const wash=game.lastRush&&game.fighting?Math.sin(game.runBeat*Math.PI):0;
        lift=.173*pulling-.06+.057*Math.sin(elapsed*8.5)+.27*wash;
        pitch=.06+.19*Math.sin(elapsed*7.1);
        roll+=.69*wash;
        yaw-=.4*Math.sin(elapsed*2.66);
      }
      body.rotation.set(pitch,yaw,roll,'YXZ');
      body.scale.setScalar(length);
      if(breach){
        // The filmed jump follows the body. Rotate the line endpoint with
        // the actual lip, even when the tail is still clear of the water.
        body.position.set(aim.x,surface+lift,aim.z);
        bob.set(0,breach.lip,-.5);
        bob.multiplyScalar(length).applyQuaternion(body.quaternion).add(body.position);
      }else{
        bob.y+=lift;
        body.position.copy(bob).add(fishAim.set(0,-.025,.46*length).applyQuaternion(body.quaternion));
      }
      // Match the tarpon's spray and the smaller fish's skip. Drum
      // dive and cobia roll at the surface without clearing the water.
      const clear=breach?bob.y>boat.levelAt(bob.x,bob.z):fish.kind==='tarpon'?game.jump>.05:
        fish.kind!=='drum'&&fish.kind!=='cobia'&&skip>.24;
      if(breach&&clear&&!airborne)splash.set(bob.x,bob.z,1.32,.245);
      if(fish.kind==='tarpon'&&airborne&&!clear)splash.set(bob.x,bob.z,1.32,.27+.21*length);
      if(clear!==airborne)playJump?.(length,!clear,game.travel);
      airborne=clear;
      current.pose(elapsed*(fish.kind==='drum'?14:20),.234+.13*game.fighting);
      if(contacts&&!clear&&body.visible){
        const wet=clamp(1-Math.abs(lift)/(.2+.12*length));
        contacts.add(body.position.x,body.position.z,.1*length,wet,body,.33*length,-yaw,2.5,.42);
      }
      float.visible=false;
    }
    if(!fight)airborne=false;
    run=game.fighting;prev=phase;
    float.scale.setScalar(!end?.33:flight?.33+.67*clamp(cast.progress*1.7):1);
    if(float.visible&&(phase==='wait'||bite))contacts?.add(bob.x,bob.z,.075,bite?.24:.45,float);
    float.position.copy(bob);float.rotation.set(tilt,-angle,(bite?.4:.067)*Math.sin(time*7.66),'YXZ');
    for(let j=0;j<36;j++){
      const k=j/35,weight=4*k*(1-k),bow=weight*load.bow.value;
      point.lerpVectors(tip,bob,k);
      line.setXYZ(j,point.x+bow*c,point.y-weight*load.sag.value,point.z+bow*s);
    }
    line.needsUpdate=true;
  }
  function draw(renderer){
    const clear=renderer.autoClear;
    try{
      renderer.autoClear=false;renderer.clearDepth();renderer.render(view,eye);
    }finally{renderer.autoClear=clear}
  }
  // Pick in rod coordinates so the target follows the sweep and the
  // entire handle orbit, without taking away swipes over the water.
  const pick=new T.Raycaster(),inverse=new T.Matrix4();
  const housing=new T.Box3(v3(-.05,-.154,-.14),v3(.055,-.04,.066));
  const handle=new T.Box3(v3(.045,-.176,-.067),v3(.131,-.018,.08));
  function onReel(x,y){
    pick.setFromCamera({x,y},eye);
    const ray=pick.ray.applyMatrix4(inverse.copy(root.matrixWorld).invert());
    return ray.intersectsBox(housing)||ray.intersectsBox(handle);
  }
  return {compose,close,draw,onReel,view,eye,ring,float};
}
