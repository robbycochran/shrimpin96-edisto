import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readTrip,packTrip,unpackTrip,tripSave,keepTrips,tackle,weathers} from '../game/trip-save.js';
import {ShrimpTrip} from '../game/fishing/shrimp.js';
import {driving,fishing} from '../game/club.js';
import {weatherModes} from '../game/weather.js';
import {toUTC} from '../game/almanac.js';

const start=Date.UTC(2026,11,22),limits={ports:8,snacks:20};
function outing(){
  const trip=new ShrimpTrip(()=>10,()=>.5,()=>.5);
  Object.assign(trip.rig,{net:'2.44',bait:'clay',cooler:'24'});
  Object.assign(trip,{total:14,hauls:3,best:9});
  trip.creel.shrimp=20;trip.creel.spare=2;trip.creel.missionShrimp=12;
  trip.creel.land({kind:'red',size:27});
  trip.creel.keep({kind:'crab',size:5});
  trip.creel.supper={paid:42,left:3,first:true};
  const boat={port:6,x:1200.5,z:-3400,yaw:-2.1,record:31.2,pantry:[1,4,4]};
  const clock={ms:toUTC('2026-12-20T14:00'),rate:12};
  return {trip,boat,clock,weather:{mode:'rain'},drift:true,elapsed:640,finished:null,place:'St. Helena Sound'};
}
function shelf(){
  const map=new Map();
  let time=start;
  const host={localStorage:{getItem:k=>map.get(k)??null,setItem:(k,v)=>{map.set(k,v)},removeItem:k=>{map.delete(k)}}};
  return {host,map,later(ms){time+=ms},open:()=>tripSave(host,limits,()=>time)};
}
const raw=()=>({...packTrip(outing()),at:start,attempts:0});

test('a solo trip survives a reload with its catch, tackle, clock and place',()=>{
  const {open}=shelf(),from=outing();
  assert.ok(open().write(packTrip(from)));
  const saved=open().begin();
  assert.deepEqual([saved.x,saved.z,saved.yaw,saved.port,saved.ms,saved.rate,saved.weather,saved.drift,saved.elapsed,saved.finished],
    [1200.5,-3400,-2.1,6,from.clock.ms,12,'rain',true,640,null]);
  const trip=new ShrimpTrip(()=>10),boat={};
  trip.rig.cooler='24';
  unpackTrip(saved,trip,boat);
  assert.deepEqual([trip.total,trip.hauls,trip.best,trip.won],[14,3,9,false]);
  assert.deepEqual(trip.latestHaul,{number:3,before:0,caught:14,stored:14});
  assert.deepEqual({...trip.creel},{...from.trip.creel});
  assert.equal(trip.rig.net,'2.44');assert.equal(trip.rig.bait,'clay');
  assert.deepEqual(boat,{pantry:[1,4,4],cans:3,record:31.2});
});

test('old trips have no mission allowance and it cannot exceed the total catch',()=>{
  const saved=raw();
  delete saved.missionShrimp;
  assert.equal(readTrip(JSON.stringify(saved),start,limits).missionShrimp,0);
  for(const n of [-1,1.5,saved.shrimp+1]){
    saved.missionShrimp=n;
    assert.equal(readTrip(JSON.stringify(saved),start,limits),undefined);
  }
});

test('a smaller cooler never overflows and a full one still finishes the trip',()=>{
  const trip=new ShrimpTrip(()=>10);
  trip.rig.cooler='12';
  unpackTrip(readTrip(JSON.stringify(raw()),start,limits),trip,{});
  assert.equal(trip.total,12);assert.ok(trip.won);
});

test('every damaged, stale or impossible record is dropped',()=>{
  assert.ok(readTrip(JSON.stringify(raw()),start,limits),'the untouched record reads');
  for(const text of ['','null','[]','{','7','"x"','{}'])assert.equal(readTrip(text,start,limits),undefined,text);
  for(const name of Object.keys(raw())){
    if(name==='missionShrimp')continue; // Optional on trips saved before contest catches came aboard.
    const missing=raw();delete missing[name];
    assert.equal(readTrip(JSON.stringify(missing),start,limits),undefined,'missing '+name);
  }
  const bad={x:[1e9,'1',null],z:[-1e9],yaw:[null],ms:[0,1e15],rate:[-1,1e9],weather:['hail','toString'],port:[8,-1,1.5],
    total:[-1,2.5,1e9],pantry:[[20],[-1],'12',Array(5001).fill(1)],items:[[['boot',1,1]],[['crab',1]],[['crab',1,5],['crab',1,5]],[['toString',1,1]]],
    supper:[{},{paid:1,left:9,first:true}],lastRod:[{kind:'boot',size:1},7],attempts:[3,-1],at:[start+3600000,start-8*86400000],rig:[null,[]],elapsed:[-1],finished:[-1,'5']};
  for(const [name,values] of Object.entries(bad))for(const value of values)
    assert.equal(readTrip(JSON.stringify({...raw(),[name]:value}),start,limits),undefined,name+' '+JSON.stringify(value)?.slice(0,60));
});

test('unknown fields never pass through and a retired tackle option keeps the rest',()=>{
  const saved=readTrip(JSON.stringify({...raw(),earnings:1e6,rig:{net:'99',bait:'quick',hp:'1600'}}),start,limits);
  assert.ok(!('earnings' in saved));
  assert.deepEqual(saved.rig,{bait:'quick'});
});

test('a broken live state cannot replace the last good record',()=>{
  const {open}=shelf(),keeper=open(),from=outing();
  keeper.write(packTrip(from));
  from.boat.x=NaN;
  assert.equal(keeper.write(packTrip(from)),false);
  assert.equal(keeper.offer.x,1200.5);
});

test('selling the catch replaces the record that still held it',()=>{
  const {open}=shelf(),keeper=open(),from=outing();
  keeper.write(packTrip(from));
  from.trip.total=0;from.trip.creel.spare=0;
  keeper.write(packTrip(from));
  assert.equal(open().offer.total,0);
  // An early trip with nothing left aboard is not worth a question.
  from.trip.creel.items.clear();from.boat.pantry=[];from.elapsed=60;
  keeper.write(packTrip(from));
  assert.equal(open().offer,undefined);
});

test('two failed resumes stop the offer, a settled one resets the count',()=>{
  const {open,map}=shelf();
  open().write(packTrip(outing()));
  assert.ok(open().begin());
  assert.ok(open().offer,'one failure still offers');
  const second=open();
  assert.ok(second.begin());
  second.write(packTrip(outing()));
  assert.equal(open().offer,undefined);
  assert.equal(open().begin(),undefined);
  second.settled();second.write(packTrip(outing()));
  assert.ok(open().offer);
  assert.equal(map.size,1);
});

test('a settled trip clears its failed attempts without waiting for a save',()=>{
  const {open,later}=shelf();
  open().write(packTrip(outing()));
  open().begin();
  const second=open(),{at}=second.offer;
  second.begin();
  later(60000);
  second.settled();
  assert.equal(open().offer.attempts,0);
  assert.equal(open().offer.at,at,'the position is still as old as its save');
});

test('a new trip clears the record and ignores the closing save',()=>{
  const {open,map}=shelf(),keeper=open();
  keeper.write(packTrip(outing()));
  keeper.end();
  keeper.write(packTrip(outing()));
  assert.equal(map.size,0);
});

test('an old record expires and blocked storage only turns the feature off',()=>{
  const {open,later}=shelf();
  open().write(packTrip(outing()));
  later(8*86400000);
  assert.equal(open().offer,undefined);
  const keeper=tripSave({get localStorage(){throw Error('denied')}},limits,()=>start);
  assert.equal(keeper.offer,undefined);
  assert.equal(keeper.write(packTrip(outing())),false);
  assert.equal(keeper.begin(),undefined);
  keeper.clear();keeper.end();
});

// A stand-in for the running game. `calls` lists what a resume did to it.
function afloat(save,over={}){
  const calls=[],from=outing(),{trip,clock,weather}=from;
  const boat={...from.boat,rigUp(){calls.push('rig')},clearance:()=>5};
  const game={trip,boat,clock,time:0,started:0,place:'St. Helena Sound',busy:false,stopped:false,
    weather:Object.assign(weather,{recenter(){calls.push('recenter')}}),
    world:{change(to){calls.push(to)}},
    drift:{requested:true,preference:'',startTrip(choice){calls.push('drift '+choice)}},
    atmosphere(){},dropAt(spot){calls.push(spot);Object.assign(boat,spot)},announce(text){calls.push(text)},...over};
  return {game,calls,keeper:keepTrips(()=>save,game)};
}

test('the game saves every ten seconds, and a busy moment keeps the last record',()=>{
  const save=shelf().open(),{game,keeper}=afloat(save);
  keeper.tick();
  assert.equal(save.offer.x,1200.5);
  game.boat.x=1300;game.time=9.9;keeper.tick();
  assert.equal(save.offer.x,1200.5,'too soon');
  game.time=10;keeper.tick();
  assert.equal(save.offer.x,1300);
  game.boat.x=1400;
  for(const name of ['busy','stopped']){
    game[name]=true;
    assert.equal(keeper.keep(),false,name);
    keeper.leave();
    assert.equal(save.offer.x,1300,name);
    game[name]=false;
  }
  assert.ok(keeper.keep());
  assert.equal(save.offer.x,1400);
});

test('resuming puts the trip clock, sea and boat back, then saves ten seconds later',()=>{
  const {open}=shelf();
  open().write(packTrip({...outing(),drift:false}));
  const {game,calls,keeper}=afloat(open(),{time:100});
  assert.ok(keeper.resume((port,drift)=>{
    calls.push(['depart',port,drift,keeper.resuming]);
    assert.equal(keeper.keep(),false,'no save halfway through');
  }));
  assert.deepEqual(calls,[['depart',6,'',true],'drift ','rig',{ms:game.clock.ms,rate:12,mode:'rain'},'recenter',
    {x:1200.5,z:-3400,yaw:-2.1},'Trip resumed · 16 shrimp aboard']);
  assert.equal(game.started,100-640);
  assert.equal(keeper.resuming,false);
  game.boat.x=1300;game.time=109;keeper.tick();
  assert.equal(open().offer.x,1200.5);
  game.time=110;keeper.tick();
  assert.equal(open().offer.x,1300);
  assert.equal(open().offer.elapsed,650);
});

test('a loaded game keeps trips only while it has a record',()=>{
  const {open}=shelf(),{game}=afloat();
  let save=null;
  const keeper=keepTrips(()=>save,game);
  assert.equal(keeper.resume(()=>assert.fail('nothing to resume')),false);
  assert.equal(keeper.keep(),false,'with the fleet');
  save=open();
  assert.ok(keeper.keep(),'after changing to a solo trip');
  assert.equal(open().offer.x,1200.5);
  save=null;game.boat.x=1300;
  assert.equal(keeper.keep(),false,'back with the fleet');
  assert.equal(open().offer.x,1200.5);
});

test('a spot that is no longer clear water leaves the boat at its port',()=>{
  const {open}=shelf();
  open().write(packTrip(outing()));
  const {game,calls,keeper}=afloat(open());
  game.boat.clearance=()=>1;
  assert.ok(keeper.resume(()=>{}));
  assert.ok(!calls.some(call=>call.yaw));
});

test('a resume that fails keeps the record, and twenty seconds of play settles it',()=>{
  const {open}=shelf();
  open().write(packTrip(outing()));
  const broken=afloat(open());
  assert.throws(()=>broken.keeper.resume(()=>{throw Error('no water')}),/no water/);
  broken.game.boat.x=0;broken.keeper.leave();
  assert.deepEqual([open().offer.x,open().offer.attempts],[1200.5,1]);
  const {game,keeper}=afloat(open());
  keeper.resume(()=>{});
  game.busy=true;
  game.time=19;keeper.tick();
  assert.equal(open().offer,undefined,'two attempts so far');
  game.time=29;keeper.tick();
  assert.equal(open().offer.attempts,0,'settled even though a mission blocks saving');
});

test('closing a resumed game that has drawn a frame is not a crash',()=>{
  for(const [played,offered] of [[0,false],[.02,true]]){
    const {open}=shelf();
    open().write(packTrip(outing()));
    open().begin();
    const {game,keeper}=afloat(open());
    keeper.resume(()=>{});
    game.time=played;keeper.leave();
    assert.equal(!!open().offer,offered,played+' seconds');
  }
});

test('a full cooler keeps the moment it filled',()=>{
  const {open}=shelf(),first=outing();
  open().write(packTrip({...first,finished:300}));
  const {game,keeper}=afloat(open(),{time:50});
  game.trip.rig.cooler='12';
  keeper.resume(()=>{});
  assert.equal(game.trip.finishedAt,50-640+300);
  keeper.keep();
  assert.equal(open().offer.finished,300);
});

test('saved choices match the menus',()=>{
  assert.deepEqual(weathers.toSorted(),Object.keys(weatherModes).toSorted());
  for(const [name,[,...options]] of Object.entries({...driving,...fishing}))
    assert.deepEqual(tackle[name],options.map(([value])=>value),name);
  assert.equal(Object.keys(tackle).length,Object.keys({...driving,...fishing}).length);
});
