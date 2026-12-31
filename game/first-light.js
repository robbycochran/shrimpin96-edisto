import {startPosition} from './shore/wharf.js';
import {boatId} from './boats.js';
import {tideAt} from './almanac.js';
import {scenicClock,postcard} from './postcard.js';
import {titleAudio} from './title-audio.js';
import {createReel,openingFrames,firstShots,shotsOf,songLength,stillCast,editCount,recordedEdit} from './reel.js';
import {filmPlan} from './reel-plan.js';
import {filmBoat,filmSkipper} from './reel-airtime.js';
import {creekDetail} from './reel-creek.js';
import {launchPanel} from './finder/launch.js';
import {gamepads} from './gamepad.js';
import {nearestStart} from './reel-storm.js';
import {toast} from './hud.js';
import {tripConfirmation} from './screens.js';

// One game world serves the three paper windows and the live helm. While
// the paper is up, only the parent advances the scene, never the trip.
export function firstLight({programs,gather,drawHelm,redrawWater,linkAhead,primeGauges,introduceStrays,el,boat,model,dress,video,trip,clock,world,weather,viewer,boot,launchFlow,drift,atmosphere,prepareCamera,filmSwing,present,freeze,resume,reset,pause,resetBoat,audio,mute,waterGap,keeper,alone,resumeTrip,takeOver,focusCrew,crewStudy,missions,makeRod,preview,prepareRocket,stageShore,motor,rocketFitted,lineUp,shown=()=>{}}){
  const music=titleAudio(audio,mute,boot.opening?.song);
  let edit=Math.floor(Math.random()*editCount);
  const fields=el('quickStart').elements;
  const still=matchMedia('(prefers-reduced-motion: reduce)');
  let frozen=false,launched=false,mode='',port=0,time=0,pan=0,resting=false,filling=false,holding=false,rehearsing=false,reel;
  let shot,zoom,landing,detail,rod,borrowing;
  // Which shot the picture shows, and when in the film that is. The song keeps
  // `time`. They differ only while something in the next shot isn't ready.
  let plan,planned,picture=0,aboard=false;
  const reels=new Map();
  const shotsIn=cycle=>{
    const which=(edit+cycle)%editCount;
    if(!reels.has(which))reels.set(which,shotsOf(which));
    return reels.get(which);
  };
  function planFor(batch){
    // A replacement canvas has none of the old one's shaders.
    if(planned===batch)return plan;
    planned=batch;
    return plan=batch&&filmPlan({shots:shotsIn,length:songLength,wait:batch.wait,settled:()=>!batch.behind,
      barred:({name})=>filmBoat(name).model==='17r'&&!aboard});
  }
  // Dress the model for the two borrowed boats. The saved boat still owns
  // the handling, locker and the choices in Rig It Up.
  function borrow(wanted){
    if(wanted===borrowing)return;
    borrowing=wanted;
    motor()?.reset();
    const rig=wanted?{...trip.rig,model:wanted.model,hp:String(wanted.power),
      boat:wanted.top==='None'?'open':'montauk',canopy:'Navy'}:trip.rig;
    preview(wanted?filmSkipper(trip.skipper,wanted):trip.skipper,rig,false);
  }
  function close(keep=false){
    programs()?.release();programs()?.cut();
    if(shot?.ramp||reel?.trailerAge!==undefined)launchFlow.clearRamp();
    shot=zoom=landing=null;
    if(reel){
      reel.close();reel=null;borrow(undefined);
      api.quietReel();
    }
    if(mode==='rig')launchFlow.exitSetup(keep);
    mode='';filling=holding=rehearsing=false;el('game').classList.remove('postcard');
  }
  function open(next){
    close();video.settle();mode=next;time=picture=pan=0;
    el('game').classList.add('postcard');
  }
  function lens(dt=0,priming=false){
    // The last pass of a page that is getting ready shows this change.
    if(readying)changed=true;
    else draw(dt,priming);
  }
  function setScene(dt){
    const worldTime=world.seconds+time;
    const staged=reel?.trailerAge!==undefined;
    const seaTime=reel?reel.frame(picture,dt,worldTime):worldTime;
    if(staged&&reel.trailerAge===undefined)launchFlow.clearRamp();
    return seaTime;
  }
  let strays;
  function draw(dt=0,priming=false){
    // A replacement canvas draws itself once its programs are ready.
    if(!mode||!frozen||video.blocked())return;
    if(mode==='rig')launchFlow.turn(pan);
    const seaTime=setScene(dt);
    if(reel){
      // Whatever fails links when it shows.
      if(!still.matches&&(holding||dt&&!resting))strays??=introduceStrays().catch(()=>{});
      // Start the hardware here if it didn't get a head start under the cover.
      // A late import mounts on the current rig, even after a seek.
      if(dt&&!resting){
        music.dialogue();
        if(time>19&&time<50)bringRocket();
      }
      borrow(reel.loan);
      if(reel.burn!==undefined)motor()?.film(reel.burn);
    }
    const bearing=prepareCamera(dt,seaTime),batch=programs?.();
    const show=()=>present(dt,seaTime,bearing,priming);
    // Before PLAY, and while a canvas is replaced, every shader is waited for.
    if(batch&&reel&&!filling&&!readying&&!priming){
      const choose=resting?undefined:planFor(batch);
      const short=batch.reel(show,()=>time%songLength,()=>picture%songLength,choose?.key);
      // Nobody has seen this frame yet. Draw a shot that is ready over it.
      if(short&&choose?.swap()){
        picture=choose.at(time);reel.follow(choose.next);redrawWater();
        draw();
      }
    }else show();
  }
  // The film's second boat has a file of its own. Its shots wait for that.
  let rocketAsked=false;
  function bringRocket(){
    prepareRocket();
    if(rocketAsked)return;
    rocketAsked=true;
    rocketFitted().then(()=>{aboard=true},()=>{});
  }
  // Draw one representative frame per loading tick, with the song
  // still stopped. Always finish back at the creek.
  // A slow phone takes a second or more for each shader. Wait only for the first
  // shots. The others link one at a time from the cover on, in film order.
  // That wait has an end, counted from when the page opened. Past `due` the film
  // starts with whatever is ready, and `last` holds even if the driver is stuck.
  // `moving()` says whether a recording plays meanwhile, which must not stop.
  let linked=0;
  function* prepareReel(moving=()=>false){
    rehearsing=true;linked=0;
    // Under a recording a frame may add only a little that is new.
    const portion=()=>moving()?60:undefined;
    try{
      const now=()=>performance.now(),due=Math.max(75000,now()+20000),last=due+30000;
      // Desktop WebGPU can introduce the late arrivals during the hidden
      // draws. Never wait on a download to start the film.
      const ahead=document.documentElement.dataset.renderer==='g'&&!matchMedia('(pointer:coarse)').matches&&!still.matches;
      if(ahead){
        crewStudy?.cameo?.prepare();
        bringRocket();
      }
      // The film can't start without its very first shot, however late.
      const all=[...openingFrames(edit,ahead)],opening=shotsIn(0)[0].frames;
      let frames=all;
      // A fast driver gathers too, or it would build every later shot here.
      for(let batch=gather?.();batch;batch=replaced(batch)){
        frames=all.filter(t=>t<firstShots);
        let hurried=false,settled=false;
        const waits=()=>{
          if(!hurried&&now()>due){hurried=true;cutShort(batch);batch.hurry(opening)}
          return batch.busy&&now()<last;
        };
        let spread;
        for(const t of frames){
          // Uploads must not queue behind links that are still being built.
          // Draw with the finished ones meanwhile.
          // The loading picture asks for about half of it all by itself.
          const from=t===frames[0]?0:.5+.4*frames.indexOf(t)/frames.length;
          while(waits()){
            linked=Math.max(linked,from?from:.5*batch.share);
            if(moving())spread?.next();
            yield 0;
          }
          linked=Math.max(linked,from);
          spread=breakIn(batch,t,last);
          if(batch.lost)break;
          time=picture=t;
          if(moving())yield* cutTo(t);
          for(let more=true;more&&!batch.lost;){
            time=picture=t;
            more=hurried&&!opening.includes(t)?batch.postpone(()=>lens(0,true),t,portion()):
              batch.rehearse(()=>lens(0,true),t,portion());
            // Its shadows and reflections can follow.
            if(hurried)batch.hurry(opening);
            yield 0;
          }
        }
        batch.settle().then(()=>{settled=true});
        while(waits()||!settled&&!hurried)yield 0;
        linked=.9;
        for(const t of all)if(t>=firstShots&&!batch.lost){
          if(moving())yield* cutTo(t);
          for(let more=true;more&&!batch.lost;){
            time=picture=t;more=batch.postpone(()=>lens(0,true),t,portion());yield 0;
          }
        }
        // Distant trees join up only in an ordinary frame, so draw it like one.
        for(const t of opening)if(!batch.lost){
          // It also plants the shore, which is ready a few tiles at a time.
          if(moving()){yield* cutTo(t);while(stageShore())yield 0}
          for(let more=true;more&&!batch.lost;){
            time=picture=t;more=batch.rehearse(()=>lens(),t,portion());batch.hurry(opening);yield 0;
          }
        }
        batch.settle();batch.release();
        while(waits())yield 0;
        for(const t of frames)if(moving())yield* breakIn(batch,t,last);
        if(!batch.lost){
          // Anything skipped above must not stay in a held reflection.
          redrawWater();
          break;
        }
        // Start again on the canvas that replaces it.
        while(replacing(batch)&&now()<last)yield 0;
        if(now()>=last){cutShort(batch);break}
      }
      for(const [i,t] of frames.entries()){
        // Plant the first shore before borrowing its materials.
        const shore=ahead&&i===0;
        time=picture=t;lens(0,!shore);
        if(shore){
          const flats=shotsIn(0).find(s=>s.name==='flats')?.place;
          strays??=introduceStrays({flats}).catch(()=>{});
        }
        yield (i+1)/(frames.length+1);
      }
      // Shaders and models don't depend on the picture size. Save the larger
      // buffers for the frame the player will see.
      time=picture=0;filling=rehearsing=false;video.sharpen();lens();
    }finally{
      // The cover can stop this early. The film must not build shaders on the spot then.
      filling=rehearsing=false;programs?.()?.release();
    }
  }
  // Under a recording, change the shot, fit its boat and draw it in frames of
  // their own. One frame for all of it is a second or more on a slow phone.
  function* cutTo(t){
    for(const step of [()=>setScene(0),()=>borrow(reel.loan)]){
      if(video.blocked())return;
      time=picture=t;step();yield 0;
    }
  }
  // The first draw with a new shader makes the driver work. Spread that out, so
  // that whatever covers the page keeps moving.
  function* breakIn(batch,t,last){
    for(let more=true;more&&!batch.lost;){
      time=picture=t;more=batch.breakIn(()=>lens(0,true));
      while(!batch.drained&&performance.now()<last)yield 0;
    }
  }
  const cutShort=batch=>console.warn('The film starts before all of it is ready',JSON.stringify({...batch.state,replacing:replacing(batch)}));
  // A lost canvas is replaced in the background, which can take a while. If
  // that fails there's nothing to wait for.
  const replacing=batch=>!video.stopped&&(video.blocked()||programs()===batch);
  const replaced=batch=>batch.lost&&!video.stopped?gather?.():undefined;
  // Another view is wanted than the one `api.ahead` is getting ready.
  let ahead;
  async function dropAhead(){
    const {done}=ahead??{};
    ahead=undefined;
    if(!done)return;
    programs()?.drop();
    await done.catch(()=>{});
  }
  // The first view from the helm needs about 100 programs, and the title's may
  // still be linking when a visitor taps. Drawing it at once would hold the
  // page until the driver had finished them all. Wait behind the cover, which
  // keeps moving. If the graphics are lost meanwhile, stay there until the
  // replacement has the same view ready.
  // All of it together has a limit, also when the graphics are lost and the
  // replacement starts over. What is left then links on demand, and a canvas
  // that is still missing has a notice of its own.
  async function gatherView(launching=false,limit=50000,longest=80000){
    const from=performance.now(),until=end=>()=>Math.max(0,from+end-performance.now());
    const left=until(limit),rest=until(longest);
    // A page that is still getting ready stops here, because its draw has
    // nothing left to show. Don't wait for the shaders it asked for.
    if(readying)programs()?.drop();
    await readying?.catch(()=>{});
    await dropAhead();
    filling=true;
    try{
      await fillView(launching?batch=>fillLaunch(batch,left,rest):async batch=>{
        const ready=await batch.fill(drawHelm,redrawWater,Math.min(45000,left()),rest());
        if(!ready&&!batch.lost)batch.leaveOut();
      },rest);
    }finally{filling=false}
  }
  // The boat page needs about 20 programs the title doesn't, and the landing a
  // few more. Built by the first picture, each held an iPhone's page for up to
  // 0.8 seconds. Try one draw without waiting. If anything in it is missing,
  // return a promise, and draw nothing until it's all there. The page can
  // change meanwhile, and the next pass then draws the new one.
  const seen=new Set();
  let readying,drawnBy,changed=false;
  function firstDraw(){
    if(readying){changed=true;return readying}
    // WebGPU, and a browser that can't link in the background, have no batch.
    const batch=gather?.();
    // A replacement canvas starts with no programs.
    if(batch!==drawnBy){drawnBy=batch;seen.clear()}
    if(!batch||seen.has(mode))return void lens();
    // A draw behind links that are still out would hold the page for them.
    if(!ahead&&!batch.linkingNow&&!batch.collect(()=>lens(),true)&&!batch.wanting){seen.add(mode);return}
    filling=true;
    return readying=getReady().finally(()=>{readying=undefined;filling=false});
  }
  async function getReady(){
    await dropAhead();
    do{
      changed=false;
      await fillView(batch=>batch.fill(()=>draw(),redrawWater),()=>mode?1:0);
      if(!changed&&mode){drawnBy=programs();seen.add(mode)}
    }while(changed&&mode);
  }
  const soon=(job,limit)=>{
    let timer;
    const cut=new Promise(resolve=>{timer=setTimeout(resolve,limit)});
    return Promise.race([job,cut]).finally(()=>clearTimeout(timer));
  };
  async function fillView(fill,left){
    for(let batch=gather?.();batch&&left();batch=replaced(batch)){
      await fill(batch);
      if(!batch.lost)return;
      while(replacing(batch)&&left())await new Promise(resolve=>setTimeout(resolve,50));
    }
  }
  // The scene at the ramp is a drive, so a shader built during it is a freeze.
  // Its first launch gets more ready than the first view.
  async function fillLaunch(batch,left,rest){
    // The gauges have a canvas of their own. Their first turn only asks for
    // the shaders, which link beside the ramp's. The second draws them.
    const dim=error=>{if(!batch.lost)console.warn('The gauges will link on demand',error)};
    let gauges;
    try{gauges=Promise.resolve(primeGauges()).catch(dim)}catch(error){dim(error)}
    // Use the trip's own picture settings. Its finish has different programs
    // from the menu's.
    video.resize();
    // The shadows otherwise wait for a change.
    const ready=await batch.fill(()=>{atmosphere(true);drawHelm()},redrawWater,Math.min(45000,left()),rest(),true);
    if(ready&&launchFlow.stage==='tow'){
      try{await linkAhead(left())}catch(error){if(!batch.lost)console.warn('The shore will link on demand',error)}
    }
    try{await soon(gauges,Math.min(10000,left()));primeGauges()}catch(error){dim(error)}
    if(batch.lost)return;
    if(!ready)console.info('Launch opened early. The rest of the landing follows.');
    else if(!left())console.info('Launch opened early. The rest of the shore follows.');
    if(!ready||!left())batch.leaveOut(()=>launchFlow.stage==='tow');
  }
  // The programs that have been through a launch. Another one needs no wait.
  let steady;
  // Only the paper editor owns this profile. Use the same options, capacity
  // check, draft preview and commit path as the regular trailer.
  function equip({model:id,power,hull,top,callsign,shirt,flag,cooler,decal='club'}){
    fields.model.value=boatId(id);
    fields.hp.value=String(power);fields.canopy.value=top;
    for(const [key,value] of Object.entries({shirt,flag,cooler,hull,decal})){
      if([...fields[key].options].some(o=>o.value===value))fields[key].value=value;
    }
    if(typeof callsign==='string')fields.callsign.value=callsign.slice(0,16);
    launchFlow.read();
  }
  function settings(){
    return {callsign:trip.skipper.name,shirt:trip.skipper.shirt,decal:trip.skipper.decal,
      flag:trip.rig.flag,cooler:trip.rig.cooler};
  }
  const ask=tripConfirmation(el);
  const askNewTrip=()=>ask(true,()=>{keeper()?.end();api.newTrip()});
  el('relaunch').onclick=askNewTrip;
  el('restart').onclick=()=>ask(false,()=>{el('closeRig').click();resetBoat()});
  el('rigShortcut').textContent='Quick rig / Trailer up at ramp';
  el('rig').lastChild.textContent='Quick rig';
  // The first helm frame can hold the page for longer than a message lasts.
  const firstWord=(text,kind='prompt')=>requestAnimationFrame(()=>setTimeout(()=>toast(text,kind,6000)));
  const api={
    freeze(){if(!frozen){frozen=true;freeze()}},
    resume(){if(frozen){frozen=false;resume()}},
    fit(data){
      launchFlow.setup(true,false);equip(data);launchFlow.exitSetup(true);
      return settings();
    },
    music,
    shown,
    // The cover reads its own controller. The paused game never polls.
    gamepads,
    stillCast,
    quietReel(){music.quiet();audio.endReel();motor()?.quiet()},
    // `recorded` says that a recording may play before this film does.
    reel(warm=false,moving,recorded=false){
      open('title');
      if(recorded)edit=recordedEdit;
      detail??=creekDetail(model.parent);
      reel=createReel({boat,trip,clock,weather,viewer,reset,audio,music,model,waterGap,crewStudy,edit,detail,rodGear:()=>rod??=makeRod()});
      if(warm){filling=true;return prepareReel(moving)}
      time=picture=music.time??0;video.sharpen();lens();
    },
    // Settles when the page in the window can be drawn.
    get readying(){return readying},
    view(index,visible=true,tide){
      const ms=scenicClock(index,tide);
      if(mode==='landing'&&port===index&&clock.ms===ms)return;
      open('landing');port=index;shot=postcard(port);
      boat.home=startPosition(port,1,tideAt(ms).level);boat.port=port;
      clock.ms=ms;reset();
      if(visible){video.sharpen();return firstDraw()}
    },
    park(data,menu){
      open('rig');pan=-1.15;video.sharpen();
      launchFlow.setup(true,menu);equip(data);
      return firstDraw();
    },
    equip(data){
      if(mode!=='rig')return;
      equip(data);lens();
      return launchFlow.problem();
    },
    show(t,angle,held=false){
      const dt=Math.min(.16,Math.max(0,t-time));
      time=picture=t;pan=angle;holding=held;resting=still.matches||held;
      const batch=reel&&!resting&&!filling?programs?.():undefined;
      if(batch&&planFor(batch)){picture=plan.at(t);reel.follow(plan.next)}
      // Reduced motion and the held cover draw on demand. Those gaps say
      // nothing about speed, and neither does the wait before the film.
      if(resting){video.settle();lens(dt)}
      else video.previewFrame(lens,dt,reel?.cutsTo(picture));
    },
    putAway(keep){close(keep);return settings()},
    approach(fraction,aspect,scale,t=time){
      zoom={fraction,aspect,scale};api.show(t,pan);
    },
    get canPractice(){return drift.canPractice},
    get defaultDrift(){return drift.preference},
    prepareDrift:drift.prepare,
    // The cover asks before it shows a landing. Nothing here opens the world.
    get savedTrip(){
      const saved=keeper()?.offer;
      return saved&&{port:saved.port,place:saved.place,shrimp:saved.total+saved.spare,at:saved.at};
    },
    dropTrip(){keeper()?.clear()},
    // Plan solo or with the fleet on the game that is already here.
    alone,
    // Straight from the cover to a mission's start line. Without its list the
    // trip still begins, afloat at the nearby landing.
    async mission(id,index,tide,show,covered){
      api.view(index,false,tide);
      await missions?.()?.fetched(id);
      board(index,tide,true);
      const problem=missions?.()?.play(id);
      if(covered)await gatherView();
      await show();
      depart();
      if(problem)firstWord(problem,'warning');
    },
    // How far along the view is that `ahead` gets ready, from 0 to 1.
    get aheadPart(){return ahead?.part??0},
    // Afloat at a landing, for a visitor who watches a recording meanwhile. As
    // soon as the picture is whole this returns the way to go there. Its shadows
    // and reflections then follow until that call. Undefined if another view was
    // wanted first.
    async ahead(index,tide){
      api.view(index,false,tide);
      board(index,tide,true);
      const turn=ahead={most:0,part:0},from=performance.now();
      const left=()=>ahead===turn?Math.max(0,from+80000-performance.now()):0;
      // With no time for the whole view it still waits for what it can't open without.
      const fill=wait=>fillView(batch=>batch.fill(()=>{atmosphere(true);drawHelm()},redrawWater,wait(),left(),'helm'),left);
      filling=true;
      const watch=setInterval(()=>{
        const needed=programs?.()?.needed??0;
        turn.most=Math.max(turn.most,needed);
        if(turn.most)turn.part=Math.max(turn.part,1-needed/turn.most);
      },100);
      try{await (turn.done=fill(()=>0))}finally{clearInterval(watch)}
      if(ahead!==turn)return;
      turn.part=1;
      turn.done=fill(left);
      return async show=>{
        await dropAhead();
        const batch=gather?.();
        if(batch?.lost)await gatherView();
        else if(batch){
          // A picture now would wait behind the shader that is still out.
          batch.hold();
          for(const end=performance.now()+3000;batch.linkingNow&&performance.now()<end;)await new Promise(done=>setTimeout(done,30));
          batch.leaveOut();
        }
        filling=false;
        await show();
        depart();
        requestAnimationFrame(()=>requestAnimationFrame(()=>batch?.release()));
      };
    },
    // The rocket boat, already fitted by the cover, lined up on the Sound jump.
    // Sail without the motor if it is slow to arrive. It bolts on later.
    async rocket(index,tide,show,covered){
      // The motor's shaders link while the page draws. Stay at the title until
      // they're in, because the first frame anywhere else needs more of them and
      // waits for each.
      // A tap while the film gets ready comes before its file was asked for.
      prepareRocket();
      await Promise.race([rocketFitted(),new Promise(resolve=>setTimeout(resolve,8000))]);
      api.view(index,false,tide);
      board(index,tide,true);
      lineUp();
      if(covered)await gatherView();
      await show();
      depart();
      firstWord('Full throttle lights the rocket');
    },
    // From the film straight to the helm, in the shot on screen. Returns the
    // landing nearby, which is where a reset will put the boat.
    get trailering(){return reel?.trailerAge!==undefined},
    get loan(){return borrowing},
    takeWheel(){
      const scene=reel.scene,near=nearestStart(scene.boat);
      const view=filmSwing();
      const skipper=filmSkipper(trip.skipper,borrowing);
      fitLoan();
      // The film draws without the trip's screen filter and shows no shadow of
      // the bow basket. Built on the spot, their three shaders held an iPhone
      // 13 mini for about 7 s. Show the plain picture until they're in.
      video.prime();
      gather?.()?.leaveOut(undefined,true);
      takeOver({...scene,seconds:time},()=>api.sail(near,'on',true));
      // Launching fits the saved hull art. Keep the art from the film, because
      // a repaint in the middle of the shot gives the change away.
      dress(skipper);
      landing=view;
      return near;
    },
    resumeTrip:()=>resumeTrip((index,tide)=>api.sail(index,tide,true)),
    // How much of what the film waits for is linked, from 0 to 1.
    get linked(){return linked},
    get steady(){const batch=gather?.();return !batch||batch===steady},
    // The visitor's wait started with the tap, `spent` milliseconds ago.
    async launch(index,tide,show,spent=0){
      board(index,tide);
      // A repeat visit is ready within five seconds. After that the ramp opens
      // as soon as its first picture is whole, and the rest follows.
      await gatherView(true,Math.max(0,5000-spent),Math.max(0,80000-spent));
      steady=programs();
      await show();
      depart();
    },
    sail(index,tide,afloat){
      board(index,tide,afloat);depart();
    }
  };
  // Commit the pictured hull and engines to this trip only. The paper
  // cover keeps the owned kit, including its original decal.
  function fitLoan(){
    if(borrowing)api.fit({...settings(),hull:trip.skipper.hull,...borrowing});
  }
  // Put the boat and crew in place while the world is still held.
  function board(index,tide=drift.preference,afloat=false){
    const view=zoom?shot:null,fromFilm=api.trailering&&!afloat&&index===0;
    const filmTime=clock.ms;
    const reelBoat=borrowing;
    if(fromFilm)fitLoan();
    close();launched=true;
    launchFlow.setup(false,false);fields.harbor.value=String(index);
    el('launchDrift').value=tide;
    const ramp=!afloat&&(index===2||index===0);
    if(fromFilm){
      launchFlow.takeTrailer();
      // Keep the shot's light with ordinary trip tides. A practice hold
      // or a live fleet owns its clock.
      if(!world.live&&(!tide||tide==='on'))world.change({ms:filmTime,mode:'clear'});
      dress(filmSkipper(trip.skipper,reelBoat));
    }else el(ramp?'trailer':'skipRamp').click();
    landing=view;
    // The trip tide can run in either crew camera. Leave trailer
    // launches in their own view.
    if(!ramp)focusCrew?.();
    atmosphere(true);
  }
  function depart(){
    // The parent has expanded the iframe. Fit before resuming so the
    // very first frame doesn't use the paper window's aspect ratio.
    video.resize();
    api.resume();music.fadeOut();
  }
  clock.ms=Date.parse('2026-11-04T13:00:00Z');
  weather.select('clear');atmosphere(true);
  if(el('game').classList.contains('slimHelm')){
    launchFlow.mountRamp(launchPanel,()=>{
      api.freeze();launched=false;api.chooseLanding();
    });
  }
  window.firstLight=api;
  window.addEventListener('resize',()=>lens());
  const hide=boot.hide;
  boot.hide=()=>{
    hide();boot.hide=hide;api.freeze();
    // Usually here before anyone picks a mission from the cover.
    void missions?.()?.fetched();
    window.parent.postMessage('creek-ready',location.origin);
  };
  return {
    edit(menu){api.edit(menu)},
    // Reduced motion and the held cover show one frame until something changes.
    repaint(){if(resting)lens()},
    syncRig(){
      api.syncRig?.({model:trip.rig.model,hull:trip.skipper.hull,power:Number(trip.rig.hp),
        top:trip.rig.boat==='open'?'None':trip.rig.canopy});
    },
    askNewTrip,
    askReset(paused){
      if(!paused)pause(true);
      ask(false,resetBoat,()=>{if(!paused)pause(false)});
    },
    get launched(){return launched},
    // The cover holds one frame of the film until a tap. Anything else on
    // the reel is either loading or playing.
    get held(){return !!reel&&holding},
    get filming(){return !!reel&&!holding},
    get reel(){return reel},get active(){return !!mode},get frozen(){return frozen},get filling(){return filling},
    // Later shots are drawn once under the sunrise. Their extras can wait.
    get rehearsing(){return rehearsing},
    get staged(){return shot?.ramp||api.trailering},
    get landing(){return landing},
    release(){landing=null},
    compose(camera){
      if(api.trailering)return launchFlow.filmTrailer(reel.trailerAge);
      if(reel)return reel.compose(camera);
      if(shot){
        if(shot.ramp)launchFlow.stageRamp(port,time);
        return shot.frame(camera,model.position,time,pan,zoom?.fraction,zoom?.aspect,zoom?.scale);
      }
    }
  };
}
