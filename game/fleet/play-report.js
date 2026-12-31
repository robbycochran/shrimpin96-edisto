// An online snapshot is built from explicitly allowed counters and tokens.
// Do not serialize a local session, its JSON export, or an exception.
import {events,isIssue,isErrorClass} from '../journal.js';
import {runLimit} from '../missions/mission-report.js';

export const limit=6144;

const MAX_INT32=2147483647;
const MAX_RECENT_EVENTS=36;
const MAX_PREVIOUS_EVENTS=6;
const MAX_P95_MS=250;
const MAX_HP=9999;
const MAX_BOATS=8;
const MAX_MARKS=96;
const MAX_CAUGHT=9999;
const MAX_DOLLARS=3*MAX_CAUGHT;
const MIN_JUMP_DM=50;
const MAX_JUMP_DM=10000;
const MAX_FPS=1000;

const MEASURES=[
  'duration','frames','p95','peak','slow','stalls','startup','top',
  'shrimp','hauls','sales','cans','jumps','issues','losses','recoveries','impacts',
];

const SETTINGS={
  api:['r','f','g'],
  fallback:['g','f'],
  state:['Driving','Adrift','Shrimping'],
  quality:['auto','high','eco','performance','fidelity'],
  view:['Chart','Crew','Skipper','Slick','Helm','Wide','Cooler','Chase','Photos','Fishing'],
  weather:['Clear','Light rain','Heavy rain','Clouds gathering','Thunderstorm','Waterspout'],
  fleet:['live','retrying','full','offline','joining','solo','connecting','closed'],
};

const MILESTONES=new Set([
  'ready','ramp','loadout','travel','poles','bait','cast','haul','catch',
  'pursuit','citation','rod','find','full','sold','boost','jump','damage','blast','rescue','reset',
]);

const MISSION_STATES=new Set([
  'running','finished','timeout','restarted','ended','interrupted','missed','short','empty','caught',
]);

const RUN_FIELDS=[
  'course','count','retry','hp','state','tenths','hits','fps','slow','stalls','distanceDm','caught','dollars',
];

const SNAPSHOT_FIELDS=[
  'v','seq','build','form','status','scene','fault','atFault','first','recent','previous','missions',
  ...MEASURES,
];

// ---------------------------------------------------------------------------
// Primitive schema guards
// ---------------------------------------------------------------------------

const isUint31=n=>Number.isInteger(n)&&n>=0&&n<=MAX_INT32;
const isTimelineEntry=(t,kind)=>isUint31(t)&&typeof kind==='string'&&Object.hasOwn(events,kind);
const isPlainObject=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const hasOnlyKeys=(obj,names)=>isPlainObject(obj)&&Object.keys(obj).every(k=>names.includes(k));
const matchesPattern=(x,re)=>typeof x==='string'&&re.test(x);
const isBuild=id=>matchesPattern(id,/^[0-9a-f]{8}$/);
const isUUID=id=>matchesPattern(id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

// Only application modules can identify a fault. A basename from a foreign
// document, inline snippet or injected extension never crosses this boundary.
const SOURCES=new Set((
  'main boot fleet visiting-boat radio-card fleet-world room radio-link vhf working-radio display audio drive deck-load motor '+
  'backwater storm storm-sky squall weather water fluid montauk history journal play-report reporting '+
  'club hull cooler ice cast shrimp atlas crew hud ramp live-oak oak-yard parked slipway sendoff showroom calls harbor fire-volume combustion '+
  'gamepad patrol idle-watch dnr-boat marine fish-model fish-atlas bycatch cast-flight cast-hold cast-stance cast-net net-haul net-splash net-ripples tackle angling rod-view ruler creel wildlife fauna island-life isofield sculpt sculpt-worker fishing camera landings shore marsh rescue chart pilot dock-worker '+
  'tape sounder first-light auto-launch webgl vegetation bank-details'
).split(' '));

const GPU_SOURCES=new Set((
  'air bank banks breakers catch channel cloth clouds daylight details device display edges field finishes fire fluid glints houses '+
  'lots material mist night ocean particles pass plants play plot recovery ride ripples scenery sea-mesh shore signals skiff soil spout sun surfaces targets tide trees volume warm wash waves weather'
).split(' '));

const FOLDER_SOURCES={
  gpu:GPU_SOURCES,
  finder:new Set('backup catch-log depth errand-cues errand-marks errand-props errand-sounds launch locator locator-data marker marks menu missions navigation pages perches radio radio-type rig salt talk tide-preview titles tone'.split(' ')),
  audio:new Set('audio calls effects jump-sounds outboard place-calls radio-card radio-link voice working-radio'.split(' ')),
  crew:new Set('anatomy crew crew-art crew-course crew-decoder crew-keys crew-study crew-take crew-worker driver overboard peer-poses portraits skipper souvenirs tow-crew workwear'.split(' ')),
  fishing:new Set('angling basket blue-cooler bow-keys bycatch cast cast-camera cast-flight cast-folds cast-hold cast-legs cast-net cast-stance catch-lens cooler creel feelers fish-atlas fish-model fish-notes floats ice ice-shade net-haul net-ripples net-sounds net-splash net-worker pole-line pots rod-cast rod-load rod-view ruler shell-field shrimp shrimp-cage shrimp-geometry shrimp-mesh shrimp-motion spinning-reel tackle'.split(' ')),
  fleet:new Set('alerts estuary fleet fleet-world lines play-report pose releases reporting room services snapshot'.split(' ')),
  missions:new Set('can-pop distress errands flare idle-watch marine mission-offers mission-report mission-scenes missions passage patrol patrol-radio patrol-view provisions rescue respond saturday-scenes snacks tins wreckage'.split(' ')),
  shore:new Set('bank-details cordgrass cottages creek-detail creekside crossing dawhoo-landing dawhoo-shore dock-lamps expedition fenwick-shore fish-house harbor horizon landing live-oak lots marina marina-shore marine-gear marsh oak-shore oak-yard oysters parked piling-growth point point-shore quays sights slipway strand-shade vegetation waterfront waterfront-view wharf windows woodland'.split(' ')),
  wildlife:new Set('backwater crossings fauna gulls habitat ibis island-life midges mullet pelicans school whimbrels wildlife wildlife-motion'.split(' '))
};

export function localFrame(file){
  if(!matchesPattern(file,/^(?:[a-z-]+\/)?[a-z-]+\.js:\d{1,7}:\d{1,7}$/))return false;
  const name=file.split('.')[0];
  const slash=name.indexOf('/');
  if(slash<0)return SOURCES.has(name);
  const folder=name.slice(0,slash);
  return Object.hasOwn(FOLDER_SOURCES,folder)&&FOLDER_SOURCES[folder].has(name.slice(slash+1));
}

// ---------------------------------------------------------------------------
// Snapshot construction
// ---------------------------------------------------------------------------

function faultOf(item){
  if(!item)return null;
  const [t,kind,description]=item;
  const [errorKind,...stack]=description.split(' · ');
  const file=stack.find(localFrame)||'';
  return [t,kind,isErrorClass(errorKind)?errorKind:'',file];
}

function sceneOf(scene){
  const result={};
  for(const [key,options] of Object.entries(SETTINGS)){
    const value=key==='fleet'?scene[key]?.split(' · ')[0]:scene[key];
    if(options.includes(value))result[key]=value;
  }
  if(/^\d{1,4} hp$/.test(scene.rig))result.hp=parseInt(scene.rig,10);
  const boats=scene.fleet?.match(/ · ([1-8])\/8$/);
  if(boats)result.boats=Number(boats[1]);
  return result;
}

export function firstEvent(first,[t,kind,value]){
  // Shrimping starts with zero poles. Count the first pole actually set.
  if(MILESTONES.has(kind)&&!Object.hasOwn(first,kind)&&(kind!=='poles'||Number(value)>0)){
    first[kind]=t;
  }
}

export function snapshot(run,{id,seq,form,first}){
  const report={
    v:1,
    id,
    seq,
    build:run.build,
    form,
    status:run.status,
    scene:sceneOf(run.scene),
    fault:faultOf(run.latest),
    atFault:sceneOf(run.atIssue),
    first:{...first},
    recent:run.log.slice(-MAX_RECENT_EVENTS).map(([t,kind])=>[t,kind]),
    previous:run.before.map(([t,kind])=>[t,kind]),
  };
  for(const k of MEASURES)report[k]=Math.min(MAX_INT32,run[k]);
  return report;
}

// ---------------------------------------------------------------------------
// Strict allowlist validation (client preflight and private reader)
// ---------------------------------------------------------------------------

function validScene(obj){
  if(!isPlainObject(obj))return false;
  if(obj.fallback&&(!obj.api||obj.fallback===obj.api))return false;
  return Object.entries(obj).every(([k,v])=>{
    if(k==='hp')return isUint31(v)&&v<=MAX_HP;
    if(k==='boats')return isUint31(v)&&v>=1&&v<=MAX_BOATS;
    return Object.hasOwn(SETTINGS,k)&&SETTINGS[k].includes(v);
  });
}

function validFault(fault){
  return fault===null||(
    Array.isArray(fault)&&fault.length===4&&
    isUint31(fault[0])&&isIssue(fault[1])&&
    (fault[2]===''||isErrorClass(fault[2]))&&
    (fault[3]===''||localFrame(fault[3]))
  );
}

function validTimeline(rows,maxLength){
  return Array.isArray(rows)&&rows.length<=maxLength&&
    rows.every(row=>Array.isArray(row)&&row.length===2&&isTimelineEntry(row[0],row[1]));
}

function validMissionRun(run,index,totalRuns){
  if(!hasOnlyKeys(run,RUN_FIELDS))return false;
  if(!matchesPattern(run.course,/^[-a-z0-9]{1,48}$/))return false;
  if(!isUint31(run.count)||run.count>MAX_MARKS)return false;
  if(typeof run.retry!=='boolean')return false;
  if(!isUint31(run.hp)||run.hp===0||run.hp>MAX_HP)return false;
  if(!MISSION_STATES.has(run.state))return false;
  if(!isUint31(run.tenths))return false;
  if(!matchesPattern(run.hits,/^[01]{0,96}$/)||run.hits.length>run.count)return false;
  if(!isUint31(run.fps)||run.fps>MAX_FPS)return false;
  if(!isUint31(run.slow)||!isUint31(run.stalls)||run.stalls>run.slow)return false;

  // Only the final attempt in the envelope may still be running; timeouts are markless sprints.
  if(run.state==='running'&&index!==totalRuns-1)return false;
  if(run.state==='timeout'&&run.count)return false;
  if((run.state==='finished'||run.state==='short')&&run.hits.length!==run.count)return false;

  // A chase starts after all the gators or any one of the poles.
  // The server checks which pattern belongs to the actual course.
  if(run.state==='caught'){
    const allHits=run.hits==='1'.repeat(run.count);
    const singleHit=matchesPattern(run.hits,/^0*10*$/);
    if(run.count===0||run.hits.length!==run.count||(!allHits&&!singleHit))return false;
  }

  // Shrimp-haul courses report caught counts (zero -> empty, nonzero -> finished) with no marks or jump distance.
  if(run.caught===undefined){
    if(run.state==='empty')return false;
  }else{
    const expectedState=run.caught?'finished':'empty';
    if(!isUint31(run.caught)||run.caught>MAX_CAUGHT||run.count||run.distanceDm!==undefined||run.state!==expectedState){
      return false;
    }
  }

  // A sold load reports its dollars too. Reports from before that have none.
  if(run.dollars!==undefined&&(!run.caught||!isUint31(run.dollars)||run.dollars===0||run.dollars>MAX_DOLLARS)){
    return false;
  }

  // Jump courses report decimeter landing distance only when finished.
  if(run.distanceDm!==undefined){
    if(run.state!=='finished'||!isUint31(run.distanceDm)||run.distanceDm<MIN_JUMP_DM||run.distanceDm>MAX_JUMP_DM){
      return false;
    }
  }
  return true;
}

function validMissions(missions){
  if(!hasOnlyKeys(missions,['omitted','runs'])||!isUint31(missions.omitted))return false;
  if(!Array.isArray(missions.runs)||!missions.runs.length||missions.runs.length>runLimit)return false;
  return missions.runs.every((run,i)=>validMissionRun(run,i,missions.runs.length));
}

// Stored snapshots omit the random request ID. Validate both schemas again
// when reading private data, before passing it to the dashboard.
export function validSnapshot(report,stored=false){
  if(!hasOnlyKeys(report,stored?SNAPSHOT_FIELDS:[...SNAPSHOT_FIELDS,'id']))return false;
  if(!stored&&!isUUID(report.id))return false;
  if(report.v!==1||!isUint31(report.seq)||report.seq===0)return false;
  if(!isBuild(report.build))return false;
  if(!['touch','desktop'].includes(report.form))return false;
  if(!['open','hidden','closed','failed'].includes(report.status))return false;

  if(!MEASURES.every(k=>isUint31(report[k])))return false;
  if(report.p95>MAX_P95_MS||report.slow>report.frames||report.stalls>report.slow)return false;
  if(!validScene(report.scene)||!validScene(report.atFault)||!validFault(report.fault))return false;
  if(Object.hasOwn(report,'missions')&&!validMissions(report.missions))return false;
  if(!isPlainObject(report.first)||!Object.entries(report.first).every(([k,t])=>MILESTONES.has(k)&&isUint31(t))){
    return false;
  }
  return validTimeline(report.recent,MAX_RECENT_EVENTS)&&validTimeline(report.previous,MAX_PREVIOUS_EVENTS);
}
