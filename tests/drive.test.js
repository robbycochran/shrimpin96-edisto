import test from 'node:test';
import assert from 'node:assert/strict';
import {atOak,oakU,oakV,oakAngle} from '../game/shore/live-oak.js';
import { Boat, TOP, INITIAL_HEADING, engines, KNOTS, boostDuration, boostLens } from '../game/drive.js';
import { makeBasin, docks, launch, randomSeed, placeName } from '../game/basin.js';

const basin=makeBasin();
const openWater=()=>new Boat(()=>100);
function run(boat,seconds,power=0,wheel=0,hz=60) {
  for(let step=0;step<Math.round(hz*seconds);step++){
    boat.advance(1/hz,(step+1)/hz,power,wheel);
  }
}
test('anchoring after a turn levels the hull without resetting damage, gear or trim',()=>{
  const b=openWater();
  run(b,6,1,1);
  assert.ok(Math.abs(b.roll)>.1&&Math.abs(b.heave)>.01);
  b.dropIn();
  Object.assign(b,{swell:.2,bank:-.1,surge:.04,floatState:{},snags:1,cans:4});
  const {x,z,yaw,trim}=b;
  b.settleAtAnchor();
  assert.deepEqual([b.x,b.z,b.yaw,b.trim,b.snags,b.cans],[x,z,yaw,trim,1,4]);
  assert.deepEqual([b.heave,b.rock,b.roll,b.pitch,b.surge,b.swell,b.bank,b.settleY,b.arrival,b.floatState],
    [0,0,0,0,0,0,0,0,-1,null]);
});

test('a boat has a level pose before its first step, so the chart can open at once',()=>{
  const b=new Boat(()=>Infinity);
  for(const key of ['roll','rock','pitch','heave','bank','surge','swell'])assert.equal(b[key],0,key);
});

test('idle rocks at anchor without drifting or pivoting',()=>{
  const b=openWater();
  run(b,6,0,1);
  assert.equal(b.x,0);assert.equal(b.z,0);
  assert.equal(b.yaw,INITIAL_HEADING);
  assert.notEqual(b.heave,0);assert.notEqual(b.rock,0);
});
test('the faster stock and arcade rigs keep boost headroom inside the fleet limit',()=>{
  let previous=0;
  for(const hp of engines){
    const b=openWater();b.rigUp({hp});
    run(b,4,1);assert.ok(b.speed>7&&b.speed<b.top*.64);
    run(b,6,1);assert.ok(b.speed<b.top*.96);
    run(b,20,1);
    const cruise=b.speed;
    assert.ok(cruise>previous);previous=cruise;
    if(hp===150)assert.equal(Math.round(cruise*KNOTS),58);
    if(hp===1600)assert.equal(Math.round(cruise*KNOTS),158);
    b.boost=boostDuration;
    run(b,.15,1);
    assert.ok(boostLens(b,false)>3);
    assert.equal(boostLens(b,true),0);
    run(b,3,1);assert.ok(b.speed>cruise&&b.speed<=108);
    run(b,2,1);assert.equal(boostLens(b,false),0);
    run(b,8,-1);assert.equal(b.speed,-4.2);
  }
});
test('accelerates, coasts to a stop, reverses and resets',()=>{
  const b=openWater();run(b,4,1);
  assert.ok(b.speed>10 && b.speed<TOP);
  const speed=b.speed;run(b,1);
  assert.ok(b.speed>0 && b.speed<speed);
  run(b,30);assert.equal(b.speed,0);
  run(b,6,-1);assert.ok(b.speed<0 && b.speed>=-4.2);
  b.reset();assert.equal(b.speed,0);assert.equal(b.yaw,INITIAL_HEADING);
  assert.equal(b.x,0);assert.equal(b.z,0);
});
test('steering responds to speed, leans into turns, and reverses direction astern',()=>{
  const fast=openWater(), slow=openWater(), reverse=openWater();
  run(fast,20,1);run(slow,1,1);run(reverse,3,-1);
  run(fast,1,1,1);run(slow,1,1,1);run(reverse,1,-1,1);
  assert.equal(fast.speed,TOP);
  assert.ok(slow.yawRate>fast.yawRate && fast.yawRate>0);
  assert.ok(fast.roll<0 && reverse.yawRate<0);
});
test('comparable trajectories at 30, 60 and 120 Hz',()=>{
  const track=hz=>{
    const b=openWater();
    for(const [dt,power,wheel] of [[4,1,0],[1,1,-1],[1,1,0],[2,1,1],[1,0,0]])
      run(b,dt,power,wheel,hz);
    return b;
  };
  const reference=track(60);
  for(const b of [track(30),track(120)]){
    assert.ok(Math.hypot(b.x-reference.x,b.z-reference.z)<.12);
    assert.ok(Math.abs(b.yaw-reference.yaw)<.002);
  }
});
test('start has room to accelerate and reach the fork, bank stops the hull, reverse frees it',()=>{
  const b=new Boat(basin.clearance,launch);
  assert.equal(placeName(b.x,b.z),'Big Bay Creek');
  assert.ok(basin.clearance(b.x,b.z)>25 && basin.distance(b.x,b.z)>53);
  run(b,10,1);assert.ok(b.speed>17 && b.z>launch.z+120);
  // Turn towards the west marsh to check grounding and recovery.
  b.reset();b.yaw=-Math.PI/2;
  run(b,12,1);assert.ok(Math.abs(b.speed)<.5);
  const d=basin.distance(b.x,b.z);assert.ok(d>1 && d<6);
  run(b,4,-1);assert.ok(basin.distance(b.x,b.z)>d+5);
});
test('all landings span a bank and have a solid pier head',()=>{
  for(const [shore,head,z] of docks) {
    assert.ok(basin.distance(shore,z)<0);
    assert.ok(basin.distance(head,z)>4);
    assert.equal(basin.clearance(head,z),0);
    const s=Math.sign(shore-head);
    const b=new Boat(basin.clearance,{x:head-s*24,z,yaw:s*Math.PI/2});
    run(b,6,1,0,15);
    assert.ok((head-b.x)*s>4&&(head-b.x)*s<7);
    assert.ok(Math.abs(b.speed)<.2);
  }
  // Live Oak's floating section runs across the creek at a different
  // bearing to the older straight piers. Drive into its seaward face.
  const [x,z]=atOak(31,53);
  const b=new Boat(basin.clearance,{x,z,yaw:-oakAngle});
  run(b,6,1,0,15);
  assert.ok(Math.abs(oakU(b.x,b.z)-31)<.1);
  assert.ok(oakV(b.x,b.z)>33&&oakV(b.x,b.z)<35);
  assert.ok(Math.abs(b.speed)<.2);
});
test('seeded long drive stays in the water even at 15 frames per second',()=>{
  const rnd=randomSeed(974), b=new Boat(basin.clearance,launch);
  for(let i=0;i<600;i++){
    run(b,1,rnd()<.18?-1:1,Math.round(rnd()*2)-1,15);
    assert.ok(Number.isFinite(b.pitch) && Number.isFinite(b.roll));
    assert.ok(basin.clearance(b.x,b.z)>1.26);
  }
});

test('manual trim affects planing, automatic trim levels out, motor options change speed',()=>{
  const manual=openWater(),fast=openWater(),slow=openWater();
  manual.rigUp({trim:'manual'});fast.rigUp({hp:250});slow.rigUp({hp:75});
  for(const b of [manual,slow,fast])run(b,18,1);
  assert.ok(manual.plow>.9&&manual.pitch<0&&fast.plow===0);
  assert.ok(fast.speed>TOP&&slow.speed<TOP);
  const plowing=manual.speed;
  manual.trim=.55;run(manual,6,1);
  assert.ok(manual.speed>plowing+1&&manual.pitch>0);
  manual.trim=.97;run(manual,5,1);
  assert.ok(manual.highBow>.6&&manual.pitch>.09);
});

test('travel settles the crew once without spending a jump or blocking steering',()=>{
  for(const hz of [12,30,60,120]){
    const b=openWater(),underway=openWater();
    b.dropIn();
    let low=0,high=0,pulses=0;
    for(let i=1;i<=2*hz;i++){
      b.slam=0;
      for(const boat of [b,underway])boat.advance(1/hz,i/hz,.79,.55);
      if(b.slam>0)pulses++;
      const delta=b.heave-underway.heave;
      assert.ok(Math.abs(delta-b.settleY)<1e-6);
      high=Math.max(high,delta);low=Math.min(low,delta);
    }
    assert.ok(low<-.04&&low>-.079&&high>.1&&high<.15);
    assert.equal(pulses,1);
    assert.equal(b.settleY,0);
    assert.equal(b.landings,0);
    assert.equal(b.snags,0);
    assert.equal(b.yaw,underway.yaw);assert.equal(b.speed,underway.speed);
    b.dropIn();b.reset();assert.equal(b.settleY,0);
    b.dropIn(true);run(b,.5);assert.equal(b.slam,0);assert.equal(b.settleY,0);
  }
});
