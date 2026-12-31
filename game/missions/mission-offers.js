import {motorOffset} from '../fishing/pots.js';
import {gatorAt} from '../wildlife/wildlife-motion.js';

// Open-water mission invitations sharing the same course starts and personal
// records as the mission picker. Driving through a flag, clipping a loose
// mark, or launching off a mission ramp starts that course directly.

export const earshot=120;
export const gate=9;
export const mooring=14;

const FIRST_RADIO_SEC=60;
const POST_START_RADIO_SEC=60;
const POST_HAIL_RADIO_SEC=90;
const RADIO_INTERVAL_SEC=180;

const HAIL_DURATION_SEC=10;
const HAIL_DROP_RANGE=240;
const NEARBY_HYSTERESIS=1.4;
const WAYPOINT_TTL_SEC=90;
const WAYPOINT_PROGRESS_M=80;

const TELEPORT_STEP_M=30;
const REARM_RANGE_M=25;
const MOORED_MAX_SPEED=3;
const LOOSE_RESPAWN_RANGE_M=260;
const GRAB_MAX_STEP_M=10;
const GRAB_MIN_SPEED=.6;

// Marks that sit on the water before their mission starts. Bean Run cans are
// collected in sequence, so only the first can waits loose.
const LOOSE_WAIT_COUNTS={
  delivery:Infinity,
  poles:Infinity,
  recovery:Infinity,
  gators:Infinity,
  beans:1,
};

const range=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

// Closest distance from point `p` to segment `from -> to` so a boat at full
// throttle cannot step over a flag gate between simulation ticks.
function segmentDistance(p,from,to){
  const dx=to.x-from.x,dz=to.z-from.z,step=dx*dx+dz*dz;
  const t=step?Math.min(1,Math.max(0,((p.x-from.x)*dx+(p.z-from.z)*dz)/step)):0;
  return Math.hypot(from.x+dx*t-p.x,from.z+dz*t-p.z);
}

export function missionOffers(courses,book,boat){
  const makeLocation=(course,won)=>({...course.start,name:course.title,course,won,arrivalRadius:gate});
  let locations=courses.map(course=>makeLocation(course,!!book.best(course)));

  let clock=0;
  let nextRadio=FIRST_RADIO_SEC;
  let nearby=null;
  let hail=null;
  let hailUntil=0;
  let hailAsked=false;
  let waypoint=null;
  let waypointExpires=0;
  let waypointDistance=0;

  // `inside`: flag the boat is currently occupying (re-arms past 25 m).
  // `arrived`: course chosen via chart jump; `prevPos`: last tick's position.
  let inside=null;
  let arrived=null;
  let prevPos=null;
  // Course the player just ended. It can't start by itself until the boat leaves.
  let ended=null;
  const heard=new Map();

  let lastRamp='';
  let beside=null;

  // Loose water marks & swimming gators indexed by course for zero-alloc queries.
  const loose=[];
  const looseByCourse=new Map();
  for(const course of courses){
    const marks=course.marks.slice(0,LOOSE_WAIT_COUNTS[course.kind]??0)
      .map(mark=>({...mark,course,loose:true}));
    if(marks.length){
      loose.push(...marks);
      looseByCourse.set(course,marks);
    }
  }
  const gators=loose.filter(p=>p.course.kind==='gators').map(p=>({p,home:{...p}}));
  let swum=0;

  function swim(dt){
    swum+=dt;
    for(const {p,home} of gators)Object.assign(p,gatorAt(home,swum+home.phase,0));
  }
  swim(0);

  const prop={x:0,z:0};
  function touching(mark){
    if(mark.course.kind!=='poles')return range(boat,mark)<mark.radius;
    prop.x=boat.x-motorOffset*Math.sin(boat.yaw);
    prop.z=boat.z+motorOffset*Math.cos(boat.yaw);
    return range(prop,mark)<mark.radius;
  }

  // A course is near when either its start flag or one of its loose marks is.
  function distanceToCourse(point){
    let best=range(boat,point);
    const marks=looseByCourse.get(point.course);
    if(marks){
      for(const mark of marks){
        const d=range(boat,mark);
        if(d<best)best=d;
      }
    }
    return best;
  }

  const nearest=(points,from)=>points.reduce((a,b)=>a&&range(from,a)<=range(from,b)?a:b,undefined);
  const findLocation=course=>locations.find(p=>p.course===course);

  // Closest course not yet won, or closest other course once all are won.
  function follow(course){
    const others=locations.filter(p=>p.course!==course);
    const unplayed=others.filter(p=>!p.won);
    return nearest(unplayed.length?unplayed:others,boat)?.course;
  }

  function clear(){waypoint=null}

  function started(course){
    // Ending a run at its own start flag must not immediately trigger it again.
    nearby=inside=findLocation(course);
    hail=arrived=null;
    if(ended===course)ended=null;
    clear();
    nextRadio=Math.max(nextRadio,clock+POST_START_RADIO_SEC);
  }

  // Hide loose pickups after a run ends so they don't pop back up beside the
  // boat; they reappear once the skipper moves out of sight.
  function finished(course){
    for(const mark of loose){
      if(mark.course===course&&course.kind!=='poles')mark.away=true;
    }
  }

  // The boat coasts on after End mission. Its flag, marks and ramp stay quiet
  // until it is too far off to be invited, or they'd undo that at once.
  function quit(course){ended=course}
  function leave(){
    if(!ended)return;
    const from=[findLocation(ended)];
    if(ended.kind==='jump')from.push({...ended.finish,course:ended});
    if(from.every(p=>distanceToCourse(p)>earshot*NEARBY_HYSTERESIS))ended=null;
  }

  function completed(course){
    // Replace the list reference so the chart redraws this flag as won.
    const old=findLocation(course);
    const updated=makeLocation(course,true);
    locations=locations.map(p=>p===old?updated:p);
    if(nearby===old)nearby=updated;
    if(inside===old)inside=updated;
    if(waypoint?.course===course)clear();
  }

  // -------------------------------------------------------------------------
  // Trigger checks: flag gate crossings, ramp launches & loose mark pickups
  // -------------------------------------------------------------------------

  // Return the course to start when crossing a flag. Being placed onto a flag
  // (teleport step >= 30 m) or crossing while busy does not start a mission.
  function reach(blocked){
    if(arrived){
      if(blocked)return;
      const course=arrived;
      arrived=null;
      return {course,line:true};
    }
    const from=prevPos&&range(prevPos,boat)<TELEPORT_STEP_M?prevPos:null;
    prevPos={x:boat.x,z:boat.z};
    if(inside&&range(boat,inside)>REARM_RANGE_M)inside=null;
    if(inside)return;

    for(const point of locations){
      const moored=!!point.course.schoolSize;
      if(segmentDistance(point,from??boat,boat)>(moored?mooring:gate))continue;
      if(!from||blocked){inside=point;return}
      if(moored&&Math.abs(boat.speed)>MOORED_MAX_SPEED)return;
      inside=point;
      return point.course===ended?undefined:{course:point.course};
    }
  }

  // Launching off a mission's own ramp starts it in mid-air. Call every tick so
  // a jump already under way when the helm frees up never counts.
  function launched(){
    const previous=lastRamp;
    lastRamp=boat.airborne?boat.launchRamp:'';
    if(lastRamp&&lastRamp!==previous){
      return courses.find(c=>c.kind==='jump'&&c!==ended&&c.finish.name===lastRamp);
    }
  }

  // Start a course when the hull (or outboard for poles) contacts a loose mark.
  // Requires clearing 25 m to re-arm so finishing beside a mark cannot loop.
  function grabbed(blocked){
    leave();
    for(const mark of loose){
      if(mark.away&&range(boat,mark)>LOOSE_RESPAWN_RANGE_M)mark.away=false;
    }
    if(beside&&range(boat,beside)>REARM_RANGE_M)beside=null;
    if(beside||boat.airborne)return;

    beside=loose.find(mark=>!mark.away&&touching(mark));
    if(beside&&!blocked&&beside.course!==ended&&
      Math.hypot(boat.x-boat.prevX,boat.z-boat.prevZ)<GRAB_MAX_STEP_M&&
      Math.abs(boat.speed)>GRAB_MIN_SPEED){
      return beside.course;
    }
  }

  // -------------------------------------------------------------------------
  // Proximity hailing & ambient VHF rotation
  // -------------------------------------------------------------------------

  function tick(dt,{blocked=false,quiet=false}={}){
    clock+=dt;
    if(hail&&(clock>=hailUntil||distanceToCourse(hail)>HAIL_DROP_RANGE))hail=null;
    if(nearby&&distanceToCourse(nearby)>earshot*NEARBY_HYSTERESIS)nearby=null;

    if(waypoint){
      const dist=range(boat,waypoint);
      if(dist<waypointDistance-WAYPOINT_PROGRESS_M){
        waypointDistance=dist;
        waypointExpires=clock+WAYPOINT_TTL_SEC;
      }
      if(clock>=waypointExpires||dist<gate)clear();
    }

    const begin=reach(blocked);
    if(begin||blocked||nearby||quiet)return begin;

    // Mention each unplayed flag once per visit.
    let closestPoint=null;
    let closestDist=Infinity;
    for(const point of locations){
      const dist=distanceToCourse(point);
      if(dist<closestDist){closestDist=dist;closestPoint=point}
    }
    if(!closestPoint||closestDist>earshot)return;
    nearby=closestPoint;
    if(nearby.won)return;

    hail=nearby;
    hailAsked=false;
    hailUntil=clock+HAIL_DURATION_SEC;
    heard.set(hail,clock);
    nextRadio=Math.max(nextRadio,clock+POST_HAIL_RADIO_SEC);
  }

  // Called only on a clear, tuned VHF channel. Nearby flag visits take priority;
  // ambient rotation picks the least-recently heard unplayed course (nearest on tie).
  function takeRadio(ambient){
    if(hail){
      if(hailAsked)return;
      hailAsked=true;
      return 'offer-ready';
    }
    if(!ambient||waypoint||clock<nextRadio)return;

    let pick=null;
    let oldest=Infinity;
    let pickDist=Infinity;
    for(const point of locations){
      if(point.won||point===nearby||!point.course.radio?.offer)continue;
      const last=heard.get(point)??0;
      const dist=range(boat,point);
      if(last<oldest||(last===oldest&&dist<pickDist)){
        pick=point;
        oldest=last;
        pickDist=dist;
      }
    }

    nextRadio=clock+RADIO_INTERVAL_SEC;
    if(!pick)return;
    heard.set(pick,clock);
    waypoint=pick;
    waypointExpires=clock+WAYPOINT_TTL_SEC;
    waypointDistance=pickDist;
    return pick.course.radio.offer;
  }

  return {
    // Additional errands have flags but no loose pickups or swimmers.
    addErrands(extra){locations=locations.concat(extra.map(course=>makeLocation(course,!!book.best(course))))},
    follow,tick,launched,grabbed,swim,loose,takeRadio,started,finished,quit,completed,clear,
    arrive(course){arrived=course},
    gators:gators.map(g=>g.p),
    get swum(){return swum},
    get closest(){return nearest(locations,boat)},
    get hail(){return hail},
    get locations(){return locations},
    get waypoint(){return waypoint},
  };
}
