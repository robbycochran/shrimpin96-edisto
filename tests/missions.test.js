import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeBasin} from '../game/basin.js';
import {makeSea} from '../game/sea.js';
import {extremes} from '../game/almanac.js';
import {Boat,boostDuration,engines} from '../game/drive.js';
import {flavors} from '../game/missions/tins.js';
import {inMarina} from '../game/channel.js';
import {potField,potWatch} from '../game/fishing/pots.js';
import {onBar} from '../game/big-bay.js';
import {readCourses,clearOf,openBerth,attempt,advanceMission,nearestPickup,takeMissionCall,timeText,timeLimit,records,rewardMission} from '../game/missions/missions.js';
import {atWharf,price,sell} from '../game/shore/wharf.js';
import {places} from '../game/pilot.js';
import {aboard} from '../game/fishing/creel.js';
import {limit,netCount,offense} from '../game/missions/patrol.js';
import {driveErrand} from '../scripts/errand-helm.mjs';
import {helm,iceBends} from '../scripts/mission-helm.mjs';
import {routes,passage,sail,trafficGap} from '../game/traffic.js';
import {jumps,length as rampLength,width as rampWidth} from '../game/jumps.js';
import {ShrimpTrip,FLIGHT,HAUL} from '../game/fishing/shrimp.js';
import {gatorAt} from '../game/wildlife/wildlife-motion.js';

const data=JSON.parse(readFileSync(new URL('../game/missions.json',import.meta.url)));
const courses=readCourses(data);
const variants=readCourses(JSON.parse(readFileSync(new URL('../scripts/mission-fixture.json',import.meta.url))));
const spec={id:'test',title:'Short',place:'Here',kind:'sprint',start:[0,0],finish:[0,-100],finishRadiusM:5,limitSec:10};
const read=(...items)=>readCourses({version:1,courses:items});
const [sprint]=read(spec);
const straight=(prevZ,z)=>({prevX:0,x:0,prevZ,z});

test('a counted course needs enough at its flag, and an older best below that is dropped',()=>{
  const {beans,pots}={beans:courses.find(c=>c.id==='edisto-beans'),pots:courses.find(c=>c.id==='sound-pots')};
  assert.deepEqual([beans.need,beans.marks.length,pots.need,pots.marks.length],[5,9,6,12]);
  for(const course of [beans,pots])for(const extra of [-1,0]){
    const run=attempt(course),score=course.need+extra,{finish}=course;
    advanceMission(run,{prevX:run.course.start.x,prevZ:run.course.start.z,x:run.course.start.x,z:run.course.start.z},1,1);
    run.score=score;run.index=course.marks.length;run.hits='1'.repeat(score).padEnd(course.marks.length,'0');
    advanceMission(run,{prevX:finish.x+60,prevZ:finish.z,x:finish.x,z:finish.z},1,1);
    assert.equal(run.result,extra?'short':'finished',course.id);
    const book=records(()=>({getItem:()=>null,setItem(){}}));
    assert.equal(book.save(run)?.score,extra?undefined:score);
    const saved=JSON.stringify({fastest:20,score,atScore:25});
    assert.equal(records(()=>({getItem:()=>saved})).best(course)?.score,extra?undefined:score);
  }
  const [bean]=data.courses,[,,bend]=data.courses;
  for(const need of [0,10,2.5,'5',null])assert.throws(()=>read({...bean,need}),/Invalid need/);
  assert.throws(()=>read({...bend,need:1}),/Invalid need/);
  for(const slowSec of [30,0,'45',null])assert.throws(()=>read({...bend,slowSec}));
  const cut=courses.find(c=>c.id==='fenwick-bend');
  assert.deepEqual([75,90,115,150].map(hp=>timeLimit(cut,{hp})),[45,45,30,30]);
});

test('new rules leave the original mission list playable across releases',()=>{
  const legacy={version:1,courses:data.courses};
  assert.ok(legacy.courses.every(c=>['beans','slalom','sprint'].includes(c.kind)));
  const original=readCourses(legacy);
  assert.deepEqual(courses.slice(0,original.length),original);
  assert.equal(courses.length,original.length+data.additional.length,'Support every shipped course');
  const later={kind:'future',id:'unknown'};
  assert.deepEqual(readCourses({...data,additional:[...data.additional,later]}),courses);
  assert.throws(()=>readCourses({...data,additional:{}}));
  const bucket=data.additional.find(c=>c.kind==='recovery');
  for(const bad of [{id:spec.id},{objects:[]}]){
    assert.throws(()=>readCourses({version:1,courses:[spec],additional:[{...bucket,...bad}]}));
  }
});

test('reject broken records before launching a course',()=>{
  assert.throws(()=>readCourses({...data,version:2}));
  assert.throws(()=>read());
  assert.throws(()=>read(spec,spec));
  for(const bad of [{id:''},{title:' '},{kind:'script'},{start:[1,NaN]},{finish:[0,0]},
    {finishRadiusM:Infinity},{finishRadiusM:0},{limitSec:null},{limitSec:-1},{guides:[[0,0]]},
    {guides:[[0,-100]]},{guides:[[0,-50],[0,-50]]}]){
    assert.throws(()=>read({...spec,...bad}));
  }
});

test('placement, idle time and a redraw give no credit. A moving finish wins on the exact deadline',()=>{
  const run=attempt(sprint);
  advanceMission(run,straight(-200,0),1,0);
  advanceMission(run,straight(0,-100),0,1);
  assert.deepEqual(run,attempt(sprint));
  advanceMission(run,straight(0,-90),9.5,1);
  assert.equal(run.result,null);
  advanceMission(run,straight(-90,-110),2,0);
  assert.equal(run.result,'finished');
  assert.equal(run.elapsed,10);
  advanceMission(run,straight(-110,0),4,1);
  assert.equal(run.elapsed,10);
  assert.equal(timeText(59.98),'1:00.0');
  assert.equal(timeText(97.2),'1:37.2');
});

test('swept time respects a late finish, grazes, skipped hints and the first throttle sample',()=>{
  const late=attempt(sprint);
  advanceMission(late,straight(0,-100),11,1);
  assert.equal(late.result,'timeout');
  assert.equal(late.elapsed,10);
  const tangent=attempt(sprint);
  advanceMission(tangent,{...straight(0,-200),x:5,prevX:5},8,1);
  assert.equal(tangent.elapsed,4);
  assert.equal(tangent.result,'finished');
  const miss=attempt(sprint);
  advanceMission(miss,{...straight(0,-200),x:6,prevX:6},10,1);
  assert.equal(miss.result,'timeout');
  const [guided]=read({...spec,guides:[[120,0]]});
  const detour=attempt(guided);
  advanceMission(detour,{prevX:0,prevZ:0,x:120,z:0},1,1);
  assert.equal(detour.index,0,'A sample bend is never a checkpoint');
  assert.equal(detour.result,null);
  advanceMission(detour,{prevX:120,prevZ:0,x:0,z:-100},7,1);
  assert.equal(detour.result,'finished');
  const skip=attempt(guided);
  advanceMission(skip,straight(0,-200),8,1);
  assert.equal(skip.result,'finished');
  assert.equal(skip.elapsed,3.8);
});

test('only completed times persist, keyed by course. Storage failures keep the session playable',()=>{
  const box=new Map(),storage=()=>({getItem:key=>box.get(key),setItem:(k,v)=>box.set(k,v)});
  const book=records(storage);
  const [other]=read({...spec,id:'other'});
  const save=(course,elapsed,result='finished')=>book.save({course,elapsed,result});
  save(sprint,2,'timeout');save(sprint,1,null);
  assert.equal(box.size,0);
  save(sprint,8);save(sprint,9);save(other,4);
  assert.equal(records(storage).best(sprint).fastest,8);
  assert.equal(records(storage).best(other).fastest,4);
  save(sprint,7);
  assert.equal(records(storage).best(sprint).fastest,7);
  const blocked=records(()=>{throw Error('blocked')});
  blocked.save({course:sprint,result:'finished',elapsed:3});
  assert.equal(blocked.best(sprint).fastest,3);
  for(const value of ['{','null','{"fastest":-1}','{"fastest":"7"}','{"fastest":12}']){
    assert.equal(records(()=>({getItem:()=>value})).best(sprint),undefined);
  }
});

const beans={...spec,kind:'beans',limitSec:undefined,pickupRadiusM:6,
  cans:[[0,-20,'Original'],[0,-50,'Chilee'],[0,-80,'Zestee']]};
const [line]=read(beans);
test('all nine flavors belong to the Edisto run and bad or timed bean courses are rejected',()=>{
  const edisto=courses.find(c=>c.id==='edisto-beans');
  assert.equal(edisto.marks.length,9);
  assert.equal(new Set(edisto.marks.map(m=>flavors[m.flavor])).size,9);
  for(const bad of [{pickupRadiusM:0},{limitSec:5},{cans:[]},{cans:[[0,-18,'unknown']]},
    {cans:[[0,-40,'Baked'],[0,-43,'Baked']]},{cans:[[0,-90,'Baked']]}]){
    assert.throws(()=>read({...beans,...bad}));
  }
});

test('a boost refreshes without a pantry pickup. Move on after a miss and keep timing past a minute',()=>{
  const run=attempt(line),b={boost:0,cans:1,pantry:[0]};
  const move=(a,z,x=0,dt=.05)=>{
    Object.assign(b,straight(a,z),{x,prevX:x});
    advanceMission(run,b,dt,1);
  };
  move(0,-30);
  assert.equal(b.boost,boostDuration);
  assert.equal(run.score,1);
  move(-30,-60,7);
  assert.equal(run.index,2);
  assert.equal(run.hits,'10');
  move(-60,-38);
  move(-38,-61);
  assert.equal(run.score,1);
  move(-61,-61,0,90);
  assert.equal(run.result,null);
  b.boost=.1;
  move(-61,-90,6);
  assert.equal(b.boost,boostDuration);
  assert.equal(run.score,2);
  assert.equal(run.hits,'101');
  move(-90,-100);
  assert.equal(run.result,'finished');
  assert.ok(run.elapsed>90);
  assert.deepEqual([b.cans,b.pantry],[1,[0]]);
  assert.equal(attempt(line).score,0);
});

test('a full sweep, an airborne pass and a wide bypass resolve once',()=>{
  for(const [x,airborne,expected] of [[0,false,3],[0,true,0],[9,false,0]]){
    const run=attempt(line);
    advanceMission(run,{...straight(0,-90),x,prevX:x,airborne},.1,1);
    assert.equal(run.index,3);
    assert.equal(run.hits,expected?'111':'000');
    assert.equal(run.score,expected);
    advanceMission(run,straight(-90,-10),.1,1);
    assert.equal(run.score,expected);
  }
});

test('best score and best time stay independent through ties, slower retries and reloads',()=>{
  const box=new Map(),storage=()=>({getItem:key=>box.get(key),setItem:(k,v)=>box.set(k,v)});
  const save=(score,elapsed)=>records(storage).save({course:line,result:'finished',elapsed,score});
  save(3,108);
  save(0,39);
  save(2,36);
  save(3,124);
  save(4,1);
  assert.deepEqual(records(storage).best(line),{score:3,atScore:108,fastest:36});
  assert.deepEqual(save(3,105),{score:3,atScore:105,fastest:36});
  assert.deepEqual(save(3,31),{score:3,atScore:31,fastest:31});
  assert.equal(records(storage).best({...line,id:'elsewhere'}),undefined);
});

const potsSpec={...spec,kind:'slalom',limitSec:undefined,count:3,passFirst:'left',laneM:[3,22],finish:[0,-400]};
const [slalom]=read(potsSpec);
function weave(run,prevZ,z,x,prevX=x,yaw=0,airborne=false){
  const boat={...straight(prevZ,z),x,prevX,yaw,engines:1,snags:0,airborne};
  advanceMission(run,boat,.08,1);
  assert.equal(boat.snags,0);
}

test('space floats equally, alternate pass sides and reserve a clear finish',()=>{
  assert.deepEqual(slalom.marks.map(p=>[p.z,p.side]),[[-100,-1],[-200,1],[-300,-1]]);
  const [right]=read({...potsSpec,passFirst:'right',start:[0,0],finish:[400,0]});
  assert.deepEqual(right.marks.map(p=>[p.x,p.side]),[[100,1],[200,-1],[300,1]]);
  assert.ok(right.marks[0].aim.z>0);
  for(const bad of [{count:0},{count:2.5},{count:100},{passFirst:'both'},{limitSec:50},
    {laneM:[0,22]},{laneM:[22,3]},{laneM:[2,Infinity]},{finishRadiusM:99}]){
    assert.throws(()=>read({...potsSpec,...bad}));
  }
});

test('a mission may use a recorded boat call at a reachable milestone',()=>{
  for(const radio of [null,{}, {at:'end',call:'fenwick'},{at:'first-can',call:'beans'},
    {at:'halfway',call:'helena'},{at:'start',call:'patrol'},{at:'start',call:'ramp'},
    {at:'start',call:'fenwick',offer:'offer-ready'},{at:'start',call:'fenwick',offer:'patrol'},
    {at:'start',call:'fenwick',offer:'offer-unknown'},{at:'start',call:'https://example.com/clip.m4a'}]){
    assert.throws(()=>read({...spec,radio}),/Invalid mission radio/);
  }
  const silent=attempt(sprint);
  advanceMission(silent,straight(0,-10),1,1);
  assert.equal(takeMissionCall(silent),undefined);
  const cut=courses.find(c=>c.id==='fenwick-bend');
  for(let i=0;i<2;i++){
    const run=attempt(cut);
    advanceMission(run,straight(0,0),1,0);
    assert.equal(takeMissionCall(run),undefined);
    advanceMission(run,straight(0,-10),1,1);
    assert.equal(takeMissionCall(run),'fenwick');
    assert.equal(takeMissionCall(run),undefined);
  }
  const expired=attempt(cut);
  advanceMission(expired,straight(0,0),cut.limitSec,1);
  assert.equal(takeMissionCall(expired),undefined);
});

test('a missed can stays quiet and the halfway call counts every judged pot',()=>{
  const radio=id=>courses.find(c=>c.id===id).radio;
  const run=attempt(read({...beans,radio:radio('edisto-beans')})[0]);
  advanceMission(run,{...straight(0,-30),prevX:8,x:8},1,1);
  assert.equal(run.hits,'0');
  assert.equal(takeMissionCall(run),undefined);
  advanceMission(run,straight(-30,-60),1,1);
  assert.equal(takeMissionCall(run),'beans');
  advanceMission(run,straight(-60,-90),1,1);
  assert.equal(takeMissionCall(run),undefined);
  const pots=attempt(read({...potsSpec,count:12,finish:[0,-1300],radio:radio('sound-pots')})[0]);
  for(let i=1;i<=12;i++){
    weave(pots,5-i*100,-7-i*100,30);
    assert.equal(pots.score,0);
    assert.equal(takeMissionCall(pots),i===6?'helena':undefined);
  }
});

test('the bow clearing a float does not settle the score. Judge only the swept motor crossing',()=>{
  const run=attempt(slalom);
  weave(run,-95,-101,-8);
  assert.equal(run.index,0);
  assert.equal(run.hits,'');
  weave(run,-101,-106,-8);
  assert.equal(run.score,1);
  weave(run,-106,-95,-8);
  weave(run,-95,-106,-8);
  assert.equal(run.score,1);
  weave(run,-197,-207,8);
  weave(run,-300,-305,-9);
  assert.equal(run.score,3);
  assert.equal(run.hits,'111');
  const turn=attempt(slalom);
  weave(turn,-95,-101,-4,-4,-Math.PI/2);
  assert.equal(turn.index,1);
  assert.equal(turn.score,0,'An inward swing can take the motor out of the lane');
});

test('no double credit, towing or restart for snags, wrong sides, shortcuts or airborne passes',()=>{
  for(const [x,air,score] of [[-3,false,1],[-22,false,1],[-23,false,0],[0,false,0],[6,false,0],[-7,true,0]]){
    const run=attempt(slalom);
    weave(run,-98,-106,x,x,0,air);
    assert.equal(run.index,1);
    assert.equal(run.score,score);
    weave(run,-198,-205,7);
    assert.equal(run.score,score+1);
    assert.equal(run.hits,score?'11':'01');
  }
  const clipped=attempt(slalom);
  weave(clipped,-98,-102,0);
  weave(clipped,-102,-102,-6,0);
  weave(clipped,-102,-106,-6);
  assert.equal(clipped.score,0,'Clearing the line after contact still costs the mark');
  const fast=attempt(slalom);
  weave(fast,0,-305,-8);
  assert.equal(fast.index,3);
  assert.equal(fast.score,2);
});

// Open water can still hide a bar. Build the game's packed bed just once
// for the whole catalogue, then evaluate the lowest tide on its calendar.
const search={id:'lost',title:'Overboard',place:'Inlet',kind:'recovery',start:[0,0],
  pickupRadiusM:5,objects:[[0,-20],[0,-40],[0,-60]]};
test('recovery needs separate pickup circles and no finish line or deadline',()=>{
  for(const change of [{objects:[]},{objects:[[0,0]]},{objects:[[0,-20],[0,-30]]},
    {objects:[[1,NaN]]},{objects:Array(97).fill([0,-20])},{pickupRadiusM:0},
    {limitSec:1},{finish:[0,-90]},{finishRadiusM:5}])assert.throws(()=>read({...search,...change}));
});
test('a search can double back, takes each bucket once and never spends or awards a can',()=>{
  const [course]=read(search),run=attempt(course);
  const visit=(z,props={})=>{
    const boat={...straight(z+6,z-6),boost:0,cans:4,...props};
    assert.equal(advanceMission(run,boat,1,1),undefined);
    assert.equal(boat.cans,4);assert.equal(boat.boost,0);
  };
  advanceMission(run,straight(0,-70),1,0);
  assert.equal(run.elapsed,0);
  visit(-20,{airborne:true});visit(-40,{riding:{}});
  assert.equal(run.hits,'000');
  visit(-40);visit(-40);
  assert.equal(run.hits,'010');
  assert.equal(run.score,1);
  assert.equal(nearestPickup(run.remaining,{x:0,z:-50}),course.marks[2]);
  advanceMission(run,straight(-80,-90),120,1);
  assert.equal(run.result,null);
  visit(-60);visit(-20);
  assert.equal(run.result,'finished');
  assert.equal(run.hits,'111');
  assert.equal(run.remaining.length,0);
  assert.deepEqual(attempt(course).remaining,course.marks);
  assert.equal(attempt(course).hits,'000');
});
test('a swept search is timed from the first pickup to the last in either direction at any cadence',()=>{
  const [course]=read(search);
  for(const [a,b] of [[0,-80],[-80,0]])for(const steps of [1,20,60,120]){
    const run=attempt(course);
    for(let i=0;i<steps;i++)advanceMission(run,straight(a+(b-a)*i/steps,a+(b-a)*(i+1)/steps),1/steps,1);
    assert.equal(run.score,3);
    assert.ok(Math.abs(run.elapsed-40/80)<1e-10);
  }
});

const delivery=data.additional.find(c=>c.kind==='delivery');
test('the cooler has two separate targets and two recorded radio calls',()=>{
  for(const patch of [{pickup:delivery.start},{pickup:delivery.finish},{pickup:null},{pickupRadiusM:0},
    {destination:''},{limitSec:10},{radio:undefined},{radio:{...delivery.radio,pickup:'missing'}}]){
    assert.throws(()=>read({...delivery,...patch}));
  }
  assert.throws(()=>read({...spec,radio:delivery.radio}));
  const [course]=read(delivery),run=attempt(course),book=records(()=>null);
  const [cooler]=course.marks;
  assert.ok(cooler.cooler);
  const pass=(p,flags={})=>advanceMission(run,{
    prevX:p.x-25,prevZ:p.z,x:p.x+25,z:p.z,...flags
  },1,1);
  assert.equal(takeMissionCall(run),undefined);
  pass(course.finish);
  assert.equal(takeMissionCall(run),'bucket');
  assert.equal(takeMissionCall(run),undefined);
  for(const flags of [{airborne:true},{riding:true},{disabled:true}])pass(cooler,flags);
  assert.equal(run.hits,'0');
  assert.equal(run.result,null);
  assert.deepEqual(run.remaining,[cooler]);
  pass(cooler);
  assert.equal(run.remaining,undefined);
  assert.equal(run.hits,'1');
  assert.equal(run.result,null);
  assert.equal(takeMissionCall(run),'dock');
  pass(cooler);
  assert.equal(takeMissionCall(run),undefined);
  assert.equal(run.score,1);
  assert.equal(book.save(run),undefined,'Pickup alone is not a record');
  pass(course.finish);
  assert.equal(run.result,'finished');
  assert.equal(book.save(run).fastest,1+(25-course.finishRadiusM)/50,'Timed from the pickup');
  assert.equal(takeMissionCall(run),undefined);
  assert.deepEqual(attempt(course).remaining,[cooler]);
  assert.equal(course.finish.name,'B&B dock');
  for(let i=0;i<360;i++){
    const t=i*Math.PI/180;
    assert.ok(atWharf({x:course.finish.x+course.finishRadiusM*Math.cos(t),
      z:course.finish.z+course.finishRadiusM*Math.sin(t)}),'Finish inside B&B');
  }
});

test('a win repairs the current boat and gives no boost',()=>{
  const boat=new Boat(()=>100,sprint.start);
  boat.rigUp({hp:150});
  Object.assign(boat,{snags:2,heat:1,impact:.15,foulSmoke:1,hitCause:'pot',mud:1,
    shoalWear:4,cans:2,pantry:[0,3],landings:3});
  rewardMission(boat);
  for(const key of ['snags','heat','impact','foulSmoke','mud','shoalWear'])assert.equal(boat[key],0,key);
  assert.equal(boat.hitCause,'');
  assert.deepEqual([boat.hp,boat.cans,boat.pantry,boat.landings],[150,2,[0,3],3]);
  for(let i=0;i<210;i++)boat.advance(1/30,i/30,0,0);
  assert.equal(boat.boost,0);
  assert.equal(boat.speed,0);
  boat.advance(1/30,7,1,0);
  assert.equal(boat.boost,0);
  assert.equal(boat.jet,0);
});

test('backing up and using the trolling motor cannot spend an unused boost',()=>{
  for(const [power,troll] of [[-1,false],[1,true]]){
    const boat=new Boat(()=>100,sprint.start);
    boat.boost=boostDuration;
    for(let i=0;i<210;i++){
      boat.advance(1/30,i/30,power,0,troll);
      assert.equal(boat.jet,0);
    }
    assert.ok(Math.abs(boat.speed)>1);
    assert.equal(boat.boost,boostDuration);
    boat.advance(1/30,7,0,0);
    assert.equal(boat.boost,boostDuration,'Switching to neutral should not fire the boost');
    for(let i=1;i<=15;i++)boat.advance(1/30,7+i/30,1,0);
    assert.ok(boat.jet>0&&boat.boost<boostDuration&&boat.boost>boostDuration-.51);
  }
});

const rampSpec=data.additional.find(c=>c.id==='edisto-jump');
const [ramp]=read(rampSpec);
test('a jump follows a permanent ramp and the two optional boost cans',()=>{
  assert.throws(()=>readCourses({...data,additional:[{...rampSpec,id:data.courses[0].id}]}));
  for(const change of [{ramp:'Dredger'},{approachM:88},{offsetM:Infinity},{boosts:[]},
    {boosts:['Chilee','Oops']},{pickupRadiusM:22},{limitSec:10},{start:[0,0]},{finish:[1,2]}])
    assert.throws(()=>read({...rampSpec,...change}));
  const [next]=read({...rampSpec,ramp:'Atlantic jump'});
  assert.notEqual(ramp.finish,next.finish);
  assert.equal(next.finish.name,'Atlantic jump');
  assert.ok(Math.abs(Math.hypot(next.start.x-next.finish.x,next.start.z-next.finish.z)-
    Math.hypot(rampSpec.approachM,rampSpec.offsetM))<1e-8);
});
test('only a new clean landing from the named ramp scores, with or without cans',()=>{
  const {start,finish}=ramp;
  const boat={...start,prevX:start.x,prevZ:start.z,lastJump:85,lastKind:'ramp',lastRamp:finish.name,landings:14};
  const run=attempt(ramp);
  advanceMission(run,boat,1,1);
  assert.equal(run.result,null);
  for(const [kind,name] of [['wake',''],['wave',''],['ramp','Sound jump']]){
    boat.landings++;boat.lastKind=kind;boat.lastRamp=name;
    advanceMission(run,boat,1,1);
    assert.equal(run.result,null);
  }
  boat.airborne=true;boat.x=finish.x-20;boat.z=finish.z+30;
  advanceMission(run,boat,1,1);
  assert.equal(run.result,null);
  boat.airborne=false;boat.lastRamp=finish.name;boat.landings++;
  advanceMission(run,boat,1,1);
  assert.equal(run.result,'finished');
  assert.equal(run.distanceDm,850);
  assert.equal(run.hits,'00');
  const again=attempt(ramp);
  advanceMission(again,boat,1,1);
  assert.equal(again.result,'missed');
  assert.equal(again.distanceDm,undefined);
});
test('a slow launch offers a retry on touchdown even if the previous jump was a record',()=>{
  for(const dt of [1/30,.085]){
    const boat=new Boat(()=>100,ramp.start),steer=helm(ramp),run=attempt(ramp);
    boat.ramps=jumps.map(j=>({...j.pad}));
    boat.rigUp({hp:150});
    Object.assign(boat,{landings:1,lastKind:'ramp',lastRamp:ramp.finish.name,lastJump:85});
    for(let i=0;i*dt<60&&!run.result;i++){
      const flying=boat.airborne,power=Math.max(-1,Math.min(1,(5-boat.speed)*.3));
      boat.advance(dt,i*dt,power,steer(boat));
      advanceMission(run,boat,dt,power);
      if(flying&&!boat.airborne)break;
      assert.equal(run.result,null);
    }
    assert.equal(run.result,'short');
    assert.equal(run.distanceDm,undefined);
    assert.equal(boat.landings,1);
    assert.equal(run.hits,'11');
    const elapsed=run.elapsed;
    advanceMission(run,boat,dt,0);
    assert.equal(run.elapsed,elapsed);
  }
});
test('jump records rank by distance, keep the quicker tie and ignore failed approaches',()=>{
  const map=new Map(),store=()=>({getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)});
  const book=records(store);
  const save=(distanceDm,elapsed,result='finished')=>book.save({course:ramp,distanceDm,elapsed,result});
  save(651,15);save(702,19);save(702,18);save(612,12);save(0,4);save(725,6,'missed');save(850,6,'short');
  assert.deepEqual(records(store).best(ramp),{score:702,atScore:18,fastest:12});
});

const basin=makeBasin(),pots=potField(basin),sea=makeSea(basin);
const level=Math.min(...extremes.filter((v,i)=>i%2))/1000;
// Fleet traffic follows the shared clock even during menus. Sample each
// closed track once, independently of how fast the test browser draws.
// A 2 m stride and 8 m buffer cover the 6 m drop-in clearance between
// samples. Include the full footprint of a dredger's towed ramp.
const traffic=[];
for(const vessel of routes.map(passage)){
  for(let d=0;d<vessel.length;d+=2){
    sail(vessel,null,d/vessel.speed,0,true);
    const {x,z,name,half,radius,pad}=vessel;
    traffic.push({x,z,name,extent:half+radius});
    if(pad)traffic.push({x:pad.x,z:pad.z,name:'Towed ramp',extent:Math.hypot(rampLength,rampWidth/2)});
  }
}
function checkTraffic(a,b){
  const dx=b.x-a.x,dz=b.z-a.z,span=dx*dx+dz*dz;
  for(const p of traffic){
    const t=Math.min(1,Math.max(0,((p.x-a.x)*dx+(p.z-a.z)*dz)/span));
    if((a.x+dx*t-p.x)**2+(a.z+dz*t-p.z)**2<(p.extent+8)**2)
      assert.fail(p.name+' crosses the leg from '+[a.x,a.z]+' to '+[b.x,b.z]);
  }
}
const throws=data.additional.filter(s=>s.kind==='shrimp');
test('a shrimp course has a fixed berth, one pre-baited pole and no driving rules',()=>{
  for(const change of [{yaw:NaN},{schoolSize:0},{schoolSize:33},{schoolSize:1.5},
    {finish:[0,1]},{limitSec:5},{start:[Infinity,0]}])assert.throws(()=>read({...throws[0],...change}));
  assert.equal(new ShrimpTrip(()=>0).prepareThrow({x:0,z:0,yaw:0},1,0),undefined);
});

test('a full room of newcomers can each make the first throw',()=>{
  const {start,schoolSize}=courses.find(c=>c.id==='ashepoo-throw'),boats=[];
  assert.equal(openBerth(start,boats,basin.clearance),start);
  for(let seat=0;seat<8;seat++){
    const berth=openBerth(start,boats,basin.clearance);
    assert.ok(clearOf(boats,berth)&&basin.clearance(berth.x,berth.z)>8,'room for boat '+(seat+1));
    assert.ok(!inMarina(berth.x,berth.z)&&!onBar(berth.x,berth.z)&&trafficGap([],berth.x,berth.z)>=6);
    assert.ok(new ShrimpTrip(basin.clearance).prepareThrow(berth,schoolSize,0));
    boats.push(berth);
  }
  assert.equal(openBerth(start,[],()=>0),start,'no room anywhere keeps the usual refusal');
});

function oneThrow(course,early=false,full=true){
  const boat=new Boat(basin.clearance,course.start),trip=new ShrimpTrip(basin.clearance);
  const run=attempt(course);
  trip.total=full?trip.capacity:8;trip.won=full;
  trip.latestHaul={number:4,before:trip.total-3,caught:full?10:3,stored:3};
  trip.hauls=4;
  trip.report='Previous haul';trip.lastCatch=trip.latestHaul.caught;
  trip.creel.spare=full?7:0;trip.creel.shrimp=aboard(trip);
  const initial=aboard(trip),onIce=trip.total;
  trip.poles=[{x:500,z:50,bait:{x:501,z:50},lock:2}];
  const original=()=>structuredClone([trip.own,trip.lineId,trip.latestHaul,trip.report,trip.lastCatch,
    trip.hauls,trip.best,trip.total,trip.won,trip.creel]);
  const before=original();
  trip.contest=trip.prepareThrow(course.start,course.schoolSize,0,course.kind==='ice');
  trip.active=true;
  trip.contest.rigging=true;
  assert.equal(trip.guidance(boat,0).label,'Getting the net ready');
  assert.equal(trip.act(boat,0),undefined);
  assert.equal(trip.phase,'idle','No throw before the net is in');
  trip.contest.rigging=false;
  const [pole]=trip.poles;
  assert.equal(trip.poles.length,1);
  assert.ok(trafficGap([],boat.x,boat.z)>=6);
  checkTraffic(boat,pole);
  for(const p of [boat,pole,pole.bait]){
    assert.ok(basin.clearance(p.x,p.z)>8&&sea.bed.bottom(p.x,p.z)+level>.75);
    assert.ok(!inMarina(p.x,p.z)&&!onBar(p.x,p.z));
  }
  let time=0;
  const step=dt=>{
    trip.update(boat,time+=dt,dt);
    advanceMission(run,boat,dt,1,trip.contest);
  };
  step(.8);
  assert.ok(!run.started&&!run.result);
  assert.ok(trip.guidance(boat,time).meter.green);
  trip.act(boat,time);
  step(FLIGHT-.15);
  assert.equal(trip.contest.pancake,undefined,'wait for the lead line to touch');
  step(.15+(early?0:trip.sink+.15));
  assert.equal(trip.contest.pancake,true,'the shape is known before the haul');
  assert.equal(takeMissionCall(run),course.radio.call);
  assert.ok(!run.result);
  trip.act(boat,time);
  assert.equal(trip.phase,'hauling');
  step(HAUL-.1);assert.equal(run.result,null);
  step(.11);
  if(course.kind==='ice'){
    assert.equal(run.result,early?'empty':null);
    if(!early){
      assert.ok(run.haul>0);
      assert.equal(run.haul,trip.pending);
      assert.equal(run.iceLeft,100);
      assert.equal(run.score,price(run.haul));
    }
    trip.cancelWork();
    assert.deepEqual(original(),before,'Keep the existing catch, line and creel');
    return run;
  }
  assert.equal(run.result,early?'empty':'finished');
  assert.equal(run.score,trip.pending);
  const elapsed=run.elapsed;
  step(1);assert.equal(run.elapsed,elapsed);
  trip.cancelWork();
  assert.ok(!trip.active&&!trip.contest);
  if(early)assert.deepEqual(original(),before,'No catch leaves the previous haul untouched');
  else{
    assert.equal(aboard(trip),initial+run.score);
    assert.equal(trip.creel.shrimp,aboard(trip));
    assert.equal(netCount(trip.creel),initial);
    assert.equal(offense(trip.creel,'net'),'');
    assert.equal(trip.creel.finds,0);
    assert.equal(trip.hauls,5);
    assert.equal(trip.lastCatch,run.score);
    assert.equal(trip.total,Math.min(trip.capacity,onIce+run.score));
    assert.deepEqual(trip.latestHaul,{number:5,before:onIce,caught:run.score,stored:trip.total-onIce});
    assert.deepEqual(trip.own,before[0]);
    assert.equal(trip.lineId,before[1]);
    const dock={...places[3],speed:0};
    assert.equal(sell(dock,trip),price(initial+run.score));
    assert.equal(aboard(trip),0);
    assert.equal(sell(dock,trip),0);
    assert.equal(trip.creel.shrimp,initial+run.score,'The log survives a sale');
    trip.creel.shrimp+=limit.shrimp-initial;
    assert.equal(offense(trip.creel,'net'),'');
    trip.creel.shrimp++;
    assert.equal(offense(trip.creel,'net'),'Shrimp limit exceeded');
  }
  return run;
}

test('the bonanza is local to the marked pole and a premature haul cannot earn a record',()=>{
  const normal=oneThrow(read(throws[0])[0]),hot=oneThrow(read(throws[1])[0]);
  assert.ok(normal.score>40&&normal.score<96);
  assert.ok(hot.score>100);
  const regular=oneThrow(read({...throws[1],schoolSize:1})[0],false,false);
  assert.ok(Math.abs(hot.score/32-regular.score)<.51);
  const empty=oneThrow(hot.course,true);
  const book=records(()=>null);
  assert.equal(book.save(empty),undefined);
  book.save(normal);book.save(hot);book.save({...hot,score:3,elapsed:3});
  assert.equal(book.best(hot.course).score,hot.score);
  assert.equal(book.best(normal.course).score,normal.score);
});
test('Ice Run only melts the order after hauling and scores at first contact with B&B',()=>{
  const ice=courses.find(c=>c.kind==='ice'),book=records(()=>null);
  const run=oneThrow(ice),elapsed=run.elapsed;
  const waiting={...ice.start,prevX:ice.start.x,prevZ:ice.start.z};
  advanceMission(run,waiting,50,0);
  assert.equal(run.iceLeft,50);
  assert.equal(run.score,Math.round(price(run.haul)*.6));
  const {x,z}=ice.finish,r=ice.finishRadiusM;
  const crossing={prevX:x-2*r,x:x+2*r,prevZ:z,z};
  advanceMission(run,crossing,4,1);
  assert.equal(run.result,'finished');
  assert.equal(run.elapsed,elapsed+51);
  assert.equal(run.iceLeft,49);
  book.save(run);
  book.save({...run,score:run.score-1,elapsed:1});
  assert.equal(book.best(ice).score,run.score);
  const late=oneThrow(ice,false,false);
  advanceMission(late,waiting,99,0);
  advanceMission(late,crossing,4,1);
  assert.equal(late.result,'timeout','must arrive before the last ice melts');
  const best=book.best(ice);
  assert.equal(book.save(late),best);
  assert.equal(book.save(oneThrow(ice,true)),best);
  assert.equal(book.best(ice).score,run.score);
  assert.ok(!attempt(ice).haul);
});

test('Ice Run cans boost the boat in any order and never touch the score or the clock',()=>{
  const ice=courses.find(c=>c.kind==='ice'),run=oneThrow(ice);
  assert.equal(run.cans.length,ice.cans.length);
  const over=(p,airborne=false)=>{
    const boat={prevX:p.x,x:p.x,prevZ:p.z+3,z:p.z-3,airborne,boost:0};
    const can=advanceMission(run,boat,1/30,1);
    return {can,boost:boat.boost};
  };
  const [first,,third]=ice.cans;
  assert.deepEqual(over(third,true),{can:undefined,boost:0},'fly over it');
  assert.deepEqual(over(third),{can:third,boost:boostDuration});
  assert.deepEqual(over(third),{can:undefined,boost:0},'each can pays once');
  assert.deepEqual(over(first),{can:first,boost:boostDuration},'an earlier can still counts');
  assert.equal(run.score,Math.round(price(run.haul)*(.2+.8*run.iceLeft/100)));
  assert.equal(run.hits,'');
  assert.equal(attempt(ice).cans,undefined);
  assert.equal(ice.cans.length,5,'a restart gets them all back');
  const row=data.additional.find(c=>c.kind==='ice');
  for(const change of [{cans:[[-9169,-4950,'Oops']]},{cans:[[...row.start,'Original']]},
    {cans:[[...row.finish,'Original']]},{pickupRadiusM:0},{cans:{}}])
    assert.throws(()=>read({...row,...change}),Error,JSON.stringify(change));
  assert.deepEqual(read({...row,cans:undefined,pickupRadiusM:undefined})[0].cans,[]);
});

for(const course of [...courses,...variants]){
  if(course.kind==='shrimp'){
    test(course.id+' · an anchored boat can finish with the normal cast and haul',()=>oneThrow(course));
    continue;
  }
  test(course.id+' · every leg is navigable and a normal rig can finish',()=>{
    const {start,finish}=course;
    const marks=course.kind==='ice'?iceBends:course.marks;
    assert.ok(trafficGap([],start.x,start.z)>=6,'Charted aid at start');
    for(const mark of marks){
      assert.ok(basin.clearance(mark.x,mark.z)>8);
      // A full lap, including the water on the dock side of the oval.
      if(course.kind==='gators')for(let t=0;t<=60;t++){
        const {x,z}=gatorAt(mark,t,0);
        assert.ok(basin.clearance(x,z)>course.radius+2&&sea.bed.bottom(x,z)+level>.75,
          'No room to pass target '+mark.slot+' at '+[x,z]);
      }
    }
    // Ordered routes check adjacent legs. For a search check every
    // pair once, including direct approaches to each target from spawn.
    const searchAll=course.kind==='recovery'||course.kind==='gators'||course.kind==='poles';
    const points=[start,...marks.map(m=>m.aim??m)];
    if(course.skiff)points.push(course.skiff);
    if(finish)points.push(finish);
    if(course.kind==='jump')points.push({x:finish.x+260*Math.sin(finish.yaw),z:finish.z-260*Math.cos(finish.yaw)});
    for(let j=1;j<points.length;j++)for(let k=searchAll?0:j-1;k<j;k++){
      const a=points[k],p=points[j];
      checkTraffic(a,p);
      const n=Math.ceil(Math.hypot(p.x-a.x,p.z-a.z)/2);
      for(let i=0;i<=n;i++){
        const x=a.x+(p.x-a.x)*i/n,z=a.z+(p.z-a.z)*i/n;
        assert.ok(basin.clearance(x,z)>8&&!inMarina(x,z)&&!onBar(x,z),'Unsafe leg at '+[x,z]);
        assert.ok(sea.bed.bottom(x,z)+level>.75,'Too shallow at low tide '+[x,z]);
      }
    }
    const approaches=[{hp:75,via:marks},{hp:150,via:marks}];
    for(const can of course.cans??[])
      assert.ok(basin.clearance(can.x,can.z)>12&&sea.bed.bottom(can.x,can.z)+level>.75,'Unsafe can at '+[can.x,can.z]);
    // The cans only help. The run has to work for someone who misses them all.
    if(course.cans)approaches.push({hp:75,via:marks,skip:true},{hp:150,via:marks,skip:true});
    const spare={};
    if(course.kind==='jump'||course.kind==='delivery')for(const hp of engines)if(hp!==75&&hp!==150)approaches.push({hp,via:marks});
    // Exercise all six choices on this three-bucket venue. Larger
    // catalogues should never expand to a factorial number of runs.
    if(course.id==='inlet-buckets'){
      const [a,b,c]=marks;
      for(const via of [[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]])approaches.push({hp:250,via});
    }
    // Take an inside line through the real cut, without changing the
    // course the referee sees. Both skippers must reach the same finish.
    if(course.id==='fenwick-bend')for(const hp of [90,115])approaches.push({hp,via:marks});
    if(course.id==='fenwick-bend')approaches.push({hp:150,via:[{x:-5428,z:-3998},{x:-5556,z:-3871}]});
    for(const {hp,via,skip} of approaches){
      const watch=potWatch(basin,pots);
      watch.reset();
      const boat=new Boat(sea.clearance,start);
      boat.ramps=jumps.map(j=>({...j.pad}));
      const steer=helm({...course,marks:via}),run=attempt(course);
      sea.setTide(level);
      sea.bind(boat,{flow:{level}},{sea:0},{seconds:0});
      boat.rigUp({hp});
      if(course.kind==='ice')advanceMission(run,boat,1/30,0,{started:true,caught:48});
      if(skip)run.cans.length=0;
      for(let i=0;i<30*120&&!run.result;i++){
        const target=run.gators&&run.remaining[0];
        const {wheel,power}=run.work?driveErrand(boat,run):{wheel:steer(boat,target),power:target ? .6 : 1};
        boat.advance(1/30,i/30,power,wheel);
        assert.ok(!watch.advance(boat,1/30).hit,'Working pot on course');
        advanceMission(run,boat,1/30,power);
        assert.equal(boat.snags,0);
      }
      assert.equal(run.result,'finished',hp+' hp at '+[boat.x,boat.z]);
      if(course.kind==='ice'){
        assert.ok(atWharf(boat)&&run.iceLeft>0);
        assert.equal(run.cans.length,0,'The river line passes every can');
        if(skip)assert.ok(run.iceLeft<spare[hp]-3,hp+' hp saves '+(spare[hp]-run.iceLeft)+' s');
        else spare[hp]=run.iceLeft;
        assert.equal(run.score,Math.round(price(48)*(.2+.8*run.iceLeft/100)));
        continue;
      }
      if(course.kind==='delivery')assert.ok(atWharf(boat));
      if(course.kind==='jump'){
        assert.equal(boat.lastRamp,finish.name);
        assert.equal(run.distanceDm,Math.round(boat.lastJump*10));
        assert.ok(run.distanceDm>500&&sea.bed.bottom(boat.x,boat.z)+level>.75);
        assert.equal(boat.cans,0);
      }
      if(course.kind!=='sprint')assert.equal(run.score,course.kind==='poles'?1:marks.length,hp+' hp perfect run');
    }
  });
}
