import test from 'node:test';
import assert from 'node:assert/strict';
import {makeBasin,launch as home} from '../game/basin.js';
import {Boat} from '../game/drive.js';
import {ShrimpTrip,TOSS,SOAK,FLIGHT,SINK,HAUL,SWEEP} from '../game/fishing/shrimp.js';

const {clearance}=makeBasin();
function launch(){
  const boat=new Boat(clearance,home),trip=new ShrimpTrip(clearance);
  assert.equal(trip.toggle(boat),'');
  return {boat,trip};
}

test('the starting pass clears both the shore and the hull with room to open the net',()=>{
  const {boat,trip}=launch();
  assert.equal(trip.poles.length,5);
  assert.equal(trip.guidance(boat,0).action,'Drop bait');
  for(const p of trip.poles){
    assert.ok(clearance(p.x,p.z)>3);
    assert.ok(clearance(p.bait.x,p.bait.z)>3);
    assert.ok(Math.abs(Math.hypot(p.bait.x-p.x,p.bait.z-p.z)-2.6)<.001);
  }
  boat.speed=10;
  const blocked=new ShrimpTrip(()=>0);
  assert.match(blocked.toggle(boat),/Slow/);
  boat.speed=0;
  assert.match(blocked.toggle(boat),/open water/);
  assert.equal(blocked.active,false);
  boat.x=boat.z=boat.yaw=0;
  const port=new ShrimpTrip((x)=>x>1?0:20);
  port.toggle(boat);
  assert.ok(port.poles.every(p=>p.x<0));
  assert.equal(port.poles.length,5);
});

test('bait, wait, cast, sink, haul and credit exactly once',()=>{
  const {boat,trip}=launch();
  let t=0;
  const step=dt=>trip.update(boat,t+=dt,dt);
  trip.act(boat,t);
  step(TOSS);
  trip.act(boat,t);
  assert.equal(trip.phase,'idle');
  step(SOAK+.01);
  assert.equal(trip.guidance(boat,t).action,'Cast net');
  trip.act(boat,t);
  step(.16);trip.act(boat,t);
  assert.equal(trip.phase,'net');
  assert.match(trip.toggle(boat),/Finish/);
  step(FLIGHT+SINK);
  assert.equal(trip.guidance(boat,t).action,'Haul net');
  trip.act(boat,t);
  assert.equal(trip.total,0);
  assert.match(step(HAUL),/shrimp/);
  const caught=trip.total;
  assert.ok(caught>0);
  step(3);
  assert.equal(trip.total,caught);
  assert.equal(trip.poles[0].dropped,null);
  assert.equal(trip.poles[0].casts,1);
  trip.toggle(boat);
  assert.equal(trip.total,caught);
  trip.reset();
  assert.equal(trip.poles.length,0);
  assert.equal(trip.total,0);
  assert.equal(trip.active,false);
});

test('early retrieval and motoring out of range can cost the catch',()=>{
  for(const drift of [false,true]){
    const {boat,trip}=launch();
    trip.act(boat,0);trip.update(boat,1,1);
    trip.act(boat,10);
    trip.update(boat,11.16,FLIGHT);
    if(drift){
      boat.z-=18;
      assert.match(trip.update(boat,13,1.84),/tight/);
    }else{
      assert.equal(trip.guidance(boat,11.16).action,'Haul early');
      trip.act(boat,11.16);
    }
    assert.equal(trip.phase,'hauling');
    trip.update(boat,17,4);
    assert.equal(trip.total,0);
    assert.equal(trip.phase,'idle');
  }
});

test('trolling selects the next pole while the first soaks and releases full power on exit',()=>{
  const {boat,trip}=launch();
  trip.act(boat,0);trip.update(boat,1,1);
  for(let i=0;i<640;i++)boat.advance(1/60,i/60,1,0,trip.active);
  assert.ok(boat.speed<1.6 && boat.speed>1.5);
  const next=trip.guidance(boat,12);
  assert.equal(next.pole.number,2);
  assert.equal(next.action,'Drop bait');
  assert.equal(trip.poles[0].dropped,1);
  trip.toggle(boat);
  for(let i=0;i<180;i++)boat.advance(1/60,i/60,1,0,trip.active);
  assert.ok(boat.speed>10);
});

test('bad bait positions give a retry and never spend the bait or disturb a working line',()=>{
  const {boat,trip}=launch();
  const [p]=trip.poles,start={x:boat.x,z:boat.z,yaw:boat.yaw};
  const pose=(forward,side)=>{
    boat.x=p.bait.x-Math.sin(boat.yaw)*(forward+1.86)-Math.cos(boat.yaw)*side;
    boat.z=p.bait.z+Math.cos(boat.yaw)*(forward+1.86)-Math.sin(boat.yaw)*side;
  };
  pose(12,2);
  assert.match(trip.act(boat,1),/Too far from pole.*try again/);
  pose(1,0);
  assert.match(trip.act(boat,2),/Too close/);
  pose(-4,0);boat.speed=-1;
  assert.match(trip.act(boat,3),/behind/);
  assert.equal(trip.phase,'idle');
  assert.equal(p.dropped,null);
  Object.assign(boat,start,{speed:0});
  assert.match(trip.guidance(boat,4).label,/In range/);
  trip.act(boat,4);trip.update(boat,5,1);
  assert.equal(p.dropped,5);
  pose(10,0);
  trip.act(boat,19);
  assert.equal(p.remaining,1);
  assert.equal(trip.poles[0],p);
  assert.equal(trip.hauls,0);
});

test('each green window improves a real cast or haul and returns after a missed pass',()=>{
  function run(castDelay,haulDelay){
    const {boat,trip}=launch();
    trip.act(boat,0);
    trip.update(boat,1,1);
    const t=1+SOAK+castDelay;
    const before=trip.guidance(boat,t).meter;
    trip.act(boat,t);
    assert.deepEqual(trip.castTiming,before);
    const wait=FLIGHT+trip.sink+haulDelay;
    trip.update(boat,t+wait,wait);
    const after=trip.guidance(boat,t+wait).meter;
    trip.act(boat,t+wait);
    assert.deepEqual(trip.haulTiming,after);
    trip.update(boat,t+wait+HAUL,HAUL);
    return trip;
  }
  const hit=run(.5*SWEEP,.15*SWEEP),narrow=run(0,.15*SWEEP),late=run(.5*SWEEP,.65*SWEEP);
  assert.ok(hit.spread>narrow.spread);
  assert.ok(hit.total>narrow.total&&hit.total>late.total);
  assert.equal(hit.report,'Perfect cast & haul');
  const again=run(1.5*SWEEP,1.15*SWEEP);
  assert.equal(again.report,hit.report);
  assert.equal(again.hauls,1);
  assert.ok(again.total>0);
});
