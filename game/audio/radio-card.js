import {services} from '../fleet/services.js';
import {el,helmMessages,setText as write} from '../hud.js';
import {localNotices} from '../messages.js';
import {fleetStatus} from '../air-panel.js';
import {mountRadioFace} from '../finder/radio.js';
import {placeName} from '../basin.js';
import {KNOTS} from '../drive.js';
import {liveSignal} from '../missions/distress.js';

// The radio button, its card and the roster. The room and receiver are
// attached once they exist, since both report back through this card.
export function makeRadioCard({trip,audio,record,release,menuSound,stopped,shown,opened}){
  const panel=el('radioPanel'),card=el('radioCard'),button=el('radio'),roster=el('roster');
  const device=mountRadioFace(button,card);
  const notice=localNotices(el('radioNotice'));
  let room,radio;
  function refresh(){
    for(const item of document.querySelectorAll('[data-fleet-help]'))item.hidden=!services.fleet;
    // The next status writes every label again.
    delete button.dataset.state;
  }
  refresh();
  function report(from,message){
    const surface=panel.hidden?helmMessages:notice;
    if(surface.post(from+' · '+message,'radio'))audio.chirp();
  }
  let origin;
  const pause=el('pauseRadio');
  const chart=el('chartroom'),inFinder=()=>!chart.hidden;
  pause.hidden=button.closest('.airwaves').hidden=!shown;
  function show(){
    if(!panel.hidden)return;
    origin=document.activeElement;
    release();helmMessages.clear();panel.hidden=false;
    menuSound();
    el('hud').inert=el('sheet').inert=true;
    if(inFinder())chart.inert=true;
    radio.stop();device.open();
    focusRadio();
  }
  function focusRadio(){
    const options=[el('radioClose'),el('radioBack'),el('joinRoom'),el('leaveRoom')];
    options.find(control=>control?.offsetWidth&&!control.disabled)?.focus({preventScroll:true});
  }
  function close(){
    notice.clear();panel.hidden=true;
    // The mic must never stay open behind a menu without a mute control.
    if(inFinder())chart.inert=false;
    const covered=inFinder()||stopped()||!el('fieldCamera').hidden||!el('rodView').hidden;
    radio.stop();
    el('sheet').inert=false;
    el('hud').inert=covered||!el('club').hidden||!el('viewer').hidden||(!el('chartroom').hidden&&!el('game').classList.contains('liveChart'));
    origin?.focus({preventScroll:true});
    origin=null;
  }
  panel.onkeydown=e=>{
    if(e.key!=='Tab')return;
    const buttons=[...card.querySelectorAll('button:enabled,summary')].filter(node=>node.offsetWidth);
    const first=buttons[0],last=buttons.at(-1);
    if(e.target!==(e.shiftKey?first:last))return;
    e.preventDefault();(e.shiftKey?last:first).focus();
  };
  let countdown,lastStatus;
  function retryButton(solo,deadline){
    clearTimeout(countdown);
    const join=el('joinRoom'),seconds=Math.ceil((deadline-Date.now())/1000);
    join.disabled=seconds>0;
    join.textContent=seconds>0?'Retry in '+seconds+'s':solo?'Join Edisto':'Retry';
    if(seconds>0)countdown=setTimeout(()=>retryButton(solo,deadline),1000);
  }
  function status(state,seat,peers,retry){
    const {label,title,detail,joined,closed,solo,required,joinable}=fleetStatus(state,seat,peers,trip.skipper.name,services.fleet);
    const info=joined?state+' · '+(peers.size+1)+'/8':state;
    if(info!==lastStatus){record('fleet',info);lastStatus=info}
    if(el('fleetCount').textContent!==label||button.dataset.state!==state){
      write(el('fleetCount'),label);
      write(el('pauseCount'),label);
      const text=!services.fleet?'Radio, solo trip':solo?(closed?'Solo trip, fleet closed':'Solo trip, join the fleet'):
        'Fleet radio, '+(state==='live'?(peers.size+1)+' of 8 boats':label);
      for(const control of [button,pause])control.setAttribute('aria-label',text);
    }
    button.dataset.online=joined?'yes':'no';
    if(button.dataset.state!==state)button.dataset.state=state;
    write(el('radioTitle'),title);
    write(el('radioInfo'),detail);
    el('transmit').hidden=roster.hidden=!joined;
    el('joinRoom').hidden=!joinable;
    retryButton(solo,closed?0:retry);
    el('leaveRoom').hidden=solo;
    el('radioClose').hidden=required;
    if(required)show();
    // A berth can be given to another player on a new trip. Reset their
    // mute when they leave, even when our whole boat goes solo.
    for(const row of [...roster.children]){
      const n=Number(row.dataset.berth);
      if(!peers.has(n)){radio.forget(n);row.remove()}
    }
    if(joined){
      radio.join();
      const entries=[...peers.values()].sort((a,b)=>a.seat-b.seat);
      if(!entries.length)write(roster,'No other boats');
      else if(!roster.childElementCount)roster.textContent='';
      for(const [index,b] of entries.entries()){
        const {badge,speed,active,total,x,z}=b.target;
        let row=roster.querySelector('[data-berth="'+b.seat+'"]');
        if(!row){
          row=document.createElement('div');row.dataset.berth=b.seat;
          const words=document.createElement('span'),mute=document.createElement('button');
          words.append(document.createElement('b'),document.createElement('small'));
          mute.onclick=()=>radio.mute(b.seat);
          row.append(words,mute);roster.insertBefore(row,roster.children[index]||null);
        }
        radio.syncVoice(row);
        const signal=liveSignal(b);
        const work=signal?.kind==='sos'?'SOS':signal?.kind==='help'?'Rescuing #'+signal.other:
          active?'Shrimping':Math.round(speed*KNOTS)+' kt';
        const name='#'+b.seat+' '+badge.name;
        device.nameBoat(row.firstChild.firstChild,name);
        write(row.firstChild.lastChild,(placeName(x,z)||'Unnamed water')+' · '+work+' · '+total+' on ice');
      }
    }else radio.off();
    device.update();
    // A full room hides Close. A departing boat can remove a focused
    // mute button. Keep keyboard navigation inside the open card.
    if(!panel.hidden&&!document.querySelector('dialog[open]')){
      const focus=document.activeElement;
      if(!panel.contains(focus)||focus.closest('[hidden]')||focus.disabled||!focus.offsetWidth)focusRadio();
    }
  }
  function key(e){
    if(!shown)return false;
    // X is a letter in a place name when the chart selector has focus.
    if(e.target?.matches?.('select,input,textarea,[contenteditable]'))return false;
    if(services.fleet&&e.key.toLowerCase()==='x'&&(!inFinder()||!panel.hidden)&&(!stopped()||!el('viewer').hidden||!panel.hidden)){
      if(e.type==='keydown'&&!e.repeat)radio.toggle();
      return true;
    }
    if(!panel.hidden){
      if(e.type==='keydown'&&e.key==='Escape'&&!device.back()&&!el('radioClose').hidden)close();
      return true;
    }
    if((!stopped()||!el('sheet').hidden)&&(chart.hidden||inFinder()&&el('club').hidden)&&e.key.toLowerCase()==='q'&&e.type==='keydown'&&!e.repeat){
      e.preventDefault();opened();show();return true;
    }
    return false;
  }
  pause.onclick=button.onclick=()=>{opened();show()};
  el('radioClose').onclick=close;
  el('joinRoom').onclick=()=>{close();room.start()};
  el('leaveRoom').onclick=()=>{room.solo();close()};
  panel.onclick=e=>{if(e.target===panel&&!el('radioClose').hidden)close()};
  return {status,refresh,report,key,device,get open(){return !panel.hidden},attach(channel,receiver){room=channel;radio=receiver}};
}
