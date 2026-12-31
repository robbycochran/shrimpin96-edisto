import {atMarina,quayAngle} from '../shore/marina.js';
import {inMarina} from '../channel.js';
import {KNOTS} from '../drive.js';

// Arcade thresholds, in seconds on the active helm. The 4-knot advisory
// stays independent of the higher threshold for a deliberate fast pass.
export const wakeOffense='Speeding in the idle zone';
export const fastPass=20,grace=4.5;
// A film shot can hand over a boat already running in the zone.
export const scenePass=30;

// Just down the channel from B5 and across from Pressley's. Keep the
// officers to one side of the sailing line and outside the berth mouths.
// The scow lip is at (261,60). Face the approaching boats, just off
// their centreline. Flyover in traffic.js lets a jump land past the skiff.
const [x,z]=atMarina(244,63.25);
export const stations=[
  {x:2457,z:732,yaw:.69},
  {x,z,yaw:quayAngle+Math.PI/2}
].map(site=>({...site,post:true,speed:0,age:0,half:2.34,radius:1.11}));
export function stationNear(boat,radius=420){
  return stations.find(p=>Math.abs(boat.x-p.x)<radius&&Math.hypot(boat.x-p.x,boat.z-p.z)<radius);
}

export class IdleWatch{
  constructor(){this.reset()}
  reset(delay=0){
    this.delay=delay;
    this.fast=0;
    this.warning=0;
    this.pass=0;
  }
  // Overlook the zone the boat is handed over in, until it leaves or this
  // many seconds go by. It runs on through a chase that began in the film.
  overlook(){this.pass=scenePass}
  tick(boat,dt){
    if(this.pass)this.pass=inMarina(boat.x,boat.z)?Math.max(0,this.pass-dt):0;
  }
  advance(boat,dt,throttle){
    if(dt<=0)return false;
    this.delay=Math.max(0,this.delay-dt);
    if(this.pass||this.delay||boat.disabled||!inMarina(boat.x,boat.z)||boat.speed*KNOTS<=fastPass){
      this.fast=this.warning=0;
      return false;
    }
    // Count the operator's input, never the decaying engine power. Backing
    // off even on the last beat will prevent a stop while the hull coasts.
    if(throttle<=.25){
      this.fast=Math.max(0,this.fast-dt*5.5);
      this.warning=0;
      return false;
    }
    this.fast+=dt;
    this.warning=this.fast+1e-8<.5?0:Math.max(1,Math.ceil(grace-this.fast-1e-8));
    return this.fast+1e-8>=grace;
  }
}

// Publish the pose last sampled after boat movement. Navigation on the
// next step reads this same object even if the scene was never drawn.
export class Mooring{
  anchored={};
  away=null;
  available(boat){
    const local=stationNear(boat,108);
    return local===this.away?null:local;
  }
  leave(station){
    this.away=station;
  }
  sample(boat,seconds,pursuit){
    const local=stationNear(boat);
    if(this.away&&!pursuit&&local!==this.away)this.away=null;
    if(!local||local===this.away)return null;
    Object.assign(this.anchored,local);
    this.anchored.yaw+=.048*Math.sin(seconds*.43);
    return this.anchored;
  }
}
