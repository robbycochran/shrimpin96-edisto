import {CrewMotion} from './deck-load.js';
import {visitingDriver} from './crew/driver.js';
import {portraitDistance} from './crew/portraits.js';
import {staff} from './pennant.js';
import {hullShade,visitingFinishes} from './boat-finishes.js';
import {overboard} from './crew/overboard.js';
import {followCrew} from './crew/peer-poses.js';
import {makeFishing} from './fishing/cast.js';
import {trimMotor} from './motor-rack.js';
import {rampTrim,seatOnRamp} from './pontoon.js';
import {rigDisplay} from './montauk.js';
import {fitBoat,fitted,stockroom} from './boats.js';
import * as T from 'three';
import {showLamps} from './whaler-fittings.js';

// Borrow the local geometry. Each of the seven reusable berths owns its
// wardrobe, wind, roof shadows, paint and outboard markings.
export function visitingBoat(scene,parts,roof,trip,waterGap,model,visitors,ramps=[]){
  const boat=new T.Group();
  boat.name='Visiting boat';
  let canopy,posed=false,wasWorking=false;
  const detail=[],finishes=visitingFinishes({get value(){return canopy.visible?1:0},get hull(){return hullShade(boat)}});
  function copy(source){
    if(source.name==='Helm'){
      const station=source.clone(false);
      station.add(...source.children.map(copy));
      return station;
    }
    const part=(visitors?.get(source)??source).clone();
    // The local helm owns its glass and wheel textures and can release
    // them on graphics recovery while visitors are still afloat.
    if(source.name==='Helm panel')
      for(const mesh of part.getObjectsByProperty('name','Local helm wear'))mesh.removeFromParent();
    if(source===roof)canopy=part;
    if(source.name==='Driver'||source===roof)part.visible=true;
    if(source.name==='Driver')detail.push(part);
    part.traverse(o=>{
      o.castShadow=false;
      if(o.material)o.material=finishes.forPart(o.material);
    });
    return part;
  }
  for(const source of parts)boat.add(copy(source));
  // Hulls nobody has used yet are still empty. Build one for the first friend
  // who arrives in it, then borrow its parts like the rest.
  const {fit,jobs}=stockroom.get(model);
  stockroom.set(boat,{fit(id){
    fit(id);
    jobs.forEach((job,i)=>{
      const place=boat.getObjectByName(job.container.name);
      if(!job.ids.includes(id)||place.children.some(part=>part.userData.stock===i))return;
      for(const part of job.parts)place.add(copy(part));
    });
  }});
  // A shell takes its lamps along when another hull replaces it.
  const lit=new Set();
  function light(){
    const id=boat.userData.boat;
    if(lit.has(id))return;
    lit.add(id);
    const [mine,friend]=[model,boat].map(b=>b.children.find(o=>o.userData.only===id));
    if(mine?.userData.lights)showLamps(friend,mine.userData.lights,boat);
  }
  function borrowGear(deck){
    deck.add(copy(model.getObjectByName('Angler')),copy(model.getObjectByName('Shrimping gear')));
  }
  const steer=visitingDriver(boat);
  const driverDetail=portraitDistance(boat.getObjectByName('Driver').getObjectByName('Head'));
  let anglerDetail,lastPose=-Infinity;
  const flag=staff(boat);
  const stowed=boat.getObjectByName('Outboard poles');
  const rig=rigDisplay(boat.getObjectByName('Motor rack'),canopy);
  const engine=boat.getObjectByName('Outboard');
  let current,fishing,floatCrew,previousTilt;
  const deck=new T.Group(),water=new T.Group();
  boat.add(deck);scene.add(boat,water);
  const pole={bait:{}},work={approach:()=>pole,poles:[pole],target:pole,spread:1,depthAt:trip.depthAt,clearance:waterGap,weather:trip.weather};
  const pose={crewMotion:new CrewMotion(),roll:0,pitch:0,steer:0,throttle:0};
  function hide(){boat.visible=water.visible=false;lastPose=-Infinity}
  function show(b,dist,t,dt,now){
    const {speed,open}=b.target;
    finishes.update(t,b.target);
    flag(t,b.yaw,speed,dist<125,b.target.flag);
    const spec=b.target.hp+b.target.canopy+open+b.target.model;
    if(spec!==current){rig(b.target.hp,b.target.canopy,open,b.target.model);light();current=spec}
    for(const obj of detail)obj.visible=dist<95;
    const phase=t*1.86+b.seat;
    const plane=Math.min(1.48,Math.abs(speed)/24);
    const afloat=1-Math.min(1,(b.air||0)*.58);
    boat.position.set(b.x,b.swell*afloat+(b.air||0)-fitted(boat).sink+.026*Math.sin(phase)+.125*plane,b.z);
    boat.rotation.set(b.surge*afloat+(b.airPitch||0)+.013*Math.cos(phase)+.06*plane,-b.yaw,b.bank*afloat+.023*Math.sin(phase*.8),'YXZ');
    const lift=b.air||speed>=4&&!b.target.active?
      seatOnRamp(boat,ramps,0,engine.children[0].count,!b.air,b.air):0;
    const tilt=rampTrim(b.target.model)*lift;
    if(tilt!==previousTilt){trimMotor(engine,tilt,0);previousTilt=tilt}
    boat.visible=true;
    const w=b.target.work;
    stowed.count=Math.max(0,10-(w?.count||0));
    Object.assign(pose,{wreck:w?.wreck||0,disabled:w?.snags>=3,boarded:!!w?.boarded,
      x:b.x,z:b.z,yaw:b.yaw,roll:boat.rotation.z,pitch:boat.rotation.x});
    pose.air=b.air||0;pose.vy=w?.vy||0;pose.airborne=!!pose.air&&Number.isFinite(w?.vy);
    followCrew(pose,b.target,dt,lastPose===-Infinity);
    driverDetail(dist);
    const moving=dist<27||w?.wreck||now-lastPose>=1000/(dist<50?24:10);
    if(moving){
      if(dist<95&&!w?.boarded)steer(pose,t+b.seat*.62);
      lastPose=now;
    }
    deck.visible=water.visible=!!w&&dist<105;
    if(w?.boarded)for(const obj of detail)obj.visible=false;
    if(!w?.wreck&&floatCrew)floatCrew(0);
    if(!deck.visible)return;
    if(!fishing){
      fishing=makeFishing(water,deck,borrowGear);
      // The borrowed drive arrives in the local boat's position.
      fitBoat(boat,b.target.model);
      anglerDetail=portraitDistance(deck.getObjectByName('Angler head'));
    }
    anglerDetail(dist);
    const lag=w.paused?0:Math.min(.48,Math.max(0,(now-b.seen)*.001));
    const busy=b.target.active;
    pole.bait=w.bait;
    const line=trip.lines.live.get(b.seat),mark=line?.poles.find(p=>p.number===w.picked);
    // Borrowers can be working a different line. Translate its actual
    // bait age into the visitor's animation clock, including after pause.
    if(w.baited){
      const target=w.owner===trip.lines.seat?trip:w.owner?trip.lines.live.get(w.owner):line;
      const bait=target?.poles.find(p=>p.number===w.number);
      pole.dropped=t-(bait?.dropped==null?2:trip.now-bait.dropped);
    }else pole.dropped=null;
    pole.x=mark?.x??w.bait?.x+2.6*w.side*Math.cos(b.yaw);
    pole.z=mark?.z??w.bait?.z+2.6*w.side*Math.sin(b.yaw);
    const age=line?trip.now-line.plantedAt:w.since+lag;
    Object.assign(work,{active:busy,side:w.side,ride:w.ride,borrowed:w.owner,plantedAt:t-age,
      total:b.target.total,phase:w.phase,elapsed:w.elapsed+lag,sink:w.sink,castRadius:w.radius,
      landing:w.landing,sweep:w.sweep});
    // Keep casts, pole placement and line contact at full speed.
    if(moving||busy||w.boarded||!posed||wasWorking){
      fishing.update(work,t,dt,pose,t);
      posed=true;wasWorking=busy;
    }
    floatCrew??=overboard(boat);
    floatCrew(w.wreck,w.wreckAge+lag,w.side,t,w.boarded);
    deck.visible=!w.boarded;
  }
  return {boat,show,hide};
}
