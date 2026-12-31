// Keep recovery independent from Three and the rest of the game graph.
// If even this file fails, the HTML has a delayed plain reload link.
const $=id=>document.getElementById(id);
const curtain=$('loading'),help=$('launchHelp'),retry=$('reloadGame');
const title=$('startTitle'),detail=$('startDetail'),warning=$('startWarning');
const timeout=14000;
let timer,ready=false;
const pending=[];
let journal;
function disableHistory(){
  journal=null;boot.observer=null;pending.length=0;
  $('openHistory').hidden=$('startHistory').hidden=true;
  console.warn('Play history unavailable');
}
function record(type,value){
  // Capture the active backend now. Replaying a queued loss after recovery
  // must not attribute it to the replacement renderer.
  const api=document.documentElement.dataset.renderer;
  if(journal){
    try{journal.record(type,value,undefined,api)}catch{disableHistory()}
  }else if(journal===undefined&&pending.length<24)pending.push([type,value,Date.now(),api]);
}
const boot={hide,wait,lost,restoreFailed,graphics,crash,record};
const query=new URLSearchParams(location.search);
const testing=query.has('benchmark');
const embedded=window.parent!==window&&query.has('paper');
// The First Light parent already draws the cover while its game loads.
if(!embedded)curtain.classList.add('showCover');
if(testing)journal=null;
else import('./history.js').then(({setupHistory})=>{
  journal=setupHistory(boot);
  boot.observer=(...args)=>{
    try{journal.observer(...args)}catch{disableHistory()}
  };
  for(const entry of pending)journal.record(...entry);
  pending.length=0;
}).catch(disableHistory);

window.addEventListener('error',e=>record('error',e));
window.addEventListener('unhandledrejection',e=>record('promise',e.reason));
window.addEventListener('online',()=>record('connection','Online'));
window.addEventListener('offline',()=>record('connection','Offline'));
document.addEventListener('visibilitychange',()=>record(document.hidden?'background':'resume'));
window.addEventListener('pagehide',e=>record(e.persisted?'background':'close'));
window.addEventListener('pageshow',e=>{if(e.persisted)record('resume')});
if(document.wasDiscarded)record('discard');
function hide(){
  if(!ready){ready=true;record('ready')}
  clearTimeout(timer);
  help.hidden=true;
  curtain.hidden=true;
}
// The graphics came back while the game was still loading.
function wait(){
  clearTimeout(timer);
  help.hidden=true;
  timer=setTimeout(slow,timeout);
}
function explain(label,text,trip=false,allow=true){
  clearTimeout(timer);
  title.textContent=label;
  detail.textContent=text;
  warning.hidden=!trip;
  if(trip&&boot.tripKept?.())warning.textContent='After restarting you can resume from the last save.';
  retry.hidden=!allow;
  retry.textContent=trip?'Restart trip':'Try again';
  curtain.hidden=false;help.hidden=false;
}
function slow(){
  if(!curtain.hidden)record('slow');
  if(!curtain.hidden)explain('Still loading','Check your connection. You can keep waiting or reload the game.');
}
function lost(){
  record('lost');
  explain('Graphics paused','Waiting for this browser to restore the water and boat.',false,false);
  timer=setTimeout(()=>explain('Graphics are still paused',
    'Keep waiting to save the trip, or start again. If it keeps happening, try Safari or Chrome.',true),timeout);
}
// A stopped frame may be a game bug. Offer a fresh start on WebGL 2
// without learning a preference or resuming a partial time step.
function offerRestart(){
  const button=$('restartGraphics');
  if(!button||testing)return; // an older page can still run this module
  if(document.documentElement.dataset.renderer!=='g')return;
  const target=new URL(location.href);
  target.searchParams.set('renderer','webgl2');
  button.textContent='Restart in WebGL 2';
  button.onclick=()=>{
    record('retry');
    location.replace(target.href);
  };
  button.hidden=false;
}
function restoreFailed(error){
  record('restoreFail',error);
  explain('Graphics couldn’t restart','Restart the trip to get back on the water. If this happens again, try closing other tabs first.',true);
  offerRestart();
}
function crash(error){
  record('crash',error);
  explain('The game stopped',journal?'You can save a session report in Play history before restarting.':
    'Restart the game to get back on the water.',true);
  offerRestart();
}
function failed(error){
  record('startFail',error);
  explain('The game didn’t load','Check your connection and try again. A game file may be missing.');
}
function graphics(error){
  record('graphics',error);
  explain('Graphics couldn’t start','Try again in Safari or Chrome with hardware acceleration on. If you’re in another app, use Open in Browser.');
}
help.hidden=true;help.classList.add('managed');
retry.href=location.href;
retry.onclick=e=>{e.preventDefault();record('retry');location.reload()};
timer=setTimeout(slow,timeout);
async function graphicsPort(onFault,world){
  // Only an explicit backend leaves Auto. Old Classic links and pages
  // without a choice use the same automatic selection.
  const name=query.get('renderer');
  const automatic=name!=='webgpu'&&name!=='webgl2';
  if(automatic)document.documentElement.dataset.autoRenderer='true';
  let shared;
  try{
    shared=await import('./gpu/play.js');
    return await shared.openGame(automatic?'a':name==='webgpu'?'g':'f',onFault);
  }catch(error){
    // A missing shared module can reject both imports. Wait for the
    // world before reporting, so its own failure can ask for a reload.
    if(world)await world;
    onFault?.(error);
    // A missing module failed before any adapter or device check.
    if(!shared)throw error;
    // The comparison records its own unavailable row.
    if(!testing)graphics(error);
    return null;
  }
}
// Fetch the selected crew alongside the world. Leave the original rig
// in place if a model cannot load or both seats opt out.
async function wardrobe(){
  const transfer=new AbortController();
  async function fit(){
    const {crewChoice}=await import('./crew/skipper.js');
    if(!crewChoice(query,'skipper')&&!crewChoice(query,'angler'))return;
    const {loadCrew,crewLoader}=await import('./crew/crew-study.js');
    return loadCrew(query,crewLoader(transfer.signal));
  }
  let deadline;
  try{
    // Give the optional transfer its own deadline. The world and the
    // original crew can finish loading independently.
    return await Promise.race([fit(),new Promise((_,reject)=>{deadline=setTimeout(reject,timeout)})]);
  }catch{
    transfer.abort();
    boot.crewUnavailable=true;
    console.warn('Crew unavailable. Using the original outfits.');
  }finally{clearTimeout(deadline)}
}
let opening;
async function launch(){
  if(testing)return (await import('./benchmark.js')).benchmark(boot,graphicsPort);
  // The cover's frame also loads the title film, landings and missions.
  const progress=(stage,source)=>{
    if(embedded)window.parent.postMessage({type:'creek-progress',stage,source},location.origin);
  };
  // The cover and same-origin game share a main thread. Give the browser
  // a paint between expensive parts of world construction.
  progress('boot');
  if(embedded){
    // V2 watches script progress in this frame. The module graph alone
    // can exhaust the browser's first 250 resource timing slots.
    try{performance.setResourceTimingBufferSize?.(1024)}catch{}
    boot.paint=()=>document.hidden?undefined:new Promise(done=>requestAnimationFrame(()=>setTimeout(done,0)));
    // Early worker messages must not hide a stalled module download.
    let building=false;
    boot.stage=(stage,source)=>{
      if(stage==='basin')building=true;
      progress(stage,source);
      // The first drawing can hold the page, and the browser needs two frames to
      // put the new words on screen before that.
      return stage==='draw'?Promise.resolve(boot.paint()).then(boot.paint):boot.paint();
    };
    const version=document.querySelector('meta[name=build]')?.content;
    const coast=document.querySelector('meta[name=coast]');
    const identity=coast&&{key:coast.content,seed:Number(coast.dataset.seed)};
    const update=stage=>{if(building)progress(stage)};
    // The worker watchdog starts inside prepareBasin. Bound the optional
    // import itself, and never start a late worker after falling back.
    let deadline;
    boot.coast=Promise.race([
      import('./prepare-basin.js'),
      new Promise(resolve=>{deadline=setTimeout(resolve,3000)})
    ]).finally(()=>clearTimeout(deadline)).then(m=>m?.prepareBasin(version,update,identity)).catch(()=>null);
  }
  const world=import('./main.js').then(module=>{progress('world');return module});
  opening=graphicsPort(undefined,world);
  const [{start},port,{makeSounder},film,crew,missions]=await Promise.all([
    world,opening,
    import('./sounder.js'),
    embedded?import('./first-light.js'):null,
    wardrobe(),
    // The game opens without missions if this one doesn't load.
    embedded?import('./finder/missions.js').catch(()=>null):null
  ]);
  if(!port)return;
  // The film starts well after this. Fetching the recording any sooner
  // takes bandwidth from the game files and the crew on a phone.
  if(embedded){
    // Let the browser buffer the same element the mixer will play. Direct
    // links to the rig, a landing or the helm never fetch the recording.
    const recording=window.frameElement?.dataset.song;
    if(recording){
      const song=new Audio();
      // The cover asks for it once the film's first shot is up.
      song.preload='none';
      song.src=recording;
      boot.opening={song};
    }
  }
  if(crew)boot.styleCrew=crew;
  if(missions)boot.mountMissions=missions.mountMissions;
  await start(boot,port,makeSounder,film?.firstLight);
}
launch().catch(e=>{
  failed(e);
  console.error('Game startup failed',e);
  // Nobody will draw with it now, and another try needs the memory.
  opening?.then(port=>port?.close(),()=>{});
});
