import {showBearing,waypointMark} from '../bearing.js';
import {openings,ending,atSplash} from '../missions/mission-scenes.js';
import {wins} from './titles.js';
import {runMark,saveRingTurn,seen,waterMarks} from './marks.js';

// Count visible ticks so a hidden tab or shader warmup cannot use up a
// download window. Timing out the launch never cancels the work underneath.
function withinEightSeconds(work){
  let clock,awake=0;
  const timeout=new Promise(resolve=>{
    clock=setInterval(()=>{if(!document.hidden&&++awake===8)resolve(false)},1000);
  });
  return Promise.race([work,timeout]).finally(()=>clearInterval(clock));
}

// One shared result per part. On a stall, race a fresh URL against every
// earlier request. Only the first success reaches the board, even if the
// other copies finish too. A hard failure still gets the usual backoff.
function supply(fetchPart){
  let pending,sequence=0;
  async function load(){
    const copies=[];
    for(const backoff of [750,2500,0]){
      copies.push(fetchPart(sequence++));
      try{
        const part=await withinEightSeconds(Promise.any(copies));
        if(part)return part;
      }catch{
        if(backoff)await new Promise(resolve=>setTimeout(resolve,backoff));
      }
    }
    pending=null;
    throw Error('Missing mission gear');
  }
  return ()=>pending??=load();
}

const by=id=>document.getElementById(id);
const write=(node,value)=>{if(node.textContent!==value)node.textContent=value};
const noCans=[];
const side=mark=>mark.side<0?'left':'right';
const metres=dm=>(dm/10).toFixed(1)+' m';
const cues={ice:' · Stop at the flag',shrimp:' · Stop at the flag',jump:' · Hit the ramp',delivery:' · Grab the cooler',poles:' · Clip an orange pole',beans:' · Grab the first can',
  recovery:' · Pick up a bucket',gators:' · Run off a gator'};
const hasCans=course=>course.kind==='beans'||course.kind==='jump';
const quota=({need,marks})=>(need?need+' of ':'')+marks.length;
function instruction(course,gear,limitSec){
  if(course.kind==='errand')return gear.jobs[course.id];
  if(course.skiff)return 'Clip one pole · Outrun '+course.skiff.owner;
  if(course.kind==='delivery')return 'Find the one-hinged cooler';
  if(course.kind==='gators')return 'Run off '+course.marks.length+' gators · Outrun DNR';
  if(course.kind==='ice')return 'One cast · '+course.iceSec+'s to B&B';
  if(course.kind==='shrimp')return course.schoolSize>1?'Giant school':'One cast';
  if(course.kind==='jump')return 'Jump for distance';
  if(course.kind==='recovery')return course.marks.length+' buckets · Any order';
  if(course.kind==='beans')return 'Grab '+quota(course)+' cans';
  if(course.kind==='slalom')return 'Weave past '+quota(course)+' pots';
  return 'Any route · Finish in '+limitSec+' s';
}
function resultText({course,result,distanceDm,score},gear){
  if(course.kind==='errand')return gear.outcome({course,result,score});
  if(course.kind==='delivery')return 'Delivered to '+course.finish.name;
  if(course.kind==='gators'||course.skiff){
    const who=course.skiff?.owner??'DNR';
    return result==='finished'?'Escaped '+who:result==='caught'?'Caught by '+who:'Chase blocked';
  }
  if(course.kind==='ice')return result==='timeout'?'The ice melted':result==='empty'?'Empty net':'B&B · $'+score;
  if(course.kind==='shrimp')return score?score+' shrimp':'Empty net';
  if(course.kind==='sprint')return result==='finished'?'Finish':'Time up';
  if(course.kind==='jump'){
    if(result==='finished')return metres(distanceDm);
    return result==='short'?'Short jump':'Missed ramp';
  }
  return score+'/'+course.marks.length;
}
function bestText(course,record,timeText){
  if(!record)return '';
  if(course.kind==='ice')return 'Best $'+record.score+' · '+timeText(record.atScore);
  if(course.kind==='shrimp')return 'Best '+record.score+' shrimp · '+timeText(record.atScore);
  if(course.kind==='jump')return 'Longest '+metres(record.score);
  const fastest='Fastest '+timeText(record.fastest);
  if(course.kind==='errand'&&course.id==='butter')return 'Best '+(record.score-1)+'/3 roses · '+timeText(record.atScore);
  if(course.kind==='errand'||course.kind==='sprint'||course.kind==='recovery'||course.kind==='gators'||course.kind==='delivery'||course.skiff)return fastest;
  const at=record.atScore===record.fastest?'':' in '+timeText(record.atScore);
  return 'Best '+record.score+'/'+course.marks.length+at+' · '+fastest;
}

function controls(){
  const keys=by('mainKeys');
  keys.classList.replace('sixKeys','sevenKeys');
  by('setupUnit').insertAdjacentHTML('beforebegin',
    '<button id="missions" aria-haspopup="dialog" aria-controls="missionBoard">Missions</button>');
  by('game').insertAdjacentHTML('beforeend',`
    <dialog id="missionBoard" aria-labelledby="missionTitle">
      <h2 id="missionTitle">Missions</h2>
      <button class="dismiss" type="button">Back</button>
      <div id="missionFilters" role="group" aria-label="Show missions" hidden></div>
      <div id="missionList"></div>
      <p id="missionNote" role="status"></p>
    </dialog>`);
  by('helmMessages').insertAdjacentHTML('afterbegin',`
    <section id="missionResult" hidden aria-labelledby="courseName">
      <div role="status">
        <div id="coursePlace"></div><h2 id="courseName"></h2>
        <strong id="finishTime"></strong><div id="courseRecord"></div>
        <div id="missionReward" hidden>Boat repaired</div>
      </div>
      <div class="finishKeys"><button id="missionAgain">Again</button><button id="missionNext">Next Mission<span></span></button><button id="missionDrive">Drive</button></div>
      <div id="retryError" role="status"></div>
    </section>`);
  by('hud').insertAdjacentHTML('beforeend',`
    <div id="courseHUD" hidden>
      <div id="courseBar"><span id="courseCue"></span><span id="courseClock" role="timer"></span></div>
    </div>`);
}

function row(title,detail,record,action){
  const button=document.createElement('button');
  for(const line of [title,detail,record])if(line){
    const span=document.createElement('span');
    span.textContent=line;
    button.append(span);
  }
  button.onclick=action;
  return button;
}

export function mountMissions({boat,place,readying=()=>false,hold,resume,interrupted,pickup,recovered,soundBench,showChase,landed,clearPop,titles=()=>{},track,tripCode,leavePole,missionAudio,notify,changed,introduce,sail,plunge}){
  controls();
  const board=by('missionBoard'),list=by('missionList'),note=by('missionNote');
  const result=by('missionResult'),hud=by('courseHUD');
  const cue=by('courseCue'),timer=by('courseClock'),filters=by('missionFilters');
  let filter='All';
  let rules,book;
  let courses,run,repeat=false,tracker,feedback='',until=0;
  // The course on the result card, and one an emergency cut short.
  let replay,following,failed=false,stopped,seconds=0,fresh=0,pouring=0;
  let loading,offers,retryIn=0,hailed,canSuggest=false;
  let line,marker,props,poleLine,errandMarks,jobSound,hardware,savedTurn,seaTime=0;
  const poleRun=()=>run?.course.skiff?run:undefined;
  // His poles stand there in free boating too. Build them on the first visit.
  const idle={loose:true};
  function standing(){
    const course=courses?.find(c=>c.skiff);
    if(!course||Math.hypot(boat.x-course.skiff.x,boat.z-course.skiff.z)>450)return;
    idle.course=course;
    return idle;
  }
  function drawPoles(scene,t,gap,depthAt,storm){
    const active=poleRun()??(run?undefined:standing());
    if(active)line??=poleLine(scene,introduce);
    line?.(active,t,gap,depthAt,storm,boat);
  }
  // Download the rules with the catalogue, after the first picture. Scoring,
  // distances and record validation are only needed when routes are aboard.
  const catalogue=supply(async n=>{
    const [response,kit]=await Promise.all([
      fetch(new URL(n?`../missions.json?attempt=${n}`:'../missions.json',import.meta.url)),
      import(`../missions/missions.js?attempt=${n}`)
    ]);
    if(!response.ok)throw Error('Missing courses');
    return {routes:kit.readCourses(await response.json()),kit};
  });
  const channel=supply(n=>import(`../missions/mission-offers.js?attempt=${n}`));
  const poles=supply(n=>import(`../fishing/pole-line.js?attempt=${n}`));
  const cloth=supply(n=>import(`./salt.js?attempt=${n}`));
  const birds=supply(n=>import(`./perches.js?attempt=${n}`));
  const signs=supply(n=>import(`./errand-cues.js?attempt=${n}`));
  const floats=supply(n=>import(`./errand-marks.js?attempt=${n}`));
  const models=supply(n=>import(`./errand-props.js?attempt=${n}`));
  const sounds=supply(n=>import(`./errand-sounds.js?attempt=${n}`));

  // Only the core courses need to be aboard before the cover can let go.
  // Keep the offers object (and its active hail, pickups and course objects)
  // when the rest arrive, including while the player is already on a run.
  let saturday,lateCourses,gear;
  async function load(){
    try{
      const [{routes,kit},radio,fishing,skin,flock]=await Promise.all([catalogue(),channel(),poles(),cloth(),birds()]);
      hardware={...skin,...flock};
      if(savedTurn)(marker??=waterMarks(savedTurn.scene,hardware)).prepare(savedTurn.fill);
      savedTurn=null;
      rules=kit;
      book=rules.records(()=>localStorage);
      poleLine=fishing.poleLine;
      courses=gear?routes:routes.filter(c=>c.kind!=='errand');
      if(!gear)lateCourses=routes.filter(c=>c.kind==='errand');
      offers=radio.missionOffers(courses,book,boat);
    }catch{
      return;
    }finally{
      loading=null;
    }
    changed();
  }
  async function extras(){
    try{
      const [info,water,kit,fx]=await Promise.all([signs(),floats(),models(),sounds()]);
      gear=info;
      errandMarks=scene=>water.errandMarks(scene,kit.outfit(hardware),introduce);
      jobSound=fx.jobSound;
    }catch{
      if(lateCourses&&board.open&&!run)boardNote('Reopen Missions to retry Saturday runs.');
      return;
    }finally{
      saturday=null;
    }
    if(!lateCourses?.length)return;
    offers.addErrands(lateCourses);
    courses=courses.concat(lateCourses);
    lateCourses=null;
    changed();
    if(board.open&&!run)listCourses(true);
  }
  // A catch goes on the ice before anything else can happen. A thumb still on
  // the throttle, or a second tap on the net, would skip the whole pour.
  function pour(left){
    pouring=Math.max(0,left);
    result.classList.toggle('landing',pouring>0);
  }
  function dismiss(){
    if(!result.hidden)titles()?.clear();
    replay=null;
    failed=false;
    pour(0);
    result.hidden=true;
  }
  function tick(dt,busy,marked,celebrating,selling){
    seaTime+=dt;
    props?.tick(dt,run);
    if((!courses||!gear)&&(retryIn-=dt)<=0)void fetched();
    const jumped=offers?.launched(),aloft=boat.airborne||!!boat.riding;
    const blocked=busy||aloft||interrupted();
    if(!run)offers?.swim(dt);
    // Coasting on after a finish, or in to sell a catch, isn't asking for one.
    const picked=offers?.grabbed(blocked||!!run||!result.hidden||selling);
    const did=!busy&&!interrupted()&&jumped||picked;
    if(did&&!run)start(did,()=>{},false,true,true);
    if(!result.hidden){
      // The last second of the ten is the fade, even with the motor idle.
      seconds-=dt;
      if(seconds<1)result.style.opacity=String(Math.max(0,seconds));
      fresh-=dt;
      if(pouring)pour(pouring-dt);
      if(blocked||seconds<=0)dismiss();
    }else if(stopped&&!blocked&&!run){
      const {course,why}=stopped;
      stopped=null;
      card(course,why);
    }
    canSuggest=!blocked&&!run&&result.hidden&&!marked&&!celebrating;
    if(!offers||run)return;
    const begin=offers.tick(dt,{blocked,quiet:celebrating||!result.hidden});
    if(begin)start(begin.course,sayAloud,true,!begin.line);
    else if(offers.hail!==hailed){
      hailed=offers.hail;
      if(hailed)notify(hailed.name+(cues[hailed.course.kind]??' · Drive through the flag'),'prompt');
    }
  }
  function lock(active){
    clearPop();
    cue.toggleAttribute('data-bearing',run?.course.kind==='sprint'||run?.course.kind==='jump'||!!run?.remaining||!!run?.haul);
    hud.toggleAttribute('data-poles',!!run?.course.skiff);
    hud.removeAttribute('data-chase');
    hud.removeAttribute('data-light');
    hud.toggleAttribute('data-errand',!!run?.work);
    hud.toggleAttribute('data-shrimp',!!run?.course.schoolSize&&!run?.haul);
    for(const id of ['autoDrive','jump','fish'])by(id).disabled=active;
    by('missions').textContent=active?'Mission':'Missions';
    hud.hidden=!active;
  }
  function finishReport(state){
    const code=tracker?.finish(state);
    tracker=null;
    return code;
  }
  function unlock(){
    if(run.chase)showChase(undefined,run.result==='finished');
    // The boost you brought to the ramp is yours to keep.
    if((hasCans(run.course)||run.cans)&&!(run.launched&&run.course.kind==='jump'))boat.boost=boat.kick=boat.jet=0;
    if(run.course.schoolSize&&!run.haul)leavePole();
    if(run.result)offers.finished(run.course);
    else offers.quit(run.course);
    if(run.gators)offers.swim(run.swim-offers.swum);
    run=null;
    lock(false);
  }
  // Next Mission or Drive after every mission. A miss can also go again, first.
  function card(course,summary,{hint='',won=false,tripName=''}={}){
    write(by('coursePlace'),tripName);
    write(by('courseName'),won?'Success · '+course.title:course.title);
    write(by('finishTime'),summary);
    write(by('courseRecord'),hint);
    write(by('retryError'),'');
    by('missionReward').hidden=!won;
    replay=course;
    failed=!won;
    const again=by('missionAgain'),next=by('missionNext');
    following=offers.follow(course);
    next.hidden=!following;
    write(next.lastElementChild,following?.title??'');
    again.hidden=won;
    again.parentNode.prepend(won?next:again);
    seconds=10;
    result.style.opacity='';
    fresh=4;
    result.classList.remove('painted');
    result.hidden=false;
  }
  // Give a reason when the game ends a run. The card waits until the
  // skipper is back at the helm.
  function end(state='interrupted',why=''){
    dismiss();
    props?.clear();
    missionAudio('end');
    if(!run)return;
    titles()?.clear();
    if(why)stopped={course:run.course,why};
    finishReport(state);
    unlock();
    board.close();
    resume();
  }
  const tell=node=>message=>write(node,message);
  const sayAloud=message=>notify(message,'warning');
  function start(course,refuse=tell(replay?by('retryError'):note),nearby=false,afloat=false,launched=false,dropping=false){
    if(run||!course||!place(course,refuse,nearby&&course.schoolSize?rules.openBerth:undefined,afloat))return;
    repeat=failed&&replay===course;
    stopped=null;
    props?.clear();
    // A skipper who already has the cooler needs directions right away.
    missionAudio('start',launched?null:openings.get(course.id));
    offers.started(course);
    run=rules.attempt(course,afloat&&boat,launched,afloat?offers.swum:0);
    until=0;
    lock(true);
    board.close();
    dismiss();
    resume();
    // The chase speaks for itself.
    if(launched&&course.skiff)return;
    // The cooler's own picture says it's aboard. Only the way is news.
    if(launched&&course.kind==='delivery'){notify('Take it to the '+course.finish.name,'prompt');return}
    const more={beans:'cans',recovery:'buckets',gators:'gators'}[course.kind];
    if(launched&&more){
      notify(course.title+' · '+((course.need??course.marks.length)-1)+' more '+more,'prompt');
      return;
    }
    // Up while the boat waits at the start, then off with the throttle. Brief
    // over a ramp, where the flight is the thing to watch.
    if(launched)announce(course,1.8,0);
    else if(!dropping)announce(course,afloat&&!course.schoolSize?3.2:6);
  }
  function announce(course,time=6,spare=.11){
    titles()?.show({text:course.title,sub:instruction(course,gear,rules.timeLimit(course,boat)),color:'#dc2032',spare},time);
  }

  // Next Mission and a suggested mission show the way on the chart. Jump there
  // drops the boat in at the start.
  function go(course,refuse=sayAloud){
    if(run||!course)return;
    const locations=offers.locations,to=locations.find(p=>p.course===course);
    sail(to,locations.filter(p=>p.won).length+' of '+locations.length+' won',()=>{
      start(course,sayAloud,true,false,false,true);
      // The splash brings up the title.
      const mine=run;
      if(run)plunge(()=>{if(run===mine)announce(course)});
    },refuse);
  }

  async function ready(id){
    retryIn=60;
    if(!gear)saturday??=extras();
    if(!courses)await (loading??=load());
    if(id&&lateCourses?.some(c=>c.id===id))await saturday;
    return !!courses;
  }
  // The cover can let go while the board keeps waiting for a working copy.
  function fetched(id){
    const parts=ready(id);
    return id?withinEightSeconds(parts):parts;
  }
  // The board is closed, so hand back the reason when a mission can't start.
  function play(id){
    const course=courses?.find(c=>c.id===id);
    let reason=course?'':'Mission didn’t load. Open Missions to try again.';
    start(course,message=>{reason=message},true);
    return reason;
  }

  by('missions').onclick=async()=>{
    dismiss();
    hold();
    board.showModal();
    filters.hidden=true;
    list.replaceChildren();
    if(run){
      const {course}=run;
      list.append(row('Restart','Back to the start line','',()=>{end('ended');start(course)}));
      list.append(row('End mission','Keep boating here','',()=>end('ended')));
      note.textContent='Chart Jump and Auto Drive are off during a mission.';
      return;
    }
    note.textContent='Loading courses…';
    const listed=await fetched();
    if(!board.open||run||list.childElementCount)return;
    if(!listed){note.textContent='Courses unavailable. Go back to keep boating.';return}
    listCourses();
  };
  function boardNote(text){
    const code=tripCode();
    note.textContent=text+(code?' Sharing results · Trip '+code:'');
  }
  function listCourses(extend=false){
    boardNote(!lateCourses?'Start with throttle or cast.':
      saturday?'Saturday runs loading…':'Reopen Missions to retry Saturday runs.');
    const groups={All:courses,New:courses.filter(c=>c.kind==='errand'||c.kind==='ice'),'To do':courses.filter(c=>!book.best(c))};
    if(!groups[filter].length)filter='All';
    function showGroup(label,append=false){
      filter=label;
      for(const key of filters.children)key.setAttribute('aria-pressed',String(key.dataset.group===label));
      // Keep the original buttons, focus and scroll while a player is
      // choosing a flag on a slow connection.
      if(!append)list.replaceChildren();
      list.append(...groups[label].slice(list.childElementCount).map(course=>
        row(course.title,course.place+' · '+instruction(course,gear,rules.timeLimit(course,boat)),bestText(course,book.best(course),rules.timeText),()=>start(course))));
      if(!append)list.scrollTop=0;
    }
    if(groups.New.length){
      filters.replaceChildren(...Object.entries(groups).map(([label,items])=>{
        const key=document.createElement('button');
        key.textContent=label+' '+items.length;
        key.disabled=!items.length;
        key.dataset.group=label;
        key.onclick=()=>showGroup(label);
        return key;
      }));
      filters.hidden=false;
    }
    showGroup(filter,extend);
  }
  board.querySelector('.dismiss').onclick=()=>board.close();
  by('missionAgain').onclick=()=>start(replay);
  by('missionDrive').onclick=dismiss;
  by('missionNext').onclick=()=>go(following,tell(by('retryError')));

  function advance(dt,power,frameSeconds,cast){
    if(!run||run.result)return;
    if(interrupted()){end('interrupted',interrupted());return}
    if(rules.strayed(run,boat)){end('ended','Too far away');return}
    const {index,score,started,haul}=run;
    const can=rules.advanceMission(run,boat,dt,power,cast);
    if(cast?.pancake!==undefined&&!cast.called&&!run.result){
      cast.called=true;
      missionAudio('cast',atSplash(run.course,cast.pancake));
    }
    if(!started&&run.started){
      tracker=track(run,repeat);
      // From a flag the clock is already running, so let the title be read.
      if(!run.flag&&!run.launched)titles()?.finish();
    }
    tracker?.frame(frameSeconds);
    if(run.haul&&!haul){
      leavePole();
      lock(true);
      missionAudio('start');
      notify(run.haul+' on ice · Follow the channel to B&B','prompt');
    }
    if(can)pickup(can.flavor);
    if(run.work&&run.course.id==='radio'&&run.started&&!run.work.heard&&run.elapsed>=(run.work.nextPing??2)){
      run.work.nextPing=run.elapsed+1.6-1.32*run.work.signal;
      jobSound(soundBench?.(),'radio');
    }
    if(run.work&&index!==run.index){
      props?.contact(run,index,boat,run.score>score);
      if(['photo','pinball'].includes(run.course.id))jobSound(soundBench?.(),run.course.id,index);
      else if(!run.result&&run.score>score)recovered();
      feedback=run.score>score?'+1':'Miss';
      until=run.elapsed+.85;
    }else if(run.course.kind==='delivery'&&run.score>score){
      recovered(true);
      feedback='Cooler aboard';
      until=run.elapsed+1.8;
    }else if(run.remaining&&run.score>score){
      if(run.chase?.active){
        showChase(run.chase);
        // This one looks like a real stop, but it isn't.
        notify('Get caught and lose only the mission','warning');
      }else recovered();
      feedback=run.course.skiff?'Pole clipped':'+1';
      until=run.elapsed+1.1;
    }
    if(run.index!==index&&(run.course.kind==='beans'||run.course.kind==='slalom')){
      feedback=run.score>score?'+1':'Miss';
      until=run.elapsed+.75;
    }
    if(!run.result)return;
    clearPop();
    const {course,elapsed}=run;
    const longest=course.kind==='jump'&&run.distanceDm>(book.best(course)?.score??0);
    const saved=book.save(run);
    const won=run.result==='finished',reply=ending(run,titles()?.completed);
    if(won&&saved){offers.completed(course);changed()}
    const code=finishReport(run.result);
    // A jump is only about the distance.
    const summary=resultText(run,gear)+(course.kind==='jump'?'':' · '+rules.timeText(elapsed));
    const record=longest?'New best'+(run.launched?'':' · '+run.score+(run.score===1?' boost':' boosts')):bestText(course,saved,rules.timeText);
    let hint=run.result==='short'?course.need?(course.kind==='beans'?'Grab ':'Clear ')+course.need+' to win':'Go faster to clear 5 m':
      won&&saved?.fastest===elapsed&&record.startsWith('Fastest')?'New best':record;
    if(run.result==='caught')hint=course.skiff?'Keep the throttle up':'No fine · Try the bend';
    else if(run.result==='empty')hint='Haul on green';
    else if(course.kind==='ice'&&run.result==='timeout')hint='Head for B&B as soon as you haul';
    else if(course.kind==='shrimp'&&saved){
      const best=run.score===saved.score&&elapsed===saved.atScore?'Best haul':'Best '+saved.score+' shrimp';
      hint=best+' · Kept aboard';
    }
    if(won)titles()?.complete(course.id);
    const caught=run.score;
    unlock();
    const shrimp=course.kind==='shrimp',settles=won&&shrimp?landed(caught):0;
    if(won)rules.rewardMission(boat);
    missionAudio(won?'finished':'failed',reply);
    // The skipper is already there. Only a shared report needs a line.
    card(course,summary,{hint,won,tripName:code?'Trip '+code:''});
    // The painted win says the same as the card, so only its keys show, below
    // the letters. A screen reader still gets the words.
    const best=/^(New best|Best haul)/.test(hint);
    const painted=won&&titles()?.show({beside:shrimp,pour:shrimp,text:cast?.mega?'Mega Haul!':wins[course.id]??'Success!',critter:'redfish',color:'#dc2032',
      sub:summary,note:best?hint.split(' · ')[0]+'!':'Boat repaired',spare:.09},4.2);
    result.classList.toggle('painted',!!painted);
    result.classList.toggle('pour',won&&shrimp);
    pour(settles);
  }

  // A lone can looks like any snack. Ring it in gold once it's nearer than
  // its flag.
  function startMark(flag){
    const can=flag.course.kind==='beans'&&rules.nearestPickup([flag,...offers.loose.filter(p=>p.course===flag.course)],boat);
    return can&&can!==flag?{kind:'ring',at:can}:{kind:'start',at:flag};
  }
  // Free boating marks the spot picked on the chart. Otherwise the closest
  // start has its flag up, so you can see it coming.
  function drawMarks(scene,camera,surface,waypoint,clear,locker){
    if(!hardware)return;
    if(run?.work||clear&&errandMarks)props??=errandMarks(scene);
    // Get the first Saturday job's gear ready before anyone asks for it.
    if(clear&&!run)props?.prepare();
    props?.draw(run?.work?run:null,boat,camera,surface,innerHeight,locker);
    let target=runMark(run,run?.remaining?rules.nearestPickup(run.remaining,boat):rules?.nextBoost(run,boat));
    if(!run){
      if(waypoint?.course)target={kind:'start',at:waypoint};
      // A place on the chart can be ashore or tight against a dock.
      else if(waypoint&&boat.clearance(waypoint.x,waypoint.z)>3)target={kind:'place',at:waypoint};
      if(clear&&offers&&!(target&&seen(target.at,boat)))target=startMark(offers.closest);
    }
    if(target)marker??=waterMarks(scene,hardware);
    marker?.(target,boat,surface,seaTime);
  }
  function prepareMarks(scene,stage){
    if(hardware)(marker??=waterMarks(scene,hardware)).prepare(stage);
    else savedTurn={scene,fill:saveRingTurn(stage)};
  }

  function display(view){
    if(!run||run.result)return;
    const {marks,finish,kind}=run.course,limitSec=rules.timeLimit(run.course,boat);
    const flash=run.elapsed<until?feedback:'';
    if(hud.dataset.flash!==flash)hud.dataset.flash=flash;
    if(readying()&&!run.course.schoolSize){
      cue.toggleAttribute('data-bearing',false);
      write(timer,rules.timeText(run.elapsed));
      write(cue,'Getting ready');
      return;
    }
    if(run.work){
      const {target,label,clock,light}=gear.cueFor(run,boat);
      if(light&&hud.dataset.light!==light)hud.dataset.light=light;
      write(timer,clock??rules.timeText(run.elapsed));
      cue.toggleAttribute('data-bearing',!!target);
      if(target)showBearing(cue,boat,target,view,label);
      else write(cue,label);
      return;
    }
    if(run.haul){
      write(timer,'Ice '+Math.ceil(run.iceLeft)+'s');
      showBearing(cue,boat,finish,view,finish.name);
      return;
    }
    write(timer,rules.timeText(run.elapsed)+(limitSec?' / '+limitSec+'s':''));
    if(run.course.schoolSize){
      write(cue,run.course.title);
      return;
    }
    if(kind==='jump'){
      const flying=boat.airborne&&boat.launchRamp===finish.name;
      cue.toggleAttribute('data-bearing',!flying);
      if(flying)write(cue,'Air · '+metres(Math.round(boat.flight*10)));
      else showBearing(cue,boat,finish,view,'Ramp');
      return;
    }
    if(run.chase){
      cue.removeAttribute('data-bearing');
      hud.toggleAttribute('data-chase',true);
      // The helm line has the gap. Keep the name and the clock here.
      write(cue,run.course.title);
      return;
    }
    if(run.remaining){
      const target=rules.nearestPickup(run.remaining,boat);
      const label=kind==='poles'?'Clip an orange pole':kind==='delivery'?'Blue cooler':
        run.score+'/'+marks.length+(run.gators?' gators':' buckets');
      showBearing(cue,boat,target,view,label);
      return;
    }
    if(kind==='sprint'||kind==='delivery'){
      showBearing(cue,boat,finish,view,finish.name??'Finish');
      return;
    }
    const mark=marks[run.index]??finish;
    // A pickup turns the count green. Only a miss needs a word.
    const miss=flash==='Miss'?'Miss · ':'';
    // Say how many it takes until the boat has them.
    const need=!miss&&run.score<run.course.need?', need '+run.course.need:'';
    const score=run.score+'/'+marks.length+need+' · ';
    const task=mark===finish?'Finish':mark.side?'Pass '+side(mark):'Can';
    // The actual floats guide the weave. Show one side at a time,
    // including the first one before the clock starts.
    const weaving=kind==='slalom'&&mark!==finish;
    cue.toggleAttribute('data-bearing',(run.started||!!run.flag)&&!weaving);
    if(weaving){
      write(cue,run.started||run.flag?miss+score+task:task+' first · Throttle to start');
      return;
    }
    if(run.started||run.flag)showBearing(cue,boat,mark,view,miss+score+task);
    else write(cue,'Throttle to start');
  }

  function plot(ctx,X,Y){
    if(!run||run.course.kind==='sprint'||run.course.schoolSize)return;
    if(run.work){
      for(const p of gear.chartTargets(run))waypointMark(ctx,X(p.x),Y(p.z),7);
      return;
    }
    if(run.remaining){
      for(const p of run.remaining)waypointMark(ctx,X(p.x),Y(p.z),7);
      return;
    }
    if(run.course.kind==='delivery')return;
    const {marks,finish}=run.course;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(X(boat.x),Y(boat.z));
    for(let i=run.index;i<marks.length;i++){
      const p=marks[i].aim??marks[i];
      ctx.lineTo(X(p.x),Y(p.z));
    }
    const x=X(finish.x),y=Y(finish.z);
    ctx.lineTo(x,y);
    ctx.lineWidth=3;ctx.strokeStyle='#08354a';ctx.stroke();
    ctx.lineWidth=2;ctx.strokeStyle='#ffe949';ctx.setLineDash([6,4]);ctx.stroke();
    ctx.fillStyle='#ffeb57';ctx.fillRect(x-5,y-5,10,10);
    ctx.restore();
  }

  return {fetched,play,go,advance,display,plot,drawPoles,drawMarks,prepareMarks,end,tick,dismiss,
    framePhoto:(camera,aim)=>props?.compose(camera,aim),
    takeRadio:()=>rules?.takeMissionCall(run),
    takeOffer:ambient=>(offers?.hail||canSuggest)&&offers?.takeRadio(ambient&&canSuggest),
    arrive:course=>offers?.arrive(course),
    clearOffer:()=>offers?.clear(),
    get hailing(){return !!offers?.hail},
    get showing(){return !result.hidden},
    // Just in, and nothing else should ask for attention yet.
    get landing(){return pouring>0},
    get readying(){return !!run&&readying()},
    get fresh(){return !result.hidden&&fresh>0},
    get locations(){return offers?.locations},
    get waypoint(){return offers?.waypoint},
    get iceOffer(){return run?.haul?'B&B · $'+run.score:''},
    get destination(){return run?.haul||run?.course.kind==='sprint'||run?.course.kind==='delivery'&&!run.remaining?run.course.finish:null},
    get remaining(){return run?.work?gear.chartTargets(run):run?.remaining},
    get dock(){return run?.gators?run:undefined},
    // The same four swim there in free boating.
    get swimmers(){return run?this.dock:offers?.gators.some(p=>Math.hypot(p.x-boat.x,p.z-boat.z)<450)?offers:undefined},
    get poleLine(){return poleRun()},
    get pickups(){
      if(!run)return;
      if(hasCans(run.course))return run.course.marks;
      return run.gators||run.course.skiff?noCans:run.remaining??run.cans??noCans;
    },
    // Still on the water in free boating, waiting to be picked up.
    get loose(){return run?undefined:offers?.loose.filter(p=>!['poles','gators'].includes(p.course.kind)&&!p.away)},
    get jumping(){return run?.course.kind==='jump'},
    get pots(){return run?.course.kind==='slalom'?run.course.marks:undefined},
    get index(){return run?.index},
    get active(){return !!run},
    // Every course but the jump keeps a best time.
    get timed(){return !!run&&run.course.kind!=='jump'},
    get startCall(){return run?.course.radio?.at==='start'?run.course.radio.call:undefined},
    get ready(){return run&&!run.started&&!run.flag},
    get modal(){return board.open}};
}
