// @ts-check
// Keep one unfinished solo trip on this device. The wallet, boat and skipper
// already have their own records. Anything read back is untrusted. A record
// that does not check out completely is dropped, and the game starts normally.
import {species,aboard} from './fishing/creel.js';
import {first as firstDay,last as lastDay,toUTC} from './almanac.js';

const key='shrimpin96.trip.v1';
const shelf=7*86400000;
// A trip that stops the game twice in a row soon after resuming is not offered
// a third time.
const tries=2;
const span=19000;
const earliest=toUTC(firstDay+'T00:00'),latest=toUTC(lastDay+'T23:59');
export const weathers=['auto','clear','shower','rain','thunder','spout'];
export const tackle={
  trim:['auto','manual'],helm:['0.75','1','1.25','1.5'],troll:['0.5','1','1.55','2.05'],
  net:['1.52','1.83','2.09','2.44'],bait:['quick','meal','clay'],poles:['cane','glow','hand'],
  gap:['auto','8','10','12','16','20','25'],nav:['paper','plotter','sounder']
};

const within=(n,low,high)=>typeof n==='number'&&n>=low&&n<=high;
const count=(n,most=100000)=>Number.isInteger(n)&&n>=0&&n<=most;
const object=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const caught=item=>item===null||object(item)&&Object.hasOwn(species,item.kind)&&within(item.size,0,100);

// Return a clean copy with only the known fields, or nothing.
export function readTrip(text,now,{ports=8,snacks=100}={}){
  let s;
  try{s=JSON.parse(text)}catch{return}
  if(!object(s)||!within(s.at,now-shelf,now+60000)||!count(s.attempts,tries)||
    !count(s.port,ports-1)||!within(s.x,-span,span)||!within(s.z,-span,span)||!within(s.yaw,-1e4,1e4)||
    !within(s.ms,earliest,latest)||!within(s.rate,0,300)||!weathers.includes(s.weather)||typeof s.drift!=='boolean'||
    !within(s.elapsed,0,1e7)||s.finished!==null&&!within(s.finished,0,1e7)||!within(s.jump,0,1000)||typeof s.place!=='string'||
    !['total','hauls','best','shrimp','spare','rods','finds'].every(k=>count(s[k]))||
    (s.missionShrimp!==undefined&&!count(s.missionShrimp,s.shrimp))||
    !Array.isArray(s.pantry)||s.pantry.length>5000||!s.pantry.every(n=>count(n,snacks-1))||
    !Array.isArray(s.items)||s.items.length>40||!object(s.rig)||!caught(s.lastRod)||!caught(s.lastNet))return;
  const items=[];
  for(const row of s.items){
    if(!Array.isArray(row)||!Object.hasOwn(species,row[0])||!count(row[1])||!within(row[2],0,100)||items.some(([k])=>k===row[0]))return;
    items.push([row[0],row[1],row[2]]);
  }
  let supper=null;
  if(s.supper!==null){
    if(!object(s.supper)||!count(s.supper.paid)||!count(s.supper.left,6)||typeof s.supper.first!=='boolean')return;
    const {paid,left,first}=s.supper;
    supper={paid,left,first};
  }
  // A retired tackle option falls back to the current rig, not a lost trip.
  const rig={};
  for(const [name,values] of Object.entries(tackle))if(values.includes(s.rig[name]))rig[name]=s.rig[name];
  const fish=item=>item&&{kind:item.kind,size:item.size};
  const {at,attempts,port,x,z,yaw,ms,rate,weather,drift,elapsed,finished,jump,total,hauls,best,shrimp,spare,rods,finds}=s;
  return {at,attempts,port,x,z,yaw,ms,rate,weather,drift,elapsed,finished,jump,total,hauls,best,shrimp,spare,rods,finds,
    missionShrimp:s.missionShrimp??0,place:s.place.slice(0,40),pantry:s.pantry.slice(),items,supper,rig,lastRod:fish(s.lastRod),lastNet:fish(s.lastNet)};
}

export function packTrip({trip,boat,clock,weather,drift,elapsed,finished,place}){
  const {creel}=trip;
  return {port:boat.port||0,x:boat.x,z:boat.z,yaw:boat.yaw,ms:clock.ms,rate:clock.rate,weather:weather.mode,drift,elapsed,finished,place,
    jump:boat.record||0,pantry:boat.pantry,total:trip.total,hauls:trip.hauls,best:trip.best,shrimp:creel.shrimp,spare:creel.spare,
    missionShrimp:creel.missionShrimp,rods:creel.rodCount,finds:creel.finds,items:[...creel.items].map(([kind,record])=>[kind,record.count,record.best]),
    supper:creel.supper,lastRod:creel.lastRod,lastNet:creel.lastNet,
    rig:Object.fromEntries(Object.keys(tackle).map(name=>[name,trip.rig[name]]))};
}

// Restore the catch and tackle. The caller places the boat and sets the clock.
export function unpackTrip(s,trip,boat){
  const {creel}=trip;
  Object.assign(trip.rig,s.rig);
  Object.assign(creel,{shrimp:s.shrimp,missionShrimp:s.missionShrimp,spare:s.spare,rodCount:s.rods,finds:s.finds,supper:s.supper,lastRod:s.lastRod,lastNet:s.lastNet,
    items:new Map(s.items.map(([kind,n,best])=>[kind,{count:n,best}]))});
  trip.total=Math.min(trip.capacity,s.total);
  trip.hauls=s.hauls;trip.best=s.best;
  trip.won=trip.total>=trip.capacity;
  // The chest draws its shrimp from a haul. Stand one in for the whole catch.
  trip.latestHaul=trip.total?{number:s.hauls,before:0,caught:trip.total,stored:trip.total}:null;
  Object.assign(boat,{pantry:s.pantry.slice(),cans:s.pantry.length,record:s.jump});
}

export function tripSave(host,limits,now=Date.now){
  let attempts=0,closed=false;
  function load(){
    try{return readTrip(host.localStorage.getItem(key),now(),limits)}catch{/* Storage is blocked. */}
  }
  function clear(){
    try{host.localStorage.removeItem(key)}catch{/* Nothing was kept. */}
  }
  function store(state){
    try{
      const text=JSON.stringify(state);
      // Never replace a good record with one that could not be read back.
      if(!readTrip(text,now(),limits))return false;
      host.localStorage.setItem(key,text);
      return true;
    }catch{return false}
  }
  return {
    get offer(){
      const saved=load();
      return saved&&saved.attempts<tries?saved:undefined;
    },
    // Count the attempt before touching the game, so a failure on the way in
    // counts too.
    begin(){
      const saved=load();
      if(!saved||saved.attempts>=tries)return;
      attempts=saved.attempts+1;
      store({...saved,attempts});
      return saved;
    },
    settled(){
      attempts=0;
      const saved=load();
      if(saved?.attempts)store({...saved,attempts});
    },
    write(state){
      if(closed)return false;
      // Not worth a question yet. An old record would also bring back a catch
      // that has since been sold.
      if(!state.total&&!state.items.length&&!state.pantry.length&&state.elapsed<120){clear();return false}
      return store({...state,at:now(),attempts});
    },
    clear(){attempts=0;clear()},
    // The page is about to leave for a new trip. Ignore its closing save.
    end(){closed=true;clear()}
  };
}

const interval=10; // Seconds of play between saves.
const settling=20; // Seconds of play before a resumed trip counts as working.

/**
 * Save the trip being played, and put a saved one back. `record` gives the
 * record from tripSave, or null while trips aren't kept, as with the fleet.
 * `game` is the running game, read afresh each time:
 * - `time` and `started` are seconds of play. Resuming moves `started`.
 * - `busy` is any moment that can't be saved, such as a mission, a chase or a
 *   tow. The last good record stays.
 * - `stopped` is a renderer that isn't drawing.
 */
export function keepTrips(record,game){
  const {trip,boat,clock,world,weather,drift,atmosphere,dropAt,announce}=game;
  let resuming=false,settledAt=Infinity,nextSave=0;
  // Returns whether the record now holds this moment.
  function keep(){
    nextSave=game.time+interval;
    const save=record();
    if(!save||resuming||game.stopped)return false;
    // Steady play settles a resumed trip even while a mission blocks saving.
    if(game.time>=settledAt){settledAt=Infinity;save.settled()}
    if(game.busy)return false;
    const {time,started,place}=game;
    return save.write(packTrip({trip,boat,clock,weather,drift:drift.requested,place,elapsed:time-started,
      finished:trip.finishedAt===null?null:trip.finishedAt-started}));
  }
  return {
    get resuming(){return resuming},
    keep,
    // Called every frame at the helm.
    tick(){if(game.time>=nextSave)keep()},
    // Closing or hiding a working game is not a crash. Forget the failed
    // attempts once a frame has run since the trip was resumed.
    leave(){
      if(game.time>settledAt-settling)settledAt=game.time;
      keep();
    },
    // Launch afloat from the saved port first, so every system starts as usual.
    // Then put the catch, the clock and the boat back.
    resume(depart){
      const saved=record()?.begin();
      if(!saved)return false;
      // Saving stays off if anything below throws, so a retry finds the record.
      resuming=true;
      // Launching stores the drift choice. This trip's current is not a choice.
      depart(saved.port,drift.preference);
      if(saved.drift!==drift.requested)drift.startTrip(saved.drift?'on':'');
      unpackTrip(saved,trip,boat);
      boat.rigUp(trip.rig);
      const {time}=game,started=time-saved.elapsed;
      game.started=started;
      if(trip.won)trip.finishedAt=saved.finished===null?time:started+saved.finished;
      world.change({ms:saved.ms,rate:saved.rate,mode:saved.weather});
      weather.recenter();atmosphere(true);
      // The coast can change between releases. Stay at the port if the old
      // spot is now a bank or a dock. A hull resting against one is 1.46 clear.
      if(boat.clearance(saved.x,saved.z)>1.2)dropAt({x:saved.x,z:saved.z,yaw:saved.yaw});
      settledAt=time+settling;
      resuming=false;
      // The record is still current. Let the place name catch up first.
      nextSave=time+interval;
      announce('Trip resumed'+(trip.total?' · '+aboard(trip)+' shrimp aboard':''));
      return true;
    }
  };
}
