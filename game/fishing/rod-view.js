// Angling view: turns rod state into prompts, a moving rod and a catch to look
// over, and turns touch, mouse and keys into casts and cranks. angling.js plays
// the fish; tackle.js draws the rod.
import {clamp,damp} from '../math.js';
import {castTarget,grounds,Rod,driftCork} from './angling.js';
import {limit} from '../missions/patrol.js';
import {describe,fishImpact} from './creel.js';
import {showFishNotes} from './fish-notes.js';
import {takeLine} from './spinning-reel.js';
import {castStroke} from './rod-cast.js';
import {RodLoad} from './rod-load.js';
import {tackle} from './tackle.js';
import {cameraWord} from '../helm-labels.js';

// Only Fidelity installs a lens. The title uses its own tackle directly.
let focus;
export function focusRodWith(lens){
  focus?.reset();
  focus=lens;
}

const el=id=>document.getElementById(id);
const text=(node,value)=>{if(node.textContent!==value)node.textContent=value};
const attr=(node,key,value)=>{if(node.dataset[key]!==String(value))node.dataset[key]=value};
const feet=n=>(n*3.28084).toFixed(1)+' ft';

const FEATURE_SPECIES={flat:'Black drum',marsh:'Tarpon',deep:'Cobia'};
const AIM_LIMIT_RAD=1.34;
const IDLE_LIFT=.179;

// ---------------------------------------------------------------------------
// Pure HUD cue & rod-pose helpers
// ---------------------------------------------------------------------------

export function formatRodCue(game,mark,count,{touch=false,gamepad=false,cameraKey=false}={}){
  const {phase,held,elapsed,fighting,tension}=game;
  let label='',detail='',action='';

  switch(phase){
    case 'ready':
      label=mark?'Cast a line':'Aim away from the bank';
      detail=mark?'Drag to aim · Hold for a longer cast':'Find a clear path from the bow';
      if(mark?.feature){
        detail=mark.feature+' · '+FEATURE_SPECIES[mark.zone]+' water';
      }
      if(mark?.school>.19){
        label='Mullet jumping';
        detail=mark.zone==='marsh'?'Fast bite · Watch for tarpon':'Cast here for a faster bite';
      }
      if(mark&&count>=limit.rod)detail=count+' / '+limit.rod+' rod fish';
      action='Cast';
      break;
    case 'windup':
      label=mark?feet(mark.dist)+' cast':'Blocked';
      detail='Release to cast';
      action='Casting';
      break;
    case 'flight':
      label='Line out';
      detail=feet(mark.dist)+' from the bow';
      action='Casting';
      break;
    case 'wait':
      label=elapsed>game.bite-.68?'A nibble…':'Watch the cork';
      detail='Wait for the strike';
      action='Wait';
      break;
    case 'bite':
      label='Strike!';
      action='Hook';
      detail=gamepad?'Press A to set the hook':
        touch?'Tap the reel or Hook':'Click the reel or press Space';
      break;
    case 'fight':{
      const following=game.tracked>.5;
      label=tension>.72?'Ease up':game.slack>3?'Line slack!':'Reel it in';
      detail=feet(game.travel)+' to go · '+Math.round(tension*100)+'% tension';
      action=tension>.72?'Pause':held?'Reeling':'Hold to reel';
      if(fighting){
        label=game.runSide<0?'← Run left':'Run right →';
        const move=gamepad?'Left stick':touch?'Swipe':'A / D';
        detail=following?'On track · '+feet(game.travel)+' to go':move+' · Follow the fish';
        if(game.jump>.12&&!following)detail='Tarpon jump · Pause and follow';
        if(game.lastRush&&!following)detail='Last run · '+move+' to follow';
        action=held?'Pause':'Let it run';
      }
      break;
    }
    case 'kept':
      label=describe(game.fish);
      detail='Kept · '+count+' of '+limit.rod+' rod fish';
      action=count>limit.rod?'Take helm':'Fish again';
      break;
    case 'miss':{
      const parts=game.lost.split(' · ');
      label=parts[0];
      detail=parts[1]||'Hook when the cork goes down';
      action='Try again';
      break;
    }
  }

  if(cameraKey){
    if(label==='Cast a line')label='';
    if(phase==='wait')detail='';
    if(action==='Hold to reel'&&label==='Reel it in')label=action;
  }
  return {label,detail,action};
}

export function rodPoseTarget(game){
  const {phase,elapsed:t,tension}=game;
  let lift=IDLE_LIFT,flex=0;
  if(phase==='windup'){
    lift=.54+.4*game.charge;
    flex=.16+.16*game.charge+.22*Math.sin(Math.min(Math.PI,t*10));
  }else if(phase==='bite'){
    lift=.015+.08*Math.sin(t*16);
  }else if(phase==='fight'){
    lift=.31+.71*Math.exp(-t*5.1)+.36*tension+.068*Math.sin(t*12)-.089*game.dig;
  }
  return {lift,flex};
}

// ---------------------------------------------------------------------------
// Panel: the prompts, tension gauge and buttons over the water
// ---------------------------------------------------------------------------

function rodPanel(){
  const panel=el('rodView');
  const button=el('rodAction');
  const gauge=el('rodGauge');
  const fish=el('rodFish');
  const title=el('rodPrompt');
  const note=el('rodNote');
  const place=el('rodZone');
  const depth=el('rodDepth');
  const zoom=el('rodZoom');
  const zoomTitle=el('rodZoomTitle');
  const header=panel.querySelector('header');
  const foot=panel.querySelector('.rodFoot');
  const card=panel.querySelector('.rodCue');
  const touch=matchMedia('(pointer:coarse)');

  // Runs every frame, so each write is skipped unless its value changed.
  function cue(game,mark,count){
    markState(game);
    text(place,grounds[mark?.zone]?.name||'Blocked cast');
    text(depth,mark?grounds[mark.arc.rig].rig+' · '+feet(mark.depth)+' deep':'Drag toward open water');
    fillGauge(game);
    const {label,detail,action}=formatRodCue(game,mark,count,{
      touch:touch.matches,
      gamepad:el('game').classList.contains('gamepad'),
      cameraKey:button.classList.contains('cameraKey'),
    });
    cameraWord(button,action);
    text(title,label);
    text(note,detail);
    showFishNotes(fish,game.phase==='kept'?game.fish.kind:null);
  }

  // The stylesheet picks colors and arrows from these.
  function markState({phase,held,fighting,runSide,tracked}){
    const fight=phase==='fight';
    attr(panel,'phase',phase);
    attr(panel,'run',fight&&fighting);
    attr(panel,'side',fight?runSide:0);
    attr(panel,'follow',tracked>.5);
    attr(button,'pressed',held&&phase!=='bite');
  }

  // One bar does two jobs: cast power on the windup, line tension in a fight.
  function fillGauge({phase,charge,tension}){
    gauge.hidden=phase!=='windup'&&phase!=='fight';
    if(gauge.hidden)return;
    gauge.firstElementChild.style.transform='scaleX('+(phase==='windup'?charge:tension).toFixed(3)+')';
  }

  function zoomLabel(moved){
    attr(zoom,'fit',moved);
    text(zoomTitle,moved?'Full view':touch.matches?'Pinch to zoom':'Zoom in');
  }

  // Give the hanging catch the room the header, prompt and button leave free.
  function fitLens(lens){
    const area=foot.getBoundingClientRect();
    const left=card.getBoundingClientRect().right+8;
    const right=button.getBoundingClientRect().left-8;
    lens.fit(innerWidth,innerHeight,header.getBoundingClientRect().bottom,area.top,{
      left,
      right,
      bottom:area.bottom,
    });
  }

  return {panel,button,zoom,cue,zoomLabel,fitLens,framing:[panel,header,foot,card,button]};
}

// ---------------------------------------------------------------------------
// Catch viewer: turn and zoom a kept fish on the ruler
// ---------------------------------------------------------------------------

const CATCH_RETRY_MS=2000;

function loadCatchModules(n){
  return Promise.all([
    n?import(`./ruler.js?attempt=${n}`):import('./ruler.js'),
    n?import(`./catch-lens.js?attempt=${n}`):import('./catch-lens.js'),
  ]).then(([ruler,lens])=>({hangingCatch:ruler?.hangingCatch,CatchLens:lens?.CatchLens}));
}

// Load ruler.js and catch-lens.js on demand once the player opens the rod,
// keeping the kept-fish viewer out of cold startup (#278). Failed downloads
// back off for a short window and retry with a fresh ?attempt query so the
// browser bypasses its cached failed-module entry; landing a new catch retries
// right away if nothing is already in flight.
export function lazyCatchViewer({load=loadCatchModules,retryMs=CATCH_RETRY_MS,now=()=>Date.now()}={}){
  let tools=null,pending=null,retryAt=0,attempt=0;
  return function warm(force=false){
    if(tools||pending||(!force&&now()<retryAt))return tools;
    const n=attempt++;
    pending=new Promise(resolve=>resolve(load(n))).then(mod=>{
      if(typeof mod?.hangingCatch!=='function'||typeof mod?.CatchLens!=='function'){
        throw new TypeError('Missing catch viewer exports');
      }
      tools={hangingCatch:mod.hangingCatch,CatchLens:mod.CatchLens};
      pending=null;
      retryAt=0;
    }).catch(()=>{
      pending=null;
      retryAt=now()+retryMs;
    });
    return tools;
  };
}

function catchViewer(ui,scene,warm){
  let tools=null,realLens=null,show=null;
  // Hold simple zoom/turn input if a quick first catch lands before
  // catch-lens.js finishes downloading, then carry it into CatchLens on load.
  let zoom=1,turn=0;

  // Measuring forces a layout, so wait for a resize instead of asking each frame.
  let layoutDirty=true;
  const resize=new ResizeObserver(()=>{layoutDirty=true});
  for(const node of ui.framing)resize.observe(node);

  function hydrate(loaded){
    if(!loaded||realLens)return loaded;
    realLens=new loaded.CatchLens();
    ui.fitLens(realLens);
    realLens.zoom=zoom;
    realLens.turn=turn;
    realLens.bound();
    layoutDirty=true;
    return loaded;
  }

  function sync(force=false){
    if(!tools)tools=hydrate(warm(force));
    return tools;
  }

  function reset(){
    zoom=1;
    turn=0;
    realLens?.reset();
  }

  function zoomBy(factor,x,y){
    sync(false);
    if(realLens)realLens.magnify(factor,x,y);
    else zoom=clamp(zoom*factor,1,4);
  }

  function label(){
    const currentZoom=realLens?realLens.zoom:zoom;
    const currentTurn=realLens?realLens.turn:turn;
    ui.zoomLabel(currentZoom>1.01||Math.abs(currentTurn)>.01);
  }

  const lens={
    reset,
    release(){realLens?.release()},
    down(id,x,y){
      sync(false);
      realLens?.down(id,x,y);
    },
    move(id,x,y){
      realLens?.move(id,x,y);
    },
    up(id,time){
      realLens?.up(id,time);
    },
  };

  ui.zoom.onclick=()=>{
    if(ui.zoom.dataset.fit==='true')reset();
    else zoomBy(2.25);
    label();
  };

  return {
    lens,
    label,
    warm(){
      warm(false);
    },
    begin(){
      reset();
      layoutDirty=true;
      label();
      sync(true);
    },
    spin(angle){
      sync(false);
      if(realLens)realLens.turn+=angle;
      else turn+=angle;
      label();
    },
    wheel(e){
      e.preventDefault();
      // Some browsers report lines rather than pixels.
      zoomBy(Math.exp(-e.deltaY*(e.deltaMode?.045:.0019)),e.clientX,e.clientY);
      label();
    },
    zoomKey(k){
      if(k==='0')reset();
      else zoomBy(k==='-'?.8:1.25);
      label();
    },
    draw(renderer,game,quiet){
      const loaded=sync(false);
      if(!loaded||!realLens)return;
      if(layoutDirty||realLens.width!==innerWidth||realLens.height!==innerHeight){
        ui.fitLens(realLens);
        layoutDirty=false;
      }
      show??=loaded.hangingCatch(scene.environment);
      show(renderer,game.fish,game.elapsed,quiet,realLens);
    },
  };
}

// ---------------------------------------------------------------------------
// Input: one crank, shared by keys, the action button and the reel itself
// ---------------------------------------------------------------------------

// `hands` is what the player is doing now. The view reads it every frame.
//   heldBy: the pointer or key on the crank. Others are ignored until it lets go.
//   pan: the finger aiming, or following a fish, over open water.
//   swipe: how far that finger or the crank's has swept the rod, -1 to 1.
const idleHands=()=>({heldBy:null,pan:null,swipe:0,left:false,right:false});

function rodInput({ui,hands,game,viewer,begin,finish,turn,onReel,close}){
  const {lens}=viewer;
  const {button,zoom}=ui;
  const aim=el('rodAim');
  let reelX;

  function press(id){
    if(hands.heldBy===null&&begin())hands.heldBy=id;
  }

  function release(id){
    if(id!==hands.heldBy)return;
    hands.heldBy=null;
    finish();
  }

  // Let go of everything without casting, as when the window loses focus.
  function cancel(){
    if(game.phase==='windup')game.reset();
    game.held=false;
    lens.release();
    Object.assign(hands,idleHands());
  }

  // A narrow screen needs a shorter swipe for a full sweep.
  function sweep(pixels){
    hands.swipe=clamp(hands.swipe+pixels/Math.min(67,innerWidth*.135),-1,1);
  }

  function startReel(e){
    if(e.button!==0||hands.heldBy!==null)return;
    e.currentTarget.setPointerCapture(e.pointerId);
    reelX=e.clientX;
    press(e.pointerId);
  }

  function moveReel(e){
    if(e.pointerId!==hands.heldBy||game.phase!=='fight')return;
    sweep(e.clientX-reelX);
    reelX=e.clientX;
    // On a phone, one swipe can pause the crank and follow the fish.
    if(game.fighting&&Math.abs(hands.swipe)>.31)game.release();
  }

  function startPan(e){
    aim.setPointerCapture(e.pointerId);
    hands.pan={x:e.clientX,id:e.pointerId};
  }

  function movePan(e){
    const {pan}=hands;
    if(e.pointerId!==pan?.id)return;
    if(game.phase==='fight')sweep(e.clientX-pan.x);
    else turn((pan.x-e.clientX)*1.98/innerWidth);
    pan.x=e.clientX;
  }

  aim.onwheel=e=>{
    if(game.phase==='kept')viewer.wheel(e);
  };

  aim.onpointerdown=e=>{
    if(e.button!==0)return;
    if(game.phase==='kept'){
      aim.setPointerCapture(e.pointerId);
      lens.down(e.pointerId,e.clientX,e.clientY);
      return;
    }
    if(hands.pan)return;
    const reeling=game.phase==='bite'||game.phase==='fight';
    if(reeling&&hands.heldBy===null&&onReel(e))startReel(e);
    else startPan(e);
  };

  aim.onpointermove=e=>{
    if(game.phase==='kept'){
      lens.move(e.pointerId,e.clientX,e.clientY);
      viewer.label();
    }else if(e.pointerId===hands.heldBy)moveReel(e);
    else movePan(e);
  };

  aim.onpointerup=e=>{
    if(e.pointerId===hands.heldBy)return release(e.pointerId);
    if(game.phase!=='kept')return;
    lens.up(e.pointerId,e.timeStamp);
    viewer.label();
  };

  // Every pan ends here, because lifting the finger also gives up its capture.
  aim.onlostpointercapture=aim.onpointercancel=e=>{
    if(e.pointerId===hands.heldBy)cancel();
    if(e.pointerId===hands.pan?.id)hands.pan=null;
    lens.up(e.pointerId);
  };

  button.onpointerdown=startReel;
  button.onpointermove=moveReel;
  button.onpointerup=e=>release(e.pointerId);
  button.onlostpointercapture=e=>{if(e.pointerId===hands.heldBy)cancel()};
  // Screen readers click without a pointer. Treat that as a quick tap.
  button.onclick=e=>{
    if(!e.detail&&hands.heldBy===null){
      press('click');
      release('click');
    }
  };
  el('stowRod').onclick=close;
  window.addEventListener('blur',()=>{if(!ui.panel.hidden)cancel()});

  // Leave these to the browser, so the other buttons still work by keyboard.
  function forBrowser(k,target){
    return k==='tab'||k==='enter'&&target!==button||
      k===' '&&(target===zoom||target.id==='rodSonar');
  }

  function key(e){
    const k=e.key.toLowerCase();
    const down=e.type==='keydown';
    if(forBrowser(k,e.target))return;
    e.preventDefault();
    // Zoom before the repeat check, so holding the key keeps zooming.
    if(game.phase==='kept'&&down&&['+','=','-','0'].includes(k))return viewer.zoomKey(k);
    if(e.repeat)return;
    if(down&&(k==='escape'||k==='z'||k==='p'))return close();
    if(k==='a'||k==='arrowleft')hands.left=down;
    if(k==='d'||k==='arrowright')hands.right=down;
    if(k===' '||k==='enter')down?press(k):release(k);
  }

  return {key,cancel};
}

// ---------------------------------------------------------------------------
// Rod view controller
// ---------------------------------------------------------------------------

export function makeRodView({roll,scene,camera,model,boat,trip,splash,basin,audio,wildlife,leave,land,catchTools=lazyCatchViewer()}){
  const game=new Rod(roll);
  const pose={game,turn:0,lift:.16,reel:0,drag:0,flex:0};
  const water={};
  const ui=rodPanel();
  const {panel,button}=ui;
  const viewer=catchViewer(ui,scene,catchTools);
  const hands=idleHands();
  const {key,cancel}=rodInput({ui,hands,game,viewer,begin,finish,turn,onReel,close});

  let gear,mark,last;
  let tick=0; // Metres of line left before the reel clicks again.

  function open(){
    // Build the tackle on the first visit. Many trips never fish with a rod.
    gear??=tackle(scene,model,boat,camera,splash,basin,audio.jump);
    viewer.warm();
    game.reset();
    pose.turn=pose.flex=pose.reel=pose.drag=pose.sweep=0;
    pose.lift=.16;
    pose.load=new RodLoad();
    tick=hands.swipe=0;
    trip.angling=pose;
    last=null;
    panel.hidden=false;
    el('game').classList.add('outdoors');
    button.focus({preventScroll:true});
    update(0);
  }

  function close(){
    if(panel.hidden)return;
    stowCatch();
    panel.hidden=true;
    panel.inert=false;
    el('game').classList.remove('outdoors');
    Object.assign(hands,idleHands());
    viewer.lens.reset();
    trip.angling=null;
    focus?.reset();
    gear.close();
    splash.z=-1;
    leave();
  }

  // Freeze the fishing while another panel is on top.
  function suspend(value){
    if(value)focus?.reset();
    panel.inert=value;
    if(value){
      cancel();
      cue();
    }else{
      button.focus({preventScroll:true});
    }
  }

  const overLimit=()=>game.phase==='kept'&&trip.creel.rodCount>limit.rod;

  // A kept fish stays on the ruler until Fish again or Stow rod.
  function stowCatch(){
    if(game.phase==='kept')audio.net(fishImpact(trip.creel,game.fish.kind));
  }

  function cue(){
    ui.cue(game,mark,trip.creel.rodCount);
  }

  // The crank goes down. False when that put the rod away instead.
  function begin(){
    if(overLimit()){
      close();
      return false;
    }
    if(game.phase==='kept'){
      stowCatch();
      viewer.lens.reset();
    }
    game.press();
    cue();
    return true;
  }

  // The crank comes up, which casts if the rod was drawn back.
  function finish(){
    if(game.phase==='windup'){
      // The forward stroke starts from wherever the backswing had got to.
      pose.startLift=pose.lift;
      pose.startFlex=pose.flex;
    }
    // Aim again, because a quick tap can start and end between two frames.
    preview();
    game.release(mark,trip.flow);
    cue();
  }

  function turn(delta){
    if(game.phase==='ready')pose.turn=clamp(pose.turn+delta,-AIM_LIMIT_RAD,AIM_LIMIT_RAD);
  }

  function onReel(e){
    return gear.onReel(e.clientX*2/innerWidth-1,1-e.clientY*2/innerHeight);
  }

  // Once cast, the mark is where the cork is. Until then it follows the aim.
  function preview(){
    mark=game.mark||castTarget(boat,pose.turn,game.range,basin,trip.depthAt,trip.flow);
    if(!game.mark&&mark)mark.school=wildlife.bite(mark.x,mark.z);
  }

  function update(dt,stick=0){
    if(panel.hidden||panel.inert)return;
    // Past the limit, leave time to see the fish before the warden comes.
    if(boat.disabled||boat.airborne||overLimit()&&game.elapsed>=3)return close();

    const steer=clamp(hands.right-hands.left+stick,-1,1);
    if(steer){
      turn(dt*steer);
      if(game.phase==='kept')viewer.spin(dt*2.1*steer);
    }

    const travel=game.travel;
    const landed=game.tick(dt,steer||hands.swipe);
    preview();
    const metres=travel-game.travel;
    if(game.phase==='fight')windLine(metres);
    driftMark(dt);
    relaxSwipe(dt);
    moveRod(dt,metres);
    if(game.phase!==last)enterPhase(game.phase);
    if(landed)keep(landed);
    cue();
  }

  // Turn the reel with the line, clicking by length so the sound keeps pace.
  function windLine(metres){
    takeLine(pose,metres);
    if(!metres||!game.held&&!game.fighting)return;
    tick-=Math.abs(metres);
    if(tick>=0)return;
    audio.reel(game.held?'wind':'drag');
    tick=game.held?.32:.09;
  }

  function driftMark(dt){
    const afloat=game.phase==='wait'||game.phase==='bite';
    // Leave the first splash at the predicted spot before current takes over.
    if(last==='flight'||!afloat||!trip.currentAt||!mark)return;
    driftCork(mark,boat,dt,trip.currentAt,basin.clearance,water);
  }

  // A short swipe holds long enough to play a run with one thumb.
  function relaxSwipe(dt){
    if(!hands.pan&&hands.heldBy===null)hands.swipe=damp(hands.swipe,0,.75,dt);
    if(!game.fighting)hands.swipe=damp(hands.swipe,0,6.25,dt);
  }

  function moveRod(dt,metres){
    const {phase}=game;
    const flight=phase==='flight';
    pose.sweep=game.sweep;
    if(flight){
      castStroke(pose,game.elapsed,game.charge);
    }else{
      const {lift,flex}=rodPoseTarget(game);
      pose.lift=damp(pose.lift,lift,13,dt);
      if(phase==='windup'||phase==='ready')pose.flex=damp(pose.flex,flex,13,dt);
    }
    // In the air, bow the line with the same wind the cast was planned with.
    const wind=flight?game.arc:trip.flow;
    const yaw=boat.yaw+pose.turn;
    pose.load.step(pose,dt,metres,wind.windX*Math.cos(yaw)+wind.windZ*Math.sin(yaw));
  }

  function enterPhase(phase){
    if(phase==='kept'){
      hands.pan=null;
      viewer.begin();
    }
    if(phase==='bite')audio.reel('bite');
    if(phase==='miss')audio.reel('break');
    last=phase;
  }

  function keep(item){
    trip.creel.land(item);
    audio.reel('land');
    land(item);
  }

  function compose(t){
    if(panel.hidden||panel.inert)return;
    gear.compose(pose,mark,t,innerHeight<530);
    focus?.compose(game,camera,gear);
  }

  function draw(renderer,quiet){
    if(panel.hidden||panel.inert)return;
    if(game.phase==='kept')viewer.draw(renderer,game,quiet);
    else if(!focus?.draw(renderer,gear))return gear.draw(renderer);
  }

  return {open,key,close,suspend,update,compose,draw,get active(){return !panel.hidden}};
}
