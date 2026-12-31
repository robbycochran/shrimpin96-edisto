// Standard-mapping gamepads drive the boat with analog throttle and
// steering, and press the same keys as the keyboard for everything else, so
// every panel that already listens for keys works with a controller too.
// In a menu the D-pad moves focus, A presses and B backs out.

// Standard mapping button indices.
const A=0,B=1,X=2,Y=3,LB=4,RB=5,LT=6,RT=7,BACK=8,START=9,UP=12,DOWN=13,LEFT=14,RIGHT=15;
export const driving={[A]:' ',[B]:'Escape',[X]:'b',[Y]:'c',[LB]:'e',[RB]:'v',[BACK]:'g',[START]:'p',
  [LEFT]:'z',[RIGHT]:'k'};
const menu={[A]:'press',[B]:'back',[START]:'back',[UP]:-1,[DOWN]:1,[LEFT]:'left',[RIGHT]:'right'};
const idle={throttle:0,steer:0,look:0};

// Rescale past the dead zone, so a stick at rest is exactly zero (and
// never cancels the assisted helm) and full travel still reaches one.
export function shape(value,dead=.16){
  const size=Math.abs(value);
  if(!(size>dead))return 0;
  return Math.sign(value)*Math.min(1,(size-dead)/(1-dead));
}

// Triggers press forward and reverse; the left stick also drives, pushed
// up for throttle. Squared steering keeps fine control near center for
// idling up to a pole. The right stick looks around.
export function axes(pad){
  const trigger=i=>shape(pad.buttons[i]?.value??0,.06);
  const stickX=shape(pad.axes[0]??0),stickY=shape(-(pad.axes[1]??0));
  const throttle=Math.max(-1,Math.min(1,trigger(RT)-trigger(LT)+stickY));
  return {throttle,steer:Math.sign(stickX)*stickX*stickX,look:shape(pad.axes[2]??0)};
}

// send(key,down) receives keyboard-style keys. menuOpen() returns the open
// panel, or nothing while driving. announce(id) reports connects (id) and
// disconnects (null). engage(true) fires on the first input from a pad, so
// the screen can swap touch controls for button hints; rest() hands the
// screen back to touch until the pad is used again. handle(action,panel,button)
// may take a menu action itself by returning true.
export function gamepads({source=()=>navigator.getGamepads?.()??[],send,menuOpen,announce,engage,handle}={}){
  let active=null,before=new Set(),now=new Set(),current=null,engaged=false,prior=idle;
  const pressed=[];
  function rest(){if(engaged){engaged=false;engage?.(false)}}
  const moved=(value,last)=>value!==0&&value*last<=0;
  function use(busy){if(busy&&!engaged){engaged=true;engage?.(true)}}
  // In an embedded browser getGamepads may exist but reject access.
  // An unavailable controller should never interrupt a keyboard trip.
  function connected(){
    try{
      const pads=source()||[];
      for(let i=0;i<pads.length;i++)if(pads[i]?.connected&&pads[i].mapping==='standard')return pads[i];
    }catch{return null}
  }
  const down=new Map();
  function release(){
    for(const key of down.values())send(key,false);
    down.clear();
  }
  function poll(suspended=false){
    if(suspended){release();return idle}
    const pad=current=connected();
    if((pad?.id??null)!==active){
      release();rest();before.clear();prior=idle;active=pad?.id??null;announce?.(active);
    }
    if(!pad){rest();return idle}
    now.clear();pressed.length=0;
    for(let i=0;i<pad.buttons.length;i++)if(pad.buttons[i]?.pressed)now.add(i);
    for(const i of now)if(!before.has(i))pressed.push(i);
    for(const i of before){
      if(now.has(i)||!down.has(i))continue;
      send(down.get(i),false);down.delete(i);
    }
    const spare=before;before=now;now=spare;
    // A held trigger mustn't reclaim the HUD every frame after a tap.
    // Return on a fresh button press or after crossing a stick dead zone.
    const stick=axes(pad);
    use(pressed.length||moved(stick.throttle,prior.throttle)||moved(stick.steer,prior.steer)||moved(stick.look,prior.look));
    prior=stick;
    const panel=menuOpen();
    if(panel){
      // Hand the pad to the menu without leaving a key held underneath.
      release();
      for(const i of pressed){
        if(menu[i]===undefined||handle?.(menu[i],panel,i))continue;
        navigate(panel,menu[i],send);
      }
      return idle;
    }
    for(const i of pressed){
      if(!driving[i])continue;
      send(driving[i],true);down.set(i,driving[i]);
    }
    return stick;
  }
  function rumble(strength,ms=160){
    if(!current?.connected)return;
    try{
      current.vibrationActuator?.playEffect?.('dual-rumble',
        {duration:ms,strongMagnitude:Math.min(1,strength),weakMagnitude:Math.min(1,strength*.6)})?.catch?.(()=>{});
    }catch{/* Some controllers expose an unsupported effect. */}
  }
  return {poll,rumble,release,rest,get connected(){return active!==null}};
}

function navigate(panel,action,send){
  // The cover's panels live in the page around the game.
  const focus=panel.ownerDocument.activeElement,inside=panel.contains(focus);
  if(action==='press'){if(inside)focus.click();else step(panel,1);return}
  if(action==='back'){
    // A synthetic Escape doesn't close a <dialog>, so use its own close button.
    if(panel.tagName==='DIALOG'){
      const close=panel.querySelector('.dismiss');
      if(close)close.click();else panel.close();
      return;
    }
    send('Escape',true);send('Escape',false);return;
  }
  const by=action==='left'?-1:action==='right'?1:action;
  if(!by)return;
  if(typeof action==='string'&&inside&&focus.tagName==='SELECT'){
    // Left and right change a dropdown in place, like a console menu.
    const n=focus.options.length,was=focus.selectedIndex;
    // With nothing chosen, right starts at the first choice and left at the last.
    const from=was<0&&by<0?n:was;
    for(let i=1;i<=n;i++){
      const j=(from+by*i+n)%n,option=focus.options[j];
      if(option.disabled||option.hidden||option.parentElement.disabled)continue;
      focus.selectedIndex=j;break;
    }
    if(focus.selectedIndex===was)return;
    focus.dispatchEvent(new Event('input',{bubbles:true}));
    focus.dispatchEvent(new Event('change',{bubbles:true}));
    return;
  }
  step(panel,by);
}

// Move focus through the panel's visible, enabled controls. Wraps around.
function step(panel,by){
  const items=[...panel.querySelectorAll('button,select,input,summary,a[href],[tabindex]:not([tabindex="-1"])')]
    .filter(n=>!n.disabled&&n.getClientRects().length&&n.checkVisibility?.({visibilityProperty:true})!==false);
  if(!items.length)return;
  const at=items.indexOf(panel.ownerDocument.activeElement);
  const from=at<0?(by>0?-1:items.length):at;
  items[(from+by+items.length)%items.length].focus({focusVisible:true});
}
