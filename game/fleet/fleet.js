import {services} from './services.js';
import {peerPoses} from '../crew/peer-poses.js';
import * as T from 'three';
import {el} from '../hud.js';
import {makeRadioCard} from '../audio/radio-card.js';
import {makeRadio} from '../vhf.js';
import {startPosition} from '../shore/wharf.js';
import {tideAt} from '../almanac.js';
import {connect,fleetEntry,slip} from './room.js';
import {makeFlare} from '../missions/flare.js';
import {towline} from '../tow-boat.js';
import {isCall,liveSignal} from '../missions/distress.js';
import {bendPoint} from '../bodycam.js';

const VISITOR_RETRY_MS=2000;

// Load visiting-boat.js only once a fleet session starts joining or sees
// another boat, keeping peer hull cloning out of cold startup and solo trips
// (#278). Retries append a fresh ?attempt query so the browser bypasses its
// cached failed-module entry after a transient network error.
export function lazyVisitor({load=n=>n?import(`../visiting-boat.js?attempt=${n}`):import('../visiting-boat.js'),retryMs=VISITOR_RETRY_MS,now=()=>Date.now()}={}){
  let factory=null,pending=null,retryAt=0,attempt=0,seenPeer=false;
  return function warm(needed=false){
    if(needed&&!seenPeer){seenPeer=true;retryAt=0}
    if(factory||pending||now()<retryAt)return factory;
    const n=attempt++;
    pending=new Promise(resolve=>resolve(load(n))).then(mod=>{
      if(typeof mod?.visitingBoat!=='function')throw new TypeError('Missing visitingBoat');
      factory=mod.visitingBoat;
      pending=null;
      retryAt=0;
    }).catch(()=>{
      pending=null;
      retryAt=now()+retryMs;
    });
    return factory;
  };
}

// Own the reusable 3D visiting-boat berths and their floating callsign labels.
// While visiting-boat.js is still downloading, peers stay live on the chart,
// radio roster, wakes and flares (fleet peers have no hull-to-hull collision);
// their 3D hulls and labels stay hidden until the module resolves and then
// appear at each peer's latest pose and hull.
export function visitorView({particles,scene,parts,model,visitors,roof,camera,boat,trip,traffic,waterGap,room,poses,labels,gameNode,visitor=lazyVisitor()}){
  let labelW=labels.clientWidth||0,labelH=labels.clientHeight||0;
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(entries=>{
    const box=entries[0]?.contentRect;
    if(box){labelW=box.width;labelH=box.height}
  }).observe(labels);
  const active=new Map(),projected=new T.Vector3();
  const calls=traffic.calls;
  // Share only the launch time and origin boat. Draw the flight, embers
  // and reflection locally. Allocate effects only for nearby incidents.
  function flight(slot,shot){
    if(!shot){slot.flare?.stop();slot.shown=null;return}
    if(!slot.flare)slot.flare=makeFlare(scene,slot.red=new T.Vector4(0,0,0,0),particles);
    if(slot.shown!==shot){
      projected.set(shot.x,shot.y,shot.z);
      slot.flare.fire(projected,shot.yaw,shot.side,shot.distance);
      slot.shown=shot;
    }
    slot.flare.update(shot.age);
  }
  // Check both messages so a stale or reassigned berth never acquires
  // a line just because another skipper once had its seat number.
  const hull=i=>i===room.seat?model:active.get(i)?.model?.boat;
  function tie(i,c,now){
    if(!c?.progress||c.other===i)return;
    const helper=c.other===room.seat?calls.aid:liveSignal(room.peers.get(c.other),now);
    if(!helper||helper.key!==c.key||helper.reply!==c.reply)return;
    if(c.other===room.seat?helper.to!==i:helper.kind!=='help'||helper.other!==i)return;
    const from=hull(c.other),to=hull(i);
    if(!from?.visible||!to?.visible||from.position.distanceTo(to.position)>23)return;
    const slot=active.get(i===room.seat?c.other:i);
    if(!slot)return;
    if(!slot.rope)slot.rope=towline(scene,true);
    slot.rope(from,to,.9);
  }
  function hideAll(){
    for(const {tag,model} of active.values()){
      tag.hidden=true;model?.hide();
    }
  }
  function display(t,dt){
    const now=poses.now;
    if(!boat.disabled)traffic.flare.w=0;
    let closest=Infinity;
    for(const [i,slot] of active){
      slot.rope?.(null);
      if(room.peers.has(i))continue;
      flight(slot,null);
      slot.tag.hidden=true;
      slot.model?.hide();
    }
    if(!room.peers.size)return;
    const lift=gameNode.classList.contains('liveChart')?38:0;
    camera.updateMatrixWorld();
    let arrivals=0;
    for(const [i,b] of room.peers){
      const sample=poses.slots.get(i);
      if(sample?.peer!==b)continue;
      if(!active.has(i)){
        const tag=document.createElement('span');
        tag.style.left=tag.style.top='0';
        labels.append(tag);
        active.set(i,{tag});
      }
      const slot=active.get(i),{tag}=slot;
      const d=sample.distance;
      flight(slot,sample.flight);
      if(!boat.disabled&&slot.red?.w>0&&d<closest){
        closest=d;traffic.flare.copy(slot.red);
      }
      if(d>440||d<2.8){
        slot.model?.hide();
        tag.hidden=true;continue;
      }
      if(!slot.model){
        // Seven skiffs can arrive in one poll. Distribute the initial
        // uploads over at most four frames. Always draw a nearby hull or
        // rescue immediately. Map, signals and wakes are already live.
        if(arrivals>=2&&d>9&&!b.target.signal?.key){tag.hidden=true;continue}
        const build=visitor(true);
        if(!build){tag.hidden=true;continue}
        slot.model=build(scene,parts,roof,trip,waterGap,model,visitors,traffic.ramps);
        arrivals++;
      }
      slot.model.show(b,d,t,dt,now);
      // Use the displayed hull origin for the label. During a jump the
      // wave sample can be several metres below the boat.
      projected.copy(slot.model.boat.position);
      projected.y+=3.25;
      bendPoint(projected.project(camera),camera.aspect);
      tag.hidden=d>250||Math.abs(projected.z)>1||Math.abs(projected.x)>.96||Math.abs(projected.y)>.88;
      if(!tag.hidden){
        const distress=isCall(b,now);
        tag.classList.toggle('sos',distress);
        tag.classList.toggle('onCard',distress&&traffic.response?.caller===b);
        const w=b.target.work;
        const task=w?.boarded?'Under tow':w?.wreck===1?'On fire':w?.wreck?'Overboard':w?.phase==='net'?'Casting':w?.phase==='hauling'?'Hauling':w?.phase==='bait'?'Baiting':
          b.target.active&&w?.since<1.8?'Setting poles':b.target.active?'Shrimping':'';
        const title=(distress?'SOS · ':'')+'#'+i+' '+b.target.badge.name+' · '+(task||Math.round(d)+' m');
        if(tag.textContent!==title)tag.textContent=title;
        if(labelW>0&&labelH>0){
          if(slot.left!==undefined){tag.style.left=tag.style.top='0';slot.left=slot.top=undefined}
          const x=Math.max(75,Math.min(labelW-75,(projected.x+1)*.5*labelW));
          const y=(1-projected.y)*.5*labelH-lift;
          const place='translate3d('+x.toFixed(1)+'px,'+y.toFixed(1)+'px,0) translate(-50%,-100%)';
          if(slot.place!==place)tag.style.transform=slot.place=place;
        }else{
          if(slot.place!==undefined){tag.style.transform='';slot.place=undefined}
          const left='clamp(75px,'+(projected.x+1)*50+'%,100% - 75px)',top='calc('+(1-projected.y)*50+'% - '+lift+'px)';
          if(slot.left!==left)tag.style.left=slot.left=left;
          if(slot.top!==top)tag.style.top=slot.top=top;
        }
      }
    }
    // Both players and any nearby spectators see the same working line.
    tie(room.seat,calls.call,now);
    for(const [i,b] of room.peers)if(isCall(b,now))tie(i,b.target.signal,now);
  }
  return {warm:visitor,hideAll,display};
}

// Solo and fleet trips run the same path. A solo room makes no requests,
// so there are no visitors to draw and no voice channel to open.
export function makeFleet({particles,record=()=>{},scene,parts,model,visitors,roof,camera,boat,trip,traffic,audio,menuSound,release,stopped,underway,world,waterGap,receiver=true}){
  const visitor=lazyVisitor();
  let view,lastSeat=0,joiningSlip;
  const card=makeRadioCard({trip,audio,record,release,menuSound,stopped,shown:receiver,opened:()=>entry.enter()});
  const held=()=>stopped()||card.open;
  function status(state,seat,peers,retry){
    traffic.seat=seat;
    card.status(state,seat,peers,retry);
    if(peers.size)visitor(true);
    else if(state==='joining'||state==='live')visitor(false);
    if(!peers.size)view?.hideAll();
  }
  function arrive(seat){
    const start=joiningSlip||boat.home;
    const atStart=!lastSeat&&Math.hypot(boat.x-start.x,boat.z-start.z)<1&&!trip.active&&!trip.poles.length;
    joiningSlip=null;
    boat.home=boat.port?startPosition(boat.port,seat,tideAt(world.clock.ms).level):slip(seat);lastSeat=seat;
    if(atStart)Object.assign(boat,boat.home);
  }
  const calls=traffic.calls;
  const room=connect({boat,trip,underway,world,stopped:held,status,arrive,report:card.report,
    distress:()=>underway()?calls.wire(held()):null});
  calls.room=room;
  traffic.peers=room.peers;
  const poses=peerPoses(room.peers,boat,trip,waterGap);
  view=visitorView({particles,scene,parts,model,visitors,roof,camera,boat,trip,traffic,waterGap,room,poses,
    labels:el('callsigns'),gameNode:el('game'),visitor});
  const radio=makeRadio(room,card.report,audio,card.device);
  card.attach(room,radio);
  // A strict solo trip never waits to enter a room.
  if(!services.fleet)room.solo();
  // Wait for one frame afloat before starting the join timeout. On a
  // cold phone the first draw can hold the event loop longer than the
  // network deadline, even when a seat is waiting on loopback.
  const entry=fleetEntry(room,{fleet:services.fleet,underway,joining(){joiningSlip={...boat.home}}});
  // Only before a boat has left. The room, the cooler and the clock are its
  // trip's from then on.
  function alone(on){
    entry.alone(on);card.refresh();room.solo();
  }
  function advance(seconds,dt,now){
    // Keep the one-metre admission test relative to an idle boat in this
    // current. Motor travel and chart jumps still count as leaving the slip.
    // Keep it when a join fails. The tide goes on moving the boat until the
    // player presses Retry.
    if(joiningSlip&&boat.tidal){
      joiningSlip.x+=boat.groundMotion.setX*dt;
      joiningSlip.z+=boat.groundMotion.setZ*dt;
    }
    poses.advance(seconds,dt,now);
  }
  // A restart puts the boat back at home, so count the drift from there again.
  function leaveScene(){
    entry.leaveScene();
    if(joiningSlip)joiningSlip={...boat.home};
  }
  // Leaving the fleet removes the Voice switch. Restore local boat calls
  // in solo without turning WebRTC or the player's microphone back on.
  return {get tuned(){return !room.seat||radio.tuned},key:card.key,alone,get begun(){return entry.begun},advance,display:view.display,launch:entry.launch,keepScene:entry.keepScene,leaveScene,quiet:radio.stop,blocked:()=>card.open};
}
