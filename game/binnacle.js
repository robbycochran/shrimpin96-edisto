// The gates are steady touch surfaces. Only the artwork moves with the hull.
export function wheelAxis(offset,width){
  const travel=Math.max(1,width*.38-4);
  const u=Math.min(1,Math.max(0,(Math.abs(offset)-4)/travel));
  // Keep a few millimetres around center for small corrections. End stops
  // still give full lock, including a direct press with no preceding drag.
  return u===0?0:Math.sign(offset)*u*(.34+.66*u);
}

// A truck has detents. Once in gear, thumb drift within the same half
// keeps it engaged. Lifting always returns to Park.
export function truckGear(delta,height,held){
  const margin=height*.12;
  if(delta>margin)return 1;
  if(delta<-margin)return -1;
  return held*delta>0?held:0;
}

export function truckSteer(offset,width){
  if(Math.abs(offset)<=4)return 0;
  // The inner spokes make a useful nudge, the rim still reaches full lock.
  return Math.sign(offset)*(.36+.64*Math.abs(wheelAxis(offset,width)));
}

function phoneTouch(e,hud){
  return e.pointerType==='touch'&&Math.min(innerWidth,innerHeight)<=600&&
    !!hud.closest('#game.slimHelm:not(.pageZoom)');
}

function leverPower(delta,height){
  return Math.sign(delta)*Math.max(0,Math.abs(delta)-6)/(height*.33-6);
}

// The old FWD button sat under the resting thumb. Let that grip roll a
// little, ease off over 14px and cross a neutral detent before reversing.
// Start in open water higher up to back out without ever going ahead.
// With the bow in mud the helm says to hold reverse, so a low press does.
export function phonePower(start,y,center,height,relative,mired=false){
  const low=start>center+6;
  const down=y-start;
  if(low&&mired){
    if(down>-24)return -Math.min(1,(24+down)/14);
    return Math.min(1,Math.max(0,leverPower(Math.min(center,start-28)-y,height)));
  }
  if(low&&down<24)return Math.min(1,(24-down)/14);
  const origin=relative?start:center;
  if(!low&&y<origin)return Math.min(1,leverPower(origin-y,height));
  // Never shift on contact. A direct press must also cross the lever's center.
  const reverseAt=low?start+34:Math.max(start+20,origin+6);
  return y>reverseAt?-Math.min(1,(y-reverseAt)/(height*.33-6)):0;
}

function makeLamps(control,wheel){
  const strip=document.createElement('span');
  strip.className='helmLamps';
  strip.setAttribute('aria-hidden','true');
  const bulbs=[];
  for(let i=wheel?-5:1;i<=5;i++){
    const bulb=document.createElement('span');
    if(wheel)bulb.style.setProperty('--slot',i);
    strip.append(bulb);
    bulbs.push(bulb);
  }
  control.append(strip);
  let last,previousLift;
  return (n,lift)=>{
    lift=Math.round(lift);
    if(lift!==previousLift)strip.style.setProperty('--thumb',lift+'px');
    previousLift=lift;
    const level=Math.sign(n)*Math.ceil(Math.abs(n)/20);
    if(last===level)return;
    last=level;
    for(const [index,bulb] of bulbs.entries()){
      const slot=wheel?index-5:index+1;
      bulb.classList.toggle('lit',slot===0||((!wheel||slot*level>0)&&Math.abs(slot)<=Math.abs(level)));
    }
  };
}

function axisControl(hud,wheel,truck){
  const control=document.createElement('div');
  control.id=truck?(wheel?'truckWheel':'truckGate'):(wheel?'wheelSlide':'binnacle');
  control.tabIndex=0;
  control.setAttribute('role','slider');
  control.setAttribute('aria-label',wheel?'Steering':truck?'Truck shifter':'Boat throttle');
  control.setAttribute('aria-orientation',wheel?'horizontal':'vertical');
  control.setAttribute('aria-valuemin','-100');
  control.setAttribute('aria-valuemax','100');
  control.setAttribute('aria-keyshortcuts',wheel?'ArrowLeft ArrowRight A D':'ArrowUp ArrowDown W S');
  control.title=wheel?'Press either side or slide to steer. Release to center.':'Push up to go ahead. Pull down to reverse. Release for neutral.';
  if(truck){
    control.innerHTML=wheel?'<span class="hideRim"></span>':
      '<span class="gearBox" aria-hidden="true"><b>D</b><b>P</b><b>R</b><i></i></span>';
    if(wheel)control.firstElementChild.insertAdjacentHTML('afterend','<i aria-hidden="true"></i><i aria-hidden="true"></i>');
    if(!wheel)control.title='Push up to drive. Pull down to reverse. Release to park.';
  }else{
    control.innerHTML=wheel?
      '<div class="wheelTrack"><i></i><b></b></div>':
      '<div class="gateFace"><div class="sector"></div><div class="arm"></div><div class="pivot"></div><div class="grip"></div></div>';
  }
  hud.append(control);
  const lamps=truck?null:makeLamps(control,wheel);
  let finger=null;
  let pointer=null,origin=null,value=null,unread=false,tap=0,mired=false;
  function show(axis){
    const n=Math.max(-100,Math.min(100,Math.round(axis*100)));
    if(value===n)return;
    value=n;
    control.style.setProperty('--throw',n/100);
    if(truck&&!wheel){
      const gear=n>0?'Drive':n<0?'Reverse':'Park';
      control.dataset.gear=gear;
      control.setAttribute('aria-valuenow',n);
      control.setAttribute('aria-valuetext',gear);
      return;
    }
    if(truck&&wheel)control.dataset.turn=n>0?'right':n<0?'left':'';
    if(!wheel)control.dataset.gear=n>0?'ahead':n<0?'astern':'neutral';
    const direction=wheel?(n>0?'Right':'Left'):(n>0?'Ahead':'Reverse');
    control.setAttribute('aria-valuenow',n);
    control.setAttribute('aria-valuetext',n===0?(wheel?'Centered':'Neutral'):direction+' '+Math.abs(n)+'%');
  }
  function reset(){
    unread=false;tap=0;
    if(pointer===null&&value===0)return;
    const id=pointer;
    pointer=null;origin=null;finger=null;
    if(id!==null&&control.hasPointerCapture(id))control.releasePointerCapture(id);
    control.classList.remove('held','litHelm');
    show(0);
  }
  function move(e){
    if(e.pointerId!==pointer)return;
    const {left,width,top,height,bottom}=control.getBoundingClientRect();
    if(wheel)show((truck?truckSteer:wheelAxis)(e.clientX-(origin??left+width/2),width));
    else if(finger?.portrait)show(phonePower(finger.start,e.clientY,finger.center,height,origin!==null,finger.mired));
    else{
      const delta=(origin??top+height/2)-e.clientY;
      show(truck?truckGear(delta,height,value/100):leverPower(delta,height));
    }
    if(finger)lamps(value,bottom-e.clientY);
  }
  control.addEventListener('touchstart',e=>{
    if(e.cancelable&&!control.closest('.pageZoom'))e.preventDefault();
  },{passive:false});
  function press(e,relative){
    if(pointer!==null||e.button!==0)return;
    e.preventDefault();
    pointer=e.pointerId;
    if(!truck&&phoneTouch(e,hud)){
      const box=control.getBoundingClientRect();
      finger={portrait:innerHeight>innerWidth,start:e.clientY,center:box.top+box.height/2,mired};
      control.classList.add('litHelm');
    }
    // Keep the original axis even after crossing the chart.
    origin=relative?(wheel?e.clientX:e.clientY):null;
    unread=wheel;tap=0;
    control.setPointerCapture(pointer);
    control.classList.add('held');
    move(e);
  }
  control.onpointerdown=e=>{
    // A thumb resting on the bottom left corner shouldn't turn the boat.
    const corner=wheel&&!truck&&phoneTouch(e,hud)&&innerHeight>innerWidth&&
      innerHeight-e.clientY<=32&&e.clientX<=32;
    press(e,corner);
  };
  control.onpointermove=move;
  control.onpointerup=control.onpointercancel=control.onlostpointercapture=e=>{
    if(e.pointerId!==pointer)return;
    // A quick tap can begin and end between game ticks. Deliver it once.
    // Interrupted or already sampled touches release immediately.
    const pulse=unread&&e.type==='pointerup'?value:0;
    reset();
    tap=pulse;
  };
  control.oncontextmenu=e=>e.preventDefault();
  show(0);
  return {
    face:control.firstElementChild,show,
    grab(e){
      if(innerHeight-e.clientY>Math.min(200,innerHeight*.24)){
        // Browser bars and the home indicator can leave almost no water
        // above the lever. Keep a full thumb's height for a neutral pull.
        if(wheel||e.clientY<control.getBoundingClientRect().top-48)return false;
      }
      const style=getComputedStyle(control);
      if(style.pointerEvents==='none'||style.visibility!=='visible'||!control.getClientRects().length)return false;
      press(e,true);
      return true;
    },
    get value(){return value/100},
    // Read when a thumb lands. A held one keeps its direction.
    set mired(on){mired=on},
    reset,
    read(axis,buttons){
      if(pointer!==null){unread=false;return value/100}
      if(tap){
        const pulse=tap/100;tap=0;
        show(pulse);
        return pulse;
      }
      show(axis+buttons);
      return axis;
    }
  };
}

export function truckControls(ramp){
  return axes(ramp,true,true);
}

export function makeBinnacle(game,compact){
  return axes(game.querySelector('#hud'),compact,false);
}

function axes(hud,compact,truck){
  const lever=axisControl(hud,false,truck);
  const wheel=compact?axisControl(hud,true,truck):null;
  function reset(){lever.reset();wheel?.reset()}
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()});
  window.addEventListener('blur',reset);
  return {
    face:lever.face,reset,
    // Only called on bare water, so interactive instruments and actions
    // always win. Leave the middle of the wake available for camera drags.
    grabWater(e){
      if(truck||!wheel||hud.inert||innerHeight<=innerWidth||!phoneTouch(e,hud))return false;
      const reach=Math.min(168,innerWidth*.38);
      if(e.clientX<=reach)return wheel.grab(e);
      if(innerWidth-e.clientX<=reach)return lever.grab(e);
      return false;
    },
    indicate(throttle,steer){lever.show(throttle);wheel?.show(steer)},
    get steer(){return wheel?.value??0},
    get throttle(){return lever.value},
    apply(stick,keys,mired){
      lever.mired=mired;
      const throttle=lever.read(stick.throttle,Number(keys.has('w'))-Number(keys.has('s')));
      const steer=wheel?wheel.read(stick.steer,Number(keys.has('d'))-Number(keys.has('a'))):stick.steer;
      return throttle===stick.throttle&&steer===stick.steer?stick:{...stick,throttle,steer};
    }
  };
}
