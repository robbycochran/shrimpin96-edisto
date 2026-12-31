// See docs/controls.md. This decides who receives input. The frame's owner
// is separate. For example the full chart has pad focus over a moving boat.
const codes={' ':'space',ArrowUp:'w',ArrowDown:'s',ArrowLeft:'a',ArrowRight:'d'};
const commands=new Set('a s w d r c p escape m f h t j b e l g i v k z space [ ]'.split(' '));

// What the skipper is holding. The camera waits for a drag to end and for
// `until` to pass before it swings back behind the boat.
export function heldControls({sounder,patrol,pressed=()=>document.querySelectorAll('.pressed')}){
  const held={
    keys:new Set(),
    /** @type {{x:number,y:number}|null} */
    drag:null,
    until:0,
    release(){
      sounder.reset();
      held.keys.clear();held.drag=null;patrol.release();
      pressed().forEach(n=>n.classList.remove('pressed'));
    }
  };
  return held;
}

const steering=['a','d','w','s','[',']'];
// One press of a helm key. `live` is read again after each step, because
// closing the chart can end a pause. Commands that return early never count
// as held, so a panel they open cannot leave the boat driving.
export function helmKeys({el,held,paper,live,act,
  buttons=k=>document.querySelectorAll('[data-key="'+k+'"]')}){
  const {keys}=held;
  return function input(k,down){
    if(!down)keys.delete(k);
    if(live.sounding&&down&&steering.includes(k))return;
    if(!el('club').hidden)return;
    if(down&&!keys.has(k)){
      if(live.charted&&k==='escape')return act.closeChart();
      if(live.charted&&k==='p')return el('pause').click();
      if(live.charted&&['c','g'].includes(k))act.closeChart();
      if(k==='k')return act.photos();
      if(k==='z')return act.angling();
      if(k==='p'||k==='escape')return act.pause(!live.paused);
      if(k==='r')return act.reset();
      if(k==='l'&&paper&&live.paused)return act.loadout();
      if(k==='m')return act.mute();
      if(k==='f')return act.fullscreen();
      if(live.paused)return;
      if(live.disabled&&k==='space')return act.tow();
      if(live.disabled&&!['t','h','i','j'].includes(k))return;
      if(k==='v'&&!live.charted)return act.respond();
      if(k==='i')return act.inspect();
      if(k==='l')return act.loadout();
      if(k==='e')act.shrimping(true);
      if(k==='g')act.crewView();
      if((k==='j'||k==='t')&&act.guest())return;
      if(k==='t')act.cycle();
      if(k==='j')act.weather();
      if(k==='b')act.shrimping();
      if(k==='space')act.space();
      if(k==='h')act.clean();
      if(k==='c')act.nextView();
      if(k==='['||k===']')act.trim(k===']'?.04:-.04);
      keys.add(k);
    }
    buttons(k).forEach(n=>n.classList.toggle('pressed',down));
  };
}

// Keyboard, focus loss and gamepad. Controllers press the same keys, so the
// rod, camera, radio and launch panels need no gamepad code of their own.
// Topmost panel first.
export function watchControls({gamepads,key,release,menuOpen,keyboard,onRamp,announce,engage}){
  if(keyboard){
    window.addEventListener('keydown',key);
    window.addEventListener('keyup',key);
  }
  window.addEventListener('blur',release);
  const pad=gamepads({
    send:(name,down)=>{
      if(onRamp()&&name==='b')name='r';
      document.body.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{key:name,bubbles:true,cancelable:true}));
    },
    menuOpen,announce,engage
  });
  window.addEventListener('pointerdown',e=>{if(e.pointerType==='touch')pad.rest()},true);
  window.addEventListener('blur',pad.release);
  return pad;
}

// A loss lets go of the helm, and its cover takes every press until the
// picture is back. Remember what is still down, whether it was pressed before
// the loss or on the cover, so a skipper who keeps holding the throttle
// doesn't have to press again.
const driving=['w','a','s','d'];
// Never the water. A thumb resting there can mean full ahead in portrait.
const grips='[role=slider],'+driving.map(k=>'[data-key='+k+']').join();
export function heldBehind({blocked,key,page=document,host=window}){
  const keys=new Map(),touches=new Map();
  let lapsed=false;
  const name=e=>codes[e.key]||String(e.key).toLowerCase();
  const gripAt=(x,y)=>page.elementFromPoint(x,y)?.closest(grips);
  function clear(){keys.clear();touches.clear()}
  const on=(type,listen)=>host.addEventListener(type,listen,true);
  on('keydown',e=>{if(!e.repeat&&driving.includes(name(e)))keys.set(name(e),e)});
  on('keyup',e=>keys.delete(name(e)));
  on('pointerdown',e=>{
    if(e.button!==0)return;
    // A thumb can slide off the lever and still work it.
    const grip=blocked()?null:e.target.closest(grips);
    if(grip||blocked())touches.set(e.pointerId,{grip,last:e});
  });
  on('pointermove',e=>{
    const touch=touches.get(e.pointerId);
    // A mouse let go outside the window sends no pointerup.
    if(e.pointerType==='mouse'&&!(e.buttons&1))touches.delete(e.pointerId);
    else if(touch)touch.last=e;
  });
  for(const type of ['pointerup','pointercancel'])on(type,e=>touches.delete(e.pointerId));
  // Call on the first frame after the cover, when nothing hides the helm.
  function resume(){
    if(!lapsed)return;
    lapsed=false;
    regrip();
    for(const {grip:held,last} of touches.values()){
      const {clientX,clientY,pointerId,pointerType,isPrimary}=last;
      let grip=held;
      if(held){
        // Something else may be in front of the helm by now.
        const box=held.getBoundingClientRect();
        if(gripAt(box.left+box.width/2,box.top+box.height/2)!==held)grip=null;
      }else grip=gripAt(clientX,clientY);
      // Without the capture a lift would go unheard and leave the boat driving.
      try{grip?.setPointerCapture(pointerId)}catch{continue}
      grip?.dispatchEvent(new PointerEvent('pointerdown',
        {bubbles:true,cancelable:true,clientX,clientY,pointerId,pointerType,isPrimary,button:0,buttons:1}));
    }
  }
  // A press on the chart or a list never reached the helm, and the keyboard
  // only repeats it from then on.
  function regrip(){for(const e of keys.values())key(e)}
  return {resume,regrip,clear,interrupt(){lapsed=true}};
}

/** @param {Iterable<HTMLButtonElement>} buttons */
export function pressButtons(buttons,input){
  for(const b of buttons){
    b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);input(b.dataset.key,true)};
    b.onlostpointercapture=()=>input(b.dataset.key,false);
  }
}

export function dragToLook(canvas,held,{ignore,parked,grab,look,until,zoom}){
  canvas.onpointerdown=e=>{
    if(ignore()||grab(e))return;
    canvas.setPointerCapture(e.pointerId);
    held.drag={x:e.clientX,y:e.clientY};
  };
  canvas.onpointermove=e=>{
    if(!held.drag||parked())return;
    look(e.clientX-held.drag.x,e.clientY-held.drag.y);
    held.drag={x:e.clientX,y:e.clientY};
  };
  canvas.onlostpointercapture=()=>{held.drag=null;held.until=until()};
  canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(e.deltaY*.00064))};
}

export function controlFocus({el,launch,fleet,patrol,lens,rod,viewer,club,blocked,launched,input,
  dialogs=document.getElementsByTagName('dialog')}){
  // These panels live for the page. Check their state, never cache the winner.
  const radio=el('radioPanel'),cooler=el('viewer'),settings=el('club'),sheet=el('sheet');
  const panels=[radio,cooler,settings,el('chartroom'),sheet,el('launchMenu')];
  // Throttle keys first pressed on the water. Loading lets go of anything held
  // before that, and a keyboard then only sends repeats.
  const fresh=new Set();
  function menuOpen(){
    for(const dialog of dialogs)if(dialog.open)return dialog;
    for(const panel of panels)if(!panel.hidden)return panel;
  }
  function key(e){
    const k=codes[e.key]||e.key.toLowerCase();
    if(e.type==='keydown'&&!e.repeat&&launched())fresh.add(k);
    // Tab can move focus to a native control while the skipper is looking
    // back. Release the held glance without intercepting that control.
    if(patrol.pursuing&&e.type==='keyup'&&e.key===' ')return input('space',false);
    if(blocked()||e.metaKey||e.ctrlKey||e.altKey)return;
    const panel=menuOpen();
    if(panel?.open)return;
    const down=e.type==='keydown';
    // Holding Enter to close an overlay can activate a different button
    // as focus returns, including a mic switch. Keep first presses native.
    if(down&&e.repeat&&e.key==='Enter'&&e.target?.matches?.('.micSwitch,#pauseRadio,#radio,#radioCard button,#back,#inspect,#continueTrip')){
      e.preventDefault();return;
    }
    if(panel===radio)return fleet.key(e);
    if(patrol.caught){
      if(down&&!e.repeat&&[' ','Enter','Escape'].includes(e.key)){
        e.preventDefault();patrol.finish();
      }
      return;
    }
    if(lens.active)return lens.key(e);
    if(rod.active&&panel===el('chartroom')){
      // Keep the instrument's native buttons active, including Space.
      if(e.key==='Escape'&&down&&!e.repeat){e.preventDefault();input('escape',true)}
      return;
    }
    if(rod.active)return rod.key(e);
    // A launch shortcut can pass its first throttle press through to the
    // helm. Radio also listens for X in the cooler, and owns Q off chart.
    if(launch.key(e)||fleet.key(e))return;
    if(e.key===' '&&['overhead','toggleTrace','openRod','openLens','radio','mic',
      'missionAgain','missionNext','missionDrive','pilotStatus'].includes(e.target.id))return;
    if(panel===cooler)return viewer.key(e);
    if(panel===settings){
      if(e.key==='Escape'&&down&&!e.repeat){e.preventDefault();club.close()}
      return;
    }
    if(e.key===' '&&(panel===sheet||e.target.id==='snackCount'||e.target.id==='cooler'))return;
    if(panel===el('chartroom')&&
       (e.target.tagName==='SELECT'&&e.key!=='Escape'||e.key===' '&&e.target.tagName==='BUTTON'))return;
    if(!commands.has(k))return;
    e.preventDefault();
    if(!e.repeat)return input(k,down);
    // Take one repeat for the lost press. Any more would press the key again
    // each time a panel lets go of it.
    if(launched()&&'ws'.includes(k)&&!fresh.has(k)){fresh.add(k);input(k,down)}
  }
  return {key,menuOpen};
}

// The green window can close before the thumb lifts. Assistive activation
// gets one click of its own. Never count a pointer's following click again.
export function netControl(button,score){
  button.onpointerdown=e=>{if(e.button===0)score()};
  button.onclick=e=>{if(!e.detail)score()};
}
