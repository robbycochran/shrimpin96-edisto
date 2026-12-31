// @ts-check
// The animation callback covers CPU time through render submission. A late
// frame can also mean the GPU missed a present. Keep both signals, including
// the cadence of a capped display, without treating vsync waits as CPU work.
const windowMs=650; // milliseconds of actual driving
const rank=(sorted,p)=>sorted[Math.ceil(p*sorted.length)-1];

// The numbers that decide how Performance looks on a phone, and how sharp a
// lean Fidelity is, in one place so the look tests can try others. Only their
// pages set lookTuning, before the game loads. The public game has nothing that does.
export const settings={
  pixels:1.46,       // starting drawing density on a small phone
  leanPixels:1.7,    // Fidelity's density with its native look off
  mirror:.55,        // reflection size, as a share of the picture's width
  mirrorHolds:1,     // frames a still reflection may be reused
  shadows:1,         // shadow map size, as a share of full
  rain:1,            // share of the rain streaks
  cloudSamples:17,
  spoutSamples:21,
  fireSamples:27,
  sprayDrops:568,
  oysterNear:9,      // metres to the full oyster shells
  oysterMid:24       // metres to the simpler ones
};
export function setting(name){
  const tried=/** @type {{lookTuning?:Record<string,number>}} */(globalThis).lookTuning?.[name];
  return typeof tried==='number'&&tried>0&&Number.isFinite(tried)?tried:settings[name];
}

// Start by reducing reflection cost without softening the main view.
// A lower setting never removes the sky, shoreline or wake from the water.
const budgets=[
  {ratio:1,mirror:setting('mirror'),holds:setting('mirrorHolds'),shadows:setting('shadows'),rain:setting('rain')},
  {ratio:1,mirror:.46,holds:2,shadows:1,rain:1},
  {ratio:.86,mirror:.46,holds:2,shadows:.5,rain:1},
  {ratio:.68,mirror:.42,holds:2,shadows:.5,rain:.56}
];

// Performance is stored as auto, its name before there were two choices.
// High locks the detail for tests and comparisons. It is never saved.
export const qualities=['auto','fidelity','high'];
// The pace Performance protects. A 60 Hz screen can miss one frame in twelve.
export const smoothRate=55;
const qualityKey='shrimpin96.quality';
export function readQuality(host=window){
  try{
    const value=host.localStorage.getItem(qualityKey);
    // High used to be the sharpest choice in the menu. The retired
    // Performance and Battery saver choices also become Performance.
    if(value==='fidelity'||value==='high')return 'fidelity';
  }catch{}
  return 'auto';
}
export function saveQuality(value,host=window){
  if(value!=='auto'&&value!=='fidelity')return false;
  try{
    host.localStorage.setItem(qualityKey,value);
    host.localStorage.removeItem?.(startKey);
    return true;
  }catch{return false}
}

// Costly looks start in Fidelity. Each is chosen as the shaders are built, so
// changing one restarts the game. Clouds and rolling wakes are shared.
// ?haze=on or off compares one look, ?looks=on or off the Fidelity set. A
// benchmark runs Performance.
// These start off even with ?looks=on. Pick one by name in the link
// or on the Graphics page to turn it on.
export const parked=['cockpit','plotter','sheet','spraylight','plankton','patrol','rolling','helmwear','windshield','castfocus','wildfocus'];
// A level such as ?salt=.6 is no choice between on and off. The replay
// tools use looks=off for Performance. Keep shared clouds and resolution
// independent of the Fidelity bundle so those runs match real trips.
function linked(id,query){
  const [own,all]=[id,'looks'].map(name=>['on','off'].find(v=>v===query.get(name)));
  if(id==='native'||id==='cumulus')return own;
  return own??(all==='on'&&parked.includes(id)?undefined:all);
}
// The same rule drives shader selection and the Graphics checkboxes.
export const lookAvailable=(id,quality)=>id==='cumulus'||id==='rolling'||quality==='fidelity';
export function look(id,host=/** @type {Window & typeof globalThis} */(globalThis)){
  const query=new URLSearchParams(host.location?.search);
  const pick=linked(id,query);
  if(pick)return pick==='on';
  return lookAvailable(id,query.has('benchmark')?'auto':readQuality(host))&&!lookLeft(id,host);
}
// The long bow lamp and brighter moon help every player see at night, so they
// are in both qualities. ?nightlight=off builds the shaders without them, to time
// one against the other. Change the word here to leave them out for everyone.
export const nightLightOn=(host=/** @type {Window & typeof globalThis} */(globalThis))=>
  (new URLSearchParams(host.location?.search).get('nightlight')??'on')!=='off';
export const nightLight=nightLightOn();
// Set while a start with the looks is unproven. Choosing a quality clears it.
export const startKey='shrimpin96.looks';

// A phone can run out of memory building shaders and lose the whole page.
// Guard shared looks and Fidelity alike until 20 seconds under way. Leaving
// the page is fine unless the player is looking at the retry panel. Any note
// counts as a failed start. The replays read it to see what loaded: '1' for
// Fidelity's looks, 'sky' for shared looks alone.
export function failedLookStart(){
  try{return !!localStorage.getItem(startKey)}catch{return false}
}
export function watchLookStart(note='1'){
  const storage=run=>{try{return run(localStorage)}catch{}};
  if(failedLookStart()){
    document.documentElement.dataset.looks='off';
    return;
  }
  let watching=true,seconds=0;
  const clear=()=>storage(s=>s.removeItem(startKey));
  const leave=()=>{if(!document.getElementById('launchHelp')?.checkVisibility({visibilityProperty:true}))clear()};
  const mark=()=>{
    if(document.hidden)leave();
    else storage(s=>s.setItem(startKey,note));
  };
  function settle(){
    if(watching)clear();
    watching=false;
    document.removeEventListener('visibilitychange',mark);
    removeEventListener('pagehide',leave);
  }
  mark();
  document.addEventListener('visibilitychange',mark);
  addEventListener('pagehide',leave);
  return {
    advance(dt){if(watching&&(seconds+=dt)>20)settle()},
    stop(failed=false){
      failed||=watching&&!document.hidden;
      settle();
      if(failed)storage(s=>s.setItem(startKey,note));
    }
  };
}

// The ones a player can leave out, as the Graphics page names them. In every
// list of looks each has its own line, so two new ones can merge cleanly. Put
// yours beside the looks it belongs with, not at the end.
export const looks={
  native:'Every screen pixel',
  haze:'Sky-matched haze',
  salt:'Dried salt',
  reflections:'Hull reflections',
  tracks:'Dock lamps on the water',
  plankton:'Glow in the wake',
  ripples:'Wind ripples',
  splash:'Landing splash',
  backlight:'Sunlit spray',
  spraylight:'Boat lights on the spray',
  foam:'Lacy foam',
  rolling:'Rolling stern wake',
  swash:'Beach foam',
  cumulus:'Changing clouds',
  squall:'Squall shadows',
  sheet:'Sheets of rain',
  midges:'Midges at dusk',
  finder:'Depth on the boat’s screens',
  plotter:'Light from the plotter',
  mud:'Wet mud',
  sand:'Ripples and tracks in the sand',
  reef:'Real oyster shells',
  lap:'Foam at the oysters',
  slap:'Wakes at the pilings',
  waterline:'Hull waterline',
  floatwake:'Water around objects and wildlife',
  foliage:'Truer trees and marsh',
  crowns:'Sunlit trees',
  lights:'Deck lights',
  patrol:'Patrol lights',
  docks:'Dock lights',
  helmwear:'Worn wheel and gauge glass',
  windshield:'Rain on the windshield',
  cockpit:'Cockpit materials',
  fiberglass:'Fiberglass hull',
  relief:'Siding, seams and grain',
  hull:'Hull under water',
  castfocus:'Focus from reel to cork',
  wildfocus:'Wildlife camera focus',
  lens:'Film and glare',
  contact:'Contact shade',
  sunlight:'Strong sunlight',
  steady:'Smooth motion'
};
const leftKey='shrimpin96.looksOff',addedKey='shrimpin96.looksOn';
export function lookLeft(id,host=window){
  const rests=parked.includes(id);
  try{return (host.localStorage.getItem(rests?addedKey:leftKey)??'').split(' ').includes(id)!==rests}catch{return rests}
}
// What the player asked for, whichever quality is running.
export function lookWanted(id,host=window){
  return (linked(id,new URLSearchParams(host.location?.search))??(lookLeft(id,host)?'off':'on'))==='on';
}
// Remember which looks to leave out and which parked ones to add. A choice in
// the link would win, so take it off. Without storage the link has to carry the
// choice instead.
export function saveLooks(url,wanted,host=window){
  const changed=Object.keys(looks).filter(id=>!wanted[id]!==parked.includes(id));
  const left=changed.filter(id=>!wanted[id]),added=changed.filter(id=>wanted[id]);
  let saved=true;
  try{
    host.localStorage.setItem(leftKey,left.join(' '));
    host.localStorage.setItem(addedKey,added.join(' '));
  }catch{saved=false}
  url.searchParams.delete('looks');
  for(const id of Object.keys(looks)){
    if(['on','off'].includes(url.searchParams.get(id)??''))url.searchParams.delete(id);
    if(!saved&&changed.includes(id))url.searchParams.set(id,wanted[id]?'on':'off');
  }
}

// What the trip looks shot on. Both draw over the finished frame, so a change
// needs no restart. Fidelity only, and off until someone picks one.
// ?picture=film, vhs or off compares them.
export const pictures=['off','film','vhs'];
const pictureKey='shrimpin96.picture';
export function readPicture(host=/** @type {Window & typeof globalThis} */(globalThis)){
  const query=new URLSearchParams(host.location?.search);
  const plain=query.has('benchmark')||readQuality(host)!=='fidelity'||host.document?.documentElement.dataset.looks==='off';
  return plain&&!pictures.includes(query.get('picture')??'')?'off':pictureWanted(host);
}
// The player's pick, whichever quality is running.
export function pictureWanted(host=/** @type {Window & typeof globalThis} */(globalThis)){
  const known=value=>pictures.includes(value??'')?value:undefined;
  let saved;
  try{saved=host.localStorage.getItem(pictureKey)}catch{/* Start clean. */}
  return known(new URLSearchParams(host.location?.search).get('picture'))??known(saved)??'off';
}
export function savePicture(value,host=window){
  try{if(value==='off')host.localStorage.removeItem(pictureKey);else host.localStorage.setItem(pictureKey,value)}catch{/* Keep the current session. */}
}

// The data overlay comes back after a restart, so two runs can be compared.
const dataKey='shrimpin96.graphicsData';
export function readData(host=window){
  try{return host.localStorage.getItem(dataKey)==='on'}catch{return false}
}
export function saveData(on,host=window){
  try{if(on)host.localStorage.setItem(dataKey,'on');else host.localStorage.removeItem(dataKey)}catch{/* Keep the current session. */}
}

// Mist, light rays and lamp glow come with Fidelity. A player's own pick wins
// until the next change of quality. The LCD is a color, so quality leaves it.
export const plainNight={lcd:'off',glow:false,air:'off'};
export const nightFor=rich=>rich?{glow:true,air:'rays'}:{glow:false,air:'off'};
const nightKey='shrimpin96.night';
/** @type {Record<string,any[]>} */
const nightPicks={lcd:['off','amber','mint','ice'],glow:[true,false],air:['off','mist','rays']};
function savedNight(host){
  try{
    const row=JSON.parse(host.localStorage.getItem(nightKey))??{};
    return Object.fromEntries(Object.entries(nightPicks).filter(([k,all])=>all.includes(row[k])).map(([k])=>[k,row[k]]));
  }catch{return {}}
}
// After a failed start the costly ones stay off, even if picked by hand.
export function readNight(host=/** @type {Window & typeof globalThis} */(globalThis)){
  const failed=host.document?.documentElement.dataset.looks==='off';
  return {...plainNight,...nightFor(look('mist',host)),...savedNight(host),...(failed?nightFor(false):{})};
}
// A new quality forgets the picks made under the old one.
export function saveNight(change,fresh=false,host=window){
  const saved=savedNight(host),kept=fresh?{lcd:saved.lcd}:saved;
  try{host.localStorage.setItem(nightKey,JSON.stringify({...kept,...change}))}catch{/* Keep the current session. */}
}

// The cover, landings and trailer draw behind the paper at the lowest cost.
export const menuBudget=budgets[3];

// Search for the sharpest setting that delivers the target cadence.
// Keep only a proven starting level, never a frame log.
// The two backends have different costs. A fallback gets its own key.
export function motionControl(host,api,{sharp=false,sharpSteps=sharp?1:0,resolutionKey='',resumeBase=false,mobile=true,compare=undefined}={}){
  const landscape=host.innerWidth>host.innerHeight;
  // A phone and a desktop window have different pixel caps.
  const prefix='shrimpin96.auto.1.'+(mobile?'touch.':'desktop.');
  const oldKey=prefix+api+(landscape?'.wide':'.tall');
  // The old negative tier represented one fixed phone setting. Use a
  // viewport-specific key for the expanded resolution ladder.
  const key=resolutionKey?oldKey+'.pixels.'+resolutionKey:oldKey;
  const best=-sharpSteps;
  let saved=0;
  try{
    const value=host.localStorage.getItem(key);
    const level=Number(value);
    if(value!==null&&String(level)===value&&Number.isInteger(level)&&level>=best&&level<=3)saved=level;
    else if(key!==oldKey){
      const previous=host.localStorage.getItem(oldKey);
      if(/^[1-3]$/.test(previous))saved=Number(previous);
    }
  }catch{}
  // Reopen a lost graphics device at a proven normal budget before
  // retrying larger allocations. Reduced tiers retain their choice.
  let level=resumeBase&&saved<0?0:saved,trial=null,held=0,confirmed=0,backoff=resumeBase?16:4,blocked=0;
  function start(to,fps,tail,limited=false){
    trial={from:level,fps,tail,limited,interrupted:false};
    held=confirmed=0;
    level=to;
    return level;
  }
  // Driving observations cover 1.3 seconds of delivered frames and late presents.
  function observe(fps,tail=0,busy=0,underway=true){
    // Summing equal steps in seconds can land a hair under the target.
    // Normalize only floating-point noise before scoring and saving a trial.
    if(Math.abs(fps-smoothRate)<1e-9)fps=smoothRate;
    const slow=fps<smoothRate||tail>22;
    const capped=fps>28&&fps<32&&tail<37&&busy<25;
    // The renderer-selection policy uses its original coarse tiers. A
    // resolution probe that fails before settling must not teach it stress.
    if(underway&&!(trial&&level<0))compare?.(fps,tail,Math.max(-1,level),capped,landscape);
    if(trial){
      const before=trial;
      const sharper=level<before.from;
      const gain=fps>=before.fps*1.08||(!slow&&(tail<before.tail*.8||before.fps<smoothRate));
      const lost=before.limited?fps<before.fps*.95:slow;
      if(before.interrupted){
        trial=null;
        level=before.from;
        return level;
      }
      if(sharper?lost:!gain){
        // A return from High or a cheaper mirror can still miss a
        // refresh. Compare against the original pace.
        if(!sharper&&level<2){
          level++;
          return level;
        }
        level=before.from;
        trial=null;
        if(sharper)backoff=Math.min(48,backoff*2);
        else blocked=before.fps;
        return level;
      }
      trial=null;
      blocked=0;
      if(sharper){
        backoff=4;
        if(before.limited&&slow)blocked=fps;
      }
    }
    // An unchanged 30 Hz cap or CPU limit should not keep cutting pixels.
    if(blocked&&(fps<blocked*.85||fps>blocked*1.15))blocked=0;
    // Include a phone that started this trip at a remembered level 1.
    if(slow&&!blocked&&level<3&&(!capped||level<2)){
      const next=capped?2:level+1;
      return start(next,fps,tail);
    }
    // A remembered setting can become unnecessary on a CPU-bound trip.
    // Even below 60, test sharper detail if cuts stopped helping.
    if(level===3&&slow&&!blocked)blocked=fps;
    const limited=slow&&(capped||!!blocked);
    held++;
    confirmed=!slow||level<saved?confirmed+1:0;
    if(confirmed===4&&level!==saved){
      saved=level;
      try{host.localStorage.setItem(key,String(level))}catch{}
    }
    // Retry detail gradually. Double the wait after a failed increase.
    // This also lets a phone entering Low Power Mode regain its detail.
    // A capped device may reclaim normal detail. Only try extra pixels
    // if full resolution has sustained the target without missing frames.
    // Mobile gets a longer observation between extra-resolution trials,
    // so a short cool burst does not immediately select native density.
    const required=mobile&&level<0&&resolutionKey?6:4;
    const ready=!slow&&(level>0||confirmed>=required);
    if(level>best&&held>=backoff&&(ready||limited&&level>0))return start(level-1,fps,tail,limited);
    return level;
  }
  function pause(){
    held=confirmed=0;
    if(trial)trial.interrupted=true;
  }
  return {landscape,observe,pause,get level(){return level}};
}

export function governor(mode='auto',motion=null){
  const periodMs=motion?2*windowMs:windowMs;
  const fidelity=mode==='fidelity';
  const intervals=new Float32Array(160),busy=new Float32Array(160);
  let count=0,measured=0,elapsed=0,underwayMs=0,hot=0,cool=0,hold=0,wait=2600,raised=Infinity;
  /** @type {{level:number,p90Busy:number,p90Frame:number,refreshMs:number,fps:number}} */
  const result={level:motion?.level??0,p90Busy:0,p90Frame:0,refreshMs:1000/60,fps:0};
  function reset(){
    count=elapsed=underwayMs=hot=cool=hold=0;
    motion?.pause();
  }
  function step(level){
    hold=level<result.level?2600:1800;
    hot=cool=0;
    result.level=level;
    return true;
  }
  // Feed matching interval and work samples. No allocation or sorting on
  // the ordinary frame. Clear partial windows after background pauses.
  function sample(interval,work,underway=true){
    if(!(interval>0&&interval<250&&work>=0&&work<250)){
      reset();
      return false;
    }
    intervals[count]=interval;
    busy[count++]=work;
    elapsed+=interval;
    if(underway)underwayMs+=interval;
    if(count<intervals.length&&(elapsed<periodMs||count<10))return false;
    const frames=intervals.subarray(0,count).sort(),times=busy.subarray(0,count).sort();
    result.fps=1000*count/elapsed;
    measured++;
    const dt=elapsed;
    // A brief throttle tap at the end of an idle window cannot qualify it.
    const cruising=underwayMs>=.8*dt;
    count=elapsed=underwayMs=0;
    const fast=rank(frames,.3),slow=rank(frames,.9),cost=rank(times,.9);
    // The fast end of a regular trace estimates the refresh interval.
    // A stable 30 Hz cap with spare time is common in Low Power Mode.
    // Penalize irregular missed frames, not a perfectly paced 30 Hz panel.
    const capped=fast>=29&&slow<37&&slow-rank(frames,.1)<5&&cost<25;
    const target=fidelity?1000/24:motion?1000/60:capped?1000/30:fast<9.6?1000/120:fast<13.8?1000/90:1000/60;
    result.p90Busy=cost;
    result.p90Frame=slow;
    result.refreshMs=target;
    // A single scene-entry or resize stall must not decide a trial.
    // Keep the untrimmed rate in the HUD and the timing record.
    const last=frames.length-1,rate=1000*last/(dt-frames[last]);
    if(motion){
      const level=motion.observe(rate,slow,cost,cruising);
      if(level===result.level)return false;
      result.level=level;
      return true;
    }
    if(mode==='high')return false;
    hold-=dt;raised+=dt;
    // Fidelity aims for 24 fps and cuts below 22, since a steady 24 can
    // measure a little under. 56 ms allows four refreshes at 75 Hz.
    const pressed=fidelity?cost>31||slow>56||rate<22:cost>target*.78||slow>target*1.43;
    hot=pressed?hot+1:0;
    // Ask for 30 fps before adding detail back.
    const spare=fidelity?cost<24&&slow<35:cost<target*.5&&slow<target*1.17;
    cool=spare?cool+dt:0;
    if(hold>0)return false;
    if(hot>=2&&result.level<3){
      // One level can run at 30 fps and the next at 20. When added detail
      // fails soon after, wait twice as long before trying it again.
      if(fidelity)wait=raised<6000?Math.min(60000,wait*2):2600;
      raised=Infinity;
      return step(result.level+1);
    }
    if(cool>=wait&&result.level>0){raised=0;return step(result.level-1)}
    return false;
  }
  return {result,sample,reset,
    get samples(){return count},
    get measured(){return measured},
    get budget(){return budgets[Math.max(0,result.level)]}
  };
}

// Some seconds into a drive an iPhone 17 Pro in Fidelity can fall to 13 fps, or
// to 24 with a smaller picture, and stay there. Once nothing has been drawn for
// a quarter of a second it draws the same view at 50. Only stopping every draw
// does it. So when frames stay slow, leave the last picture up that long, at a
// moment nobody would notice. A view that is slow for a reason gains nothing,
// and two such tries in a row are
// enough. It lasts 15 to 20 s of driving there, so keep on while it helps.
// ?rest=100 tries another number of milliseconds, ?rest=off leaves it out.
export function drawingRest({length=250,below=18,reduced=28,windows=2,gap=20000}={}){
  let slow=0,until=0,again=0,tries=0,useless=0,before=0,best=0,left=0,rate=0,noted=0;
  function begin(now){
    if(!length||slow<windows||now<again||useless>=2)return false;
    before=rate;best=0;left=3;slow=0;tries++;
    until=now+length;again=until+gap;
    return true;
  }
  return {
    // Pass the frame rate each time one has been measured, and whether the
    // picture has already been made smaller to help it. True if drawing stops
    // here, which it only does if nobody would notice now.
    note(fps,small,quiet,now){
      rate=fps;noted=now;
      if(left){
        best=Math.max(best,fps);
        // The phone needs a second or two to pick up.
        if(!--left){
          useless=best<before*1.2?useless+1:0;
          console.info('Drawing rested: '+Math.round(before)+' to '+Math.round(best)+' fps');
        }
      }
      slow=fps<(small?reduced:below)?slow+1:0;
      return quiet&&begin(now);
    },
    // The view is about to change, which hides a rest under way too.
    cut:now=>now-noted<2000&&begin(now),
    resting:now=>now<until,
    get tries(){return tries}
  };
}

// Choose the First Light film's picture size. A visible change is worse than
// a slightly soft picture, so this only steps down when playback is plainly
// slow, waits for a cut and never hunts for more detail. At most three
// changes happen: sharp, middle, floor, and back once if the floor did
// nothing.
export function filmPace(){
  const filmWindow=2500,smooth=45,late=250;
  let level=0,want=0,from=-1,before=0,locked=false,crawl=0;
  let elapsed=0,longest=0,frames=0,slow=0;
  function restart(){elapsed=longest=frames=slow=crawl=0}
  function measure(fps){
    if(from>=0){
      // The smaller picture bought nothing, so something else is slow.
      // Take the sharper one back and leave it alone.
      if(fps<smooth&&fps<before*1.1){want=from;locked=true}
      from=-1;
      if(locked)return;
    }
    slow=fps<smooth?slow+1:0;
    // One heavy shot must not decide it.
    if(slow===2&&level<2){before=fps;want=level+1}
  }
  // Pass the time since the last presented frame. Returns true when the size
  // changes, which the caller must apply before drawing. The picker and the
  // trailer draw at half rate on purpose, so only judge the film's rate.
  function frame(interval,cut,film=true){
    if(interval>=late){
      // This many in a row cannot be a pause. Don't make a slideshow wait
      // for the next cut. A landing gets longer, as its shore is still
      // loading while it draws.
      if(!locked&&++crawl>=(film?4:12)){
        const moved=level!==2;
        level=want=2;locked=true;
        return moved;
      }
    }else if(interval>0){
      crawl=0;
      if(film&&!locked&&want===level){
        elapsed+=interval;frames++;longest=Math.max(longest,interval);
        if(elapsed>=filmWindow){
          // Leave out the single worst frame, often a new shot loading.
          const fps=1000*(frames-1)/(elapsed-longest);
          elapsed=longest=frames=0;
          measure(fps);
        }
      }
    }
    if(!cut||want===level)return false;
    from=want>level?level:-1;
    level=want;
    restart();
    return true;
  }
  return {frame,restart,
    // 0 is sharp, 1 is the original size.
    get softness(){return level/2}};
}
