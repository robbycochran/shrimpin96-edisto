// @ts-check
// The trip has three clocks. Animation callback timestamps set the local
// step. Network offsets and smoke use monotonic wall samples. Guests may
// have a shared sea clock that keeps moving while a menu is open.
import {clamp,randomSeed} from './math.js';
import {crestJump} from './jumps.js';
import {motion,exposure} from './swell.js';

// A UUID, a sound buffer or a new mesh can consume any number of random
// values. Draw each gameplay seed once before constructing any graphics.
// A shuffle in the parking lot cannot reroll a net or a pod of dolphins.
export function outingRolls(seeds={}){
  const stream=key=>randomSeed(seeds[key]??Math.floor(Math.random()*4294967296));
  return {crew:stream('crew'),outfit:stream('outfit'),wildlife:stream('wildlife'),
    net:stream('net'),rod:stream('rod'),luck:stream('luck')};
}

export function timebase(wall=()=>performance.now()){
  return {wall,dt:0,delta:0,time:0,seaTime:0,bearing:0,mode:'waiting',serial:0,
    begin(now,last){
      this.delta=(now-last)*.001;
      this.dt=clamp(this.delta,0,.085);
    }};
}

// One mutable frame record. Mode changes can happen while polling the pad
// or floating the trailer free. Read live getters at the original boundaries.
export function selectMode(ui){
  if(ui.inCooler)return 'cooler';
  if(ui.launch.previewing)return 'preview';
  if(ui.paused)return 'paused';
  if(ui.fleet.blocked())return 'waiting';
  return ui.launch.stage?'launch':'trip';
}

// This object holds references to the same boat, traffic and catch as the
// views. No scene snapshot, DOM, GPU or timer scheduling in the update.
export function makeOuting({world,boat,traffic,trip,weather,basin,rollers,keys,guide,
  launch,rod,lens,tow,patrol,snacks,missions,plunge,atmosphere,wildlife,look,jump,observe,activity,haul}){
  function move(t,stick){
    const {dt,time,seaTime}=t;
    if(!boat.autoTrim&&!trip.active)boat.trim=clamp(boat.trim+dt*.47*(Number(keys.has(']'))-Number(keys.has('['))));
    const atHelm=!launch.stage&&!rod.active&&!lens.active;
    // Watch a mission's catch land in the cooler before driving off, and wait for
    // what a new one needs.
    const helm=atHelm&&!missions?.landing&&!missions?.readying;
    const manual=helm?clamp(Number(keys.has('w'))-Number(keys.has('s'))+stick.throttle,-1,1):0;
    const wheel=helm?clamp(Number(keys.has('d'))-Number(keys.has('a'))+stick.steer,-1,1):0;
    if(atHelm)look(stick,dt);
    // Hold the start against tide and wind until the first throttle input.
    // A boat dropping in has to reach the water first.
    const waiting=!!trip.contest||!!missions?.ready&&(!manual||!!plunge?.falling);
    plunge?.advance(dt,waiting,!!manual||!!wheel,trip.phase!=='idle');
    if(waiting)return 0;
    trip.declines(manual);
    const [power,turn]=guide.drive(dt,manual,wheel);
    const previousLandings=boat.landings,wasFlying=boat.airborne;
    boat.advance(dt,time,power,turn,trip.active||rod.active,trip.ride);
    tow.advance(dt,!launch.stage);
    patrol.advance(dt,trip.active||guide.route.length?0:manual);
    if(patrol.caught)return;
    const gap=boat.bed?.gap??basin.distance;
    if(!boat.airborne)motion(boat,seaTime,gap(boat.x,boat.z),dt,weather.sea,weather.vortex,gap,trip.depthAt);
    if(!boat.disabled&&!trip.active){
      const cross=trip.flow.windX*Math.cos(boat.yaw)+trip.flow.windZ*Math.sin(boat.yaw);
      boat.leeway+=cross*.029*(.15+.85*weather.wind);
    }
    crestJump(boat,Math.max(exposure(boat.x,boat.z),weather.sea),
      !trip.active&&!guide.route.length&&!launch.stage);
    if(boat.airborne||boat.air>.1){
      boat.surge=boat.bank=boat.swell=0;
      boat.slam=boat.vent=boat.resistance=0;
      boat.floatState=null;
    }
    if(!wasFlying&&boat.airborne&&!boat.landings)jump('launch');
    if(boat.landings>previousLandings){
      jump('land');
      boat.slam=Math.max(boat.slam,boat.landKick);
    }
    return manual;
  }

  function advance(t,stick){
    const {dt,time}=t;
    ++t.serial;
    world.advance(t.wall(),dt,!launch.stage);
    t.seaTime=world.seconds;
    // Traffic samples the previous smoothed peers before the next pose.
    traffic.navigate(boat,t.seaTime,dt,world.live);
    if(!launch.stage)rollers.update(boat,traffic,t.seaTime);
    atmosphere();
    if(patrol.caught){
      patrol.advance(dt);
      return 'ticket';
    }
    const wasWorking=trip.active;
    const manual=move(t,stick);
    if(patrol.caught)return 'stopped';
    const playing=dt>0&&!launch.stage;
    if(playing&&!missions?.active)snacks.advance(boat,dt,trip.currentAt);
    // Finishing a contest retires its pole and starts the in-boat pour.
    // Don't open the ordinary modal cooler as well.
    const previousHaul=trip.latestHaul,contest=trip.contest;
    const message=trip.update(boat,time,dt);
    if(playing&&missions?.active)missions.advance(dt,manual,t.delta,trip.contest);
    if(rod.active)rod.update(dt,stick.steer);
    observe(t.delta);
    activity(wasWorking!==trip.active,message);
    if(!contest&&trip.latestHaul&&trip.latestHaul!==previousHaul){
      haul();
      return 'haul';
    }
    return 'driving';
  }
  function encounters(t,overhead){
    // The pursuit camera swings toward the skiff. Base new crossings on
    // the bow so that swing alone cannot put an animal under the prop.
    const alongBow=overhead||missions?.active&&patrol.pursuing;
    const animal=wildlife.advance(boat,t.time,alongBow?boat.yaw:t.bearing,weather.sea,trip.depthAt,t.seaTime);
    if(animal&&!launch.stage&&!patrol.active&&!rod.active&&!trip.active)patrol.start(animal);
  }
  return {advance,encounters};
}
