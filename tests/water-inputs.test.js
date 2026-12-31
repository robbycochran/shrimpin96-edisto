import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector4} from 'three';
import {ShrimpTrip} from '../game/fishing/shrimp.js';
import {waterInputs} from '../game/water-inputs.js';

function scene(){
  const trip=new ShrimpTrip(()=>30,()=>.1,()=>.5);
  trip.weather={sea:0};
  Object.assign(trip.flow,{u:.22,v:-.19,level:1.83,wind:.73,feed:.81,clarity:.64});
  const boat={x:1,z:0,yaw:0,heave:.04,swell:.17,plow:.3,speed:0,slam:.2,steer:0,throttle:0,engines:4};
  const traffic={fleet:[],peers:new Map(),flashFire:new Vector4(),flare:new Vector4()};
  const wildlife={impact:new Vector4(),ripples:[new Vector4()]};
  const lighting={night:{value:1},flash:{value:0},headlight:{value:new Vector4()},lampReach:{value:0}};
  const splash=new Vector4();
  const surface=waterInputs(trip,traffic,wildlife,splash,lighting);
  return {surface,u:surface.uniforms,boat,trip,traffic,wildlife,splash,lighting};
}

test('foam receives the local current gradient and clears it when drift is off',()=>{
  const {surface,boat,u,trip}=scene();
  boat.tidal={u:.22,v:-.19};
  trip.currentAt=(x,z,out)=>Object.assign(out,{u:.22+(x-1)*.025,v:-.19-z*.012});
  surface.sample(boat,1,.04,false,false,1);
  const gradient=u.driftSlope.value;
  assert.ok(Math.abs(gradient.x-.025)<1e-6&&Math.abs(gradient.w+.012)<1e-6);
  assert.equal(gradient.y,0);assert.equal(gradient.z,0);
  trip.currentAt=null;
  surface.sample(boat,2,.04,false,false,2);
  assert.deepEqual(gradient.toArray(),[0,0,0,0]);
});

test('the renderer sees the moving trailer, splash and mullet hit using the same storage',()=>{
  const {surface,boat,u,trip,wildlife,splash,traffic}=scene();
  const frame=surface.sample(boat,1,.04,false,false,1);
  assert.equal(frame.steady,true);
  assert.equal(Math.round(frame.lampStrength),253);
  assert.equal(u.seaLevel.value,1.83);
  assert.equal(u.engines.value,4);
  assert.equal(u.clarity.value,.64);
  const vectors=[u.boat.value,u.beam.value,u.driftPhase.value];
  const trailer=Object.assign(Object.create(boat),{x:-2,z:-10,yaw:Math.PI/2,swell:.91,speed:-1.9});
  splash.set(-3,-10,1,1.05);
  wildlife.impact.set(18,30,.61,.16);
  trip.weather.sea=.71;
  assert.equal(frame,surface.sample(trailer,3,.06,true,true,8));
  assert.equal(frame.hull,trailer);
  assert.equal(frame.time,3);
  assert.equal(frame.opaque,true);
  assert.equal(frame.steady,false);
  assert.equal(frame.lampHeight,1.42+.91+.04);
  assert.equal(u.t.value,8);
  assert.equal(u.speed.value,-1.9);
  assert.equal(u.storm.value,.71);
  assert.equal(u.boat.value.x,-2);
  assert.equal(u.beam.value.x,-2+2.62);
  assert.equal(u.splash.value,splash);
  assert.equal(surface.impact,wildlife.impact);
  assert.equal(u.swimmers.value,wildlife.ripples);
  assert.equal(u.flare.value,traffic.flare);
  assert.equal(u.combustion.value,traffic.flashFire);
  assert.ok(Math.abs(u.driftPhase.value.x-.022)<1e-12);
  for(const [i,name] of ['boat','beam','driftPhase'].entries())assert.equal(u[name].value,vectors[i]);
});

test('trolling, bait plume, mark, night beam and cast query only the selected station once',()=>{
  const {surface,boat,u,trip}=scene();
  const p={bait:{x:4,z:-5},dropped:0,wait:8,number:1};
  trip.poles=[p];trip.active=true;
  const calls=[];
  for(const k of ['approach','soak','plume','school','guidance','opening']){
    const f=trip[k];trip[k]=function(...args){calls.push(k);return f.apply(this,args)};
  }
  const frame=surface.sample(boat,4,.02,true,true);
  assert.deepEqual(calls,['approach','soak','plume','school','guidance','opening']);
  assert.equal(frame.active,true);
  assert.equal(frame.lampStrength,23);
  assert.equal(u.mark.value.w,.5);
  assert.deepEqual(u.plume.value.toArray(),[.88,-.76,.5,0]);
  assert.deepEqual(u.beam.value.toArray(),[1,-2.62,4,-5]);
  assert.ok(u.feeding.value.z>0);
  trip.target=p;trip.phase='net';calls.length=0;
  surface.sample(boat,5,0,false,false);
  assert.deepEqual(calls,['soak','plume','school']);
  assert.equal(u.mark.value.z,0);
  trip.active=false;
  assert.ok(surface.sample(boat,6,.02,false,false).lampStrength>=115);
  assert.equal(u.feeding.value.z,0);
});

test('the long lamp leans into a turn and eases off at a bait pole without a jump',()=>{
  const {surface,boat,trip,lighting}=scene();
  const {headlight,lampReach}=lighting;
  let last={x:0,reach:1};
  const drive=(seconds,check)=>{
    for(let t=0;t<seconds;t+=1/60){
      surface.sample(boat,t,1/60,false,false);
      assert.ok(Math.abs(headlight.value.x-last.x)<.025&&Math.abs(lampReach.value-last.reach)<.08);
      assert.ok(Math.abs(Math.hypot(headlight.value.z,headlight.value.w)-1)<1e-9);
      last={x:headlight.value.x,reach:lampReach.value};
    }
    check();
  };
  boat.x=0;
  boat.steer=1;drive(2,()=>assert.ok(headlight.value.z>.28));
  boat.steer=0;drive(2,()=>assert.ok(Math.abs(headlight.value.z)<.01));
  trip.poles=[{bait:{x:4,z:-5},dropped:0,wait:8,number:1}];trip.active=true;
  drive(2,()=>assert.ok(lampReach.value<.01));
  trip.active=false;drive(2,()=>assert.ok(lampReach.value>.99));
  // On the trailer the lamp keeps its short throw, then eases out once afloat.
  const trailer=Object.assign(Object.create(boat),{towed:true});
  const frame=surface.sample(trailer,3,1/60,false,false);
  assert.equal(lampReach.value,0);assert.equal(Math.round(frame.lampStrength),115);
  last.reach=0;drive(2,()=>assert.ok(lampReach.value>.99));
});

test('nearest wet hull, pursuit override, grounded and airborne rig preserve the wake inputs',()=>{
  const {surface,boat,u,traffic,lighting}=scene();
  const sample=()=>surface.sample(boat,4,.02,false,false);
  const skiff={x:10,z:3,velocity:7,half:2.62,yaw:0};
  traffic.fleet.push({...skiff,x:55});
  traffic.peers.set(2,skiff);
  assert.equal(sample().steady,false);assert.equal(u.vessel.value.x,10);
  skiff.air=1;
  assert.equal(sample().steady,false);assert.equal(u.vessel.value.x,55);
  traffic.rescue={active:true,x:37,z:-2,yaw:.3,half:5,speed:3};
  traffic.peers.clear();
  assert.equal(sample().steady,false);assert.equal(u.vessel.value.x,37);
  assert.equal(u.ship.value.y,.5);
  traffic.patrol={...traffic.rescue,x:18};sample();
  assert.equal(u.vessel.value.x,18);
  traffic.patrol.active=traffic.rescue.active=false;
  Object.assign(boat,{strikeX:7,strikeZ:8,silt:.92,hitCause:'bar'});
  assert.equal(sample().steady,true);
  assert.deepEqual(u.churnSpot.value.toArray(),[7,8,.92,1]);
  lighting.flash.value=1;
  assert.equal(sample().steady,false);
  Object.assign(boat,{air:1.3,airborne:true,speed:26});sample();
  assert.equal(u.lifted.value,1);assert.equal(u.speed.value,0);
});
