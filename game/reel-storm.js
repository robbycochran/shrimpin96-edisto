import {Quaternion,Vector3} from 'three';
import {clamp} from './math.js';
import {jumps,rampMotion,spans,splashdown} from './jumps.js';
import {Weather} from './weather.js';
import {starts} from './shore/wharf.js';

// Sample the real ramp at the lip once. The title may seek or drop
// frames and must never score a jump. Both reverse angles share this arc.
const gravity=9.81;
export function takeoff(pad,speed){
  const launch={...pad,speed,slip:0,steer:0,tip:0,tipSpeed:0,tipSide:0,riding:pad,landKick:0};
  rampMotion(launch,0,false);
  const flight=(launch.vy+Math.sqrt(launch.vy**2+2*gravity*launch.air))/gravity;
  const fall=gravity*flight-launch.vy;
  const touch={fall,nose:clamp(.042-.023*fall,-.14,launch.airPitch),energy:1};
  return {launch,flight,touch,run:spans[pad.kind].run};
}
const pad=jumps[2].pad,speed=29,lip=1.16,atlantic=takeoff(pad,speed);
export function jumpRun(duration){
  const d=speed*(duration/2-lip);
  return {x:pad.x+Math.sin(pad.yaw)*d,z:pad.z-Math.cos(pad.yaw)*d,
    yaw:pad.yaw,speed,hour:7.12,sea:.3};
}

export function leap(boat,age){
  fly(boat,atlantic,age-lip,(age-lip)*speed);
}
export function fly(boat,{launch,flight,touch,run},t,distance){
  const approach=clamp(1+distance/run);
  boat.dip=boat.nod=boat.climbing=0;
  if(t<0){
    boat.airborne=false;boat.vy=0;
    boat.air=launch.air*approach;
    boat.airPitch=launch.airPitch*clamp(approach*4);
  }else if(t<flight){
    boat.airborne=true;
    boat.air=launch.air+t*(launch.vy-gravity*t/2);
    boat.vy=launch.vy-gravity*t;
    boat.airPitch=clamp(.042+.023*boat.vy,-.14,launch.airPitch);
  }else{
    boat.airborne=false;
    boat.air=boat.airPitch=boat.vy=0;
    boat.landKick=Math.exp(-5.2*(t-flight));
    boat.landing={since:t-flight,...touch};
    splashdown(boat,t-flight,touch);
    boat.slam=Math.max(boat.slam,boat.landKick);
  }
  // Turn the moving water support into fixed ramp support, then give
  // the waves control again as the bow bites into the water.
  const afloat=1-clamp(approach*3)*clamp((flight-t)*5);
  boat.surge*=afloat;boat.bank*=afloat;boat.swell*=afloat;
  boat.pitch*=.35+.65*afloat;
}

// Borrow the game's rain, cloud volume, wet deck and lightning for one
// passage. Restore the live forecast before the next shot or an early exit.
export const strikeAt=.7;
export function squall(weather){
  const front=new Weather();
  const keys=['strength','cover','rain','wind','wet','gust','cell','bolt','flash','thunder'];
  const saved=Object.fromEntries(keys.map(key=>[key,weather[key]]));
  let bolt;
  return {
    clear(){Object.assign(weather,saved)},
    enter(run,spot){
      front.air(.89,12);
      front.wet=1;
      front.cell={x:run.x,z:run.z,width:2280,depth:1220,power:.89};
      for(const key of keys)weather[key]=front[key];
      bolt={...spot(-164,281),seed:1996};
    },
    strike(age,elapsed){
      const t=age-strikeAt;
      weather.bolt=t>=0&&t<.65?bolt:null;
      weather.flash=weather.bolt?clamp(t/.055)*Math.exp(-6.78*Math.max(0,t-.055)):0;
      // One peal, about a second behind the flash.
      weather.thunder=t>=.95&&t-elapsed<.95&&elapsed<.35?.72:0;
    }
  };
}

// Taking the wheel from a shot. The helm needs this too, and shares the film's
// file so that startup loads no extra script.
// Everything the live boat needs to carry on from a shot in the film. The
// film's wave motion settles by itself, so leave the rest to the physics.
const motion=['x','z','yaw','speed','throttle','trim','heave','pitch','swell','bank','surge','steer',
  'air','airPitch','vy','airborne','landKick','slam','flight','launchKind','coolOff','dip','nod','landing','pounding'];
export function pickUp(boat){
  return Object.fromEntries(motion.map(key=>[key,boat[key]]));
}

export function nearestStart({x,z}){
  let port=0,best=Infinity;
  for(const [i,p] of starts.entries()){
    const d=Math.hypot(p.x-x,p.z-z);
    if(d<best){best=d;port=i}
  }
  return port;
}

// The film may stop a shot just short of the bank. Slide back along the boat's
// own track until a visitor who touches nothing coasts to a stop on water.
export const coasting=pace=>4.4*pace;
export function giveRoom(pose,clearance){
  const sn=Math.sin(pose.yaw),cs=Math.cos(pose.yaw),need=coasting(pose.speed);
  const clear=back=>{
    for(let d=0;d<=need;d+=3)if(clearance(pose.x+sn*(d-back),pose.z-cs*(d-back))<2.6)return false;
    return true;
  };
  if(!need||pose.airborne)return pose;
  for(let back=0;back<=90;back+=6)if(clear(back))
    return {...pose,x:pose.x-sn*back,z:pose.z+cs*back};
  return {...pose,speed:Math.min(pose.speed,5)};
}

// Keep the DNR boat where it was in the picture when the pair slides back.
export function alongside(chase,from,to){
  return {...chase,x:chase.x+to.x-from.x,z:chase.z+to.z-from.z};
}

// The film stages its jump. Put the same flight on the real ramp, or on the
// arc the real ramp would have given it.
export function joinRamp(boat,ramps=[]){
  // At the foot of the ramp, the first step would carry a fast boat past the
  // entry. Let it on before it moves.
  if(!boat.air)return rampMotion(boat,0,false);
  if(boat.launchKind==='wake'||boat.launchKind==='wave')return;
  const ramp=ramps.reduce((best,p)=>!best||Math.hypot(p.x-boat.x,p.z-boat.z)<Math.hypot(best.x-boat.x,best.z-boat.z)?p:best,null);
  if(!ramp)return;
  if(boat.airborne){
    boat.launchKind='ramp';boat.launchRamp=ramp.name||'';
    boat.flight=Math.hypot(ramp.x-boat.x,ramp.z-boat.z);
  }else boat.riding=ramp;
}

// Swing from the film's camera to the helm's around the moving hull. A
// straight line between the two would often pass through the boat.
export function swing(camera,hull,seconds=1.3){
  const from={turn:camera.quaternion.clone(),fov:camera.fov,near:camera.near};
  const inverse=new Quaternion(),turn=new Quaternion(),here=new Vector3(),view=new Vector3();
  const offset=new Vector3().subVectors(camera.position,hull).applyQuaternion(inverse.copy(from.turn).invert());
  // From a seat on the boat, back out quickly and over the top rather than
  // turning around among the rails.
  const aboard=offset.length()<6;
  let age=0;
  return {ramp:false,rides:true,hold(lens,boat,dt){
    age+=Math.min(dt,.05);
    if(age>=seconds)return;
    const u=clamp(age/seconds),t=u*u*(3-2*u);
    here.subVectors(lens.position,boat).applyQuaternion(inverse.copy(lens.quaternion).invert());
    turn.copy(from.turn).slerp(lens.quaternion,t);
    lens.quaternion.copy(turn);
    lens.position.lerpVectors(offset,here,aboard?1-(1-t)**3:t).applyQuaternion(turn).add(boat);
    if(aboard)lens.position.y+=2.6*Math.sin(Math.PI*Math.min(1,t*1.15))**2;
    lens.fov=from.fov+(lens.fov-from.fov)*t;
    // The film's net shot skims the water. Until the lens has climbed, the
    // helm's longer near limit would cut away the water right below it.
    lens.near=Math.min(from.near+(lens.near-from.near)*t,Math.max(from.near,.6*lens.position.y));
    lens.updateProjectionMatrix();lens.updateMatrixWorld();
    lens.getWorldDirection(view);
    return Math.atan2(view.x,-view.z);
  }};
}
