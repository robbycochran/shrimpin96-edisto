// Device-only trip journal. Keeps bounded session snapshots independent of
// networking, UI, and rendering so a failure in any subsystem still leaves
// privacy-safe evidence on the device.

export const historySlots=16;
export const historyEvents=120;
export const historySeconds=30;

const STORAGE_PREFIX='shrimpin96.log.v1.';
const PREF_KEY=STORAGE_PREFIX+'keep';
const slotKey=index=>STORAGE_PREFIX+index;

const MAX_INT32=2147483647;
const MAX_TIMESTAMP_MS=8640000000000000;
const MAX_RAW_RECORD_CHARS=32000;
const MAX_LABEL_CHARS=54;
const MAX_STACK_CHARS=2200;
const MAX_FAULT_SITES=3;
const MAX_FAULT_DETAIL_CHARS=160;
const BEFORE_ISSUE_COUNT=6;
const SUMMARY_RECENT_COUNT=5;

const ACTIVE_TAB_TTL_MS=45000;
const ISSUE_DEDUP_SEC=8;
const EVENT_FLUSH_INTERVAL_MS=4000;
const FRAME_FLUSH_INTERVAL_MS=12000;

const FRAME_BUCKET_CAP_MS=250;
const SLOW_FRAME_MS=35;
const STALL_FRAME_MS=250;
const STALL_COOLDOWN_MS=15000;
const TRACE_WINDOW_MS=1000;

const OBSERVE_INTERVAL_SEC=0.22;
const MPS_TO_KNOTS=3600/1852;

// ---------------------------------------------------------------------------
// Event catalogue & classification
// ---------------------------------------------------------------------------

export const events={
  discard:'Tab discarded by browser',connection:'Network',start:'Loading',ready:'First frame',slow:'Slow start',retry:'Reload requested',
  crash:'Game stopped',startFail:'Launch failed',graphics:'WebGL unavailable',error:'Script error',
  promise:'Unhandled rejection',lost:'Graphics lost',restored:'Graphics restored',
  restoreFail:'Restore failed',stall:'Long frame',background:'Background',resume:'Back in game',
  close:'Page closed',view:'Camera',effects:'Fire renderer',pause:'Menu',play:'Resumed',loadout:'Loadout',sound:'Sound',
  state:'Activity',fleet:'Fleet',quality:'Graphics',rig:'Motor',ramp:'Ramp',region:'Area',weather:'Weather',
  reset:'New trip',chart:'Chart',boost:'Snack boost',jump:'Jump',damage:'Prop damage',
  fire:'Stern fire',blast:'Fuel blast',flare:'Flare',rescue:'Help arrived',repair:'Repaired',
  poles:'Poles',bait:'Bait tossed',cast:'Net cast',haul:'Haul started',catch:'Catch',
  pursuit:'DNR in pursuit',citation:'Catch seized',
  rod:'Rod fish',find:'Net find',
  full:'Cooler out',sold:'Sold shrimp',cooler:'Cooler',travel:'Chart jump',line:'Line',
};

const ISSUE_EVENTS=new Set(['crash','error','promise','graphics','startFail','restoreFail','lost']);
const FATAL_EVENTS=new Set(['crash','startFail','graphics','restoreFail']);
const RESUME_EVENTS=new Set(['start','ready','resume','restored','play']);
const IMMEDIATE_FLUSH_EVENTS=new Set(['ready','start','close','retry','background','restored','catch','sold','blast','pause']);
const LIFECYCLE_EVENTS=new Set(['start','ready','pause','play','background','resume']);
const SESSION_STATUSES=new Set(['open','hidden','closed','failed']);

const ERROR_CLASSES=new Set([
  'Error','TypeError','ReferenceError','RangeError','SyntaxError','NetworkError',
  'InvalidStateError','NotSupportedError','SecurityError','AbortError','NotAllowedError','QuotaExceededError',
]);

const CONTEXT_KEYS=['region','weather','state','view','rig','quality','fleet','effects'];
const METRIC_KEYS=[
  'duration','frames','p95','slow','stalls','startup','top','shrimp','hauls',
  'sales','cans','jumps','issues','losses','recoveries','impacts','dropped','peak',
];

const PHASE_EVENTS={bait:'bait',net:'cast',hauling:'haul'};
const DAMAGE_CAUSES={pot:'Crab pot',bar:'Sandbar',impact:'Collision',mud:'Mud'};

export const isIssue=event=>ISSUE_EVENTS.has(event);
export const isErrorClass=value=>ERROR_CLASSES.has(value);

// ---------------------------------------------------------------------------
// Sanitization, fault sites & scene context
// ---------------------------------------------------------------------------

const clampInt=n=>Math.max(0,Math.min(MAX_INT32,Math.round(n)||0));
const sanitizeLabel=(value,limit=MAX_LABEL_CHARS)=>
  typeof value==='string'?value.replace(/[^\p{L}\d.,+\-()'’#& ×·/]/gu,'').slice(0,limit):'';
const sanitizeBuildId=value=>typeof value==='string'&&/^[0-9a-f]{8}$/.test(value)?value:'local';
const sanitizeScreenSize=value=>typeof value==='string'&&/^\d{1,5}×\d{1,5}$/.test(value)?value:'';

// Retain only the error class and up to three same-origin JS source locations.
// Never store exception messages, raw stacks, page URLs, query strings, or paths.
export function faultSite(reason,origin,filename='',lineNumber=0,column=0){
  let kind='Error';
  let stack='';
  try{
    if(ERROR_CLASSES.has(reason?.name))kind=reason.name;
    if(typeof reason?.stack==='string')stack=reason.stack.slice(0,MAX_STACK_CHARS);
  }catch{}

  const sites=[];
  const addSite=(url,row,col)=>{
    if(!url||sites.length>=MAX_FAULT_SITES)return;
    try{
      const parsed=new URL(url);
      if(parsed.origin!==origin)return;
      const file=parsed.pathname.match(/^\/(?:game\/)?((?:(?:gpu|finder|audio|crew|fishing|fleet|missions|shore|wildlife)\/)?[a-z][a-z0-9-]{0,30}\.js)$/i)?.[1];
      if(!file)return;
      const location=file+(row?':'+clampInt(row)+':'+clampInt(col):'');
      if(!sites.includes(location))sites.push(location);
    }catch{}
  };

  addSite(filename,lineNumber,column);
  // Chromium prefixes stacks with the error message, which may hold private text.
  const frameLines=stack.split('\n').filter(row=>/^\s*at |@https?:/.test(row)).join('\n');
  for(const match of frameLines.matchAll(/(https?:\/\/[^\s()]+?\.js(?:[?#][^\s()]*)?):(\d+):(\d+)/g)){
    addSite(match[1],match[2],match[3]);
  }
  return [kind,...sites].join(' · ');
}

function sanitizeDetail(type,value){
  if(typeof value!=='string')return '';
  if(!ISSUE_EVENTS.has(type))return sanitizeLabel(value);
  const validFault=value.length<MAX_FAULT_DETAIL_CHARS&&
    ERROR_CLASSES.has(value.split(' · ')[0])&&
    /^[A-Za-z]+(?: · (?:(?:gpu|finder|audio|crew|fishing|fleet|missions|shore|wildlife)\/)?[a-zA-Z0-9-]+\.js(?::\d+:\d+)?){0,3}$/.test(value);
  return validFault?value:'';
}

// Leaving api unset is preferable to guessing a renderer for an early import failure.
export function rendererContext(scene,api,from){
  if(api!=='f'&&api!=='g')return;
  scene.api=api;
  if((from==='g'||from==='f')&&from!==api)scene.fallback=from;
  else delete scene.fallback;
}

// Last known membership for a session. An older record without a mode cannot
// be inferred from the current page URL.
export function playMode(fleet,timeline=[]){
  // Older journals overwrote the mode with 'away' when a tab released its berth;
  // recover the prior mode only when this trip's timeline still holds it.
  if(fleet==='away'){
    for(let i=timeline.length-1;i>=0;i--){
      const [,kind,value]=timeline[i];
      if(kind==='fleet'&&value!=='away'){fleet=value;break}
    }
  }
  if(fleet==='solo')return 'Solo';
  if(fleet==='closed')return 'Solo · fleet closed';
  if(fleet==='full')return 'Fleet full';
  if(fleet==='joining'||fleet==='connecting')return 'Joining fleet';
  if(fleet==='offline')return 'Offline';
  const joined=/^(live|retrying) · ([1-8]\/8)$/.exec(fleet);
  if(!joined)return '';
  return (joined[1]==='live'?'Fleet':'Reconnecting')+' · '+joined[2];
}

const sanitizeScene=source=>
  Object.fromEntries(CONTEXT_KEYS.filter(k=>typeof source?.[k]==='string').map(k=>[k,sanitizeLabel(source[k])]));

// ---------------------------------------------------------------------------
// Snapshot recovery & frame percentile math
// ---------------------------------------------------------------------------

function cleanEntry(item){
  if(!Array.isArray(item)||typeof item[1]!=='string'||!Object.hasOwn(events,item[1]))return null;
  return [clampInt(item[0]),item[1],sanitizeDetail(item[1],item[2])];
}

function computeP95Ms(buckets,totalFrames){
  const target=Math.ceil(totalFrames*0.95);
  for(let ms=0,sum=0;ms<buckets.length;ms++){
    sum+=buckets[ms];
    if(sum>=target)return ms;
  }
  return 0;
}

function recoverRecord(raw){
  if(!raw||raw.length>MAX_RAW_RECORD_CHARS)return;
  try{
    const parsed=JSON.parse(raw);
    if(!Number.isSafeInteger(parsed.start)||parsed.start<0||
      !Number.isSafeInteger(parsed.last)||parsed.last<parsed.start||parsed.last>MAX_TIMESTAMP_MS||
      !SESSION_STATUSES.has(parsed.status)||!Array.isArray(parsed.log)){
      return;
    }
    const copy={
      start:parsed.start,
      last:parsed.last,
      status:parsed.status,
      build:sanitizeBuildId(parsed.build),
      screen:sanitizeScreenSize(parsed.screen),
      log:parsed.log.slice(-historyEvents).map(cleanEntry).filter(Boolean),
      latest:cleanEntry(parsed.latest),
      before:Array.isArray(parsed.before)?parsed.before.slice(-BEFORE_ISSUE_COUNT).map(cleanEntry).filter(Boolean):[],
      scene:sanitizeScene(parsed.scene),
      atIssue:sanitizeScene(parsed.atIssue),
      trace:Array.isArray(parsed.trace)
        ?parsed.trace.slice(-historySeconds).filter(Boolean).map(sample=>({
          second:clampInt(sample.second),
          fps:clampInt(sample.fps),
          worst:clampInt(sample.worst),
          knots:clampInt(sample.knots),
        }))
        :[],
    };
    for(const key of ['scene','atIssue']){
      const {api,fallback}=parsed[key]||{};
      rendererContext(copy[key],api,fallback);
    }
    for(const key of METRIC_KEYS)copy[key]=clampInt(parsed[key]);
    return copy;
  }catch{}
}

// ---------------------------------------------------------------------------
// Session history recorder
// ---------------------------------------------------------------------------

export function playHistory({storage,now=Date.now,build,screen,start=now(),onEvent}){
  let current;
  let position=-1;
  let keep=true;
  let usable=!!storage;
  let dirty=false;
  let lastWrite=0;

  // Frame-timing accumulators (p95 histogram in 1 ms buckets up to 250+ ms).
  let frames=0;
  let ms=0;
  let sinceWrite=0;
  let skipFrame=true;
  let lastStall=-Infinity;
  const buckets=new Uint32Array(FRAME_BUCKET_CAP_MS+1);
  let traceSpan=0;
  let traceFrames=0;
  let traceWorst=0;

  try{keep=storage?.getItem(PREF_KEY)!=='no'}catch{usable=false}

  function readSlot(index){
    if(!usable)return;
    try{return recoverRecord(storage.getItem(slotKey(index)))}catch{usable=false}
  }

  function begin(timestamp=now()){
    current={
      build:sanitizeBuildId(build),
      screen:sanitizeScreenSize(screen),
      start:timestamp,
      last:timestamp,
      status:'open',
      log:[],
      latest:null,
      before:[],
      scene:{},
      atIssue:{},
      trace:[],
    };
    for(const key of METRIC_KEYS)current[key]=0;
    position=-1;
    buckets.fill(0);
    traceSpan=traceFrames=traceWorst=frames=ms=sinceWrite=0;
    skipFrame=true;
    lastStall=-Infinity;
    dirty=true;
  }

  function selectSlot(){
    // Prefer an empty slot, otherwise rotate the oldest non-active slot.
    // If every slot belongs to a live tab, keep this session in memory only.
    let oldest=Infinity;
    let choice=-1;
    for(let i=0;i<historySlots;i++){
      const previous=readSlot(i);
      if(!previous)return i;
      if(previous.status==='open'&&now()-previous.last<ACTIVE_TAB_TTL_MS)continue;
      if(previous.last<oldest){oldest=previous.last;choice=i}
    }
    return choice;
  }

  function checkpoint(){
    if(!dirty)return;
    const timestamp=now();
    current.last=Math.max(timestamp,current.start);
    current.frames=frames;
    current.duration=Math.round(ms/1000);
    if(frames)current.p95=computeP95Ms(buckets,frames);
    dirty=false;
    lastWrite=timestamp;
    sinceWrite=0;

    if(!keep||!usable)return;
    try{
      if(storage.getItem(PREF_KEY)==='no'){keep=false;begin();return}
      if(position>=0){
        const saved=readSlot(position);
        if(!saved){begin();return}
        if(saved.start!==current.start)position=-1;
      }
      if(position<0)position=selectSlot();
      if(position>=0)storage.setItem(slotKey(position),JSON.stringify(current));
    }catch{usable=false}
  }

  function updateCounters(type,value,text,timestamp){
    if(RESUME_EVENTS.has(type)){
      skipFrame=true;
      if(current.status!=='failed'||type==='ready'||type==='restored')current.status='open';
    }
    // Page suspension belongs in the timeline; keep the last playing fleet
    // mode in the scene summary even after that event scrolls out of the log.
    if(CONTEXT_KEYS.includes(type)&&!(type==='fleet'&&text==='away'))current.scene[type]=text;
    if(type==='ready')current.startup=clampInt(timestamp-start);
    if(type==='lost')current.losses++;
    if(type==='restored')current.recoveries++;
    if((type==='background'||type==='close')&&current.status!=='failed'){
      current.status=type==='close'?'closed':'hidden';
    }
    if(FATAL_EVENTS.has(type))current.status='failed';
    if(type==='jump')current.jumps++;
    if(type==='damage')current.impacts++;
    if(type==='boost')current.cans++;
    if(type==='catch'){current.hauls++;current.shrimp+=clampInt(value)}
    if(type==='sold')current.sales+=clampInt(value);
  }

  function event(type,value='',when=now()){
    if(!Object.hasOwn(events,type))return;
    const age=clampInt((when-current.start)/1000);
    if(type==='background'&&(current.status==='closed'||current.status==='hidden'))return;
    if(type==='resume'&&current.log.at(-1)?.[1]==='resume')return;

    const previousIssue=current.latest;
    const text=sanitizeDetail(type,String(value));
    // Collapse repeated identical issues (e.g. per-frame render exceptions).
    if(ISSUE_EVENTS.has(type)&&previousIssue&&previousIssue[1]===type&&previousIssue[2]===text&&
      age-previousIssue[0]<ISSUE_DEDUP_SEC&&(type!=='lost'||current.losses>current.recoveries)){
      return;
    }

    updateCounters(type,value,text,when);

    const item=[age,type,text];
    if(ISSUE_EVENTS.has(type)){
      current.issues++;
      current.latest=item;
      current.atIssue={...current.scene};
      current.before=current.log.filter(row=>!isIssue(row[1])).slice(-BEFORE_ISSUE_COUNT);
    }
    if(current.log.length>=historyEvents){
      current.log.shift();
      current.dropped++;
    }
    current.log.push(item);
    dirty=true;

    if(ISSUE_EVENTS.has(type)||IMMEDIATE_FLUSH_EVENTS.has(type)||when-lastWrite>EVENT_FLUSH_INTERVAL_MS){
      checkpoint();
    }
    if(onEvent)try{onEvent(item)}catch{/* External reporting is optional. */}
  }

  function frame(elapsedMs,knots){
    if(!Number.isFinite(elapsedMs)||elapsedMs<=0)return;
    if(current.status!=='open')return;
    if(skipFrame){skipFrame=false;return}

    frames++;
    ms+=elapsedMs;
    sinceWrite+=elapsedMs;

    // Emit one rolling trace sample per second rather than logging every frame.
    traceSpan+=elapsedMs;
    traceFrames++;
    traceWorst=Math.max(traceWorst,elapsedMs);
    if(traceSpan>=TRACE_WINDOW_MS){
      if(current.trace.length===historySeconds)current.trace.shift();
      current.trace.push({
        second:Math.round(ms/1000),
        fps:Math.round(traceFrames*1000/traceSpan),
        worst:clampInt(traceWorst),
        knots:clampInt(knots),
      });
      traceSpan=traceFrames=traceWorst=0;
    }

    current.peak=Math.max(current.peak,clampInt(elapsedMs));
    buckets[Math.min(Math.ceil(elapsedMs),FRAME_BUCKET_CAP_MS)]++;
    if(elapsedMs>SLOW_FRAME_MS)current.slow++;
    if(elapsedMs>=STALL_FRAME_MS){
      const timestamp=now();
      current.stalls++;
      if(timestamp-lastStall>STALL_COOLDOWN_MS){
        lastStall=timestamp;
        event('stall',clampInt(elapsedMs)+' ms');
      }
    }
    current.top=Math.max(current.top,clampInt(knots));
    dirty=true;
    if(sinceWrite>=FRAME_FLUSH_INTERVAL_MS)checkpoint();
  }

  function list(){
    checkpoint();
    const saved=[];
    if(keep&&usable){
      for(let i=0;i<historySlots;i++){
        if(i===position)continue;
        const record=readSlot(i);
        if(record)saved.push(record);
      }
    }
    return [current,...saved.sort((a,b)=>b.start-a.start)];
  }

  function split(){
    // Re-enabling online reports starts a fresh segment without sending
    // anything recorded while sharing was off, while keeping local history.
    event('close');
    begin();
    event('start');
  }

  function forget(){
    if(storage){
      try{
        for(let i=0;i<historySlots;i++)storage.removeItem(slotKey(i));
        usable=true;
      }catch{usable=false}
    }
    begin();
  }

  function retain(on){
    if(on&&!keep)begin();
    keep=!!on;
    try{storage?.setItem(PREF_KEY,keep?'yes':'no')}catch{usable=false}
    if(!keep)forget();
    else{dirty=true;checkpoint()}
  }

  function changed(key,value){
    if(key===PREF_KEY){
      const next=value!=='no';
      if(next!==keep){keep=next;begin()}
    }else if(key===null||key===slotKey(position)&&value===null){
      // Clearing history in another tab must never restore stale data.
      if(key===null)keep=true;
      begin();
    }else{
      return false;
    }
    return true;
  }

  begin(start);
  event('start','',start);

  return {
    event,frame,checkpoint,list,forget,retain,changed,split,
    get current(){return current},
    get persistent(){return keep&&usable&&position>=0},
    get enabled(){return keep},
    get writable(){return usable},
  };
}

// ---------------------------------------------------------------------------
// Simulation state observer
// ---------------------------------------------------------------------------

// Sample coarse transitions from the simulation. Never records key streams,
// player identity, room credentials, media, toast text, or coordinates.
export function observePlay(log,membership){
  const last={hits:0,fire:0,flare:false,aboard:false};
  const mark=(type,value)=>{
    if(last[type]===value)return;
    last[type]=value;
    if(value!=='')log.event(type,value);
  };
  let elapsed=1;

  return (dt,boat,trip,area,weather,quality,view,fire)=>{
    log.frame(dt*1000,Math.abs(boat.speed)*MPS_TO_KNOTS);
    elapsed+=dt;
    if(elapsed<OBSERVE_INTERVAL_SEC)return;
    elapsed=0;

    // A new local log can start mid-trip while the boat keeps its room berth.
    if(!log.current.scene.fleet&&membership){
      const mode=membership();
      if(mode)log.event('fleet',mode);
    }

    mark('state',boat.disabled?'Adrift':trip.active?'Shrimping':'Driving');
    mark('view',view);
    mark('region',area||'Open water');
    mark('weather',weather);
    mark('quality',quality);
    if(boat.wreck&&fire)mark('effects',fire.report().state);
    mark('rig',boat.hp+' hp');
    mark('line',!trip.active?'':trip.borrowed?'Guest':'Own poles');
    mark('poles',trip.active?String(trip.poles.length):'');

    if(last.phase!==trip.phase){
      last.phase=trip.phase;
      const phaseEvent=PHASE_EVENTS[trip.phase];
      if(phaseEvent)log.event(phaseEvent);
    }
    if(boat.snags>last.hits){
      log.event('damage',(DAMAGE_CAUSES[boat.hitCause]||'Gear')+' · '+boat.snags+'/3');
    }
    if(boat.snags===0&&last.hits>=3)log.event('repair');
    if(boat.wreck===1&&last.fire!==1)log.event('fire');
    if(boat.wreck===2&&last.fire!==2)log.event('blast');
    if(!last.flare&&boat.flareAge>=0)log.event('flare');
    if(!last.aboard&&boat.boarded)log.event('rescue');

    last.flare=boat.flareAge>=0;
    last.hits=boat.snags;
    last.fire=boat.wreck;
    last.aboard=boat.boarded;
  };
}

// ---------------------------------------------------------------------------
// Human-readable report formatting
// ---------------------------------------------------------------------------

export function statusOf(run,current=false,now=Date.now()){
  if(run.status==='failed'){
    if(run.latest?.[1]==='crash')return 'Game stopped';
    if(run.latest?.[1]==='restoreFail')return 'Restore failed';
    return 'Failed to load';
  }
  if(run.losses>run.recoveries)return 'Graphics lost';
  if(run.status==='closed')return 'Closed';
  if(run.status==='hidden')return 'Backgrounded';
  if(current)return 'This session';
  return now-run.last>ACTIVE_TAB_TTL_MS?'No closing event':'Recently active';
}

export function duration(seconds){
  const whole=Math.floor(seconds);
  return Math.floor(whole/60)+':'+String(whole%60).padStart(2,'0');
}

export function line(item){
  const [at,kind,detail]=item;
  return duration(at)+' '+events[kind]+(detail?' · '+detail:'');
}

export function summaryOf(run){
  const scene=run.latest?run.atIssue:run.scene;
  const recent=run.latest
    ?run.before
    :run.log.filter(row=>!LIFECYCLE_EVENTS.has(row[1])).slice(-SUMMARY_RECENT_COUNT);
  const frameLine=run.frames
    ?run.p95+(run.p95===FRAME_BUCKET_CAP_MS?'+':'')+' ms p95 · '+run.slow+' slow frames · '+run.peak+' ms peak'
    :'No frame sample';

  return [
    'Trip report · '+run.build+(run.screen?' · '+run.screen:''),
    Object.values(sanitizeScene(scene)).join(' · '),
    duration(run.duration)+' underway · '+run.top+' kt · '+run.shrimp+' shrimp',
    (run.startup?run.startup+' ms start':'No first frame')+' · '+frameLine,
    run.issues+' issues · '+run.losses+' graphics losses · '+run.recoveries+' restored',
    ...recent.map(line),
    ...(run.latest?['Latest issue · '+line(run.latest)]:[]),
  ].filter(Boolean).join('\n');
}
