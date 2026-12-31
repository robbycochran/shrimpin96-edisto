import {CELL,RES} from './shore-grid.js';
import {toUTC} from './almanac.js';
import {KNOTS} from './drive.js';
import {services} from './fleet/services.js';
import {recall,remember} from './platform.js';

const practiceDay='2026-11-04';
export const practiceDate=new Date(practiceDay).toLocaleDateString('en-US',{
  timeZone:'UTC',month:'short',day:'numeric',year:'numeric'
});
export const practiceTimes=new Map([['ebb','07:47'],['slack','10:39'],['flood','12:33']]);
// Named for both menus. The paper menu reads the phase before the dot, for its
// own label and for links such as ?tide=ebb, and the time after it.
export const practiceChoices=[...practiceTimes].map(([phase,time])=>
  [phase[0].toUpperCase()+phase.slice(1)+' · '+time,time]);
export const slackKnots=.02;
export function practiceClock(mode){
  if([...practiceTimes.values()].includes(mode))return toUTC(practiceDay+'T'+mode);
}

async function load(){
  const [response,{stations,sampler},{openCurrentField}]=await Promise.all([
    fetch(new URL('./tidal-grid.bin',import.meta.url)),import('./currents.js'),import('./current-field.js')
  ]);
  if(!response.ok)throw Error('Current grid unavailable');
  const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
  const data=new Uint8Array(await new Response(stream).arrayBuffer());
  return sampler(openCurrentField(data,RES,CELL,stations.length));
}

// Both menus stage a choice. Starting the trip or applying the weather
// commits it. Cancelling either menu during a download changes nothing.
export function boatDrift({clock,world,boat,trip,canFlow,loader=load,soon}){
  const center={},bow={},stern={};
  const key='shrimpin96.drift';
  let preference=recall(key)==='off'?'':'on';
  function choose(mode){
    if(mode===preference||mode!==''&&mode!=='on')return;
    preference=mode;
    remember(key,mode||'off');
  }
  let pending,read,requested=false,loadFailed=false,hold=true,previousRate;
  const active=()=>requested&&!!read;
  function prepare(){
    loadFailed=false;
    return pending??=loader().then(fn=>{read=fn},error=>{pending=null;throw error});
  }
  function canPractice(){
    return !services.autoJoin&&!world.live&&!world.seat;
  }
  function setEnabled(on,holdPosition=hold){
    loadFailed=false;
    requested=!!on;
    hold=holdPosition;
    // Applying Weather can change the clock independently of the tide.
    if(clock.rate!==0||!canPractice())previousRate=undefined;
  }
  function startTrip(mode=preference){
    setEnabled(!!mode);
    const ms=practiceClock(mode);
    if(active()&&canPractice()&&ms!==undefined){
      previousRate??=clock.rate;
      world.change({ms,rate:0});
    }else{
      // Restore only a hold we created. Respect a deliberate rate of 0.
      if(previousRate)world.change({rate:previousRate});
      previousRate=undefined;
    }
    // A normal departure can get underway while the grid loads. Check the
    // latest choice on each frame so switching off during the fetch sticks.
    // The grid is large, so let the first live frame go ahead of it.
    if(mode==='on'&&!read)return (soon?soon.then(()=>requested?prepare():undefined):prepare()).catch(()=>{
      if(!requested)return;
      requested=false;
      loadFailed=true;
    });
  }
  function sample(x,z,out){
    return active()&&canFlow(x,z)?read(x,z,clock.ms,out):null;
  }
  // Apply to the freshly computed conditions before weather and physics.
  // On the trailer only the water moves. Off leaves the usual flow intact.
  function update(onRamp){
    const enabled=active();
    trip.currentAt=enabled?sample:null;
    boat.holdTide=hold;
    boat.tidal=enabled&&!onRamp?hullFlow(boat,sample,center,bow,stern):null;
    if(!enabled)return;
    const water=onRamp?sample(boat.x,boat.z,center):boat.tidal;
    trip.flow.u=water?.u??0;
    trip.flow.v=water?.v??0;
  }
  return {
    prepare,startTrip,setEnabled,sample,update,remember:choose,
    takeFailure(){
      if(!loadFailed)return false;
      loadFailed=false;
      return true;
    },
    get preference(){return preference},
    get requested(){return requested},
    get ready(){return !!read},
    get hold(){return hold},
    get enabled(){return active()},
    get canPractice(){return canPractice()}
  };
}

// Sample the wetted length once per simulation frame. A cross-flow at
// the bow turns the boat only to the extent that it differs at the stern.
export function hullFlow(boat,read,center,bow,stern){
  const p=read(boat.x,boat.z,center);
  if(!p)return null;
  const s=Math.sin(boat.yaw),c=Math.cos(boat.yaw);
  const a=read(boat.x+2*s,boat.z-2*c,bow)||p;
  const b=read(boat.x-2*s,boat.z+2*c,stern)||p;
  p.turn=Math.max(-.08,Math.min(.08,((a.u-b.u)*c+(a.v-b.v)*s)/4));
  p.u=(a.u+4*p.u+b.u)/6;p.v=(a.v+4*p.v+b.v)/6;
  p.knots=Math.hypot(p.u,p.v)*KNOTS;
  p.bearing=p.knots<slackKnots?null:(Math.atan2(p.u,-p.v)*180/Math.PI+360)%360;
  return p;
}
