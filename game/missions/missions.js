import {advanceErrand,beginErrand,errand} from './errands.js';
import {SIZE} from '../basin.js';
import {boostDuration} from '../drive.js';
import {repair} from '../impacts.js';
import {clipsLine,motorOffset} from '../fishing/pots.js';
import {flavors} from './tins.js';
import {isBoatCall} from '../audio/place-calls.js';
import {calls} from '../audio/calls.js';
import {jumps,approachCans,length as rampLength} from '../jumps.js';
import {Chase,withinLaunchRange} from './patrol.js';
import {gatorAt,swimReach} from '../wildlife/wildlife-motion.js';

// Pure mission catalogue, swept geometry rules, and best-record persistence.
// Kept free of DOM, rendering, frame rate, and storage side effects; coordinates are metres [x, z].

const ADDITIONAL_KINDS=['recovery','jump','shrimp','ice','gators','delivery','poles','errand'];
const BERTH_CLEARANCE_M=10;
const FLAG_LEAVE_M=20;
const STRAY_M=350;
const CHASE_MIN_SPEED=0.6;
const CHASE_MAX_STEP_M=10;
const FINISH_EPS=1e-9;

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
// Chart heading in radians: 0 is north (-z) and +pi/2 is east (+x).
const heading=(from,to)=>Math.atan2(to.x-from.x,from.z-to.z);
const isLabel=value=>typeof value==='string'&&value.trim().length>0;
const isPositive=value=>Number.isFinite(value)&&value>0;

function parseChartPoint(pair){
  if(!Array.isArray(pair)||pair.length!==2||!pair.every(v=>Number.isFinite(v)&&Math.abs(v)<SIZE/2))
    throw Error('Expected [x,z] on the chart');
  return {x:pair[0],z:pair[1]};
}

// --- Catalogue parsing and validation ---

function validateRadio(spec){
  const {id,kind,radio}=spec;
  if(radio===undefined)return;
  const at=radio?.at;
  const timingOk=at==='start'||at==='turn'&&kind==='errand'||
    at==='first-can'&&kind==='beans'||at==='halfway'&&kind==='slalom';
  const offer=radio?.offer;
  if(!timingOk||!isBoatCall(radio?.call)||
    radio.pickup!==undefined&&(kind!=='delivery'||!isBoatCall(radio.pickup))||
    radio.chase!==undefined&&(!['gators','poles'].includes(kind)||!isBoatCall(radio.chase))||
    offer!==undefined&&!(kind==='ice'&&offer==='scales')&&(!calls.includes(offer)||!offer.startsWith('offer-')||offer==='offer-ready'))
    throw Error('Invalid mission radio '+id);
}

function buildSlalomMarks(spec,start,finish){
  const {count,passFirst,laneM,finishRadiusM}=spec;
  const length=distance(start,finish);
  if(spec.limitSec!==undefined||!Number.isSafeInteger(count)||count<1||
    length/(count+1)<=Math.max(12,finishRadiusM+motorOffset)||
    !['left','right'].includes(passFirst)||!Array.isArray(laneM)||laneM.length!==2||
    !laneM.every(isPositive)||laneM[0]>=laneM[1])throw Error('Invalid slalom '+spec.id);
  const dx=(finish.x-start.x)/length,dz=(finish.z-start.z)/length;
  return Array.from({length:count},(_,i)=>{
    const at=length*(i+1)/(count+1);
    const x=start.x+dx*at,z=start.z+dz*at;
    const side=(passFirst==='left'?-1:1)*(i%2?-1:1);
    // The chart line and test skipper aim inside the open lane.
    const aim=side*(laneM[0]+(laneM[1]-laneM[0])/3);
    return {x,z,dx,dz,side,phase:i*1.63,aim:{x:x-dz*aim,z:z+dx*aim}};
  });
}

function buildPoleSkiff(spec,start,marks,radius){
  const {id,owner,skiff,radio}=spec;
  if(!isLabel(owner)||!Array.isArray(skiff)||skiff.length!==3||!Number.isFinite(skiff[2])||
    !radio?.chase||radio.at!=='start')throw Error('Invalid pole owner '+id);
  const moored={...parseChartPoint(skiff.slice(0,2)),yaw:skiff[2],owner};
  // The same skiff must be able to leave its mooring for any pole.
  const margin=radius+motorOffset;
  if(distance(start,moored)<=6||marks.some(p=>!withinLaunchRange(p,moored,margin)))
    throw Error('Unreachable pole owner '+id);
  return moored;
}

function buildSearchCourse(spec,start){
  const {kind,pickupRadiusM:radius,id,yaw}=spec;
  const moving=kind==='gators',poles=kind==='poles';
  const objects=moving?spec.gators:poles?spec.poles:spec.objects;
  if(!isPositive(radius)||!Array.isArray(objects)||!objects.length||objects.length>96||
    moving&&(!Number.isFinite(yaw)||objects.length>4)||
    spec.limitSec!==undefined||spec.finish!==undefined||spec.finishRadiusM!==undefined)
    throw Error('Invalid '+kind+' '+id);
  const marks=objects.map((row,slot)=>{
    if(!moving)return {...parseChartPoint(row),slot,radius,bucket:!poles};
    if(!Array.isArray(row)||row.length!==3||!Number.isFinite(row[2]))throw Error('Invalid gator '+id);
    return {...parseChartPoint(row.slice(0,2)),slot,radius,yaw,phase:row[2]};
  });
  const space=radius+(moving?swimReach:0);
  for(const mark of marks){
    if(distance(start,mark)<=space||marks.some(other=>other!==mark&&distance(mark,other)<=2*space))
      throw Error('Overlapping pickups '+id);
  }
  const target=marks[poles?Math.floor(marks.length/2):0];
  const first='phase' in target?gatorAt(target,target.phase,0):target;
  start.yaw=heading(start,first);
  const course={id,kind,title:spec.title,place:spec.place,start,marks,radius,radio:spec.radio};
  if(poles)course.skiff=buildPoleSkiff(spec,start,marks,radius);
  return course;
}

function buildJumpCourse(spec){
  const {id,kind,title,place,radio,approachM,offsetM=0,boosts,pickupRadiusM:radius}=spec;
  const finish=jumps.find(site=>site.name===spec.ramp)?.pad;
  if(!finish||!isPositive(radius)||!isPositive(approachM)||!Number.isFinite(offsetM)||
    approachM<=approachCans[0]+radius||radius>=approachCans.at(-1)-rampLength||
    !Array.isArray(boosts)||boosts.length!==approachCans.length||
    spec.limitSec!==undefined||spec.start!==undefined||spec.finish!==undefined||spec.finishRadiusM!==undefined)
    throw Error('Invalid jump '+id);
  // Both the launch and the optional cans follow the real ramp's axis.
  const dx=Math.sin(finish.yaw),dz=-Math.cos(finish.yaw);
  const behind=(back,offset=0)=>parseChartPoint([finish.x-dx*back-dz*offset,finish.z-dz*back+dx*offset]);
  const start=behind(approachM,offsetM);
  const marks=approachCans.map((back,i)=>{
    const flavor=flavors.indexOf(boosts[i]);
    if(flavor<0)throw Error('Unknown can on '+id);
    return {...behind(back),dx,dz,flavor,radius};
  });
  start.yaw=heading(start,marks[0]);
  return {id,kind,title,place,radio,start,finish,marks,radius};
}

function buildShrimpCourse(spec,start){
  const {id,title,place,kind,limitSec,finishRadiusM,radio,yaw,schoolSize=1}=spec;
  if(!Number.isFinite(yaw)||!Number.isInteger(schoolSize)||schoolSize<1||schoolSize>32||
    limitSec!==undefined)throw Error('Invalid shrimp course '+id);
  const course={id,title,place,kind,start:{...start,yaw},schoolSize,radio,marks:[]};
  if(kind==='ice'){
    const finish=parseChartPoint(spec.finish);
    if(!isPositive(spec.iceSec)||!isPositive(finishRadiusM)||distance(start,finish)<=finishRadiusM||!isLabel(spec.destination))
      throw Error('Invalid ice delivery '+id);
    // Optional boosts on the way in. They float loose, so leaving one costs nothing.
    const {cans:spots=[],pickupRadiusM:radius}=spec;
    if(!Array.isArray(spots)||spots.length&&!isPositive(radius))throw Error('Invalid ice boosts '+id);
    const cans=spots.map(can=>{
      const flavor=flavors.indexOf(can[2]);
      if(can.length!==3||flavor<0)throw Error('Unknown can on '+id);
      const at=parseChartPoint(can.slice(0,2));
      if(distance(start,at)<=radius||distance(at,finish)<=finishRadiusM+radius)throw Error('Overlapping cans '+id);
      return {...at,flavor,radius};
    });
    return {...course,finish:{...finish,name:spec.destination},finishRadiusM,iceSec:spec.iceSec,cans,radius};
  }
  if(spec.finish!==undefined||finishRadiusM!==undefined||spec.iceSec!==undefined||spec.cans!==undefined)throw Error('Invalid shrimp course '+id);
  return course;
}

function buildFinishCourse(spec,start){
  const {id,title,place,kind,limitSec,finishRadiusM,radio,pickupRadiusM:radius,need,slowSec}=spec;
  const finish=parseChartPoint(spec.finish);
  if(!isPositive(finishRadiusM)||distance(start,finish)<=finishRadiusM)throw Error('Invalid finish '+id);
  let marks;
  if(kind==='delivery'){
    const pickup=parseChartPoint(spec.pickup);
    if(!isPositive(radius)||limitSec!==undefined||!isLabel(spec.destination)||!radio?.pickup||
      distance(start,pickup)<=radius||distance(pickup,finish)<=radius+finishRadiusM)
      throw Error('Invalid delivery '+id);
    marks=[{...pickup,radius,slot:0,cooler:true}];
    finish.name=spec.destination;
  }else if(kind==='sprint'){
    if(!isPositive(limitSec))throw Error('Invalid sprint '+id);
    // A sample passage sets the launch heading and gives the test skipper a way around land.
    marks=(spec.guides??[]).map(parseChartPoint);
  }else if(kind==='beans'){
    if(limitSec!==undefined||!isPositive(radius)||!Array.isArray(spec.cans)||!spec.cans.length)
      throw Error('Invalid bean course '+id);
    marks=spec.cans.map(can=>{
      const flavor=flavors.indexOf(can[2]);
      if(can.length!==3||flavor<0)throw Error('Unknown can on '+id);
      return {...parseChartPoint(can.slice(0,2)),flavor,radius};
    });
  }else if(kind==='slalom')marks=buildSlalomMarks(spec,start,finish);
  else throw Error('Unknown course type '+kind);
  if(slowSec!==undefined&&(kind!=='sprint'||!(slowSec>limitSec&&isPositive(slowSec))))throw Error('Invalid sprint '+id);
  if(need!==undefined&&(!['beans','slalom'].includes(kind)||!Number.isSafeInteger(need)||need<1||need>marks.length))
    throw Error('Invalid need '+id);
  let last=start;
  for(const mark of marks){
    const span=distance(last,mark);
    if(span<1||distance(mark,finish)<=finishRadiusM)throw Error('Invalid mark '+id);
    if(kind==='beans'){
      if(span<=2*radius||distance(mark,finish)<=finishRadiusM+radius)throw Error('Overlapping cans '+id);
      mark.dx=(mark.x-last.x)/span;
      mark.dz=(mark.z-last.z)/span;
    }
    last=mark;
  }
  const first=marks[0]??finish;
  start.yaw=heading(start,first);
  return {id,title,place,kind,start,finish,finishRadiusM,marks,limitSec,radius,lane:spec.laneM,radio,need,slowSec};
}

// An open tab may fetch a newer missions.json on its first trip to the menu.
// Keep the original list playable and opt into new rules by kind.
export function courseRows(data){
  if(data?.version!==1||!Array.isArray(data.courses)||!data.courses.length)throw Error('Invalid mission catalogue');
  if(data.additional===undefined)return data.courses;
  if(!Array.isArray(data.additional))throw Error('Invalid additional missions');
  return data.courses.concat(data.additional.filter(row=>ADDITIONAL_KINDS.includes(row?.kind)));
}

export function readCourses(data){
  const ids=new Set();
  return courseRows(data).map(spec=>{
    const {id,title,place,kind}=spec;
    if(!isLabel(id)||!/^[-a-z0-9]+$/.test(id)||ids.has(id)||!isLabel(title)||!isLabel(place))
      throw Error('Invalid or duplicate course '+id);
    ids.add(id);
    validateRadio(spec);
    if(kind==='jump')return buildJumpCourse(spec);
    const start=parseChartPoint(spec.start);
    if(kind==='errand')return errand(spec,start,parseChartPoint);
    if(kind==='recovery'||kind==='gators'||kind==='poles')return buildSearchCourse(spec,start);
    if(kind==='shrimp'||kind==='ice')return buildShrimpCourse(spec,start);
    return buildFinishCourse(spec,start);
  });
}

// --- Start placement, run lifecycle, and radio triggers ---

export const clearOf=(boats,p)=>boats.every(b=>Math.hypot(b.x-p.x,b.z-p.z)>=BERTH_CLEARANCE_M);

// The cover sends every newcomer to the same throw; find room beside it when occupied.
export function openBerth(start,boats,clearance){
  const free=p=>clearOf(boats,p)&&clearance(p.x,p.z)>BERTH_CLEARANCE_M;
  if(free(start))return start;
  for(const out of [16,32])for(let i=0;i<8;i++){
    const p={...start,x:start.x+Math.sin(i*Math.PI/4)*out,z:start.z+Math.cos(i*Math.PI/4)*out};
    if(free(p))return p;
  }
  return start;
}

export function attempt(course,boat,launched=false,swim=0){
  const run={course,started:false,elapsed:0,index:0,score:0,hits:'',result:null};
  if(boat){
    // Doing the thing itself starts the clock at once; from a flag it waits to clear.
    if(launched)run.launched=true;
    else run.flag={x:boat.x,z:boat.z};
    run.landings=boat.landings;
    run.previousYaw=boat.yaw;
  }
  if(course.kind==='errand')run.work=beginErrand(course);
  if(course.kind==='gators'){
    // Fresh actors per restart; nothing mutable lives in the catalogue.
    run.swim=swim;
    run.gators=course.marks.map(p=>({...gatorAt(p,swim+p.phase,0),slot:p.slot}));
  }
  if(course.kind==='recovery'||course.kind==='delivery'||run.gators||course.skiff){
    run.remaining=(run.gators??course.marks).slice();
    run.hits='0'.repeat(course.marks.length);
  }
  return run;
}

// Release an accidental flag crossing or stray pickup once the boat leaves the area.
export function strayed(run,boat,far=STRAY_M){
  // A cooler, can, or unclipped pole goes back; a ramp flight always lands.
  const taken=run.launched&&run.course.kind!=='jump';
  if(!taken&&(!run.flag||run.score)||run.course.limitSec||run.chase||run.haul)return false;
  const {start,finish,marks}=run.course;
  return [start,finish,...marks].every(p=>!p||distance(p,boat)>far);
}

// Consume at the milestone even if the receiver is busy so lines never play late.
export function takeMissionCall(run){
  if(!run?.started||run.result)return;
  const {radio,marks}=run.course;
  if(!radio)return;
  if(radio.pickup&&run.score){
    if(run.pickupCalled)return;
    run.pickupCalled=true;
    return radio.pickup;
  }
  if(run.chase){
    if(run.chaseCalled)return;
    run.chaseCalled=true;
    return radio.chase;
  }
  if(run.called)return;
  if(radio.at==='turn'&&!run.work?.heard)return;
  if(radio.at==='first-can'&&!run.score)return;
  if(radio.at==='halfway'&&run.index*2<marks.length)return;
  run.called=true;
  return radio.call;
}

// Every remaining target is live simultaneously; nearest is only a bearing hint.
export function nearestPickup(remaining,boat){
  let nearest,range=Infinity;
  for(const p of remaining){
    const d=distance(p,boat);
    if(d<range){nearest=p;range=d}
  }
  return nearest;
}

// The nearest boost still ahead. One that slipped by never rings behind the
// boat, and the last stretch belongs to the finish buoy.
export function nextBoost(run,boat,last=400){
  if(!run?.cans)return;
  const {finish}=run.course,left=distance(boat,finish);
  if(left<last)return;
  return nearestPickup(run.cans.filter(p=>distance(p,finish)<left),boat);
}

// --- Swept geometry and per-kind step rules ---

// Keep the judged prefix in course order; one swept step can settle multiple marks.
function judgeMark(run,hit){
  run.hits+=hit?'1':'0';
  if(hit)run.score++;
  run.index++;
}

// Earliest t in [0, 1] where boat's swept segment enters circle (target, radius),
// supporting relative motion from `from` to `target` over the frame.
function sweptCircleEntry(boat,target,radius,from=target){
  const x=boat.prevX-from.x,z=boat.prevZ-from.z;
  const dx=boat.x-boat.prevX-(target.x-from.x),dz=boat.z-boat.prevZ-(target.z-from.z);
  const outside=x*x+z*z-radius*radius;
  if(outside<=0)return 0;
  const approach=-(dx*x+dz*z),step=dx*dx+dz*dz;
  if(approach<=0)return Infinity;
  const disc=approach*approach-step*outside;
  if(disc<0)return Infinity;
  const t=outside/(approach+Math.sqrt(disc));
  return t<=1?t:Infinity;
}

// A missed can closes past the far edge of its window so cues never point backward.
function collectCans(run,boat,finishAt){
  const {marks,radius}=run.course;
  let pickup;
  while(run.index<marks.length){
    const p=marks[run.index];
    const hit=!boat.airborne&&sweptCircleEntry(boat,p,radius)<=Math.min(1,finishAt);
    if(hit){
      boat.boost=boostDuration;
      pickup=p;
    }else if((boat.x-p.x)*p.dx+(boat.z-p.z)*p.dz<radius)break;
    judgeMark(run,hit);
  }
  return pickup;
}

// Both kinds of fishing gear are judged where the outboard lower unit crosses.
function lowerUnitSegment(run,boat){
  const yaw=run.previousYaw??run.course.start.yaw;
  run.previousYaw=boat.yaw;
  return {prevX:boat.prevX-motorOffset*Math.sin(yaw),prevZ:boat.prevZ+motorOffset*Math.cos(yaw),
    x:boat.x-motorOffset*Math.sin(boat.yaw),z:boat.z+motorOffset*Math.cos(boat.yaw)};
}

function weaveSlalom(run,boat){
  const {marks,lane}=run.course;
  const {prevX:ax,prevZ:az,x:bx,z:bz}=lowerUnitSegment(run,boat);
  while(run.index<marks.length){
    const p=marks[run.index];
    const from=(ax-p.x)*p.dx+(az-p.z)*p.dz,to=(bx-p.x)*p.dx+(bz-p.z)*p.dz;
    if(!boat.airborne&&clipsLine(p,boat.engines,ax,az,bx,bz))run.snag=true;
    if(to<0)break;
    let hit=false;
    if(from<0&&!boat.airborne&&!run.snag){
      const t=from/(from-to);
      const x=ax+t*(bx-ax)-p.x,z=az+t*(bz-az)-p.z;
      const across=p.side*(z*p.dx-x*p.dz);
      hit=across>=lane[0]&&across<=lane[1];
    }
    run.snag=false;
    judgeMark(run,hit);
  }
}

// Unordered pickups (buckets, gators, poles, cooler). Keep each item's catalogue slot
// for partial reports; the last contact in a swept frame stops the clock.
function recoverPickups(run,boat,dt){
  // First pickup or clip starts the clock; gators keep swimming meanwhile.
  const waiting=!run.score;
  let first=1,last=0;
  const moving=!!run.gators,skiff=run.course.skiff;
  const sweep=skiff?lowerUnitSegment(run,boat):boat;
  const contact=!boat.airborne&&!boat.riding&&!boat.disabled&&
    (!(moving||skiff)||Math.abs(boat.speed)>CHASE_MIN_SPEED&&
      Math.hypot(boat.x-boat.prevX,boat.z-boat.prevZ)<CHASE_MAX_STEP_M);
  for(let i=run.remaining.length-1;i>=0;i--){
    const p=run.remaining[i];
    const mark=run.course.marks[p.slot];
    const next=moving?gatorAt(mark,run.swim+dt+mark.phase,0):p;
    const at=contact?sweptCircleEntry(sweep,next,mark.radius,p):Infinity;
    if(moving)Object.assign(p,next);
    if(at>1)continue;
    first=Math.min(first,at);
    last=Math.max(last,at);
    if(moving){
      p.divedAt=run.elapsed+dt*at;
      run.splash=p;
    }
    run.remaining.splice(i,1);
    run.hits=run.hits.slice(0,p.slot)+'1'+run.hits.slice(p.slot+1);
    run.score++;
    if(skiff){
      // Any one pole triggers the chase; retire the rest from chart and sounder.
      run.splash={...p,yaw:boat.yaw,divedAt:run.elapsed+dt*at};
      run.remaining.length=0;
      break;
    }
  }
  if(moving)run.swim+=dt;
  if(!run.remaining.length){
    if(run.course.kind==='delivery'){
      // Item aboard: hand subsequent frames to the finish-circle check.
      run.remaining=undefined;
    }else if(moving||skiff){
      run.chase=new Chase(boat.clearance);
      if(!run.chase.launch(boat,skiff))run.result='interrupted';
    }else run.result='finished';
  }
  if(!waiting)run.elapsed+=dt*(run.result?last:1);
  // Searches start and end sub-frame wherever the hull first/last touched a bucket.
  else if(run.course.kind==='recovery'&&run.score)run.elapsed+=dt*((run.result?last:1)-first);
}

function advanceJump(run,boat,dt){
  const {finish,marks}=run.course;
  const can=collectCans(run,boat,1);
  run.elapsed+=dt;
  // Landings are per outing; ignore any flight completed before this attempt.
  const landed=boat.landings>run.landings;
  run.landings=boat.landings;
  // Flights under 5 m aren't recorded by the boat; track lip exit to catch short hops.
  const offLip=run.offLip;
  run.offLip=boat.airborne&&boat.launchRamp===finish.name;
  if(boat.airborne||boat.riding)return can;
  if(offLip&&!landed){
    run.result=boat.impact||boat.disabled?'missed':'short';
  }else if(landed&&boat.lastRamp===finish.name&&boat.lastKind==='ramp'&&!boat.impact&&!boat.disabled){
    run.distanceDm=Math.round(boat.lastJump*10);
    run.result='finished';
  }else{
    const {dx,dz}=marks[0];
    const past=(boat.x-finish.x)*dx+(boat.z-finish.z)*dz;
    if(past>12||landed&&boat.lastKind==='ramp'&&past>=-rampLength)run.result='missed';
  }
  return can;
}

function advanceShrimp(run,dt,cast){
  // Only the contest pole supplies a score; old hauls or waiting never start the clock.
  if(run.result||dt<=0||!cast?.started)return;
  run.started=true;
  run.elapsed+=dt;
  if(cast.caught!==undefined){
    if(run.course.kind==='ice'&&cast.caught){
      run.haul=cast.caught;
      run.iceLeft=run.course.iceSec;
      run.cans=run.course.cans.slice();
      run.score=iceOffer(run);
    }else{
      run.score=cast.caught;
      run.result=run.score?'finished':'empty';
    }
  }
}

// B&B scores this load separately. The offer falls from $3 a shrimp to
// a fifth of that just before the last ice melts.
function iceOffer(run){
  return Math.round(run.haul*3*(.2+.8*run.iceLeft/run.course.iceSec));
}

function deliverIce(run,boat,dt){
  if(run.result||dt<=0)return;
  const {finish,finishRadiusM}=run.course;
  const hit=sweptCircleEntry(boat,finish,finishRadiusM);
  const used=Math.min(run.iceLeft,dt*Math.min(1,hit));
  // The cans never count toward the score. They only buy time.
  const can=boat.airborne?undefined:
    run.cans.find(p=>sweptCircleEntry(boat,p,run.course.radius)<=Math.min(1,hit));
  if(can){
    run.cans.splice(run.cans.indexOf(can),1);
    boat.boost=boostDuration;
  }
  run.elapsed+=used;
  run.iceLeft-=used;
  run.score=iceOffer(run);
  if(run.iceLeft<=FINISH_EPS)run.result='timeout';
  else if(hit<=1)run.result='finished';
  return can;
}

// Several boats take no more than 90 hp, and that can't round Fenwick Cut in
// the usual time however well it's driven.
export const timeLimit=({limitSec,slowSec},boat)=>boat.hp<=90?slowSec??limitSec:limitSec;

function advanceFinishCourse(run,boat,dt){
  const {finish,finishRadiusM,kind,need=0}=run.course,limitSec=timeLimit(run.course,boat)??Infinity;
  const hit=sweptCircleEntry(boat,finish,finishRadiusM);
  // First can (taken or missed) starts the bean clock so flag and free runs match.
  const waiting=kind==='beans'&&!run.index;
  const elapsed=run.elapsed+(waiting?0:dt*Math.min(1,hit));
  let pickup;
  if(kind==='beans')pickup=collectCans(run,boat,hit);
  else if(kind==='slalom')weaveSlalom(run,boat);
  run.elapsed=Math.min(limitSec,elapsed);
  if(hit<=1&&elapsed<=limitSec+FINISH_EPS){
    if(kind!=='sprint'){
      run.hits=run.hits.padEnd(run.course.marks.length,'0');
      run.index=run.course.marks.length;
    }
    // Reaching the flag with too few is a miss.
    run.result=run.score<need?'short':'finished';
  }else if(elapsed>=limitSec)run.result='timeout';
  return pickup;
}

export function advanceMission(run,boat,dt,power,cast=null){
  if(run.haul)return deliverIce(run,boat,dt);
  if(run.course.schoolSize)return advanceShrimp(run,dt,cast);
  if(run.result||dt<=0||!run.started&&!run.launched&&(run.flag?distance(run.flag,boat)<FLAG_LEAVE_M:!power))return;
  run.started=true;
  if(run.chase){
    run.elapsed+=dt;
    const outcome=run.chase.advance(boat,dt);
    if(outcome)run.result=outcome==='escaped'?'finished':outcome;
    return;
  }
  if(run.remaining)return recoverPickups(run,boat,dt);
  if(run.work)return advanceErrand(run,boat,dt,sweptCircleEntry,judgeMark);
  if(run.course.kind==='jump')return advanceJump(run,boat,dt);
  return advanceFinishCourse(run,boat,dt);
}

// --- Rewards, formatting, and best-record storage ---

// Awarded after releasing course-only cans and the contest pole; keeps catch and pantry.
export function rewardMission(boat){
  repair(boat);
  boat.impact=boat.jet=boat.kick=0;
}

export function timeText(seconds){
  const tenths=Math.round(seconds*10);
  return Math.floor(tenths/600)+':'+String(Math.floor(tenths/10)%60).padStart(2,'0')+'.'+tenths%10;
}

// Keep a session best even in private browsing or when storage fills up.
export function records(storage){
  const cache=new Map();
  const key=id=>'shrimpin96.mission.v1.'+id;
  function best(course){
    const {id}=course;
    if(cache.has(id))return cache.get(id);
    try{
      const saved=JSON.parse(storage().getItem(key(id)));
      if(isPositive(saved?.fastest)&&(course.kind==='sprint'?saved.fastest<=(course.slowSec??course.limitSec):
        validScore(course,saved.score)&&isPositive(saved.atScore)&&saved.atScore>=saved.fastest))
        cache.set(id,saved);
    }catch{/* A blocked or corrupt record never blocks the next attempt. */}
    return cache.get(id);
  }
  function save(run){
    const {course,elapsed}=run;
    const score=course.kind==='jump'?run.distanceDm:run.score;
    const old=best(course);
    if(run.result!=='finished'||!isPositive(elapsed)||elapsed>(course.slowSec??course.limitSec??Infinity))return old;
    const next={fastest:Math.min(elapsed,old?.fastest??Infinity)};
    if(course.kind!=='sprint'){
      if(!validScore(course,score))return old;
      // Preserve the time that earned the high score; fastest crossing may come from another run.
      const better=!old||score>old.score||score===old.score&&elapsed<old.atScore;
      next.score=better?score:old.score;
      next.atScore=better?elapsed:old.atScore;
      if(!better&&next.fastest===old.fastest)return old;
    }else if(old&&elapsed>=old.fastest)return old;
    cache.set(course.id,next);
    try{storage().setItem(key(course.id),JSON.stringify(next))}catch{/* Use the session copy. */}
    return next;
  }
  return {best,save};
}

function validScore(course,score){
  if(course.kind==='errand')return course.id==='butter'?Number.isInteger(score)&&score>0&&score<=4:score===course.marks.length;
  if(course.kind==='poles')return score===1;
  if(course.kind==='ice')return Number.isInteger(score)&&score>0&&score<=3*9999;
  if(course.kind==='shrimp')return Number.isInteger(score)&&score>0&&score<=9999;
  if(course.kind==='jump')return Number.isInteger(score)&&score>=50&&score<=10000;
  if(course.kind==='recovery'||course.kind==='gators'||course.kind==='delivery')return score===course.marks.length;
  // A best from before the course asked for this many no longer counts.
  return Number.isInteger(score)&&score>=(course.need??0)&&score<=course.marks.length;
}
