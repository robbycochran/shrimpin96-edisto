import assert from 'node:assert/strict';
import test from 'node:test';
import {Group,Scene,Vector3} from 'three';
import {Boat} from '../game/drive.js';
import {ShrimpTrip,FLIGHT,HAUL} from '../game/fishing/shrimp.js';
import {makeFishing} from '../game/fishing/cast.js';
import {bindCrew} from '../game/crew/crew-study.js';
import {NetSplash} from '../game/fishing/net-splash.js';
import {Leadline} from '../game/fishing/cast-flight.js';

const cols=2*Leadline.spokes,rim=2*Leadline.rings*(cols+1);
// Bait, soak, throw, haul and the next soak with the splash listening in.
function cruise({fitted=true,side=1,fps=60,bait='clay',spread=1}={}){
  const scene=new Scene(),model=new Group(),flat=()=>28;scene.add(model);
  const b=new Boat(flat),trip=new ShrimpTrip(flat,()=>.25,()=>.5);
  b.x=16084;b.z=-11712;b.yaw=.73;trip.rig.net='2.09';trip.rig.bait=bait;trip.flow.depth=1.65;
  const fish=makeFishing(scene,model),actor=model.getObjectByName('Angler');
  if(fitted){bindCrew(actor,true);actor.userData.outfit='slick'}
  const web=scene.getObjectByName('Cast net'),pos=web.geometry.attributes.position;
  let time=0;
  const tick=(dt=1/fps)=>{
    time+=dt;b.roll=.04*Math.sin(2*time);
    model.position.set(b.x,0,b.z);model.rotation.set(0,-b.yaw,b.roll,'YXZ');model.updateMatrixWorld(true);
    trip.update(b,time,dt);fish.update(trip,time,dt,b);model.updateMatrixWorld(true);
  };
  const hem=()=>Array.from({length:cols},(_,i)=>new Vector3().fromBufferAttribute(pos,rim+i));
  trip.toggle(b);trip.poles.length=1;
  const c=Math.cos(b.yaw),s=Math.sin(b.yaw);
  trip.poles[0].bait={x:b.x+side*4.7*c+2.8*s,z:b.z+side*4.7*s-2.8*c};
  tick(2.5);trip.act(b,time);
  while(trip.phase==='bait')tick();
  for(let t=0;t<12.2;t+=1/fps)tick();
  const act=()=>trip.act(b,time);
  act();trip.spread=spread;assert.equal(trip.phase,'net');
  return {trip,web,tick,hem,act};
}
const jump=(a,b)=>Math.max(...a.map((p,i)=>p.distanceTo(b[i])));

test('every lead splashes once going down and once coming up, where it is drawn',t=>{
  const {enter,leave}=NetSplash.prototype;
  t.after(()=>Object.assign(NetSplash.prototype,{enter,leave}));
  for(const place of [{},{fitted:false,spread:.4},{side:-1,fps:12}]){
    const down=[],up=[],name=JSON.stringify(place);
    NetSplash.prototype.enter=function(i,x,z,...rest){down.push({i,x,z});return enter.call(this,i,x,z,...rest)};
    NetSplash.prototype.leave=function(i,x,z,...rest){up.push({i,x,z});return leave.call(this,i,x,z,...rest)};
    const {trip,tick,hem,act}=cruise(place);
    let checked=0;
    while(trip.elapsed<FLIGHT+trip.sink+.1){
      tick();
      const now=hem();
      for(;checked<down.length;checked++){
        const {i,x,z}=down[checked],p=now[2*i];
        assert.ok(Math.hypot(p.x-x,p.z-z)<.35,'splash at its lead '+name);
        assert.ok(p.y<.01,'that lead is under '+name);
      }
    }
    assert.deepEqual(down.map(e=>e.i).sort((a,b)=>a-b),[...Array(Leadline.spokes).keys()],name);
    assert.equal(up.length,0);
    act();while(trip.phase==='hauling')tick();
    assert.equal(down.length,Leadline.spokes,'nothing falls back in '+name);
    assert.deepEqual(up.map(e=>e.i).sort((a,b)=>a-b),[...Array(Leadline.spokes).keys()],name);
  }
});

test('one net goes from the hands to the basket and back into the hands without a jump',()=>{
  for(const place of [{},{fitted:false},{side:-1}]){
    const {trip,web,tick,hem,act}=cruise(place),name=JSON.stringify(place);
    let last=hem(),most=0;
    const watch=()=>{
      tick();assert.ok(web.visible);
      const now=hem();most=Math.max(most,jump(last,now));last=now;
    };
    while(trip.elapsed<FLIGHT+trip.sink+.1)watch();
    act();while(trip.phase==='hauling')watch();
    assert.ok(trip.poles[0].dropped!==null,'bait is left for another throw');
    for(let i=0;i<120;i++)watch();
    assert.ok(most<.24,`${most.toFixed(2)} m in a frame ${name}`);
  }
});

test('a haul pressed at any moment of the throw brings the net in from where it was',()=>{
  for(const at of [.05,.2,.5,.9,1.09])for(const fitted of [true,false]){
    const {trip,tick,hem}=cruise({fitted}),name=`${at} ${fitted}`;
    while(trip.elapsed<at)tick();
    let last=hem(),most=0;
    trip.phase='hauling';trip.elapsed=0;trip.pending=0;
    while(trip.elapsed<HAUL-1/30){tick();const now=hem();most=Math.max(most,jump(last,now));last=now}
    assert.ok(most<.24,`${most.toFixed(2)} m in a frame ${name}`);
  }
});
