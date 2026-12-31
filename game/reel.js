import {Vector3} from 'three';
import {crossing,roost,wrecks} from './sites.js';
import {atPoint,pointAngle} from './shore/point.js';
import {motion,surfaceAt} from './swell.js';
import {gatorAt,raptorAt} from './wildlife/wildlife-motion.js';
import {jumpRun,leap,pickUp,squall,strikeAt} from './reel-storm.js';
import {creekShot,crossingTime,creekSplash} from './reel-creek.js';
import {ride} from './reel-surf.js';
import {beat,faceIn,faceOut,lip,openingBeats,marina,runUp,marinaLeap,followSkiff,airtimeRuns,track,hookUp,filmBoat,smokerBeats} from './reel-airtime.js';
import {bucketX} from './fishing/ice.js';
import {restPlates} from './fishing/fish-model.js';
import {grounds,places} from './pilot.js';
import {ShrimpTrip,FLIGHT,HAUL,SINK,netCue} from './fishing/shrimp.js';
import {clamp,locationOf} from './basin.js';
import {skyAt} from './almanac.js';
import {lightDirection} from './sky.js';

// Four colors of water, from the first sun track to a low November moon.
// Yaw is staged independently of the helm so the lens can face the light.
const takes=[
  {creek:0,hour:7.05,yaw:-2.33,side:1,haul:48},
  {creek:2,hour:10.6,yaw:-2.69,side:-1},
  {creek:3,hour:17.12,yaw:1.08,side:1,haul:64},
  {creek:0,hour:17.96,yaw:1.24,side:-1,haul:72}
];
// Coordinates mark the midpoint unless a pair of shots shares an anchor.
// Follow the wharf, the middle span and the wreck's exposed keel.
const [pointX,pointZ]=atPoint(-8,56);
const hull=wrecks[7];
const jumpBeats=8,bridgeBeats=6,bowBeats=8,patrolBeats=6;
const sunrise={...grounds[0],yaw:-1.30,speed:17.6,sea:.22};
const bridge={x:crossing.x-27,z:crossing.z+12.3,yaw:1.144,speed:28.6,sea:.23};
// Match the skiff's position and speed across the reverse angle.
const advance=bridge.speed*beat*(bridgeBeats+bowBeats)/2;
const runs={
  marina,...airtimeRuns,
  wake:{...sunrise,anchor:1},
  patrol:{...sunrise,anchor:0},
  trailer:{...places[0],hour:8.1,speed:0,sea:0},
  point:{x:pointX,z:pointZ,yaw:Math.PI/2-pointAngle,hour:8.27,speed:12,sea:.12},
  gator:{...grounds[4],hour:8.6,speed:0,sea:0,wild:13},
  shore:{x:-9411.46,z:-5825.77,yaw:-.654,hour:9.3,speed:12.6,sea:.06},
  bridge,
  bow:{...bridge,x:bridge.x+Math.sin(bridge.yaw)*advance,z:bridge.z-Math.cos(bridge.yaw)*advance},
  bank:{x:roost.x,z:roost.z+39,yaw:Math.PI/2,hour:12.35,speed:19.4,sea:.18},
  eagle:{...grounds[2],hour:13.3,speed:0,sea:0,wild:22.4},
  chop:{x:places[2].x+332,z:places[2].z+754,yaw:2.44,hour:14.6,speed:27.6,sea:.93,storm:true},
  biscuit:{...places[2],yaw:1.49,hour:14.9,speed:23,sea:.89,storm:true},
  jump:jumpRun(jumpBeats*beat),
  wreck:{x:hull.x-hull.dz*18,z:hull.z+hull.dx*18,yaw:Math.PI-hull.bearing,hour:15.8,speed:17.6,sea:.22},
  beach:{...places[2],yaw:1.49,hour:16.55,speed:21.5,sea:.35},
  low:{...places[2],yaw:1.49,hour:16.84,speed:23.6,sea:.25},
  moon:{...grounds[0],yaw:1.24,speed:16.9,sea:.16}
};
function ease(x){
  const t=clamp(x);
  return t*t*(3-2*t);
}
// One trip through the full recording. The hook opens with the fast
// trailer cut. From Big Bay on, let the older tracking shots breathe.
const edits=[
  [0,'marina',openingBeats],[0,'trailer',8],[0,'crosswake',6],[0,'gator',4],
  [0,'wake',4],[0,'patrol',patrolBeats],[0,'flock',4],[1,'bridge',bridgeBeats],[1,'bow',bowBeats],
  [0,'cast',6],[0,'pour',6],[0,'docks',4],[0,'rain',4],[0,'tarpon',6],[0,'smoker',smokerBeats],[0,'grin',4],

  [0,'point',4],[0,'shore',6],[0,'blue',4],[0,'sunrun',6],[0,'rollers',12],
  [0,'trail',4],[0,'breach',6],[0,'jump',jumpBeats],[0,'inlet',4],
  [1,'bank',4],[1,'eagle',4],[1,'flyby',12],[1,'cast',6],[1,'plumes',8],
  [1,'span',10],[1,'wreck',6],[1,'lighthouse',12],[1,'surf',8],[1,'highline',10],

  [1,'front',10],[1,'chop',4],[1,'biscuit',4],[1,'trawlers',10],[1,'rod',6],
  [1,'charge',8],[1,'sound',12],[1,'spray',8],
  [2,'flats',12],[2,'wings',6],[2,'beach',4],[2,'low',4],[2,'chase',8],[2,'lights',6],
  [2,'wharf',10],[2,'blob',12],[2,'sunset',8],[2,'skipper',4],[2,'cast',6],[2,'pour',6],[2,'pier',8],

  [3,'lantern',10],[3,'moor',8],[3,'glint',8],[3,'nightRun',10],
  [3,'cast',6],[3,'pour',6],[3,'home',8],[3,'moon',13]
];
const pickup=.12;
// Ten beats of shrimp up close, before the camera rises to meet the boat.
const rises=10*beat;
export const songLength=258.75,stillCast=74*beat-pickup+1.62;
// Each edit spends eight extra beats on two traveling shots. Choose
// once on entry, then rotate on each pass. Seeking, resuming and warming
// must agree on where the cuts fall, including the next patch of shore.
const holds=[
  {point:2,beach:2},
  {bank:2,chop:2},
  {bank:2,beach:2},
  {point:2,chop:2}
];
export const editCount=holds.length;
// The one scripts/record-film.mjs records, for phones that are slow to load. The
// film that takes over from the recording has to have the same cuts.
export const recordedEdit=1;
const sequences=holds.map(hold=>edits.map(([take,name,base])=>{
  const beats=base*(hold[name]??1);
  const run=runs[name],kind=run?'run':name;
  // The last shot runs through the short tail after beat 489.
  const duration=beat*beats+(name==='moon'?songLength+pickup-489*beat:0);
  const center=run??grounds[takes[take].creek],hour=run?.hour??takes[take].hour;
  const ms=Date.parse(take===3?'2026-11-24T05:00:00Z':'2026-11-04T05:00:00Z')+hour*3600000;
  const {lat,lon}=locationOf(center.x,center.z);
  const start={x:center.x,z:center.z,center,light:lightDirection(skyAt(ms,lat,lon))};
  if(run){
    // Shells follow the bow from the first frame. One set of larger
    // shoreline tiles centered at mid-run covers the whole tracking shot.
    const d=run.speed*duration*(run.anchor??.5);
    start.x-=Math.sin(run.yaw)*d;start.z+=Math.cos(run.yaw)*d;
  }
  return {take,name,kind,beats,duration,start,ms};
}));
export function cutAt(seconds,edit=0){
  const cycle=Math.floor(Math.max(0,seconds)/songLength);
  const shots=sequences[(edit+cycle)%editCount];
  let age=seconds-cycle*songLength+pickup;
  for(let i=0;i<shots.length;i++){
    const {take,name,kind,duration,ms}=shots[i];
    if(age<duration||i===shots.length-1){
      const ahead=shots[(i+1)%shots.length].start;
      return {take,name,kind,ms,age,u:age/duration,duration,ahead,light:shots[i].start.light};
    }
    age-=duration;
  }
}

// A single real draw primes the materials and lazy models shared by all
// passes. Seconds into each shot that first shows something new. Leave out the
// shots that only repeat what an earlier one had.
const firstSights={
  // The first frame, the shrimp, the houses at the end of the pan, Earl's gold chain up close,
  // the whole marina and the leap past it.
  marina:[pickup,1.4,faceIn-.03,(faceIn+faceOut)/2,faceOut+.05,lip+.3],
  trailer:[.1],crosswake:[.1],gator:[.1],wake:[.1,.74],flock:[.1],
  // The abutments, then the wharf behind them.
  bridge:[.1,3.08],
  // The net's lead line only shows before the throw. The shrimp have to be in
  // flight to include the droplets.
  cast:[.1,1.56],pour:[1.11],
  rain:[.1],tarpon:[.1],grin:[.1],point:[.1,1.5],blue:[.1],trail:[.1],breach:[2.2],
  jump:[1.69],wreck:[1.1],front:[1.85],biscuit:[strikeAt+.06],flats:[4.4]
};
// Desktop WebGPU sees more crew surfaces late in the trailer, reverse bridge
// and wharf views. Also draw the second hull and the other rod setup.
const pipelineSights={
  ...firstSights,
  trailer:[.1,4.1],bow:[3.38],smoker:[.1],point:[.1,1.8],rod:[.1]
};
// Later shots leave time to link their shaders while the film plays.
export const firstShots=18.5;
// The shots in one time through the song, for reel-plan.js. The long opening
// counts as four: the shrimp, the boat, Earl's face and the ramp.
export function shotsOf(edit){
  const list=[],seen=new Set();
  let start=-pickup;
  for(const {name,duration,start:place} of sequences[edit%editCount]){
    const looks=seen.has(name)?[]:firstSights[name]??[];
    seen.add(name);
    const cuts=name==='marina'?[0,rises,faceIn,faceOut,duration]:[0,duration];
    for(const [i,from] of cuts.slice(0,-1).entries()){
      const to=cuts[i+1];
      list.push({name,place,start:start+from,end:start+to,frames:looks.filter(age=>age>=from&&age<to).map(age=>start+age)});
    }
    start+=duration;
  }
  return list;
}
export function* openingFrames(edit=0,webgpu=false){
  const views=webgpu?pipelineSights:firstSights;
  let start=-pickup;
  const seen=new Set();
  for(const {name,duration} of sequences[edit]){
    if(!seen.has(name))for(const age of views[name]??[])yield start+age;
    seen.add(name);
    start+=duration;
  }
}
const thisChase=name=>['blue','wake','patrol','chase','lights'].includes(name);
export function createReel({boat,trip,clock,weather,viewer,reset,audio,music,model,waterGap,crewStudy,detail,rodGear,edit=0}){
  const saved={home:boat.home,port:boat.port,ms:clock.ms,sea:weather.sea};
  const net=new ShrimpTrip(trip.clearance,()=>.5,()=>.5);
  net.depthAt=trip.depthAt;net.weather=weather;
  const eye=new Vector3(),aim=new Vector3(),focus=new Vector3();
  const storm=squall(weather),guest=crewStudy?.cameo;
  guest?.wake();
  const driver=model?.getObjectByName('Driver')?.getObjectByName('Head');
  const angler=model?.getObjectByName('Angler head');
  // The pour looks into the cooler from over the transom of the 17s.
  const outboard=model?.getObjectByName('Motor rack');
  const drain={rim:new Vector3(),horn:new Vector3(),left:0};
  // Replay a chase for the camera without starting an enforcement event.
  const patrol={active:true,half:3.36,swell:0};
  let following,shot,spot,step,chest,grip,waterTime,onIce,rod,waves;
  function cut({take,kind,name,ms,duration},continuous){
    rod?.close();rod=null;
    if(chest)audio?.stopPour?.();
    chest?.stow();chest=null;
    if(outboard)outboard.visible=true;
    detail?.hide();
    const {creek}=takes[take],run=runs[name],side=run?.side??takes[take].side;
    waves=run?.waveStart!==undefined?ride(run,duration,boat,patrol,waterGap,trip.depthAt):null;
    if(run?.rod&&rodGear)rod=hookUp(rodGear(),run.rod,boat);
    net.angling=rod?.pose; // Keep the angler on the rod and let the splash decay between frames.
    const {x,z}=run??grounds[creek];
    const yaw=run?.yaw??takes[take].yaw;
    const sn=Math.sin(yaw),cs=Math.cos(yaw);
    spot=(along,out,origin=boat.home)=>({x:origin.x+sn*along+cs*side*out,z:origin.z-cs*along+sn*side*out});
    boat.home={x,z,yaw};boat.port=6;
    clock.ms=ms;
    if(continuous)return; // Only the lens changes. Preserve the wake and hull motion.
    // The cooler is on the same deck as the cast. Keep the sky and
    // water in place while the lid opens instead of rebaking the sky.
    if(!(kind==='pour'&&shot?.kind==='cast'&&shot.take===take)){
      storm.clear();
      crewStudy?.titleShades?.(take!==3);
      if(run?.storm)storm.enter(run,spot);
      guest?.show(!!run?.storm);
      weather.sea=run?.sea??.035;
      reset();
    }
    if(kind!=='cast'){
      net.cancelWork();net.poles=[];net.ride='forward';
      if(kind==='pour'){
        chest=viewer.titlePour();onIce=false;
        if(outboard)outboard.visible=false;
      }
      return;
    }
    // The second pass has an insert on the same hand that feeds the web.
    if(take===1)grip=model?.getObjectByName('Angler torso')?.getObjectByName('Port grip');
    net.poles=Array.from({length:5},(_,j)=>{
      const f=2.8+j*11.5;
      return {...spot(f,7.15),bait:spot(f,4.83),number:j+1,dropped:-18,wait:8,casts:0};
    });
    const target=net.poles[0];
    Object.assign(net,{target,side,landing:target.bait,sweep:{x:0,z:0},castRadius:2.09,sink:SINK,active:true,plantedAt:-20});
  }
  const changes=next=>!shot||next.take!==shot.take||next.name!==shot.name||next.age<shot.age;
  function frame(t,dt,seaTime=t){
    const next=cutAt(t,edit);
    const isCut=changes(next);
    const reverse=shot?.name==='bridge'&&next.name==='bow'||shot?.name==='wake'&&next.name==='patrol'||
      shot?.name==='chase'&&next.name==='lights'||
      shot?.name==='smoker'&&next.name==='grin';
    const across=reverse?shot.duration-shot.age+next.age:Infinity;
    const continuous=across<.35;
    if(isCut)cut(next,continuous);
    // Advance the net by the full interval since the last music sample.
    const elapsed=continuous?across:isCut?next.age:next.age-shot.age;
    shot=next;step=elapsed;
    const {kind,age,name,duration}=shot;
    // Use the live animals' own swim and flight paths. Keep the camera,
    // wings, surface and trail on the same short section of each orbit.
    if(runs[name]?.wild)seaTime=runs[name].wild+age;
    waterTime=seaTime;
    if(dt>0&&name==='wake')guest?.prepare();
    const sound=music?.live&&dt>0;
    if(kind!=='run'){
      boat.rock=.015*Math.sin(2*t);boat.swell=.036*Math.cos(t*1.7);
    }
    if(kind==='cast'){
      net.now=age;
      const flightRate=FLIGHT/2.06;
      if(age<.31){net.phase='idle';net.elapsed=0}
      else if(age<2.96){net.phase='net';net.elapsed=flightRate*(age-.31)}
      else {net.phase='hauling';net.elapsed=HAUL*(age-2.96)/2.5}
      if(sound)audio.net(netCue(net,elapsed*flightRate));
    }else if(kind==='run'){
      const {anchor=.5}=runs[name];
      const {speed,along}=name==='marina'?runUp(age):{speed:runs[name].speed,along:runs[name].speed*(age-duration*anchor)};
      boat.prevX=boat.x;boat.prevZ=boat.z;
      Object.assign(boat,spot(along,0),{speed,throttle:clamp(speed/30),trim:.46,heave:.14,pitch:.067});
      if(['grin','skipper'].includes(name))boat.steer=.19*Math.sin(age*2.4-.74);
      if(thisChase(name)){
        const chase=name==='wake'||name==='chase'?age-duration:age;
        const u=chase/(beat*patrolBeats),sweep=Math.max(u,0);
        const back=17-7.6*u,side=7.1-6.4*sweep*sweep;
        const forward=speed+7.6/(beat*patrolBeats),cross=-12.8*sweep/(beat*patrolBeats);
        Object.assign(patrol,spot(-back,side,boat),{age:chase,range:Math.hypot(back,side),
          speed:Math.hypot(forward,cross),yaw:boat.yaw+Math.atan2(cross,forward)});
        if(sound&&chase>=.53&&chase-elapsed<.53&&elapsed<.35)audio.towCue('patrol');
      }
      // Use the same five wave samples, suspension and impact cues as the helm.
      if(waves)waterTime=seaTime=waves(age);
      else if(elapsed||isCut)motion(boat,seaTime,waterGap(boat.x,boat.z),isCut&&!continuous?0:elapsed,
        weather.sea,null,waterGap,trip.depthAt,filmBoat(name).model);
      if(name==='marina')marinaLeap(boat,age,along);
      if(sound&&name==='marina')creekSplash(age,elapsed,audio.net);
      if(name==='jump')leap(boat,age);
      runs[name].jump?.(boat,age);
      if(name==='biscuit')storm.strike(age,elapsed);
      boat.crewMotion.step(boat,Math.min(.12,elapsed));
    }else{
      const hits=chest.spill(age,takes[shot.take].haul);
      if(sound){
        if(isCut)audio.net('drain');
        // All title pours land over a hundred shrimp. The first few
        // knock loose cubes aside before the rest cover the bed.
        if(hits&&!onIce){
          audio.net('ice',hits);
          audio.net('bucket',hits);
        }
      }
      if(hits)onIce=true;
    }
    const quiet=kind!=='run'||!boat.speed||name==='marina'&&age<5.69;
    if(sound)audio.update(boat,t,quiet,quiet,0,runs[name]?.storm?weather:null);
    return seaTime;
  }
  function compose(camera){
    const {take,kind,u,age,name}=shot;
    const aspect=camera.aspect;
    let half,insert=false;
    const local=(out,along,side,y)=>{
      const p=spot(along,side,boat);
      out.set(p.x,y,p.z);
    };
    if(kind==='cast'){
      // Travel with the web, then tilt down as the wet edge comes to rest.
      const follow=ease((age-.48)/1.79);
      const fall=clamp((age-1.50)/.91);
      const wide=aspect>1.15;
      const offset=1.15+(wide?1.70:1.24)*follow;
      if(take===0){
        // Skim the water toward the throw. As the rim passes overhead,
        // rise out of its path and follow it down to the splash.
        const down=ease((age-1.65)/1.35),rise=ease((age-1.95)/1.19);
        local(eye,5.66-1.26*follow+2.55*rise,4.26+1.39*follow+1.82*rise,.45-.2*follow+3.81*rise);
        local(aim,1.78+1.06*down,1.07+1.19*follow+2.11*down,
          1.37+.71*follow-1.49*down-1.03*ease((age-1.87)/.48));
        half=eye.distanceTo(aim)*Math.max(.51+.094*rise,.72/aspect);
        insert=true;
      }else if(take===1){
        // A reverse from the lead line. Begin tight, open to the full disc.
        if(grip&&age<beat){
          grip.getWorldPosition(aim);
          aim.y-=.065;
          eye.set(-.8,.08-.36*age,-.49).applyQuaternion(model.quaternion).add(aim);
          half=Math.max(.35,.34/aspect);
          insert=true;
        }else{
          local(eye,7.94+.67*u,2.15+1.22*u,2.32+5.63*u);
          local(aim,2.13,1.03+(wide?2.78:1.52)*follow,1.57-.93*fall);
          half=Math.max(2.33,3.82/aspect)*(1+.45*follow);
        }
      }else if(take===2){
        if(age<2*beat){
          local(eye,6.7+.88*u,3.9-2*u,.31+.32*u);
          local(aim,2.16,offset,1.25);
          half=Math.max(1.99,3.45/aspect)*(1+.31*follow);
        }else{
          // Match the throw from just inside the lead line. Tilt into
          // the falling web and come down with it to the ring of foam.
          const lift=ease((age-1.09)/.66),drop=ease((age-1.81)/.67),rise=ease((age-2.13)/1.12);
          local(eye,3.52+1.13*rise,5.85+1.67*rise,.21+1.56*rise);
          local(aim,2.17+.48*rise,1.45+2.38*rise,1.99+1.14*lift-3.42*drop+.67*rise);
          half=eye.distanceTo(aim)*Math.max(.53,.58/aspect);
          insert=true;
        }
      }else{
        local(eye,-4.5+2*u,7.1+.7*u,2.8-.95*u);
        local(aim,1.42,wide?offset:offset-.7,1.23-.57*fall);
        half=Math.max(2.46,5.45/aspect)*(1+.18*follow);
      }
    }else if(kind==='run'){
      if(rod)return rod.compose(age,step);
      const face=name==='marina'&&age>=faceIn&&age<faceOut;
      if(name==='marina'&&!face){
        const view={eye,aim,focus,spot,boat,detail,waterGap,depthAt:trip.depthAt,sea:weather.sea,time:waterTime,age,aspect,local};
        if(age<faceIn)half=creekShot(view);
        else detail?.hide();
        if(age>crossingTime)half=followSkiff(view,half);
        insert=true;
      }else if(face||['grin','skipper','biscuit'].includes(name)){
        if(face)detail?.hide();
        // The camera rides with the hull, following the eyes loosely
        // enough to keep the turn at the wheel and the landing brace.
        if(name!=='biscuit'){
          const turn=face?(age-faceIn)/(faceOut-faceIn):u;
          if(name==='skipper')eye.set(1.17-.18*u,1.74+.17*u,-.27+.23*u);
          else eye.set(.59-.38*turn,1.77+.18*turn,.066+.15*turn);
          aim.set(-.11,1.825,.81);
          half=Math.max(.402-.076*turn,.31/aspect);
        }else{
          eye.set(-.42+.49*u,1.52+.19*u,-2.38+.33*u);
          aim.set(.13,1.65,-1.28);
          half=Math.max(.382-.093*u,.266/aspect);
        }
        const joint=name==='biscuit'?angler:driver;
        if(model){
          model.localToWorld(eye);model.localToWorld(aim);
          if(joint){
            focus.set(0,.052,0);
            joint.localToWorld(focus);
            aim.lerp(focus,.84);
          }
        }
        insert=true;
      }else if(name==='wake'){
        // From just aft of the T-top's legs, see the transom, motors and
        // both wake lines.
        local(eye,-1.66-.27*u,.01+.16*u,2.33+.16*u+boat.swell);
        local(aim,-3.76-.4*u,.63+.30*u,1.23+.36*boat.swell);
        half=Math.max(2.55,2.23/aspect);
      }else if(name==='patrol'){
        // Look over the rail as the patrol cuts into our wake.
        local(eye,-1.83-.41*u,1.09+.18*u,1.59+.36*u+boat.swell*.58);
        aim.set(patrol.x,1.19+.28*patrol.swell,patrol.z);
        half=Math.max(4.83-1.75*u,(5.03-2.03*u)/aspect);
      }else if(name==='point'){
        local(eye,4.5-6*u,15,2.6+2.64*u);
        local(aim,aspect>1?2.55-3.33*u:.45,0,2.1);
        half=Math.max(5.02,5.2/aspect);
      }else if(name==='shore'){
        // An anchored pan from the cordgrass on Mosquito Creek.
        const bank=spot(-2.2,22.1);
        eye.set(bank.x,2.3,bank.z);
        local(aim,1.42,0,1.41);
        half=Math.max(5.37,6.6/aspect);
      }else if(runs[name].wild){
        const flying=name!=='gator';
        const p=flying?raptorAt(runs[name],waterTime):gatorAt(runs[name],waterTime);
        const y=flying?p.y:surfaceAt(p.x,p.z,waterTime,waterGap(p.x,p.z),0,trip.depthAt);
        const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw);
        const ahead=flying?3.9:1.63,side=flying?-3.72+1.85*u:-2.3+.53*u;
        eye.set(p.x+sn*ahead+cs*side,y+(flying?1.2-1.98*u:.88-.48*u),p.z-cs*ahead+sn*side);
        const lead=flying?.11:.17+.32*u;
        aim.set(p.x+sn*lead,y+(flying?0:.051),p.z-cs*lead);
        half=flying?Math.max(1.17,1.47/aspect):Math.max(.75,(1.69-.51*u)/aspect);
        insert=true;
      }else if(name==='bridge'){
        // Chase the gap. The abutments sweep outwards on the approach.
        local(eye,-13.8+5.4*u,.42-1.23*u,1.05+1.84*u*u);
        local(aim,0,0,2.63-1.39*u);
        half=Math.max(6.84-3.14*u,5.23/aspect);
      }else if(name==='bow'){
        // Retreat along the channel, descending to meet the oncoming bow.
        const drop=ease(u);
        local(eye,24-9*u,0,4.4-3.46*drop);
        local(aim,1.2,0,1.82+.37*boat.swell);
        half=Math.max(5.1-1.91*u,(4.22-1.88*u)/aspect);
      }else if(name==='bank'){
        local(eye,-10+16*u,-22,8.85-4.65*u);
        local(aim,aspect>1?3.71:1.01,0,2.93);
        half=Math.max(7.6,6.2/aspect);
      }else if(name==='chop'){
        local(eye,9.3-10.5*u,-5.33-2.5*u,1.03+.74*u);
        local(aim,.58,0,1.72+boat.swell*.45);
        half=Math.max(3.31,4.85/aspect);
      }else if(name==='jump'){
        local(eye,10.2-17.2*u,-12+2.4*u,1.16+.95*u+boat.swell*.55);
        local(aim,.39,0,1.95+.81*boat.air+boat.swell*.45);
        half=Math.max(3.72+.19*boat.air,5.39/aspect);
      }else if(name==='wreck'){
        local(eye,7-15*u,12,3.8+1.95*u);
        local(aim,(aspect>1?2.86:.85)*(1-2*u),0,1.98);
        half=Math.max(4.6,5.8/aspect);
      }else if(name==='beach'){
        local(eye,-9+6*u,16,7.2-3.43*u);
        local(aim,aspect>1?2.46:.45,0,2.63);
        half=Math.max(5.63,5.6/aspect);
      }else if(name==='low'){
        // Match the swell a handspan above the water off Edisto Beach.
        local(eye,8.1-1.54*u,-1.82+1.5*u,.27);
        eye.y+=surfaceAt(eye.x,eye.z,waterTime,waterGap(eye.x,eye.z),weather.sea,trip.depthAt);
        local(aim,1.24,0,1.31+.39*boat.swell);
        half=Math.max(2.86,2.53/aspect);
      }else{
        half=track({name,u,age,boat,patrol,aspect,local,eye,aim,light:shot.light});
      }
    }else{
      // Push past the raised lid, following the cascade down onto the ice.
      const move=ease((age-.12)/2.46);
      if(take===0)eye.set(4.3-3.3*move,9.8-2.85*move,10.7-2.9*move);
      if(take===2)eye.set(-3.1+5.3*move,5.44+1.4*move,9.3-.92*move);
      if(take===3)eye.set(2.3-4*move,7.4+3.3*move,8.9+.43*move);
      aim.set(-.52+.82*move,3.89-1.47*move,0);
      chest.rig.localToWorld(eye);chest.rig.localToWorld(aim);
      const scale=take===0?1.14-.5*move:take===2?.89-.27*move:.81+.18*move;
      half=.135*Math.max(3.01,3.04/aspect)*scale;
    }
    camera.position.copy(eye);
    camera.near=insert?.025:kind==='pour'?.037:.16;
    camera.fov=2*Math.atan(half/eye.distanceTo(aim))*180/Math.PI;
    camera.lookAt(aim);
    if(name==='wake')camera.rotateZ(boat.bank*.51);
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    return Math.atan2(aim.x-eye.x,eye.z-aim.z);
  }
  function close(){
    detail?.hide();
    rod?.close();rod=null;
    if(chest)audio?.stopPour?.();
    chest?.stow();chest=null;
    if(outboard)outboard.visible=true;
    shot=null;
    guest?.show(false);guest?.rest();
    restPlates();
    crewStudy?.titleShades?.(false);
    storm.clear();
    boat.home=saved.home;boat.port=saved.port;clock.ms=saved.ms;weather.sea=saved.sea;
    reset();
  }
  return {frame,compose,close,
    // What the visitor was watching, for the live boat to carry on from.
    get scene(){
      return {name:shot.name,ms:shot.ms,sea:weather.sea,storm:!!runs[shot.name]?.storm,
        waterTime:waves?waterTime:undefined,
        jump:shot.name==='marina'||shot.name==='jump'||!!runs[shot.name]?.jump,
        rod:!!runs[shot.name]?.rod,fishing:shot.kind!=='run',boat:pickUp(boat),chase:this.pursuit&&{...this.pursuit}};
    },
    cutsTo:t=>changes(cutAt(t,edit)),
    get rod(){return rod},
    get loan(){return shot&&filmBoat(shot.name)},
    get burn(){return shot?.name==='grin'?smokerBeats*beat+shot.age:shot?.name==='smoker'?shot.age:undefined},
    get trailerAge(){return shot?.name==='trailer'?shot.age:undefined},
    get crewTime(){return shot.name==='biscuit'?4.22+shot.age:shot.age},
    // Another shot can follow than the one in the song. See reel-plan.js.
    follow(next){following=next},
    get light(){return shot?.light},
    get nextBank(){return following??shot?.ahead},
    get pursuit(){return thisChase(shot?.name)||shot?.name==='crosswake'?patrol:null},
    get pouring(){return !!chest},
    get pourLight(){return chest?ease(shot.age/.38):0},
    pose(fishing,seaTime){
      const {age,take}=shot;
      if(chest){
        const haul=takes[take].haul;
        const lift=3.2*(1-clamp(age/.46))**2+19*clamp((age-2.31)/.85)**2;
        const x=bucketX(age,haul);
        chest.rig.localToWorld(drain.rim.set(x,4.82+lift,-.22));
        drain.horn.copy(drain.rim);drain.horn.y+=1.05;
        drain.left=Math.max(0,Math.ceil(haul*(1-clamp((age-.47)/1.86))));
      }
      fishing.update(net,age,step,boat,seaTime,chest?drain:null);
    }
  };
}
