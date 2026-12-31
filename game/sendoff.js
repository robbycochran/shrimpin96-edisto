import {runoff} from './ramp-art.js';
import {spotters} from './audio/calls.js';
import {towStart,pickupStart,backDown,pullForward,launchWheel,takeHelm,makeRamp,liveOak,bennettsPoint,predictedLane,laneLimit,zone} from './ramp.js';
import {engines,tops,motorName} from './drive.js';
import {allows,boats,boatId,firstBoat,rated,fitted} from './boats.js';
import {skipperForm,flagNames} from './crew/skipper.js';
import {sizes} from './fishing/shrimp.js';
import {clamp} from './math.js';
import {el,currentLabel,setText} from './hud.js';
import {floatFree,floatPose} from './oak-drift.js';
import {practiceChoices,practiceDate} from './boat-drift.js';
import {atOak} from './shore/live-oak.js';

const idle={throttle:0,steer:0};
const launchKey='shrimpin96.started';
const savedKey='shrimpin96.rig';
const options={model:Object.keys(boats),flag:flagNames,canopy:[...Object.keys(tops),'None'],hp:engines.map(String),cooler:sizes.map(String)};
const flags={USA:'American',Clemson:'Clemson Tigers',USC:'USC Gamecocks'};
export const optionLabel=(kind,v)=>kind==='model'?boats[v].menu:kind==='hp'?motorName(v):
  kind==='cooler'?v+' shrimp':kind==='flag'?flags[v]:v;
export function restoreRig(rig){
  try{
    const saved=JSON.parse(localStorage.getItem(savedKey));
    // First launch is a short trip. A reroll can draw a larger cooler.
    if(!saved){
      if(localStorage.getItem(launchKey)!=='1')rig.cooler=String(Math.min(...sizes));
      rig.model=firstBoat;rig.hp=rated(firstBoat,rig.hp);
      return;
    }
    for(const k of Object.keys(options))if(options[k].includes(saved[k]))rig[k]=saved[k];
    if(saved.boat==='open')rig.boat='open';
    // Saves from before the choice, or from a newer build, get the 190.
    rig.model=boatId(saved.model);
    rig.hp=rated(rig.model,rig.hp);
  }catch{/* Private browsing may have no persistent storage. */}
}
// Which hull to build before the rest of the trip exists.
export function savedBoat(benchmark){
  const rig={hp:'150'};
  if(!benchmark)restoreRig(rig);
  return rig.model;
}
function saveRig({model,boat,hp,canopy,cooler,flag}){
  try{localStorage.setItem(savedKey,JSON.stringify({model,boat,hp,canopy,cooler,flag}))}catch{}
}

import {starts} from './shore/wharf.js';
import {autoLaunches,rememberAutoLaunch} from './auto-launch.js';

// A simple silhouette for fitting the Montauk, including the flare, motor
// rack and T-top. One point at each side of a station, in boat-local metres.
const profile=[
  [.16,1.12,-2.98],[.56,1.39,-2.52],[1.06,1.25,-1.08],
  [.88,.04,-1.27],[1.09,.12,2.77],[1.03,1.08,2.39],
  [.81,2.68,-1.37],[.81,2.68,1.2],[1.23,-1.01,.24],[1.1,-.71,2.65]
];

// Off-axis perspective keeps the crew and hull in the free part of the
// actual layout, independent of the keyboard, safe area or menu height.
export function rigCamera(camera,model,form,space){
  const point=model.position.clone();
  let box,lo,hi,bottom,top;
  const resized=()=>{box=null};
  new ResizeObserver(resized).observe(space);
  window.addEventListener('resize',resized);
  function project(x,y,z){
    point.set(x,y,z).applyMatrix4(model.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    const u=-point.x/point.z,v=-point.y/point.z;
    lo=Math.min(lo,u);hi=Math.max(hi,u);
    bottom=Math.min(bottom,v);top=Math.max(top,v);
  }
  return angle=>{
    box??=space.getBoundingClientRect();
    const a=model.rotation.y+angle;
    const distance=10,focus=.91;
    const lift=1.68+2.21*Math.abs(Math.cos(angle));
    camera.position.set(Math.sin(a)*distance,focus+lift,Math.cos(a)*distance).add(model.position);
    camera.lookAt(model.position.x,model.position.y+focus,model.position.z);
    camera.updateMatrixWorld();
    lo=bottom=Infinity;hi=top=-Infinity;
    const motors=Number(form.elements.hp.value);
    const beam=motors>=800?(motors/400-1)*.306+.28:.32;
    for(const side of [-1,1]){
      for(const [x,y,z] of profile)project(x*side,y,z);
      // Retain the tow vehicle in the default three-quarter view. Release
      // the frame gradually as the user turns to inspect the hull.
      const rear=Math.max(0,Math.min(1,(Math.cos(angle)-.08)*1.85));
      if(rear>0){
        project(.99*side,.87,-2.7-7.15*rear);
        project(1.04*side,-.99,-2.7-6.58*rear);
      }
      project(beam*side,.02,3.52);project(beam*side,1.26,3.57);
    }
    const pixels=Math.max(1,Math.min(box.width*.9/(hi-lo),box.height*.85/(top-bottom)));
    camera.fov=360/Math.PI*Math.atan(innerHeight/(2*pixels));
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8]=1-(box.left*2+box.width-(lo+hi)*pixels)/innerWidth;
    camera.projectionMatrix.elements[9]=(box.top*2+box.height+(top+bottom)*pixels)/innerHeight-1;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  };
}

export function sendoff({paper=false,shore,scene,camera,model,boat,drift,trip,preview,begin,launch,leave,parked,say,trailer=()=>{},onRamp=()=>{}}){
  let callers=spotters(say);
  // The paper menu copies its choices from this form, names and all, and sends
  // them back here. The form itself is never on screen.
  const form=el('quickStart'),fields=form.elements,held=new Set();
  const skipper=skipperForm(form,trip);
  starts.forEach(({name},i)=>fields.harbor.add(new Option(name,i)));
  const keys={ArrowLeft:'a',ArrowRight:'d',ArrowUp:'w',ArrowDown:'s'};
  let stage='',elapsed=0,tow,ramp,finish=0;
  const site=liveOak(scene,shore);
  let refit,pointRamp,departure,pointLaunch=false,floatAtOak=false;
  const publicRamp=()=>makeRamp(bennettsPoint(scene,shore));
  const tidal=el('launchDrift'),rampPoint=atOak(0,16),sample={};
  const practice=tidal.querySelector('optgroup');
  practice.label='Hold · '+practiceDate+' ET';
  for(const choice of practiceChoices)practice.append(new Option(...choice));
  const waiting={...towStart(),x:0,heading:0,trailer:0,z:8.7};
  tidal.value=drift.preference;
  const practicing=()=>!!tidal.value&&tidal.value!=='on';
  let crooked=false,view=2,best=0;
  const bestKey=()=>launchKey+(crooked?'.bend':'.straight');
  const touch=matchMedia('(pointer:coarse)').matches;
  for(const [kind,list] of Object.entries(options))for(const v of list)fields[kind].add(new Option(optionLabel(kind,v),v));
  let editing=false,returnToMenu=false,angle=0;
  const showRig=rigCamera(camera,model,form,el('rigView'));
  function turn(radians){angle=radians}
  function select(next){
    if(stage==='tow'){panel?.hide();pullUp=null;automatic=false}
    if(departure)clearRamp();
    site.clear();
    if(next==='setup')ramp??=makeRamp(site);
    if(!next){clearRamp();pointLaunch=false}
    elapsed=0;stage=next;
    el('hud').hidden=!!stage;
    el('launchMenu').hidden=stage!=='setup';
    el('ramp').hidden=stage!=='tow';
    document.activeElement?.blur();
  }
  function setup(edit=false,menu=false){
    editing=edit;returnToMenu=menu;
    tidal.value=drift.preference;
    select('setup');
    skipper.open();
    for(const k of Object.keys(options))fields[k].value=trip.rig[k];
    if(trip.rig.boat==='open')fields.canopy.value='None';
    if(!edit&&!menu&&trip.skipper.name==='Cap’n Earl')fields.callsign.value='';
    turn(-.888);
    read();
  }
  // Why the chosen cooler can't go aboard mid-trip, or nothing.
  function problem(){
    const cooler=fields.cooler.value;
    if(!editing||cooler===trip.rig.cooler)return '';
    if(trip.won)return 'Cooler full. Sell before resizing.';
    return Number(cooler)<=trip.total?trip.total+' on ice. Pick a larger cooler.':'';
  }
  function read(install=false){
    const {hp}=fields,hull=fields.model.value;
    // Offer only what the chosen hull can carry.
    for(const o of hp.options)o.disabled=!allows(hull,o.value);
    hp.value=rated(hull,hp.value);
    const open=fields.canopy.value==='None';
    const rig={...trip.rig,model:fields.model.value,flag:fields.flag.value,boat:open?'open':'montauk',canopy:open?'Navy':fields.canopy.value,hp:fields.hp.value,cooler:fields.cooler.value};
    preview(skipper.read(),rig,install);
    return rig;
  }
  function save(){
    const rig=read(true);
    // The paper menu remembers its own loadout. Keep the regular profile.
    if(paper)trip.skipper=skipper.read();
    else{skipper.save();saveRig(rig)}
    Object.assign(trip.rig,rig);
  }
  function exitSetup(keep){
    if(keep)save();else preview(trip.skipper,trip.rig);
    select('');leave(!keep&&returnToMenu);
    if(refit){
      refit.up=false;
      towAgain();
    }
  }
  function complete(){
    if(refit&&!tow.afloat)return;
    const skipped=stage!=='tow'||!tow?.afloat;
    const atRamp=panel&&!skipped&&takeHelm(boat,model,!!refit||drift.canPractice);
    const rig=atRamp&&(pointLaunch?pointRamp:ramp);
    const classicAtOak=!panel&&!skipped&&floatAtOak;
    if(classicAtOak){
      Object.assign(boat,floatPose(tow,finish));
      boat.speed=-(tow.soft?.97:1.24)*clamp((2.8-finish)*2);
    }
    say('');
    select('');release();
    if(!paper)try{localStorage.setItem(launchKey,'1')}catch{}
    if(rig)departure={rig,x:boat.x,z:boat.z,state:{...tow,afloat:false,command:0,speed:0}};
    refit=null;
    launch(skipped,!!rig||classicAtOak);
  }
  // Reuse both ramps without beginning a trip, changing the home port,
  // resetting the clock or claiming another fleet seat.
  function retrieve(port){
    refit={port,up:true};
    boat.settleAtAnchor();
    boat.speed=boat.throttle=boat.slip=boat.yawRate=0;
    towAgain();
  }
  function towAgain(){
    pointLaunch=refit.port===2;
    if(pointLaunch)pointRamp??=publicRamp();
    else ramp??=makeRamp(site);
    floatAtOak=!pointLaunch&&drift.canPractice&&drift.enabled;
    panel.spotter.newTrip();
    crooked=false;view=2;select('tow');retry();
  }
  function start(skip,fromFilm=false){
    if(practicing()&&!drift.ready)return;
    drift.remember(tidal.value);
    drift.startTrip(tidal.value);
    if(stage==='setup')save();
    const port=Number(fields.harbor.value);
    // Only a solo launch can hand the boat off beside the trailer. Decide
    // before backing down, even if the current grid is still on the way.
    floatAtOak=!port&&!!tidal.value&&drift.canPractice;
    begin(port);
    pointLaunch=paper&&port===2&&!skip;
    if(pointLaunch){ramp?.hide();pointRamp??=publicRamp()}
    if(skip||port&&!pointLaunch)return complete();
    if(!ramp)ramp=makeRamp(site);
    panel?.spotter.newTrip();
    crooked=false;view=2;select('tow');retry(fromFilm);
  }
  // An assisted run never counts as a best score, even if the driver
  // takes the wheel back before the water.
  let panel,pullUp,automatic=false,assisted=false;
  function mountRamp(create,chooseLanding){
    panel=create({el,scene,camera,say,pause(){release();say('')},
      switchAuto(){
        if(stage!=='tow'||tow.afloat)return;
        rememberAutoLaunch(!automatic);
        steerItself(!automatic);
      },
      landings(){select('');chooseLanding()}});
    callers=panel.spotter;
  }
  function steerItself(on){
    automatic=on;assisted||=on;
    release();callers.reset();
    panel.drive(on?'auto':pullUp?'recover':'manual');
  }
  function retry(fromFilm=false){
    pullUp=null;automatic=assisted=false;
    el('ramp').classList.remove('ready');
    el('skipTow').disabled=el('retry').disabled=false;
    callers.reset();
    onRamp(crooked?'Crooked start':'Standard start');
    // Keep the truck rolling from the frame the player picked.
    tow=fromFilm?{...filmTow}:towStart(crooked);finish=0;release();
    best=0;
    try{best=Number(localStorage.getItem(bestKey()))||0}catch{}
    el('crooked').textContent=crooked?'Standard start':'Crooked start';
    el('laneName').textContent=crooked&&!panel?'Crooked start':pointLaunch?'Bennett’s Point':'Live Oak Landing';
    caption('rampCurrent','');
    el('towBest').textContent=best?'Best '+best:panel?'':'3 stars';
    el('ramp').classList.remove('result');
    el('retry').textContent='Retry';
    el('skipTow').textContent='Skip';
    if(refit?.up){tow=pickupStart();refit.lifted=null}
    panel?.reset(refit);
    // Only this handoff forces Auto. A restart uses the saved preference.
    if(panel&&!crooked&&(fromFilm||autoLaunches()))steerItself(true);
  }
  function switchView(){view=(view+1)%3}
  el('towView').onclick=switchView;
  el('crooked').onclick=()=>{crooked=!crooked;retry()};
  function press(k,down){
    if(down)held.add(k);else held.delete(k);
    const button=document.querySelector('[data-tow="'+k+'"]');
    button?.classList.toggle('down',down);
  }
  function release(){
    panel?.controls.reset();
    for(const k of held)press(k,false);
  }
  el('skipRamp').onclick=()=>start(true);
  el('trailer').onclick=()=>start(false);
  el('skipTow').onclick=()=>complete();
  el('retry').onclick=()=>retry();
  for(const pad of document.querySelectorAll('[data-tow]')){
    pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);press(pad.dataset.tow,true)};
    pad.onlostpointercapture=()=>press(pad.dataset.tow,false);
  }
  window.addEventListener('blur',release);
  function key(e){
    if(!stage)return false;
    const k=keys[e.key]||e.key.toLowerCase();
    const down=e.type==='keydown';
    if((e.key==='Enter'||e.key===' ')&&e.target.matches('button'))return true;
    if(stage==='setup')return true;
    if(e.repeat)return true;
    // Let the hull clear the bunks before handing it to the helm.
    if(panel&&(tow.afloat||automatic&&'wasd'.includes(k)))return true;
    if(panel&&down&&k==='p'){panel.open();return true}
    if('wasd'.includes(k))press(k,down);
    if(down&&k==='r')retry();
    if(down&&k==='c')switchView();
    if(down&&k==='escape'){if(refit)panel.open();else complete()}
    return true;
  }
  function caption(id,value){
    setText(el(id),value);
  }
  function classicCue(controller,offset,ready){
    const target=offset>.39?(controller||touch?'Left':'A'):offset<-.39?(controller||touch?'Right':'D'):'';
    let headline=controller?'Hold LT to back down':touch?'Hold Back to launch':'Hold S to back down';
    let hint='Tap '+target+' early to line up the stern';
    if(tow.seconds){
      headline=target?(controller?'Steer ':'Tap ')+target:'Hold the line';
      hint=Math.ceil(zone.start-tow.z)+' m to float · Release in the green';
      if(tow.z>4.6){headline='Get ready to release';hint='For a soft launch, let go in the green'}
      if(tow.z>1.8&&Math.abs(offset)>laneLimit){headline=controller?'Pull up with RT':touch?'Pull up':'Pull up with W';hint='Straighten out, then back down again'}
      if(ready){headline=controller?'Release LT now!':touch?'Let go of Back!':'Release S now!';hint='Float zone · Easy does it'}
      if(!tow.command&&tow.speed<.1&&tow.z<zone.start){
        headline=controller?'Hold LT':touch?'Hold Back':'Hold S';
        hint='A little farther to float';
      }
    }
    if(tow.failed){
      headline='Off the ramp!';
      hint='Retry · Tap to steer, pull up to straighten';
    }
    return [headline,hint];
  }
  function coach(controller,wheel,dt){
    const offset=predictedLane(tow),ready=tow.z>=zone.start-.28;
    if(!automatic)callers.step(tow,offset,wheel,dt);
    const progress=clamp((tow.z+9)/(zone.end+9));
    if(el('backed').value!==progress)el('backed').value=progress;
    let headline,hint;
    if(tow.afloat){
      if(!finish){
        onRamp(assisted?'Auto launch':tow.score+'/100');
        const record=!assisted&&tow.score>best;
        if(record){
          try{localStorage.setItem(bestKey(),String(tow.score))}catch{}
        }
        el('towBest').textContent=(record?'New best · ':'')+tow.score+'/100';
        el('retry').textContent='Again';
        el('skipTow').textContent='Drive';
        el('ramp').classList.add('result');
        panel?.finish();
      }
      headline='★'.repeat(tow.stars)+'☆'.repeat(3-tow.stars)+'   '+['','She floats!','Nice launch!','Nailed it!'][tow.stars];
      hint='Afloat · '+(tow.centered?'Centered':'Wide')+' · '+(tow.soft?'Soft landing':'Big splash');
    }else if(!panel)[headline,hint]=classicCue(controller,offset,ready);
    if(panel)return;
    caption('rampHint',headline);
    if(!pointLaunch&&drift.enabled)caption('rampCurrent',currentLabel(drift.sample(...rampPoint,sample)));
    caption('distanceLeft',hint);
    el('alignment').style.setProperty('--offset',(clamp(.5+offset/(2*laneLimit),.02,.98)*100).toFixed(2)+'%');
    el('ramp').classList.toggle('ready',ready&&!tow.afloat&&!tow.failed);
  }
  function frame(dt,stick){
    if(stage==='tow'&&panel?.paused)return false;
    elapsed+=dt;
    if(stage==='tow'){
      const axes=panel?.controls;
      if(refit?.up){
        // Use the same hitch, wheel and shifter. Reverse cannot float a
        // winched boat or let the driver push the truck into the creek.
        if(automatic)axes.indicate(1,0);
        else axes.apply(stick??idle,held);
        const power=automatic?1:clamp(axes.throttle);
        backDown(tow,dt,-power,automatic?0:axes.steer,true);
        if(tow.failed){
          release();tow=pickupStart();refit.lifted=null;
          panel.direction('Try again · Drive straight up');
        }else if(tow.z<=-9){
          release();select('');parked();
          return true;
        }
        return false;
      }
      if(pullUp){
        if(pullUp(dt)){
          pullUp=null;release();callers.reset();
          panel.drive(automatic?'auto':'manual');
        }else axes.indicate(1,tow.steer);
        return false;
      }
      let wheel=0;
      if(!tow.afloat&&!tow.failed){
        let reverse;
        if(automatic){
          wheel=launchWheel(tow);
          reverse=Number(tow.z<zone.start);
          axes.indicate(-reverse,wheel);
        }else{
          axes?.apply(stick??idle,held);
          reverse=axes?-axes.throttle:Number(held.has('s'))-Number(held.has('w'))-(stick?.throttle||0);
          wheel=axes?axes.steer:Number(held.has('d'))-Number(held.has('a'))+(stick?.steer||0);
        }
        backDown(tow,dt,clamp(reverse,-1,1),clamp(wheel,-1,1),!!panel);
        if(tow.afloat)trailer(tow.soft);
        if(panel&&tow.failed){
          release();panel.drive(automatic?'auto':'recover');
          pullUp=pullForward(tow);
        }
      }
      coach(!!stick,wheel,dt);
      if(tow.afloat){
        finish+=dt;
        if(floatAtOak&&drift.enabled){
          const {x,z}=floatPose(tow,finish);
          floatFree(tow,finish,dt,drift.sample(x,z,sample));
        }
        if(finish>3.45)complete();
      }
    }
    return false;
  }
  // Pose the same trailer for the paper window without starting a run,
  // touching the controls, saving a rig or recording a launch.
  const staged=towStart();
  // Use the live hitch motion and camera, without committing a launch.
  // The film can seek backwards or skip here directly during warmup.
  let filmTow=towStart(),filming=false;
  function filmTrailer(age){
    filming=true;
    if(age<filmTow.seconds)filmTow=towStart();
    backDown(filmTow,age-filmTow.seconds,.78,0);
    stageRamp(0,age,filmTow);
    camera.updateMatrixWorld();
    return Math.atan2(model.position.x-camera.position.x,camera.position.z-model.position.z);
  }
  function stageRamp(port,time,pose=staged){
    if(port===0){
      site.pad.visible=true;
      ramp??=makeRamp(site);
      ramp.show(pose,time,camera,model);
    }else{
      pointRamp??=publicRamp();
      pointRamp.show(staged,time,camera,model);
    }
  }
  function clearRamp(){filming=false;departure=null;ramp?.hide();pointRamp?.hide()}
  function compose(){
    // The editor has its own clock. Keep drying while the player
    // changes gear, then clear it when the boat is back afloat.
    if(runoff&&refit&&stage){
      const now=performance.now();
      if(stage==='setup')refit.lifted??=now;
      model.userData.runoff=refit.lifted==null?1:clamp(1-(now-refit.lifted)/32000);
    }else if(model.userData.runoff)model.userData.runoff=0;
    const dist=model.position.distanceToSquared(site.pad.position);
    site.pad.visible=stage==='tow'||stage==='setup'||dist<470**2;
    if(departure){
      if(Math.hypot(boat.x-departure.x,boat.z-departure.z)<100){
        departure.rig.wait(departure.state,elapsed);
        return;
      }
      clearRamp();
    }
    if(stage==='tow'){
      (pointLaunch?pointRamp:ramp).show(tow,elapsed,camera,model,view,finish,panel?.monitor);
      // Use the waterline just drawn. At the same hitch travel the
      // shorter slab can still leave the stern in the creek.
      if(runoff&&refit?.up&&refit.lifted==null&&model.position.y+fitted(model).sink>.55)
        refit.lifted=performance.now();
    }else if(stage==='setup'){
      (refit?.port===2?pointRamp:ramp).park(elapsed,model);
      showRig(angle);
    }else if(site.pad.visible){
      if(drift.enabled&&dist<108**2){
        site.wait(waiting,elapsed);
      }else{
        site.clear();
        site.ground(null,false,elapsed,dist<205**2&&boat);
      }
    }
  }
  return {frame,key,compose,retrieve,setup,turn,read,problem,exitSetup,mountRamp,stageRamp,clearRamp,filmTrailer,takeTrailer:()=>start(false,true),
    drawRear(renderer,covered){panel?.monitor.draw(renderer,elapsed,covered)},
    get backing(){return view!==2||tow?.seconds>0||crooked},
    get stage(){return stage},get previewing(){return stage==='setup'},
    prepare:site.prepare,
    // Trim down after the stern floats clear of the trailer.
    get tilt(){
      if(filming||stage==='setup')return 1;
      if(stage!=='tow')return 0;
      const t=clamp((finish-.24)/2.41);
      return 1-t*t*(3-2*t);
    },
    get slip(){return stage!=='tow'?0:finish?-(tow.soft?.97:1.24)*clamp((2.8-finish)*2):tow.failed?0:-tow.speed*clamp((tow.z-3)/3)},
    get impact(){return stage==='tow'&&finish?(tow.soft?.22:.94)*Math.exp(-6*finish):0},
    get splash(){return stage==='tow'&&finish?Math.max(0,1.32-finish)*(tow.soft?.45:1):0}
  };
}
