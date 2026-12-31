import {KNOTS} from '../drive.js';

// The first point is a pickup, a moving skiff's turning centre, or an
// anchorage. A gate has its own approach axis, fixed to the chart.
const sizes={ticket:2,wedding:1,butter:4,stern:2,paper:1,pinball:5,bridge:2,tow:3,radio:1,photo:1};
const range=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
const bearing=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z);
const radial=(p,yaw,m)=>({x:p.x+m*Math.sin(yaw),z:p.z-m*Math.cos(yaw)});
const tau=2*Math.PI;
export const outer=89,inner=20,gateWidth=14,matchRadius=12;
// The halo is also the scoring boundary. A near pass outside the fender
// leaves the bird where it is. Boxes and the backing float allow more room.
export const bumperReach=6.5,boxReach=9,turnReach=9;
export const speedLimit=16;
export const pinballTime=run=>13+7*run.index-run.elapsed;

export function errand(spec,start,point){
  const {id,title,kind,place,radio,points,heading}=spec;
  const offset=id==='paper'||id==='radio';
  const bad=()=>{throw Error('Invalid errand '+id)};
  if(!Object.hasOwn(sizes,id)||!Array.isArray(points)||points.length!==sizes[id]||
    radio?.at!=='turn'||radio.call!==id+'-turn'||radio.offer!=='offer-'+id||
    spec.limitSec!==undefined||spec.finish!==undefined||spec.finishRadiusM!==undefined||
    (id==='ticket')!==(spec.other!==undefined)||
    (offset?!(Number.isFinite(heading)&&heading>=0&&heading<360):heading!==undefined))bad();
  const marks=points.map(p=>point(p));
  const first=marks[0];
  start.yaw=offset?heading*Math.PI/180:bearing(start,first);
  const other=id==='ticket'?point(spec.other):undefined;
  if(range(start,first)<100||other&&(range(other,marks[1])<45||range(first,other)<60))bad();
  for(const [i,p] of marks.entries()){
    const from=marks[i-1]??start;
    if(range(p,from)<35)bad();
    p.yaw=bearing(from,p);
  }
  // Both the slip and the pull-up float face the same way.
  if(id==='stern')marks[1].yaw=start.yaw;
  return {id,title,kind,place,start,radio,marks,other};
}

// Deliver the paper in a moving pocket just off the port side. A closed
// circuit keeps the skiff in safe water if a pass is missed.
export function paperAt(course,t){
  const centre=course.marks[0],yaw=course.start.yaw+t*7.6/110;
  const port=yaw-Math.PI/2;
  return {boat:{...radial(centre,port,110),yaw},target:radial(centre,port,124)};
}

export function beginErrand(course){
  const first=course.marks[0];
  switch(course.id){
    case 'wedding':return {turn:0};
    case 'paper':return {...paperAt(course,0),hold:0};
    case 'photo':return {boat:radial(first,course.start.yaw,29),hold:0};
    case 'tow':return {boat:{...radial(first,first.yaw+Math.PI/2,10),yaw:first.yaw}};
    case 'radio':return {signal:Math.max(0,1-range(course.start,first)/350),nearest:range(course.start,first)};
    default:return {};
  }
}

// The red flags rise for five seconds. The timing belongs to the run,
// so pausing the trip also freezes the gate. The second has its own watch.
export function drawSignal(seconds,index){
  const phase=(seconds+index*3)%10;
  const open=phase>=5;
  return {open,left:Math.ceil((open?10:5)-phase),lift:open?1:Math.max(0,seconds<.5?0:1-phase*2,phase*2-9)};
}

// Return the instant the hull crosses the space BETWEEN the two floats.
// Missing wide leaves the gate live, so a skipper can circle back.
function crossing(a,b,p){
  const dx=Math.sin(p.yaw),dz=-Math.cos(p.yaw);
  const from=(a.x-p.x)*dx+(a.z-p.z)*dz,to=(b.x-p.x)*dx+(b.z-p.z)*dz;
  if(from===to||from*to>0)return Infinity;
  const fraction=from/(from-to);
  const x=a.x+(b.x-a.x)*fraction-p.x,z=a.z+(b.z-a.z)*fraction-p.z;
  return Math.abs(x*dz-z*dx)<=gateWidth?fraction:Infinity;
}

// A towline only pulls. The skiff keeps its bearing until the slack comes
// out, then follows the stern around bends. 'boat' here is the towed bow.
function pull(bow,boat){
  const hitch=radial(boat,boat.yaw,-2.8);
  const d=range(bow,hitch);
  if(d<=12)return;
  const yaw=bearing(bow,hitch);
  Object.assign(bow,radial(hitch,yaw,-12),{yaw});
}

function circle(work,boat,prev,p){
  const a=range(p,prev),b=range(p,boat);
  // A straight cut through the party cannot buy a half turn. Crossing
  // either rope breaks the circuit. Turning back unwinds the same arc.
  if(a<inner||b<inner||a>outer||b>outer||range(boat,prev)>10){
    work.turn=0;
    return false;
  }
  const delta=bearing(p,boat)-bearing(p,prev);
  work.turn+=Math.atan2(Math.sin(delta),Math.cos(delta));
  if(Math.abs(work.turn)>=Math.PI)work.heard=true;
  return Math.abs(work.turn)>=tau-1e-7;
}

export function inFrame(work,boat,mark){
  return range(boat,mark)<=14&&Math.cos(bearing(boat,work.boat)-boat.yaw)>.93;
}

function hold(work,ready,dt,seconds){
  work.hold=ready?work.hold+dt:0;
  return work.hold>=seconds-1e-8;
}

export function advanceErrand(run,boat,dt,entry,judge){
  const {course,work,index,elapsed}=run;
  const {id,marks}=course,p=marks[index];
  const prev={x:boat.prevX,z:boat.prevZ};
  const speed=Math.abs(boat.speed)*KNOTS;
  const contact=!boat.airborne&&!boat.riding&&!boat.disabled&&range(boat,prev)<10;
  const d=range(boat,p);
  run.elapsed+=dt;
  // Judge at the instant of contact, so a frame that crosses closing
  // time still counts if the bow got there first.
  function pass(at=1,good=true){
    judge(run,good);
    work.heard=true;
    if(run.index===marks.length){
      run.result='finished';
      run.elapsed=elapsed+dt*at;
    }
  }
  function missed(at){
    run.result='missed';
    run.elapsed=elapsed+dt*at;
  }
  switch(id){
    case 'ticket':{
      if(!contact)break;
      const at=entry(boat,p,boxReach);
      if(index===1){
        const wrong=entry(boat,course.other,boxReach);
        if(wrong<at)return missed(wrong);
      }
      if(at<=1)pass(at);
      break;
    }
    case 'wedding':
      if(!contact)work.turn=0;
      else if(circle(work,boat,prev,p))pass();
      break;
    case 'butter':{
      if(!contact)break;
      const at=entry(boat,p,14);
      if(at<=1)pass(at,index===0||speed<=speedLimit);
      break;
    }
    case 'stern':{
      if(!contact)break;
      if(!index){
        const at=entry(boat,p,turnReach);
        if(at<=1)pass(at);
      }else if(boat.speed<-.55&&Math.cos(boat.yaw-p.yaw)>.72){
        const backing=(prev.x-boat.x)*Math.sin(p.yaw)-(prev.z-boat.z)*Math.cos(p.yaw)>0;
        const at=crossing(prev,boat,p);
        if(backing&&at<=1)pass(at);
      }
      break;
    }
    case 'paper':{
      Object.assign(work,paperAt(course,run.elapsed));
      const gap=range(boat,work.target);
      if(gap<=63)work.heard=true;
      if(hold(work,contact&&gap<=matchRadius&&boat.speed>2&&
        Math.cos(boat.yaw-work.boat.yaw)>.56,dt,3))pass();
      break;
    }
    case 'pinball':{
      const at=contact?entry(boat,p,bumperReach):Infinity;
      const left=pinballTime(run);
      if(at<=1&&left+dt*(1-at)>=-1e-8){
        pass(at);
        work.heard=run.index>=3;
      }else if(left<=0)missed(1+left/dt);
      break;
    }
    case 'bridge':{
      if(!contact)break;
      const at=crossing(prev,boat,p);
      if(at<=1){
        if(drawSignal(elapsed+dt*at,index).open)pass(at);
        else missed(at);
      }
      break;
    }
    case 'tow':{
      if(!index){
        const at=contact?entry(boat,p,13):Infinity;
        if(at<=1)pass(at);
      }else{
        const before={...work.boat};
        pull(work.boat,boat);
        const at=crossing(before,work.boat,p);
        if(contact&&at<=1)pass(at);
      }
      break;
    }
    case 'radio':
      work.nearest=Math.min(work.nearest,d);
      work.signal=Math.max(0,1-d/350);
      if(d<106)work.heard=true;
      if(contact&&d<=19&&speed<5)pass();
      break;
    case 'photo':
      if(d<88)work.heard=true;
      if(hold(work,contact&&speed<3&&inFrame(work,boat,p),dt,2))pass();
      break;
  }
}
