// A virtual lens at the bow. Read the painted WebGL frame synchronously
// before the browser discards it. No device camera or preserveDrawingBuffer.
import {localNotices} from './messages.js';
import * as T from 'three';
import {clamp} from './math.js';
import {cameraSites,powerZoom} from './follow.js';
import {tapeDeck} from './tape-deck.js';
import {eyepiece} from './eyepiece.js';
import {lettering,tapePrint,tapeStamp} from './tape.js';

const el=id=>document.getElementById(id),degree=180/Math.PI;
export function framing(span,height,distance,aspect){
  const required=Math.max(span/aspect,height);
  return clamp(2*degree*Math.atan(required*.89/Math.max(distance,.1)),1.45,68);
}
export function fieldCamera({canvas,reduceMotion,landmarks,display=()=>canvas,camera,boat,wildlife,location,time,leave,resize}){
  const finder=el('fieldCamera'),pan=el('panGlass'),roll=el('tripRoll');
  const note=localNotices(el('photoNote')),deck=tapeDeck(roll),button=el('shutter');
  const origin=new T.Vector3(),aim=new T.Vector3(),projected=new T.Vector3();
  const follow=el('followSubject'),stamp=el('cameraStamp');
  const glass=el('ocular'),optic=eyepiece(glass);
  let yaw,tilt,lens,target,following,queued,lightTimer,minute;
  let field=53,elapsed=0,missing=0,manualZoom=false,autoLandscape=false;
  const points=new Map();
  const subjects=[],sites=cameraSites();
  function hint(text,kind='info'){
    if(!finder.hidden)note.post(text,kind,3200);
  }
  const collect=o=>subjects.push(o);
  const scenery=o=>!!o?.userData.landmark;
  function list(tide){
    subjects.length=0;
    wildlife.visit(collect,true);landmarks.visit(collect);
    for(const site of sites){
      site.position.y=tide;
      const distance=site.position.distanceToSquared(origin);
      if(distance<site.userData.radius**2&&distance>16)subjects.push(site);
    }
    subjects.sort((a,b)=>(b.userData.cameraPriority??0)-(a.userData.cameraPriority??0)||
      Number(scenery(a))-Number(scenery(b))||
      a.position.distanceToSquared(origin)-b.position.distanceToSquared(origin));
  }
  function focus(o,on=true){
    following=on;target=o;
    elapsed=missing=0;manualZoom=autoLandscape=false;
    lens=target?1:53/field;
    follow.setAttribute('aria-pressed',String(on));
    el('subject').textContent=(target?.userData.label??target?.name)||(on?'Searching…':'Free aim');
  }
  function toggleFollow(){
    focus(null,!following);
  }
  function cycle(){
    if(!subjects.length){focus(null);hint('Look along the banks or try Morgan Island');return}
    focus(subjects[(subjects.indexOf(target)+1)%subjects.length]);
  }
  function updateStamp(){
    const now=time(),tick=Math.floor(now/60000);
    if(minute===tick)return;
    minute=tick;
    const label=tapeStamp(now);
    lettering(stamp.getContext('2d'),label);
    stamp.setAttribute('aria-label',label.replace('\n',', '));
  }
  // A fast open can beat the first font load. Repaint the minute once
  // the face arrives, without waiting for another tick of the trip clock.
  document.fonts.load('48px "Basin Panel"').then(()=>{
    minute=undefined;
    if(!finder.hidden)updateStamp();
  }).catch(()=>{});
  follow.onclick=toggleFollow;
  function open(){
    finder.hidden=false;el('game').classList.add('outdoors','camcorder');
    resize();updateStamp();
    yaw=boat.yaw;tilt=-.061;field=53;
    focus(null);
    el('closeLens').focus({preventScroll:true});
    hint('Following · Tap the name to switch · Drag to aim');
  }
  function close(){
    if(finder.hidden)return;
    note.clear();
    if(roll.open)roll.close();
    camera.userData.wildlifeDistance=0;
    finder.hidden=true;el('game').classList.remove('outdoors','camcorder');
    resize();
    target=null;subjects.length=0;points.clear();
    if(queued){queued=null;button.disabled=false}
    leave();
  }
  function compose(dt,tide){
    updateStamp();
    // Boat-relative origin plus a stabilized horizon at high magnification.
    origin.set(boat.x,2.02+.22*boat.heave+boat.swell+boat.air,boat.z);
    list(tide);
    // Hold the last composition through a short dive or a wave.
    let locked=target&&subjects.includes(target);
    if(target&&!locked){
      missing+=dt;
      if(missing>=1.4)focus(null);
    }else missing=0;
    // Let wildlife take over from an automatic landscape shot. Leave
    // a hand-picked landmark or manual zoom alone.
    if(following&&subjects.length&&(!target||(autoLandscape&&!scenery(subjects[0])))){
      focus(subjects[0]);
      autoLandscape=scenery(target);
      locked=true;
    }
    if(locked){
      if(!manualZoom&&!roll.open){
        if(!reduceMotion.matches)elapsed+=dt;
        lens=reduceMotion.matches?1:powerZoom(elapsed);
      }
      const {height,span,focus:anchor}=target.userData;
      aim.fromArray(anchor).applyQuaternion(target.quaternion).multiply(target.scale).add(target.position);
      yaw=Math.atan2(aim.x-origin.x,origin.z-aim.z);
      const distance=Math.hypot(aim.x-origin.x,aim.z-origin.z);
      const shift=Math.min(1.87,distance*.22);
      origin.x+=Math.sin(yaw)*shift;origin.z-=Math.cos(yaw)*shift;
      tilt=Math.atan2(aim.y-origin.y,Math.max(.1,distance-shift));
      field=framing(span*target.scale.x,height*target.scale.y,aim.distanceTo(origin),camera.aspect)/lens;
    }else{
      if(!target){
        // Back out from an empty patch of water while looking for another subject.
        if(following&&!manualZoom&&!reduceMotion.matches&&lens>1)lens=Math.max(1,lens*Math.exp(-dt*.58));
        field=53/lens;
      }
      origin.x+=Math.sin(yaw)*1.85;origin.z-=Math.cos(yaw)*1.85;
      aim.set(Math.sin(yaw)*Math.cos(tilt),Math.sin(tilt),-Math.cos(yaw)*Math.cos(tilt)).add(origin);
    }
    camera.position.copy(origin);
    // A free pan, lost lock or wide landscape has no animal to isolate.
    camera.userData.wildlifeDistance=locked&&!scenery(target)?aim.distanceTo(origin):0;
    camera.near=locked?clamp(aim.distanceTo(origin)*.23,.36,2.3):1;
    camera.fov=field=clamp(field,.92,77);
    camera.lookAt(aim);camera.updateProjectionMatrix();
    optic.meter(53/camera.fov);
    const zoom=(53/camera.fov).toFixed(1)+'×';
    if(el('lensPower').value!==zoom)el('lensPower').value=zoom;
  }
  function shoot(){
    if(roll.open||button.disabled)return;
    if(deck.full){hint('Roll full · Save your photos before reloading','warning');return}
    // A game minute can tick over before the next frame is ready.
    queued={label:tapeStamp(time()),taken:Date.now()};
    button.disabled=true;
    clearTimeout(lightTimer);
    follow.classList.add('exposing');
    lightTimer=setTimeout(()=>follow.classList.remove('exposing'),340);
  }
  function capture(){
    if(!queued)return;
    const exposure=queued;
    queued=null;
    const source=display();
    const image=document.createElement('canvas');
    const scale=Math.min(1,1920/Math.max(source.width,source.height));
    image.width=Math.round(source.width*scale);image.height=Math.round(source.height*scale);
    image.getContext('2d').drawImage(source,0,0,image.width,image.height);
    tapePrint(image,exposure.label);
    let label=subjects.includes(target)?target.name:null;
    if(!label)for(const o of subjects){
      projected.fromArray(o.userData.focus).applyQuaternion(o.quaternion).multiply(o.scale).add(o.position).project(camera);
      if(Math.abs(projected.x)<.72&&Math.abs(projected.y)<.72&&Math.abs(projected.z)<1){label=o.name;break}
    }
    const name=[...new Set([label,location()].filter(Boolean))].join(' · ')||'ACE Basin';
    // The filmstrip never decodes 36 full-size photos at the same time.
    const thumb=document.createElement('canvas');
    thumb.width=128;thumb.height=96;
    thumb.getContext('2d').drawImage(image,0,0,128,96);
    image.toBlob(blob=>{
      // Keep only the compressed photo and its small filmstrip canvas.
      image.width=image.height=0;
      button.disabled=false;
      if(!blob){hint('Couldn’t save this frame','warning');return}
      const description=name+' · VHS · '+exposure.label.replace('\n',', ');
      const number=deck.add({name,description,taken:exposure.taken,url:URL.createObjectURL(blob)},thumb);
      hint('Photo '+number+' · '+name,'result');
    },'image/jpeg',.955);
  }
  function zoom(factor){
    manualZoom=true;autoLandscape=false;
    lens=target?clamp(lens*factor,.24,5):clamp(lens*factor,.69,57);
  }
  const span=()=>{
    const [a,b]=points.values();
    return b?Math.hypot(a.x-b.x,a.y-b.y):0;
  };
  function move(dx,dy){
    if(following)focus(null,false);
    const rate=field/degree/glass.clientHeight;
    yaw-=dx*rate;tilt=clamp(tilt+dy*rate,-1.37,1.45);
  }
  pan.onpointerdown=e=>{
    pan.setPointerCapture(e.pointerId);points.set(e.pointerId,{x:e.clientX,y:e.clientY});
  };
  pan.onpointermove=e=>{
    const p=points.get(e.pointerId);
    if(!p)return;
    const d=span(),dx=e.clientX-p.x,dy=e.clientY-p.y;
    p.x=e.clientX;p.y=e.clientY;
    if(d)zoom(span()/d);else if(dx||dy)move(dx,dy);
  };
  pan.onlostpointercapture=e=>points.delete(e.pointerId);
  pan.onwheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0025))};
  el('closer').onclick=()=>zoom(1.46);
  el('wider').onclick=()=>zoom(1/1.46);
  button.onclick=shoot;
  el('nextSubject').onclick=cycle;
  el('closeLens').onclick=close;
  function key(e){
    if(roll.open||e.type!=='keydown')return;
    const k=e.key.toLowerCase();
    if(k==='tab'||k==='enter')return;
    e.preventDefault();
    if(k==='escape'||k==='k'||k==='p')close();
    if(k===' '&&!e.repeat)shoot();
    if(k==='f'&&!e.repeat)toggleFollow();
    if(k==='n'&&!e.repeat)cycle();
    if(k==='+'||k==='=')zoom(1.16);
    if(k==='-')zoom(.86);
    if(k==='arrowleft'||k==='a')move(24,0);
    if(k==='arrowright'||k==='d')move(-24,0);
    if(k==='arrowup'||k==='w')move(0,24);
    if(k==='arrowdown'||k==='s')move(0,-24);
  }
  return {open,close,key,compose,capture,
    fitFinder(){return !finder.hidden?optic.fit():0},
    get bank(){return !finder.hidden&&target?.userData.bank?target.position:null},
    get active(){return !finder.hidden}};
}
