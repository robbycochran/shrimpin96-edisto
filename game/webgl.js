import {resolutionPlan,screenBudget} from './edges.js';
import {governor,filmPace,drawingRest,lookWanted,motionControl,menuBudget,readData,readPicture,readQuality} from './governor.js';

// WebGPU lets the page submit frames faster than the chip draws them. They
// queue, so the fps still reads near 60 while every steer shows up several
// frames late. Note when each unfinished frame went in. `source` finds the
// current queue, since a lost device brings a new one.
export function frameQueue(source,now=()=>performance.now()){
  let queue,sent=[];
  return {
    // Two or three frames can be on the way without a queue, on a 120 Hz screen
    // or after one slow frame. Skipping then costs a refresh and saves nothing.
    // Only a frame this old, in ms, means the picture is falling behind.
    most:2,late:40,
    get waiting(){return sent.length},
    submitted(){
      const next=source();
      if(!next?.onSubmittedWorkDone)return;
      if(next!==queue){queue=next;sent=[]}
      const mine=sent;
      mine.push(now());
      // Frames finish in the order they went in.
      const done=()=>{mine.shift()};
      next.onSubmittedWorkDone().then(done,done);
    },
    // The game's clock drops what a frame takes beyond 85 ms. Stop holding in
    // time for the next refresh to stay under that, whatever the chip says.
    behind(){
      const t=now();
      return sent.length>=this.most&&t-sent[0]>this.late&&t-sent[sent.length-1]<65;
    }
  };
}

// One owner per canvas. Three installs its own restore listener first.
// Keep the same renderer, scene, input handlers, audio and fleet session.
export function manageDisplay({renderer,mobile,camera,water,metrics,boot,
  advance,interrupt,refresh,redraw,gather=()=>null,resume,device,listen,prepare,soften,night,built,film,still=()=>false,
  detail,preview=()=>false,fitFinder=()=>0,timer=()=>performance.now()},host=window){
  let canvas=renderer.domElement;
  const edges=mobile||night?soften(renderer,night):null;
  const graphics={quality:boot.benchmark?'auto':readQuality(host),stats:!boot.benchmark&&readData(host),night:night?.settings,
    explain:device.explain,built,picture:film?readPicture(host):undefined};
  const queue=frameQueue(()=>renderer.backend?.device?.queue);
  const native=boot.benchmark||lookWanted('native',host);
  let prepared=false,begun=false;
  let state='ready',loop;
  let motion,pressure,pacing,previous,startAt,work,driving;
  let sharp=false,shownAt,profile,spared=false;
  const asked=new URLSearchParams(host.location?.search).get('rest');
  const breather=drawingRest(/^\d{1,4}$/.test(asked??'')?{length:Number(asked)}:asked==='off'?{length:0}:{});
  function profileForView(){
    const {innerWidth:w,innerHeight:h,devicePixelRatio:dpr}=host;
    if(!w||!h||!dpr)return {steps:0,key:'0'};
    const levels=resolutionPlan(w,h,dpr,mobile);
    const steps=levels.length-1;
    // A phone's browser toolbar changes innerHeight during a trip. Its
    // physical display provides a stable key. Desktop windows can change
    // the actual pixel workload, so remember a coarse viewport-size bucket.
    const area=mobile&&host.screen?host.screen.width*host.screen.height*dpr*dpr:w*h*levels.at(-1)**2;
    return {steps,key:Math.round(area/500000)+'-'+steps};
  }
  function controller(resumeBase=false){
    const {quality}=graphics;
    const auto=quality==='auto'&&!boot.benchmark;
    profile=profileForView();
    motion=auto?motionControl(host,device.motionKey,{mobile,sharpSteps:profile.steps,resolutionKey:profile.key,resumeBase,compare:device.compare}):null;
    pressure=governor(quality,motion);
    pacing=pressure.budget;
    previous=undefined;
  }
  controller();
  // Three normally clears its counts at the next animation callback. Own
  // that boundary, including manual benchmark steps. The overlay samples
  // before the next presentation.
  const draws=()=>renderer.info.render.drawCalls;
  renderer.info.autoReset=false;
  let submitted=draws();
  const tally={frames:0,draws:0,triangles:0};
  const clearTally=()=>{tally.frames=tally.draws=tally.triangles=0};
  // The controller drops a window with a freeze in it, and a p90 hides one long
  // frame. The overlay reports what the player saw, so it keeps its own count
  // and the longest frame in each of the last five seconds.
  const seen={frames:0,ms:0,slow:[0,0,0,0,0],second:0};
  function clearSeen(){seen.frames=seen.ms=0;seen.slow.fill(0)}
  function watch(interval){
    seen.frames++;seen.ms+=interval;
    const second=Math.floor(startAt/1000),{slow}=seen;
    if(second-seen.second>=slow.length)slow.fill(0);
    else for(let s=seen.second+1;s<=second;s++)slow[s%slow.length]=0;
    seen.second=second;
    slow[second%slow.length]=Math.max(slow[second%slow.length],interval);
  }

  // The paper stays sharp in its own layer. The film, the landings and the
  // trailer behind it open on the High budget, with a lower cap on phones and
  // tablets. Loading draws at the smaller size, which is also the floor.
  function menuDensity(w,h,dpr){
    const low=Math.min(dpr,.8,Math.sqrt(260000/(w*h)));
    if(!sharp)return low;
    const {density}=screenBudget(w,h,dpr,mobile,'high',1);
    const high=mobile?Math.min(density,Math.sqrt(1400000/(w*h))):density;
    return high+(low-high)*pace.softness;
  }
  // The parent animates these views while the helm is frozen. They keep
  // their own pace, which never trains driving, and one size for the page,
  // so moving between them doesn't resize the canvas.
  const pace=filmPace();
  function sharpen(){
    if(sharp)return;
    sharp=true;
    resize();
  }
  // A new landing loads its shore. Judge it afresh.
  function settle(){shownAt=undefined;pace.restart()}
  // Leave out cut for a landing or the trailer.
  function previewFrame(draw,dt,cut){
    const now=timer();
    // Resizing clears the canvas. Always do it before drawing this frame.
    if(sharp&&shownAt!==undefined&&pace.frame(now-shownAt,!!cut,cut!==undefined))fit();
    shownAt=now;
    draw(dt);
  }
  function fit(effectsOnly=false){
    const {innerWidth:width,innerHeight:height,devicePixelRatio:dpr}=host;
    if(!width||!height)return;
    const next=profileForView();
    if(motion&&(motion.landscape!==(width>height)||profile.key!==next.key)){
      controller();effectsOnly=false;
    }
    // Compose and capture the same 4:3 field in either phone orientation.
    // Keep enough samples for the saved print even on a very small finder.
    const finder=fitFinder();
    const w=finder?Math.min(960,Math.max(480,finder)):width,h=finder?w*.75:height;
    camera.aspect=w/h;camera.updateProjectionMatrix();
    const boost=Math.max(0,-(motion?.level??0));
    const menu=preview()&&!finder;
    // The finder has its own size. A lost device means the full image did
    // not fit, so the rest of the trip uses the normal budget.
    const full=graphics.quality==='fidelity';
    const quality=finder&&(boost||full)?'high':full&&spared?'auto':full&&!native?'lean':graphics.quality;
    const {density,smooth}=menu?{density:menuDensity(w,h,dpr),smooth:false}:
      screenBudget(w,h,dpr,mobile,quality,pacing.ratio,finder?0:boost);
    if(!effectsOnly){
      renderer.setPixelRatio(density);renderer.setSize(w,h,false);
      edges?.resize(smooth);
    }
    const effects=menu?menuBudget:pressure.budget;
    water.resize(w*density,h*density,effects);
    detail?.(effects);
  }
  // The film and tape looks load when one is picked. The plain picture carries
  // on meanwhile, or for good if the download fails.
  let stock,opening;
  function shoot(draw,clean=false){
    const {picture}=graphics;
    if(!picture||picture==='off'){stock?.unload();return draw()}
    if(!stock)opening??=film().then(made=>{stock=made},()=>{});
    if(!stock||clean)return draw();
    stock.shoot(picture,draw,timer()/1000,still());
  }
  // Build the trip's screen filter behind a menu, which draws without one. It
  // returns a promise while the shaders link, then wants one more call.
  function prime(){
    const {innerWidth:w,innerHeight:h,devicePixelRatio:dpr}=host;
    if(!edges||!preview())return true;
    if(!w||!h||blocked())return false;
    const {quality}=graphics,boost=Math.max(0,-(motion?.level??0));
    return edges.prime(screenBudget(w,h,dpr,mobile,quality==='fidelity'&&spared?'auto':quality,pacing.ratio,boost).smooth);
  }
  function resize(){
    if(blocked())return;
    settle();
    try{fit();redraw(false)}catch(error){crash(error)}
  }
  function configure(){
    metrics.hidden=!graphics.stats;
    spared=false;clearTally();clearSeen();
    controller();
    resize();
  }
  // Returns false while the picture on screen should stay, see drawingRest.
  // `quiet` says that nobody would notice.
  function sample(underway,quiet=false){
    if(preview())return true;
    if(breather.resting(startAt))return false;
    const boost=Math.max(0,-(motion?.level??0));
    // Called before presentation. Pair the previous completed frame with
    // its true start-to-start interval, even if physics clamps its step.
    driving=true;
    if(previous===undefined)return true;
    if(graphics.stats)watch(startAt-previous);
    const {measured}=pressure,changed=pressure.sample(startAt-previous,work,underway);
    if(changed){
      const same=pacing.ratio===pressure.budget.ratio;
      pacing=pressure.budget;
      fit(same&&boost===Math.max(0,-(motion?.level??0)));
    }
    if(!pressure.samples&&graphics.stats&&seen.ms>=600){
      const {level,p90Busy,p90Frame}=pressure.result,fps=1000*seen.frames/seen.ms;
      seen.frames=seen.ms=0;
      // The mirror and shadows skip frames, so average since the last report.
      const n=tally.frames,count=n?Math.round(tally.draws/n):submitted;
      const triangles=n?tally.triangles/n:renderer.info.render.triangles??0;
      clearTally();
      metrics.textContent=(level<0?'Resolution '+(-level)+'/'+profile.steps:'L'+level)+' · '+Math.round(fps)+' fps · '+p90Frame.toFixed(1)+' ms frame · longest '+Math.round(Math.max(...seen.slow))+' · '+p90Busy.toFixed(1)+' ms CPU p90\n'+
        canvas.width+' × '+canvas.height+' · '+count+' draws · '+Math.round(triangles/1000)+'k triangles\n'+
        (device.label??'')+' · '+(graphics.quality==='auto'?'Performance':'Fidelity');
    }
    // A new size has just emptied the canvas, so that frame must be drawn.
    if(!mobile||graphics.quality!=='fidelity'||pressure.measured===measured||!breather.note(pressure.result.fps,pressure.result.level>0,quiet&&!changed,timer()))return true;
    counted();
    driving=false;
    return false;
  }
  function counted(){host.document?.documentElement.setAttribute('data-rests',String(breather.tries))}
  function change(){if(breather.cut(timer()))counted()}
  function warm(){
    if(prepared)return;
    prepare();
    prepared=true;
  }
  function blocked(){return state==='lost'||state==='failed'}
  function crash(error){
    if(blocked())return;
    // A lost context can make a draw throw before the browser delivers
    // webglcontextlost. Leave the restore path active in that window.
    if(renderer.getContext?.()?.isContextLost?.())return lost();
    state='failed';
    renderer.setAnimationLoop(null);
    interrupt(false);
    device.crashed?.();
    boot.crash(error);
    console.error('Game stopped',error);
  }
  function frame(now){
    if(blocked())return;
    // Skip this refresh and let the chip catch up. The next frame reads fresh
    // controls and covers the time. A benchmark times every step it asks for.
    if(previous!==undefined&&!boot.benchmark&&queue.behind())return;
    try{
      renderer.info.reset();
      startAt=timer();
      driving=false;
      advance(now);
      begun=true;
      submitted=draws();
      if(driving){
        tally.frames++;tally.draws+=submitted;tally.triangles+=renderer.info.render.triangles??0;
        work=timer()-startAt;
        previous=startAt;
        queue.submitted();
      }else if(previous!==undefined){
        pressure.reset();clearTally();clearSeen();
        previous=undefined;
      }
    }catch(error){crash(error)}
  }
  function lost(){
    if(blocked())return;
    state='lost';
    previous=undefined;pressure.reset();clearSeen();
    renderer.setAnimationLoop(null);
    interrupt(true);
    boot.lost();
  }
  function restored(){
    if(state!=='lost')return;
    try{
      prepared=false;
      canvas=renderer.domElement;
      renderer.info.autoReset=false;
      submitted=0;
      camera.coordinateSystem=renderer.coordinateSystem;
      // Recovery may have moved from WebGPU to shared WebGL 2.
      spared=graphics.quality==='fidelity';
      // It may have run short of memory. The saved pick returns next time.
      if(graphics.picture)graphics.picture='off';
      if(motion)controller(true);
      water.invalidate();
      refresh();
      fit();
      // Before the first frame the boat has no pose. Drawing it now would
      // leave NaN in the instruments and stop the game at the ramp. The
      // first frame draws the view and opens the curtain itself.
      const programs=begun?gather():null;
      if(!programs)return finishRestore();
      // Every program is gone. Link them together behind the notice instead
      // of holding the page for each one.
      const mine=canvas,current=()=>state==='lost'&&canvas===mine&&!programs.lost;
      programs.fill(()=>redraw(true),()=>water.invalidate()).then(()=>{
        if(!current())return;
        // The page may have turned meanwhile.
        fit();
        finishRestore();
      }).catch(error=>{if(current())restoreBroke(error)});
    }catch(error){restoreBroke(error)}
  }
  function finishRestore(){
    if(begun)redraw(true);
    resume();
    state=loop?'running':'ready';
    if(loop)renderer.setAnimationLoop(loop);
    if(begun)boot.hide();else boot.wait();
    boot.record('restored');
  }
  // A broken restore must never start a second loop or dismiss help.
  function restoreBroke(error){
    state='failed';
    boot.restoreFailed(error);
    console.error('Unable to restore graphics',error);
  }
  function start(callback=frame){
    // A device can be replaced while the loading view prepares the
    // first frame. Let restored() start the original callback once.
    if(state==='lost')loop??=callback;
    if(state!=='ready')return;
    state='running';loop=callback;
    renderer.setAnimationLoop(loop);
  }

  fit();
  metrics.hidden=!graphics.stats;
  // Stop and rotation can leave a benchmark in the same document.
  // Its disposed canvas must never be resized or restored on this page.
  const events=boot.benchmark?.signal?{signal:boot.benchmark.signal}:undefined;
  host.addEventListener('resize',resize,events);
  // No frames arrive in a hidden tab. That is not a freeze.
  host.document?.addEventListener('visibilitychange',()=>{previous=undefined;pressure.reset()},events);
  // The device supervisor owns loss and replacement on both backends.
  listen({lost,restored,failed(error){
    state='failed';
    boot.restoreFailed(error);
  }});
  return {edges,graphics,queue,resize,configure,sample,change,warm,prime,shoot,frame,blocked,start,sharpen,settle,previewFrame,
    get stopped(){return state==='failed'},
    get resting(){return breather.resting(timer())},
    get ratio(){return pacing.ratio},
    get load(){return pressure.result},
    get samples(){return pressure.samples}};
}
