import {angle,clamp,mix,randomSeed} from '../math.js';
import {Patrol,chaseText,seizure,stakes,patrolContact} from './patrol.js';
import {signalPoints} from './flare.js';
import {ditherFade,paint} from '../shapes.js';
import {pursuitView} from './patrol-view.js';
import {IdleWatch,Mooring,stationNear,wakeOffense} from './idle-watch.js';
import {patrolBoat} from '../dnr-boat.js';
import {forfeit,starts} from '../shore/wharf.js';
import {el,helmMessages,setText as put} from '../hud.js';

export function marinePatrol({traffic,scene,particles,basin,boat,trip,audio,record,report,prepare,cite,escape,home}){
  const ship=traffic.patrol=new Patrol(basin.clearance);
  const view=pursuitView(boat,ship);
  const game=el('game'),signal=el('patrolSignal'),arrow=el('patrolArrow');
  const back=el('returnHome');
  const idle=traffic.idleWatch=new IdleWatch();
  const mooring=new Mooring();
  // Both skiffs fade at the same range, so a chase draws with shaders the
  // moored one already linked. A chase ends long before the fade begins.
  function launch(){
    const model=patrolBoat(scene);
    ditherFade(model.hull,310,380);
    return model;
  }
  // The first creek view can reveal the decal, light bar and glass in
  // both the main camera and the mirror. Prepare the hidden skiff
  // ahead of distant scenery, before either camera sees it.
  let post=launch();
  post.hull.name='DNR · Idle watch';
  const station=post.hull;
  // The queue stops once the boat moves, well before a first chase. Have the
  // tow build the skiff, its blue glow and the spray that marks an escape.
  const spray=getawaySpray(scene,particles);
  for(const o of [post.hull,spray.dots])o.traverse(part=>{part.userData.turn=-1.4});
  let skiff,watch=false,boarding=0,returnIn=0,victory=0,delayedCheer=false;
  // A chart or mission jump interrupts the getaway without recalling
  // the watch boat or shortening the grace period after an escape.
  function endVictory(){
    victory=0;
    view.reset();
  }
  function clear(delay=0){
    idle.reset(delay);
    if(!delay){mooring.away=null;view.reset()}
    watch=false;boarding=victory=0;
    ship.reset();
    if(skiff)skiff.hull.visible=false;
    // The hull lent to a chase from the film goes back to its mooring.
    if(!post){post=skiff;skiff=null}
    back.hidden=signal.hidden=true;
    game.classList.remove('pursuit','detained');
    el('autoDrive').disabled=el('jump').disabled=false;
  }
  function start(reason,rolling){
    if(!reason||!ship.start(boat,reason,rolling?null:mooring.available(boat),rolling))return false;
    idle.reset();endVictory();
    if(ship.station){
      mooring.leave(ship.station);
      traffic.watchBoat=null;
      if(post)post.hull.visible=false;
    }
    prepare();
    // The film draws its chase with the moored boat. Keep that same hull
    // coming and leave its mooring empty, so no second one is built.
    if(rolling){
      mooring.leave(stationNear(boat));
      traffic.watchBoat=null;
      if(!skiff){skiff=post;post=null}
    }
    skiff??=launch();
    audio.towCue('patrol');record('pursuit',reason);
    helmMessages.post(stakes(trip),'warning');
    game.classList.add('pursuit');
    signal.hidden=false;
    el('autoDrive').disabled=el('jump').disabled=true;
    return true;
  }
  function book(){
    const {money,shrimp,fish,finds}=seizure(trip);
    record('citation',ship.reason);
    forfeit(trip);
    cite(ship.reason);
    // The caption follows the officer off the helm before it is hidden.
    game.classList.add('detained');
    report('ticket');
    boat.speed=boat.throttle=boat.boost=0;
    signal.hidden=true;back.hidden=false;
    const loss=[shrimp&&shrimp+' shrimp',fish&&fish+' rod fish',finds&&finds+(finds===1?' find':' finds')].filter(Boolean);
    put(el('ticketTitle'),money?'−$'+money:loss.length?'Catch seized':'Return');
    back.setAttribute('aria-label',[ship.reason,'Fined $'+money,...loss,'Return to '+starts[boat.port||0].name].join(', '));
    returnIn=6;put(el('returnPort'),starts[boat.port||0].name);
    back.focus({preventScroll:true});
  }
  function finish(){
    if(!ship.caught)return;
    clear();home();
  }
  back.onclick=finish;
  signal.onpointerdown=e=>{
    if(e.button!==0)return;
    signal.setPointerCapture(e.pointerId);watch=true;
  };
  function release(){watch=false}
  signal.onpointerup=signal.onpointercancel=signal.onlostpointercapture=release;
  signal.onkeydown=e=>{if(e.key==='Enter')watch=true};
  signal.onkeyup=e=>{if(e.key==='Enter')release()};
  signal.onblur=release;
  function advance(dt,throttle=0){
    idle.tick(boat,dt);
    if(!ship.active){
      if(victory){
        const previous=victory;
        victory+=dt;
        if(delayedCheer&&previous<3.65&&victory>=3.65&&audio.clear)audio.cheer();
        if(victory>=4)victory=0;
      }
      if(idle.advance(boat,dt,throttle))start(wakeOffense);
      return;
    }
    if(ship.caught){
      returnIn-=dt;
      put(el('returnPort'),starts[boat.port||0].name+' · '+Math.ceil(returnIn)+'s');
      if(returnIn<=0)finish();
      return;
    }
    const result=ship.advance(boat,dt);
    if(result==='escaped'){
      clear(15);victory=dt;delayedCheer=true;report('escaped');escape();
    }else if(result==='caught')book();
  }
  function placeWatch(seconds){
    traffic.watchBoat=post?mooring.sample(boat,seconds,ship.active):null;
  }
  // Lend the mission the skiff, wake and Look back control. The regular
  // officer keeps sole ownership of boarding and citation state.
  function showChase(contact,won=false){
    traffic.missionPatrol=contact;
    release();
    // A real stop can interrupt a mission after the officer has launched.
    // Restore the officer's label without hiding the active control.
    const owner=ship.active?undefined:contact?.station?.owner;
    signal.classList.toggle('owner',!!owner);
    signal.setAttribute('aria-label','Hold to look back at '+(owner??'the patrol boat'));
    if(ship.active)return;
    signal.hidden=!contact;
    game.classList.toggle('pursuit',!!contact);
    // Keep the spray. Mission wins already play the crew cheer.
    if(won){victory=.001;delayedCheer=false}
    else endVictory();
    if(contact)audio.towCue(owner?'pole':'patrol');
  }
  function render(t,storm,bearing,reduced,drawPoles,opening){
    spray.update(boat,reduced||boat.disabled?0:victory);
    const gap=boat.bed?.gap??basin.distance;
    const watchBoat=opening??traffic.watchBoat;
    if(watchBoat){
      post??=launch();
      post.update(watchBoat,t,gap,trip.depthAt,storm,boat,reduced);
    }else if(post)post.hull.visible=false;
    drawPoles?.(scene,t,gap,trip.depthAt,storm);
    const contact=patrolContact(traffic);
    if(contact&&!contact.station?.owner){
      skiff??=launch();
      skiff.update(contact,t,gap,trip.depthAt,storm,boat,reduced);
    }else if(skiff)skiff.hull.visible=false;
    if(!contact||contact.caught){helmMessages.hold('chase');return}
    helmMessages.hold('chase','chase',chaseText(contact));
    const a=Math.atan2(contact.x-boat.x,boat.z-contact.z)-bearing;
    arrow.style.transform='rotate('+a.toFixed(3)+'rad)';
  }
  function lookingBack(space){
    return !!patrolContact(traffic)&&!ship.caught&&!boat.disabled&&(watch||space);
  }
  function compose(camera,aim,dt,auto,reduced,looking){
    view.compose(camera,aim,dt,auto,reduced,looking,victory,patrolContact(traffic));
    if(!ship.caught)return;
    boarding=reduced?1:clamp(boarding+dt/1.18);
    const focus=boarding*boarding*(3-2*boarding);
    const d=ship.range,dx=ship.x-boat.x,dz=ship.z-boat.z;
    const off=Math.min(.5,8.4/d);
    const close=clamp((16-d)/9.4),phone=clamp((1.22-camera.aspect)*1.56);
    const x=boat.x+dx*off,z=boat.z+dz*off;
    const old=Math.atan2(camera.position.x-boat.x,camera.position.z-boat.z);
    const dest=Math.atan2(-dx,-dz)+.18+close*1.17;
    const az=old+angle(dest-old)*focus;
    const framing=13.4+phone*11.9-close*2.7;
    const width=2*Math.tan(camera.fov*Math.PI/360)*camera.aspect;
    const dist=mix(Math.hypot(camera.position.x-boat.x,camera.position.z-boat.z),
      Math.max(framing,15.9/width),focus);
    camera.position.set(boat.x+dx*off*focus+Math.sin(az)*dist,
      mix(camera.position.y,5.68+phone*1.5,focus),boat.z+dz*off*focus+Math.cos(az)*dist);
    aim.set(mix(aim.x,x,focus),mix(aim.y,.87,focus),mix(aim.z,z,focus));
  }
  return {start,advance,placeWatch,render,lookingBack,compose,finish,clear,release,endVictory,showChase,station,
    get pursuing(){return !!patrolContact(traffic)},
    get victory(){return victory},get active(){return ship.active},get caught(){return ship.caught}};
}

// Escape spray. Only the patrol uses it, so it lives here instead of being one
// more script to fetch before the title. marinePatrol() still builds it at
// startup, because its shader has to be ready before the first escape.

// Twin fans of spray catch the light as the camera comes down. The drops
// leave the transom with the boat's velocity and fall back under gravity.
function getawaySpray(scene,port){
  const roll=randomSeed(96),count=228;
  const glint=paint(64,64,c=>{
    const halo=c.createRadialGradient(32,32,0,32,32,32);
    halo.addColorStop(0,'white');halo.addColorStop(.31,'#ffffff66');halo.addColorStop(1,'#fff0');
    c.fillStyle=halo;c.fillRect(0,0,64,64);
    c.translate(32,32);c.fillStyle='white';c.beginPath();
    for(let i=0;i<4;i++){
      c.lineTo(31,0);c.lineTo(4,4);c.rotate(Math.PI/2);
    }
    c.closePath();c.fill();
  });
  const {pos,col,dots}=signalPoints(scene,port,count,.38,glint,true);
  dots.name='Sunlit wake';dots.visible=false;
  const drops=Array.from({length:count},(_,i)=>({
    when:1.04+roll()*1.69,up:2.7+roll()*3.6,out:(i%2?1:-1)*(2.1+roll()*5),
    drag:3.5+roll()*4,gold:roll()<.32,x:0,y:0,z:0,vx:0,vz:0
  }));
  let previous=0;
  function update(boat,time){
    if(time<1||time>3.99){
      dots.visible=false;previous=0;return;
    }
    dots.visible=true;
    const sn=Math.sin(boat.yaw),cs=Math.cos(boat.yaw);
    for(let i=0;i<count;i++){
      const d=drops[i],t=time-d.when;
      if(previous<d.when&&t>=0){
        const speed=boat.speed-d.drag,side=Math.sign(d.out)*.73;
        d.x=boat.x-sn*2.25+cs*side;d.z=boat.z+cs*2.25+sn*side;
        d.y=boat.swell+.24;
        d.vx=sn*speed+cs*d.out;d.vz=-cs*speed+sn*d.out;
      }
      const alpha=clamp(t*12)*clamp((d.up/4.905-t)*3.5);
      if(!alpha){col.setXYZW(i,0,0,0,0);continue}
      pos.setXYZ(i,d.x+t*d.vx,d.y+t*(d.up-4.905*t),d.z+t*d.vz);
      if(d.gold)col.setXYZW(i,1,.68,.19,alpha);
      else col.setXYZW(i,.48,.9,1,.82*alpha);
    }
    previous=time;
    pos.needsUpdate=col.needsUpdate=true;
  }
  return {dots,update};
}
