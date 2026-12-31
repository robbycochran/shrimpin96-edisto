import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {advanceMission,attempt,readCourses,records,strayed,takeMissionCall} from '../game/missions/missions.js';
import {earshot,gate,missionOffers} from '../game/missions/mission-offers.js';
import {destinations} from '../game/pilot.js';
import {Boat} from '../game/drive.js';
import {jumps} from '../game/jumps.js';
import {callText,offerCaller} from '../game/audio/calls.js';

const courses=readCourses(JSON.parse(readFileSync(new URL('../game/missions.json',import.meta.url))));
const blank={best:()=>null};
const by=id=>courses.find(c=>c.id===id);
const creek=by('mosquito-bonanza'),bend=by('fenwick-bend');
const off=(course,dx)=>({...course.start,x:course.start.x+dx,speed:15});
// Move in steps like the game does. A bigger one is a jump on the chart.
function sail(offers,boat,course,dx,options){
  const to=course.start.x+dx;
  for(;;){
    const left=to-boat.x;
    boat.x+=Math.sign(left)*Math.min(12,Math.abs(left));
    const begin=offers.tick(.25,options);
    if(begin||boat.x===to)return begin;
  }
}

test('every published course has an audible invitation and the same start in the chart and picker',()=>{
  const boat=off(creek,200);
  const offers=missionOffers(courses,blank,boat);
  assert.equal(offers.locations.length,courses.length);
  const calls=new Set();
  for(const {course,x,z,name} of offers.locations){
    assert.deepEqual([x,z,name],[course.start.x,course.start.z,course.title]);
    const id=course.radio.offer;
    assert.ok(callText[id]?.length>10,name);
    assert.ok(callText[id].includes(name)||offerCaller(id).includes(name),name);
    calls.add(id);
  }
  assert.equal(calls.size,courses.length);
  offers.tick(59);
  assert.equal(offers.takeRadio(true),undefined);
  offers.tick(1);
  assert.equal(offers.takeRadio(false),undefined);
  assert.ok(!offers.waypoint);
  for(let i=0;i<courses.length;i++){
    const call=offers.takeRadio(true);
    assert.ok(calls.delete(call),call+' should only play once per rotation');
    if(!i)assert.equal(offers.waypoint.course,creek);
    assert.equal(offers.waypoint.course.radio.offer,call);
    assert.equal(offers.takeRadio(true),undefined);
    offers.clear();
    assert.ok(!offers.waypoint);
    offers.tick(179);
    assert.equal(offers.takeRadio(true),undefined);
    offers.tick(1);
  }
  assert.equal(offers.takeRadio(true),creek.radio.offer);
});

test('a radio bearing expires if ignored but stays put when heading for the mark',()=>{
  const boat=off(creek,2100);
  const offers=missionOffers([creek],blank,boat);
  offers.tick(60);
  offers.takeRadio(true);
  for(let i=0;i<4;i++){
    boat.x-=300;
    offers.tick(65);
    assert.equal(offers.waypoint.course,creek);
    assert.equal(offers.takeRadio(true),undefined);
  }
  offers.tick(91);
  assert.ok(!offers.waypoint);
});

test('a flag is mentioned once a visit and driving through it starts the mission once',()=>{
  // Only the flags here. Leave out what else can start each one.
  for(const course of courses.filter(c=>!c.schoolSize).map(c=>({...c,marks:[]}))){
    const boat=off(course,300),offers=missionOffers([course],blank,boat);
    offers.tick(.25);
    assert.equal(sail(offers,boat,course,earshot+2),undefined);
    assert.ok(!offers.hail);
    sail(offers,boat,course,earshot-2);
    assert.equal(offers.hail.course,course);
    assert.equal(offers.takeRadio(false),'offer-ready');
    assert.equal(offers.takeRadio(true),undefined);
    assert.equal(sail(offers,boat,course,gate+1),undefined);
    assert.equal(sail(offers,boat,course,-gate)?.course,course);
    offers.started(course);
    assert.ok(!offers.hail);
    // Ending the run beside the flag must not begin another.
    assert.equal(sail(offers,boat,course,10),undefined);
    assert.equal(sail(offers,boat,course,-3),undefined);
    sail(offers,boat,course,60);
    assert.equal(sail(offers,boat,course,0)?.course,course,'Come round and cross it again');
  }
});

test('going around, a jump onto the spot and a busy helm are not a crossing',()=>{
  const boat=off(bend,200),offers=missionOffers([bend],blank,boat);
  offers.tick(.25);
  boat.z+=gate+3;
  assert.equal(sail(offers,boat,bend,-200),undefined);
  Object.assign(boat,bend.start);
  assert.equal(offers.tick(.25),undefined);
  assert.equal(sail(offers,boat,bend,5),undefined);
  sail(offers,boat,bend,60);
  assert.equal(sail(offers,boat,bend,-5,{blocked:true}),undefined);
  assert.equal(sail(offers,boat,bend,5),undefined,'Freeing the helm on the flag does not start it');
  // Going there with the chart is asking for it.
  offers.arrive(bend);
  assert.equal(offers.tick(.25,{blocked:true}),undefined);
  assert.deepEqual(offers.tick(.25),{course:bend,line:true});
  assert.equal(offers.tick(.25),undefined);
});

test('a hull at full speed cannot skip over a flag between two steps',()=>{
  const boat=off(bend,14),offers=missionOffers([bend],blank,boat);
  offers.tick(.25);
  boat.x-=28;
  assert.equal(offers.tick(.25)?.course,bend);
});

for(const venue of [creek,by('ice-run')]){
  test(venue.title+' waits for the boat to stop at its flag',()=>{
    const boat=off(venue,60),offers=missionOffers([venue],blank,boat);
    offers.tick(.25);
    assert.equal(sail(offers,boat,venue,-40),undefined,'Passing through at speed');
    sail(offers,boat,venue,8);
    boat.speed=1;
    assert.equal(offers.tick(.25)?.course,venue);
  });
}

test('no start sits on a shrimp spot, a landing or another start',()=>{
  for(const c of courses){
    const near=p=>Math.hypot(p.x-c.start.x,p.z-c.start.z);
    for(const p of destinations)assert.ok(near(p)>50,c.title+' is on '+p.name);
    for(const o of courses)assert.ok(o===c||near(o.start)>100,c.title+' is on '+o.title);
  }
});

test('from a flag the clock waits for the boat to leave, and a wrong turn lets the run go',()=>{
  const pots=by('sound-pots'),{start}=pots;
  const boat={...start,prevX:start.x,prevZ:start.z,yaw:1,landings:3};
  const run=attempt(pots,boat);
  boat.x+=19;
  advanceMission(run,boat,.1,1);
  assert.ok(!run.started);
  boat.x+=2;
  advanceMission(run,boat,.1,0);
  assert.ok(run.started&&run.elapsed>0);
  assert.ok(!strayed(run,boat));
  boat.x+=400;
  assert.ok(strayed(run,boat));
  run.score=1;
  assert.ok(!strayed(run,boat));
  assert.ok(!strayed(attempt(pots),boat),'Only a crossing can be a mistake');
});

test('the song stays clear of invitations but a flag still works',()=>{
  const dock=by('four-at-the-dock'),boat=off(dock,100),offers=missionOffers([dock],blank,boat);
  offers.tick(1,{quiet:true});
  assert.ok(!offers.hail&&!offers.takeRadio(false));
  assert.equal(sail(offers,boat,dock,0,{quiet:true})?.course,dock);
});

test('jumping away closes the invitation and its pending radio call',()=>{
  const boat=off(creek,40),offers=missionOffers([creek],blank,boat);
  offers.tick(.25);
  assert.equal(offers.hail.course,creek);
  boat.x+=300;
  offers.tick(.01);
  assert.ok(!offers.hail&&!offers.takeRadio(false));
});

test('a win keeps the start but the radio moves on, even after reload',()=>{
  const data=new Map(),storage=()=>({setItem:(id,v)=>data.set(id,v),getItem:id=>data.get(id)});
  const boat=off(creek,0),book=records(storage);
  const offers=missionOffers(courses,book,boat);
  offers.started(creek);
  assert.ok(!book.save({course:creek,elapsed:6,result:'empty',score:0}));
  assert.ok(!offers.locations.some(p=>p.won));
  book.save({course:creek,elapsed:6,result:'finished',score:351});
  offers.completed(creek);
  for(const radio of [offers,missionOffers(courses,records(storage),boat)]){
    assert.equal(radio.locations.length,courses.length);
    assert.deepEqual(radio.locations.filter(p=>p.won).map(p=>p.course),[creek]);
    radio.tick(320);
    assert.ok(!radio.hail);
    assert.notEqual(radio.takeRadio(true),creek.radio.offer);
  }
  assert.equal(records(storage).best(creek).score,351);
  boat.x+=60;
  const done=missionOffers([creek],records(storage),boat);
  done.tick(360);
  assert.ok(!done.hail&&!done.takeRadio(true)&&!done.waypoint);
  sail(done,boat,creek,5);
  boat.speed=0;
  assert.equal(done.tick(1)?.course,creek,'Its flag still starts another go');
});

test('Next is the closest course left to win, then the closest other one',()=>{
  const won=new Set(),book={best:c=>won.has(c.id)||null};
  const cooler=by('blue-cooler'),dock=by('four-at-the-dock');
  const boat={...creek.start};
  assert.equal(missionOffers(courses,book,boat).follow(creek),cooler);
  assert.equal(missionOffers(courses,book,boat).closest.course,creek);
  won.add(cooler.id);
  assert.equal(missionOffers(courses,book,boat).follow(creek),dock);
  for(const c of courses)won.add(c.id);
  assert.equal(missionOffers(courses,book,boat).follow(creek),cooler);
  assert.equal(missionOffers([creek],book,boat).follow(creek),undefined);
});

test('going off the mission ramp starts it once in the air and scores that jump',()=>{
  const jump=by('edisto-jump'),{finish}=jump;
  const back=60,boat=new Boat(()=>100,{x:finish.x-back*Math.sin(finish.yaw),z:finish.z+back*Math.cos(finish.yaw),yaw:finish.yaw});
  boat.ramps=jumps.map(j=>({...j.pad}));
  boat.rigUp({hp:150});
  Object.assign(boat,{speed:28,landings:3,lastKind:'ramp',lastRamp:finish.name,lastJump:85});
  const offers=missionOffers(courses,blank,boat);
  let run,starts=0;
  for(let i=0;i<900&&!run?.result;i++){
    boat.advance(1/30,i/30,1,0);
    const course=offers.launched();
    if(course){
      starts++;
      assert.equal(course,jump);
      assert.ok(boat.airborne);
      run=attempt(course,boat,true);
    }
    // Throttle doesn't matter. The mission is already under way.
    if(run)advanceMission(run,boat,1/30,0);
  }
  assert.equal(starts,1);
  assert.equal(run.result,'finished');
  assert.equal(run.distanceDm,Math.round(boat.lastJump*10));
  assert.equal(boat.landings,4);
});

test('only the mission’s own ramp starts it, not a wake, a side fall or another ramp',()=>{
  const boat={x:0,z:0,speed:20,airborne:true,launchRamp:''};
  const offers=missionOffers(courses,blank,boat);
  assert.ok(!offers.launched());
  boat.launchRamp='Sound jump';
  assert.ok(!offers.launched());
  boat.airborne=false;
  assert.ok(!offers.launched());
  Object.assign(boat,{airborne:true,launchRamp:'South Edisto jump'});
  assert.equal(offers.launched()?.id,'edisto-jump');
  assert.ok(!offers.launched(),'Ending it in the air must not start it again');
});

test('picking up the cooler starts its delivery with the cooler aboard and the clock at zero',()=>{
  const course=by('blue-cooler'),[cooler]=course.marks;
  const boat={x:cooler.x-40,z:cooler.z,yaw:0,speed:15,engines:1,landings:0};
  const offers=missionOffers(courses,blank,boat);
  const go=(to,blocked=false)=>{
    while(boat.x!==to){
      boat.prevX=boat.x;boat.prevZ=boat.z;
      boat.x+=Math.sign(to-boat.x)*Math.min(1,Math.abs(to-boat.x));
      const got=offers.grabbed(blocked);
      if(got)return got;
    }
  };
  assert.ok(!go(cooler.x+40,true),'Leave it while busy');
  assert.ok(!go(cooler.x,true));
  assert.ok(!go(cooler.x-4),'The helm freeing up beside it is not a pickup');
  assert.ok(!go(cooler.x-40));
  assert.equal(go(cooler.x+40),course);
  const run=attempt(course,boat,true);
  boat.prevX=boat.x;boat.x+=1;
  advanceMission(run,boat,.05,0);
  assert.equal(run.score,1);
  assert.equal(run.elapsed,0);
  assert.equal(run.remaining,undefined);
  assert.equal(takeMissionCall(run),'dock');
  assert.equal(takeMissionCall(run),undefined,'Skip the call to go and find it');
  advanceMission(run,boat,.05,0);
  assert.equal(run.elapsed,.05);
  assert.ok(!go(cooler.x-4),'Ending it here does not pick it up again');
  assert.ok(!strayed(run,boat));
  boat.x+=1200;
  assert.ok(strayed(run,boat),'Driving off with it lets it go');
});

test('grabbing the first can starts Bean Run with that can counted and the clock at zero',()=>{
  const course=by('edisto-beans'),[first,second]=course.marks;
  const boat={x:0,z:0,yaw:0,speed:15,boost:0,landings:0};
  const at=(p,d)=>{boat.prevX=boat.x;boat.prevZ=boat.z;boat.x=p.x+p.dx*d;boat.z=p.z+p.dz*d};
  const offers=missionOffers(courses,blank,boat);
  assert.deepEqual(offers.loose.filter(p=>p.course===course).map(p=>p.slot??p.flavor),[first.flavor],'Only the first one waits');
  at(second,-9);at(second,-8);
  assert.ok(!offers.grabbed(false));
  at(first,-9);at(first,-8);
  assert.ok(!offers.grabbed(false));
  at(first,-5);
  assert.equal(offers.grabbed(false),course);
  const run=attempt(course,boat,true);
  at(first,-4);
  advanceMission(run,boat,.05,0);
  assert.deepEqual([run.score,run.index,run.elapsed],[1,1,0]);
  assert.ok(boat.boost>0);
  assert.equal(takeMissionCall(run),'beans');
  advanceMission(run,boat,.05,0);
  assert.equal(run.elapsed,.05);
  assert.ok(!strayed(run,boat));
  at(first,-900);
  assert.ok(strayed(run,boat),'Driving off lets it go');
});

test('from the flag Bean Run is timed from the first can, taken or missed',()=>{
  const course=by('edisto-beans'),[first]=course.marks;
  for(const wide of [0,20]){
    const boat={yaw:0,speed:15,boost:0,landings:0};
    const at=d=>{
      boat.prevX=boat.x;boat.prevZ=boat.z;
      boat.x=first.x+first.dx*d+first.dz*wide;boat.z=first.z+first.dz*d-first.dx*wide;
    };
    at(-60);at(-59);
    const run=attempt(course);
    for(let d=-58;d<=8;d++){at(d);advanceMission(run,boat,.1,1);if(run.index)break}
    assert.ok(run.started);
    assert.deepEqual([run.hits,run.elapsed],[wide?'0':'1',0]);
    advanceMission(run,boat,.1,1);
    assert.equal(run.elapsed,.1);
  }
});

test('picking up any bucket starts Three Overboard with that one counted and the clock started',()=>{
  const course=by('inlet-buckets');
  for(const bucket of course.marks){
    const boat={x:bucket.x-40,z:bucket.z,yaw:Math.PI/2,speed:15,landings:0};
    const offers=missionOffers(courses,blank,boat);
    const go=to=>{boat.prevX=boat.x;boat.prevZ=boat.z;boat.x=bucket.x+to};
    go(-15);go(-14);
    assert.ok(!offers.grabbed(false));
    go(-9);
    assert.equal(offers.grabbed(false),course);
    const run=attempt(course,boat,true);
    go(-8);
    advanceMission(run,boat,.05,0);
    assert.deepEqual([run.score,run.remaining.length,run.elapsed],[1,2,.05]);
    assert.equal(run.hits[bucket.slot],'1');
    assert.ok(!strayed(run,boat));
    boat.x+=1500;
    assert.ok(strayed(run,boat));
  }
});

test('the last bucket doesn’t start it all over, and they float again once out of sight',()=>{
  const course=by('inlet-buckets'),[bucket]=course.marks;
  const boat={x:bucket.x-12,z:bucket.z,speed:15};
  const offers=missionOffers(courses,blank,boat);
  const go=to=>{boat.prevX=boat.x;boat.prevZ=boat.z;boat.x=bucket.x+to;return offers.grabbed(false)};
  offers.finished(course);
  assert.ok(!go(-8));
  assert.ok(!go(30)&&!go(-8),'Turning round nearby');
  assert.ok(offers.loose.find(p=>p.course===course&&p.slot===bucket.slot).away);
  go(-600);go(-599);
  assert.ok(offers.loose.every(p=>!p.away));
  go(-9);
  assert.ok(!go(-30));
  assert.equal(go(-22),undefined);
  assert.equal(go(-14),undefined);
  assert.equal(go(-8),course);
});

test('running off any gator starts Four at the Dock, and the others swim on from where they were',()=>{
  const course=by('four-at-the-dock');
  for(const mark of course.marks){
    const boat={x:0,z:0,yaw:0,speed:12,landings:0,clearance:()=>100};
    const offers=missionOffers(courses,blank,boat);
    offers.swim(33);
    const gators=offers.gators,gator=gators[mark.slot];
    const beside=d=>{boat.prevX=boat.x;boat.prevZ=boat.z;boat.x=gator.x+d;boat.z=gator.z};
    beside(12);beside(11);
    assert.ok(!offers.grabbed(false));
    beside(6.5);
    assert.equal(offers.grabbed(false),course);
    const before=gators.map(({x,z})=>({x,z}));
    const run=attempt(course,boat,true,offers.swum);
    beside(6);
    advanceMission(run,boat,.05,0);
    assert.deepEqual([run.score,run.remaining.length,run.elapsed,run.hits[mark.slot]],[1,3,0,'1']);
    for(const p of run.gators)assert.ok(Math.hypot(p.x-before[p.slot].x,p.z-before[p.slot].z)<.1);
    advanceMission(run,boat,.05,0);
    assert.equal(run.elapsed,.05);
    assert.ok(!strayed(run,boat));
    boat.x+=1200;
    assert.ok(strayed(run,boat));
  }
});

test('from the flag the gators keep swimming while the clock waits for the first one',()=>{
  const course=by('four-at-the-dock'),boat={...course.start,prevX:course.start.x,prevZ:course.start.z,yaw:0,speed:5};
  const run=attempt(course),{x,z}=run.gators[0];
  for(let i=0;i<40;i++)advanceMission(run,boat,.05,1);
  assert.ok(run.started);
  assert.equal(run.elapsed,0);
  assert.ok(Math.hypot(run.gators[0].x-x,run.gators[0].z-z)>.5);
});

test('a clip that leaves the pole standing does not keep the mission going',()=>{
  const course=by('cut-the-line'),[pole]=course.marks;
  const boat={x:pole.x,z:pole.z,yaw:0,landings:0};
  const run=attempt(course,boat,true);
  assert.ok(!strayed(run,boat));
  boat.x+=1200;
  assert.ok(strayed(run,boat));
  run.chase={};
  assert.ok(!strayed(run,boat),'Wade is after the boat');
});

test('the helm mentions the cooler from either side, not only near its flag',()=>{
  const course=by('blue-cooler'),[cooler]=course.marks;
  const boat={x:cooler.x,z:cooler.z-100,speed:10};
  const offers=missionOffers([course],blank,boat);
  assert.ok(Math.hypot(boat.x-course.start.x,boat.z-course.start.z)>earshot);
  offers.tick(.25);
  assert.equal(offers.hail?.course,course);
});

test('the outboard clipping a loose pole sends Wade after the boat with the clock at zero',()=>{
  const course=by('cut-the-line');
  for(const pole of course.marks){
    // Run along the river, square to the row of poles.
    const yaw=course.start.yaw,ux=Math.sin(yaw),uz=-Math.cos(yaw);
    const boat={yaw,speed:12,engines:1,landings:0,top:20,snags:0,clearance:()=>100};
    const at=d=>{boat.prevX=boat.x;boat.prevZ=boat.z;boat.x=pole.x+ux*d;boat.z=pole.z+uz*d};
    at(-40);at(-40);
    const offers=missionOffers(courses,blank,boat);
    let got,d=-40;
    for(;d<20&&!got;d+=.5){at(d);got=offers.grabbed(false)}
    assert.equal(got,course);
    assert.ok(d>-.5,'The hull goes by before the outboard clips it');
    const run=attempt(course,boat,true);
    at(d);
    advanceMission(run,boat,.05,0);
    assert.ok(run.chase?.active,'Wade can leave for any pole');
    assert.equal(run.splash.slot,pole.slot);
    assert.ok(run.elapsed<.05);
    assert.equal(takeMissionCall(run),'wade-chase');
    assert.equal(takeMissionCall(run),undefined);
    advanceMission(run,boat,.05,0);
    assert.ok(Math.abs(run.elapsed-.05)<1e-9);
  }
});

test('a mission ended on the move stays ended until the boat has left and come back',()=>{
  const line=by('cut-the-line'),pole=line.marks[0];
  const yaw=line.start.yaw,ux=Math.sin(yaw),uz=-Math.cos(yaw);
  const boat={yaw,speed:12,airborne:false};
  // Along the river, square to the row of poles.
  const at=d=>{boat.prevX=boat.x;boat.prevZ=boat.z;boat.x=pole.x+ux*d;boat.z=pole.z+uz*d};
  const offers=missionOffers(courses,blank,boat);
  const run=(from,to)=>{
    const step=Math.sign(to-from)*.5;
    at(from);at(from);
    for(let d=from;d!==to;d+=step){
      at(d);
      const got=offers.grabbed(false)??offers.tick(.04)?.course;
      if(got)return got;
    }
  };
  offers.started(line);offers.quit(line);
  assert.ok(!run(-40,60),'coasting into the poles is no new start');
  assert.ok(!run(60,-40),'nor is turning round beside them');
  assert.ok(!run(-40,-600));
  assert.equal(run(-600,60),line,'coming back for a pole is');
  offers.quit(line);offers.started(line);
  run(60,140);
  assert.equal(run(140,-60),line,'choosing it again clears the hold');
});

test('a flag, the first can and a ramp also stay quiet right after End mission',()=>{
  const boat={x:bend.start.x-60,z:bend.start.z,yaw:0,speed:15};
  const offers=missionOffers(courses,blank,boat);
  offers.started(bend);offers.quit(bend);
  sail(offers,boat,bend,-60);
  assert.ok(!sail(offers,boat,bend,60),'back through the flag');
  // The game asks both on every tick.
  const drive=dx=>{for(;;){
    offers.grabbed(false);
    const left=bend.start.x+dx-boat.x;
    boat.prevX=boat.x;boat.prevZ=boat.z;
    boat.x+=Math.sign(left)*Math.min(8,Math.abs(left));
    const begin=offers.tick(.25);
    if(begin||!left)return begin?.course;
  }};
  assert.ok(!drive(1500));
  assert.equal(drive(0),bend);
  const beans=by('edisto-beans'),[can]=beans.marks;
  const near=d=>{boat.prevX=boat.x;boat.prevZ=boat.z;boat.x=can.x+can.dx*d;boat.z=can.z+can.dz*d};
  offers.quit(beans);
  near(-9);near(-8);
  assert.ok(!offers.grabbed(false));
  near(-5);
  assert.ok(!offers.grabbed(false),'the can floats on');
  const jump=by('edisto-jump');
  offers.quit(jump);
  Object.assign(boat,{x:jump.finish.x,z:jump.finish.z,airborne:true,launchRamp:jump.finish.name});
  assert.ok(!offers.launched());
});
