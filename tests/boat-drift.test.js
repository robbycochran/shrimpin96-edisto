import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Boat,groundSpeed} from '../game/drive.js';
import {MAX_SNAGS} from '../game/impacts.js';
import {boatDrift,hullFlow,practiceChoices,practiceTimes} from '../game/boat-drift.js';
import {currentLabel,updateCurrentMeter} from '../game/hud.js';
import {ShrimpTrip} from '../game/fishing/shrimp.js';
import {driftCork} from '../game/fishing/angling.js';
import {floatFree,floatPose} from '../game/oak-drift.js';
import {towStart,backDown} from '../game/ramp.js';
import {toUTC} from '../game/almanac.js';

const water=()=>new Boat(()=>100,{x:0,z:0,yaw:0});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' != '+b);
test('free hull follows the current at all step sizes, shear turns it, and the bow motor can hold',()=>{
  const uniform=(x,z,out)=>Object.assign(out,{u:.6,v:.8});
  const shear=(x,z,out)=>Object.assign(out,{u:-z*.02,v:0});
  for(const hz of [30,60,120]){
    const b=water();
    b.tidal=hullFlow(b,uniform,{},{},{});
    close(b.tidal.turn,0);
    for(let i=0;i<hz;i++)b.advance(1/hz,i/hz,0,0);
    close(b.x,.6);close(b.z,.8);close(b.yaw,0);
    close(groundSpeed(b),1);
    b.holdTide=true;
    b.advance(.05,1,0,0,true);close(groundSpeed(b),0);
    b.troll=.5;
    b.advance(.05,1,0,0,true);close(groundSpeed(b),.5);
    b.tidal=hullFlow(b,shear,{},{},{});
    b.advance(.05,1,0,0);
    assert.ok(b.yaw>0);
  }
});

test('bait, sinking gear and cork use water at the gear and respect banks and line length',()=>{
  const trip=new ShrimpTrip(x=>10-x);
  trip.flow={u:-1,v:0};
  const pole={bait:{x:2,z:0},dropped:0};
  assert.deepEqual(trip.plume(pole,2),{x:-2,z:0});
  trip.currentAt=(x,z,out)=>Object.assign(out,{u:x>0?1:-1,v:0});
  assert.deepEqual(trip.plume(pole,2),{x:2,z:0});
  assert.ok(trip.plume(pole,25).x<8);
  assert.deepEqual(trip.carry(pole.bait,.5),{x:.5,z:0});
  const mark={x:5,z:-2.57,dist:5},b=water();
  driftCork(mark,b,.1,trip.currentAt,trip.clearance,{});
  close(mark.x,5.1);
  driftCork(mark,b,1,trip.currentAt,trip.clearance,{});
  close(mark.x,5.75);
  driftCork(mark,b,.2,trip.currentAt,()=>0,{});
  close(mark.x,5.75);
});

test('returning to Trip tide releases a practice freeze and preserves voluntary holds',async()=>{
  const clock={ms:123,rate:30},world={change:s=>Object.assign(clock,s)};
  const drift=boatDrift({clock,world,loader:async()=>()=>null});
  await drift.prepare();drift.startTrip('07:47');drift.startTrip('12:33');
  assert.equal(clock.rate,0);
  drift.setEnabled(false);drift.setEnabled(true);
  drift.startTrip('on');assert.equal(clock.rate,30);
  clock.rate=0;drift.startTrip('07:47');drift.startTrip('on');assert.equal(clock.rate,0);
  clock.rate=12;drift.startTrip('07:47');clock.rate=30;drift.setEnabled(true);
  drift.startTrip('on');assert.equal(clock.rate,30);
});

test('tide moves the boat over ground once and leaves engine, rudder and trolling speeds water-relative',()=>{
  for(const [power,troll] of [[0,false],[1,false],[-1,false],[0,true],[1,true]]){
    const a=water(),b=water();
    b.tidal={u:.54,v:-.3};
    for(let i=0;i<120;i++){
      a.advance(1/60,i/60,power,.23,troll);
      b.advance(1/60,i/60,power,.23,troll);
    }
    close(b.x-a.x,1.08);close(b.z-a.z,-.6);
    close(a.speed,b.speed);close(a.yaw,b.yaw);
    b.reset();assert.equal(b.tidal,null);
  }
});

test('tide stays in the collision substeps, with no double drift during rescue or transport',()=>{
  const b=new Boat(x=>3-x,{x:0,z:0,yaw:0});
  b.tidal={u:1,v:0};
  for(let i=0;i<100;i++)b.advance(.08,i*.08,0,0);
  assert.ok(b.x<=1.54+1e-8&&b.x>1.4);
  assert.ok(Math.abs(b.slip)<1.2);
  for(const state of [{mud:.8},{boarded:true},{airborne:true,air:1,vy:1}]){
    const p=Object.assign(water(),state,{tidal:{u:1,v:0}});
    p.advance(.05,0,0,0);close(p.x,0);
  }
  const p=Object.assign(water(),{snags:MAX_SNAGS,currentX:.25,tidal:{u:1,v:0}});
  p.advance(.08,0,0,0);close(p.x,.02);
});

test('trip tide starts on departure and respects Off while the grid is in flight',async()=>{
  let calls=0;
  const grid=Promise.withResolvers(),clock={rate:12,ms:123};
  const drift=boatDrift({clock,world:{live:true},canFlow:()=>true,loader:()=>{calls++;return grid.promise}});
  assert.equal(calls,0);
  assert.equal(drift.preference,'on');
  const loading=drift.startTrip();
  assert.equal(calls,1);
  assert.equal(drift.requested,true);
  assert.equal(drift.enabled,false);
  assert.equal(drift.sample(2,3),null);
  drift.remember('');drift.setEnabled(false);
  grid.resolve((x,z,ms)=>({x,z,ms}));
  await loading;
  assert.equal(drift.enabled,false);
  drift.remember('07:47');
  drift.startTrip();
  assert.equal(drift.requested,false);
  drift.remember('on');
  drift.startTrip();
  assert.deepEqual(drift.sample(2,3),{x:2,z:3,ms:123});
  assert.equal(calls,1);
});

test('a failed departure falls back for this trip and retries on the next one',async()=>{
  let calls=0;
  const clock={rate:30,ms:234};
  const drift=boatDrift({clock,world:{},canFlow:()=>true,loader:async()=>{
    if(!calls++)throw Error('offline');
    return (x,z,ms)=>ms;
  }});
  await drift.startTrip();
  assert.equal(drift.takeFailure(),true);
  assert.equal(drift.takeFailure(),false);
  assert.equal(drift.requested,false);
  assert.equal(drift.sample(2,3),null);
  await drift.startTrip();
  assert.equal(drift.enabled,true);
  assert.equal(drift.sample(2,3),234);
  assert.deepEqual(clock,{rate:30,ms:234});
});

test('turning off or retrying clears an undelivered load warning',async()=>{
  let attempts=0;
  const drift=boatDrift({clock:{rate:12},world:{},loader:async()=>{
    if(++attempts<3)throw Error('offline');
    return ()=>null;
  }});
  await drift.startTrip();
  drift.setEnabled(false);
  assert.equal(drift.takeFailure(),false);
  await drift.startTrip();
  await drift.prepare();
  assert.equal(drift.takeFailure(),false);
});

test('boat drift is lazy, cancellable, retryable and never sets a fleet clock',async()=>{
  let calls=0;
  const clock={ms:123},world={change:s=>Object.assign(clock,s)};
  const drift=boatDrift({clock,world,canFlow:()=>true,loader:async()=>{
    if(!calls++)throw Error('offline');
    return (x,z,ms)=>({x,z,ms});
  }});
  assert.equal(drift.sample(1,2),null);assert.equal(calls,0);
  await assert.rejects(drift.prepare(),/offline/);
  assert.equal(drift.ready,false);
  await Promise.all([drift.prepare(),drift.prepare()]);
  assert.equal(calls,2);assert.equal(drift.enabled,false);
  drift.startTrip('07:47');
  assert.equal(clock.rate,0);assert.equal(clock.ms,toUTC('2026-11-04T07:47'));
  world.seat=1;drift.startTrip('12:33');
  assert.deepEqual(drift.sample(2,3),{x:2,z:3,ms:toUTC('2026-11-04T07:47')});
  drift.setEnabled(false);assert.equal(drift.sample(1,2),null);
});

test('the current catches the floating stern without moving the hitch or changing the launch score',()=>{
  const s=towStart(),dt=1/60;
  floatFree(s,1,dt,{u:1,v:1});assert.equal(s.setX,undefined);
  for(let i=0;i<500&&!s.afloat;i++)backDown(s,dt,1,i>=60&&i<70?-1:0);
  assert.ok(s.afloat);
  const neutral=floatPose(s,3.45);
  for(const v of [-.5,.5]){
    const rig={...s};
    for(let i=1;i<=207;i++)floatFree(rig,i*dt,dt,{u:0,v});
    const pose=floatPose(rig,3.45);
    assert.ok((pose.z-neutral.z)*Math.sign(v)>1.2);
    assert.ok((pose.yaw-neutral.yaw)*v<0);
    assert.deepEqual([rig.x,rig.z,rig.score],[s.x,s.z,s.score]);
  }
});

test('practice tides carry the phase and time the paper menu reads from their names',()=>{
  assert.deepEqual(practiceChoices,[['Ebb · 07:47','07:47'],['Slack · 10:39','10:39'],['Flood · 12:33','12:33']]);
  // Links such as ?tide=ebb find their choice by its first word.
  for(const [phase,time] of practiceTimes){
    const [name,value]=practiceChoices.find(([text])=>text.toLowerCase().startsWith(phase+' ·'));
    assert.equal(value,time);assert.equal(name.split(' · ')[1],time);
  }
  // A fleet trip drops the group that holds them.
  const form=readFileSync('game/index.html','utf8').match(/<select id="launchDrift">.*?<\/select>/s)[0];
  assert.match(form,/<optgroup/);
});
test('each launch preset selects its held time and Off releases the practice clock',async()=>{
  const clock={ms:123,rate:12},world={change:s=>Object.assign(clock,s)};
  const drift=boatDrift({clock,world,loader:async()=>()=>null});
  await drift.prepare();
  for(const [name,time] of [['ebb','07:47'],['slack','10:39'],['flood','12:33']]){
    drift.startTrip(practiceTimes.get(name));
    assert.equal(clock.ms,toUTC('2026-11-04T'+time));
    assert.equal(clock.rate,0);
  }
  drift.startTrip('');
  assert.equal(clock.rate,12);
  assert.equal(drift.enabled,false);
});

test('the ramp, free hull and gear share wet samples and disabling restores ordinary flow',async()=>{
  let reads=0;
  const boat=water(),trip={flow:{u:4,v:2},depthAt:(x,z)=>z<4?1:0};
  const drift=boatDrift({boat,trip,clock:{ms:123,rate:12},world:{},canFlow:(x,z)=>x<4&&trip.depthAt(x,z)>0,
    loader:async()=>(x,z,ms,out)=>{reads++;return Object.assign(out,{u:1,v:0,phase:'flood'})}});
  await drift.prepare();
  drift.update(false);
  assert.deepEqual(trip.flow,{u:4,v:2});
  assert.equal(reads,0);
  drift.setEnabled(true,false);
  drift.update(true);
  assert.equal(boat.tidal,null);
  assert.deepEqual(trip.flow,{u:1,v:0});
  assert.equal(drift.sample(5,0,{}),null);
  assert.equal(drift.sample(0,5,{}),null);
  assert.equal(trip.currentAt(5,0,{}),null);
  assert.equal(trip.currentAt(0,5,{}),null);
  assert.equal(reads,1);
  drift.update(false);
  assert.equal(reads,4);
  assert.equal(boat.tidal.u,1);
  assert.equal(boat.holdTide,false);
  boat.x=5;
  drift.update(false);
  assert.equal(boat.tidal,null);
  assert.deepEqual(trip.flow,{u:0,v:0});
  boat.x=0;
  drift.update(false);
  assert.equal(boat.tidal.u,1);
  drift.setEnabled(false);
  trip.flow={u:.3,v:.5};
  drift.update(false);
  assert.equal(boat.tidal,null);
  assert.equal(trip.currentAt,null);
  assert.deepEqual(trip.flow,{u:.3,v:.5});
});

test('SOG matches displacement across steering, fishing assist and rescue',()=>{
  for(const mode of ['underway','trolling','rescue']){
    const b=water(),dt=.005;
    Object.assign(b,{speed:1.6,slip:.4,yaw:1.2,holdTide:true,tidal:{u:.3,v:-.6}});
    if(mode==='rescue')Object.assign(b,{snags:MAX_SNAGS,currentX:-.11,currentZ:.18});
    b.advance(dt,0,.2,-.4,mode==='trolling');
    close(groundSpeed(b),Math.hypot(b.x,b.z)/dt);
  }
});

test('helm and ramp labels agree on slack, absent data and bearing wrap',()=>{
  const b=water(),meter={};
  assert.equal(currentLabel(null),'No current data');
  assert.equal(currentLabel({knots:.019}),'Near slack');
  const flow={knots:1.17,phase:'ebb',bearing:359.7,u:0,v:-.6};
  assert.equal(currentLabel(flow),'Ebb · 1.2 kt · 0°');
  b.tidal=flow;
  updateCurrentMeter(meter,b,true,false);
  assert.equal(meter.textContent,'Ebb 1.2 kt 000°\nSOG 1.2 kt');
  b.setScale=0;
  assert.match(updateCurrentMeter(meter,b,true,true),/0.0 knots over ground, Hold$/);
  assert.equal(meter.textContent,'Ebb 1.2 kt 000°\nSOG 0.0 kt · Hold');
  b.setScale=1;
  updateCurrentMeter(meter,b,true,true);
  assert.equal(meter.textContent,'Ebb 1.2 kt 000°\nSOG 1.2 kt');
  assert.equal(updateCurrentMeter(meter,b,false,false),'');
  assert.equal(meter.hidden,true);
});

test('a mission start holds the boat while the gauge still reads the ebb',()=>{
  const boat=water(),meter={};
  boat.tidal=hullFlow(boat,(x,z,out)=>Object.assign(out,{u:0,v:.6,phase:'ebb'}),{},{},{});
  close(groundSpeed(boat),.6);
  const label=updateCurrentMeter(meter,boat,true,false,true);
  assert.equal(meter.textContent,'Ebb 1.2 kt 180°\nSOG 0.0 kt');
  assert.equal(meter.ariaLabel,'Ebb · 1.2 kt · 180°, 0.0 knots over ground');
  assert.equal(label,', '+meter.ariaLabel);
  updateCurrentMeter(meter,boat,true,false,false);
  assert.equal(meter.textContent,'Ebb 1.2 kt 180°\nSOG 1.2 kt');
  assert.match(meter.ariaLabel,/1.2 knots over ground$/);
  close(groundSpeed(boat),.6);
});
