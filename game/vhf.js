// Fleet VHF voice controller layered over WebRTC mesh signaling (`radio-link.js`).
// Owns local microphone capture and cancellation, remote `<audio>` playback and
// autoplay-gesture unlock, live TX/RX VU meters (with RTP fallback when Web Audio
// is suspended), per-seat mute state, and both the classic card and V2 handset readouts.

import {el,setText as write} from './hud.js';
import {makeLinks} from './audio/radio-link.js';
import {reception} from './air-panel.js';
import {voiceLevel} from './audio/voice.js';

// A held paddle owns one pointer, even if a second finger is steering.
// stop() also invalidates a pending getUserMedia request.
export function holdToTalk(button,toggle,stop){
  let held=null;
  button.onpointerdown=event=>{
    if(event.button!==0||held!==null)return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    held=event.pointerId;
    button.dataset.held='yes';
    toggle();
  };
  function release(event){
    if(held!==event.pointerId)return;
    held=null;
    delete button.dataset.held;
    stop();
  }
  button.onpointerup=button.onpointercancel=button.onlostpointercapture=release;
  button.oncontextmenu=event=>event.preventDefault();
  // Native keyboard and assistive activation have no pointer press.
  button.onclick=event=>{if(!event.detail&&!event.pointerType)toggle()};
}

const METER_POLL_MS = 50;
const RTP_STALE_MS = 180;
const MIC_CONSTRAINTS = {
  audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},
  video:false
};

function isConnected(peer){
  return peer.pc.connectionState==='connected';
}

function writeMeter(elements,value){
  const level = String(value);
  for(const node of elements){
    if(node.dataset.level===level)continue;
    node.dataset.level = level;
    node.style.setProperty('--level',level);
  }
}

// Read one peer's live 0..5 speaking bar count. Prefer the Web Audio analyser,
// falling back to RTP synchronization-source levels when a suspended AudioContext
// hides PCM samples. Stale packet measurements older than `RTP_STALE_MS` decay to 0.
function peerVoiceLevel(peer,now){
  const audible = peer.playing&&isConnected(peer)&&!peer.audio.muted&&!peer.audio.paused&&!peer.track.muted;
  if(!audible)return 0;
  let level = peer.meter?.read(now)||0;
  if(!level&&peer.receiver.getSynchronizationSources){
    const source = peer.receiver.getSynchronizationSources()[0];
    const sample = source&&now-source.timestamp<RTP_STALE_MS?source.audioLevel||0:0;
    level = peer.rtp(sample,now);
  }
  return level;
}

function formatCaller(firstName,count){
  if(!firstName)return '';
  return count>1?firstName+' +'+(count-1):firstName;
}

// Compute the live voice status labels and handset LCD signal from current state.
// Priority for captions: remote fleet caller > autoplay-unlock prompt > local working boat.
function radioReadout({opening,input,sending,held,caller,idle,listenBlocked,localCall}){
  const micState = opening
    ?'Opening…'
    :!input
      ?'Mic off'
      :input.muted
        ?'Mic interrupted'
        :sending
          ?'Talking'
          :'Mic on';
  const ownVoice = held&&input?'Release to mute':micState;
  const local = Boolean(localCall)&&!caller&&!listenBlocked;
  const caption = caller||(listenBlocked?'Tap for sound':localCall);
  const deviceMode = opening
    ?'wait'
    :input
      ?'tx'
      :caller||local
        ?'rx'
        :'idle';
  const deviceLine = opening
    ?'Opening'
    :input
      ?(input.muted?'Interrupted':'On air')
      :caption||idle;
  return {ownVoice,local,caption,deviceMode,deviceLine};
}

function micAriaLabel({opening,active,device,isIce}){
  if(device&&!isIce&&!active)return 'Hold to talk';
  if(opening)return 'Cancel microphone';
  return active?'Mute microphone':'Turn on microphone';
}

export function makeRadio(room,report,audio,device){
  const power = el('tune');
  const listen = el('listen');
  const readout = el('received');
  const mic = el('mic');
  const speak = el('speak');
  const ice = el('iceMic');
  const chip = el('incoming');
  const tx = document.querySelectorAll('.vu.tx');
  const rx = document.querySelectorAll('.vu.rx');

  const muted = new Set();
  const capable = typeof globalThis.RTCPeerConnection==='function';

  let localCall = '';
  let idle = 'Off';
  // The planner can change the listening preference after the game loads.
  // Once joined, tuning the radio owns the setting across reconnects.
  let disabled;
  let revision = 0;
  let opening = false;
  let input = null;
  let localMeter = null;
  let timer = null;
  let warning = '';

  const network = makeLinks(room,{
    track:onTrack,
    retire,
    change:refresh,
    lost(){
      stop();
      report('Radio','Reconnecting · Mic off');
    }
  });
  const peers = network.links;

  const boatName = peer=>room.peers.get(peer.seat)?.target.badge.name||'Boat '+peer.seat;
  const peerAtSeat = seat=>[...peers.values()].find(peer=>peer.seat===seat);

  // --- Voice meters & live readout ---

  function levels(){
    const now = performance.now();
    const sending = input&&!input.muted&&input.enabled?localMeter?.read(now)||0:0;
    let incoming = 0;
    let count = 0;
    let first = null;
    for(const peer of peers.values()){
      const level = peerVoiceLevel(peer,now);
      if(level){
        first ??= peer;
        count++;
        incoming = Math.max(incoming,level);
      }
      if(Boolean(level)!==Boolean(peer.level)){
        el('roster').querySelector('[data-berth="'+peer.seat+'"]')?.classList.toggle('speaking',Boolean(level));
      }
      peer.level = level;
    }

    writeMeter(tx,sending);
    writeMeter(rx,incoming);

    const caller = formatCaller(first?boatName(first):'',count);
    const held = Boolean(device&&(mic.dataset.held||speak.dataset.held));
    const view = radioReadout({
      opening,
      input,
      sending,
      held,
      caller,
      idle,
      listenBlocked:!listen.hidden,
      localCall
    });

    write(el('ownVoice'),view.ownVoice);
    if(!device)write(el('otherVoice'),caller||idle);
    if(device)device.signal(view.deviceLine,view.deviceMode);
    chip.classList.toggle('working',view.local);
    if(chip.hidden===Boolean(view.caption))chip.hidden = !view.caption;
    write(el('caller'),view.caption);
    audio.speech(Boolean(incoming||sending),opening||Boolean(input));
    if(sending&&peers.size)room.activity();
  }

  function syncMeterTimer(stations){
    const active = Boolean(input)||stations.some(peer=>peer.playing&&!peer.audio?.muted);
    if(!timer&&active)timer = setInterval(levels,METER_POLL_MS);
    if(timer&&!active){
      clearInterval(timer);
      timer = null;
    }
  }

  // --- Control & panel state ---

  function syncMicControls(){
    const active = Boolean(input)||opening;
    const label = opening?'Cancel':active?'Mic on':'Mic off';
    for(const button of [mic,speak,ice]){
      button.hidden = !network.on||(button===ice&&!active);
      button.setAttribute('aria-pressed',String(active));
      const aria = micAriaLabel({opening,active,device,isIce:button===ice});
      button.setAttribute('aria-label',aria);
      button.title = aria+' (X)';
    }
    write(el('micLabel'),label);
    const activeTalk = device&&speak.dataset.held?'Release':'Mute mic';
    write(speak,opening?'Cancel':active?activeTalk:device?'Talk':'Turn mic on');
    device?.update();
    ice.firstChild.textContent = label+' ';
  }

  function refresh(){
    const stations = [...peers.values()];
    const state = reception(stations,{on:network.on,reconnecting:network.reconnecting,capable});
    idle = state.idle;
    listen.hidden = !state.blocked;
    write(readout,warning?(device?warning:warning+' '+state.info):state.info);
    power.hidden = !capable;
    write(power,network.on?(device?'Voice off':'Leave voice'):(device?'Voice on':'Tune in'));
    for(const row of el('roster').children)syncVoice(row);
    power.title = network.on?'Stop listening and mute your mic':'Listen to the fleet';
    el('meters').hidden = !network.on;
    syncMicControls();
    levels();
    syncMeterTimer(stations);
  }

  // --- Local microphone lifecycle ---

  function observeStream(stream){
    try{return audio.monitor(stream)}
    catch{return null}
  }

  // Bump `revision` so any in-flight `getUserMedia` request stops its tracks
  // if it resolves after cancel, blur, or radio shutdown.
  function stop(){
    if(!opening&&!input)return;
    ++revision;
    opening = false;
    if(input){
      input.enabled = false;
      input.stop();
      input = null;
      localMeter?.close();
      localMeter = null;
      network.transmit(null);
    }
    refresh();
  }

  // Keep `getUserMedia` synchronous inside the calling tap (no `await` ahead of it)
  // so mobile browsers treat microphone permission as user-initiated.
  async function toggle(){
    if(input||opening){
      stop();
      return;
    }
    if(!network.on||document.hidden)return;
    if(network.reconnecting){
      report('Radio','Wait for the radio to reconnect');
      return;
    }
    el('game').classList.remove('clean');
    const request = ++revision;
    warning = '';
    opening = true;
    refresh();
    try{
      const stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
      if(request!==revision||!network.on||document.hidden){
        for(const track of stream.getTracks())track.stop();
        return;
      }
      const track = stream.getAudioTracks()[0];
      if(!track||track.readyState==='ended')throw Error('No microphone');
      opening = false;
      input = track;
      track.onended = ()=>{
        if(input===track){
          stop();
          report('Radio','Microphone disconnected');
        }
      };
      track.onmute = track.onunmute = refresh;
      localMeter = observeStream(stream);
      network.transmit(track);
      refresh();
    }catch(error){
      if(request!==revision)return;
      const denied = device
        ?'Allow microphone access, then hold Talk.'
        :'Allow microphone access, then tap the mic.';
      warning = error?.name==='NotAllowedError'?denied:'Check your microphone and try again.';
      // The open card already keeps the permission error in its live
      // readout until the next attempt. Only the helm needs a banner.
      stop();
      if(el('radioPanel').hidden)report('Radio',warning);
      else audio.chirp();
    }
  }

  // --- Remote playback, autoplay unlock & per-seat mute ---

  // Synchronous so `unlock()` and unmuting via `mute()` invoke `audio.play()`
  // inside the originating tap/key gesture.
  function play(peer){
    if(peer.closed||peer.audio.muted)return;
    peer.audio.play().then(()=>{
      if(peer.closed)return;
      peer.playing = true;
      peer.blocked = false;
      refresh();
    },()=>{
      if(peer.closed)return;
      peer.playing = false;
      peer.blocked = true;
      refresh();
    });
  }

  function onTrack(peer,track,receiver){
    const sound = peer.audio = new Audio();
    const stream = new MediaStream([track]);
    peer.receiver = receiver;
    peer.track = track;
    peer.rtp = voiceLevel();
    peer.meter = observeStream(stream);
    sound.playsInline = true;
    sound.muted = muted.has(peer.seat);
    sound.onpause = ()=>{
      if(peer.closed)return;
      peer.playing = false;
      peer.blocked = !sound.muted;
      refresh();
    };
    track.onended = refresh;
    sound.srcObject = stream;
    play(peer);
  }

  function retire(peer){
    peer.meter?.close();
    if(peer.track)peer.track.onended = null;
    if(peer.audio){
      peer.audio.pause();
      peer.audio.srcObject = null;
    }
    el('roster').querySelector('[data-berth="'+peer.seat+'"]')?.classList.remove('speaking');
  }

  function syncVoice(row){
    const seat = Number(row.dataset.berth);
    const peer = peerAtSeat(seat);
    const button = row.lastChild;
    row.classList.toggle('speaking',Boolean(peer?.level));
    button.hidden = !peer?.audio;
    if(!button.hidden){
      write(button,peer.audio.muted?'Unmute':'Mute');
      const label = button.textContent+' '+boatName(peer)+', boat '+seat;
      if(button.getAttribute('aria-label')!==label)button.setAttribute('aria-label',label);
    }
  }

  function mute(seat){
    const peer = peerAtSeat(seat);
    if(!peer?.audio)return;
    const silent = peer.audio.muted = !peer.audio.muted;
    if(silent){
      muted.add(seat);
      peer.audio.pause();
    }else{
      muted.delete(seat);
      play(peer);
    }
    refresh();
    return silent;
  }

  // Keep listening independent of mic permission. A gesture can unlock
  // remote audio in browsers that refused autoplay at connection time.
  function unlock(){
    for(const peer of peers.values()){
      if(peer.blocked&&!peer.audio.muted)play(peer);
    }
  }

  // --- Radio power & page-lifecycle wiring ---

  function off(){
    stop();
    network.close();
    warning = '';
    refresh();
  }

  function join(){
    disabled ??= window.frameElement?.dataset.voice==='off';
    if(network.on||disabled||!capable)return;
    network.open();
    refresh();
  }

  power.onclick = ()=>{
    disabled = network.on;
    if(disabled){
      off();
      audio.say('');
    }else{
      join();
    }
  };

  listen.onclick = unlock;
  window.addEventListener('pointerup',unlock);
  window.addEventListener('keydown',unlock);

  ice.onclick = toggle;
  for(const button of [mic,speak]){
    if(device)holdToTalk(button,toggle,stop);
    else button.onclick = toggle;
  }

  // A browser may finish opening a stream after the player has left
  // the window. Invalidate that request as well as any live track.
  window.addEventListener('blur',stop);
  window.addEventListener('pagehide',off);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)off();
  });

  audio.onAir(who=>{
    if(who===localCall)return;
    localCall = who;
    levels();
  });

  refresh();
  return {
    get tuned(){return !disabled},
    off,
    toggle,
    stop,
    join,
    mute,
    syncVoice,
    forget:seat=>muted.delete(seat)
  };
}
