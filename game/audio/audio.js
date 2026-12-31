import {jumpSound} from './jump-sounds.js';
import {recordingsEnabled,effectBank,marshCalls,impactSounds,victorySong} from './effects.js';
import {castBuffers,netSounds} from '../fishing/net-sounds.js';
import {callText,silentCalls,voices} from './calls.js';
import {motorBus} from '../motor.js';
import {recall,remember} from '../platform.js';
import {gameGain,monitor} from './voice.js';

// Short piezo envelopes, sent through the boat's existing master gain.
// The oscillator stops after release and does not need a clip download.
const keyTones={
  tap:[1570,.039],
  enter:[1880,.066],
  back:[1190,.052]
};
export function keyTone(ctx,output,kind){
  const [hz,duration]=keyTones[kind]??keyTones.tap;
  const t=ctx.currentTime;
  const osc=ctx.createOscillator(),amp=ctx.createGain();
  osc.type='sine';
  osc.frequency.value=hz;
  amp.gain.setValueAtTime(0,t);
  amp.gain.linearRampToValueAtTime(.085,t+.002);
  amp.gain.linearRampToValueAtTime(.06,t+duration*.65);
  amp.gain.exponentialRampToValueAtTime(.0001,t+duration);
  osc.connect(amp);
  amp.connect(output);
  osc.onended=()=>{osc.disconnect();amp.disconnect()};
  osc.start(t);
  osc.stop(t+duration+.002);
}

// Game synthesis and voice meters share a context but no audio routes.
const soundKey='shrimpin96.sound';
const captionKey='shrimpin96.captions';

// Four-layer thunder: initial crack followed by progressively lower echoes.
// Columns: [delaySeconds, startHz, durationSeconds, peakGain].
const THUNDER_LAYERS=[
  [0,1480,.37,.64],
  [.06,340,1.73,2.7],
  [.29,154,2.83,3.5],
  [1.04,101,3.08,2.95]
];

// Fallback cheer phrasing when the decoded cheer clip is not yet ready.
// Columns: [startSeconds, durationSeconds, fundamentalHz].
const CHEER_PHRASES=[[0,.44,234],[.5,.72,266],[1.25,.75,219]];
const CHEER_FORMANTS=[338,2260,3080];

// Synthesized fallback envelopes for tow, patrol, impact, flare and horn cues.
// Columns: [delaySeconds, startHz, endHz, durationSeconds, peakGain].
const TOW_CUE_PARTS={
  blast:[[0,214,35,.41,.86],[.03,121,24,1.31,.7],[.23,157,19,1.17,.44]],
  patrol:[[0,572,1060,.27,.12],[.17,1050,559,.3,.08]],
  hit:[[0,260,44,.23,.34],[.049,115,23,.38,.72],[.15,157,38,.23,.44]],
  flare:[[0,362,44,.18,.56],[.012,95,27,.24,.75],[.076,1190,257,1.59,.083]],
  horn:[[0,372,344,.52,.165],[0,489,463,.47,.091],[.62,382,338,.46,.14],[.62,491,460,.44,.09]]
};

// Five-partial pull-tab snap and upward aluminium ring.
// Columns: [delaySeconds, startHz, endHz, durationSeconds, normalGain, rareGain?].
const CAN_PARTIALS=[
  [0,374,109,.136,.32],
  [.015,2810,1780,.096,.088],
  [.053,918,1083,.161,.12],
  [.139,1351,1430,.34,.089],
  [.215,2141,2141,.4,.029,.096]
];

// Synthesized rod/reel cues: dry retrieve ratchet, drag clicks and strike double-click.
// Columns: [delaySeconds, startHz, durationSeconds, peakGain].
const REEL_TONES={
  bite:[[0,1470,.11,.14],[.112,2160,.11,.121]],
  land:[[0,470,.21,.156],[.118,705,.29,.132],[.24,940,.38,.079]],
  drag:[[0,1870,.029,.053],[.009,2480,.019,.022]],
  break:[[0,922,.2,.21]],
  wind:[[0,660,.045,.087],[.023,1330,.032,.036]]
};

// Callers that use dedicated UI chrome instead of the generic on-air radio badge.
const SILENT_SIGNAL_CALLERS=new Set(['Marine Patrol','Deckhand']);

// Opening the output device can block the first throttle event for several frames.
// Pay that cost during loading by reserving a silent suspended context and letting
// the worker prepare cast-net buffers before controls appear. Some browsers require
// a user gesture even to construct an AudioContext, so tolerate refusal.
function reserveStandbyDevice(enabled,away){
  if(!enabled||away||!window.AudioContext)return {standby:undefined,casts:undefined};
  try{
    const standby=new AudioContext();
    if(standby.state==='running')standby.suspend().catch(()=>{});
    return {standby,casts:castBuffers(standby)};
  }catch{
    return {standby:undefined,casts:undefined};
  }
}

// Shared 4-second white-noise loop feeding hull spray, wind, rain, thunder and
// bench voices (such as the rocket).
function createNoiseBuffer(ctx){
  const buffer=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate);
  const samples=buffer.getChannelData(0);
  for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
  return buffer;
}

// One looping filtered noise bed connected into the weather bus at zero gain.
function createNoiseBand(ctx,noise,weatherBus,kind,hz,q,offset){
  const source=ctx.createBufferSource();
  source.buffer=noise;
  source.loop=true;
  const filter=ctx.createBiquadFilter(),amp=ctx.createGain();
  filter.type=kind;
  filter.frequency.value=hz;
  filter.Q.value=q;
  amp.gain.value=0;
  source.connect(filter);
  filter.connect(amp);
  amp.connect(weatherBus);
  source.start(0,offset);
  return {amp,filter};
}

// Build the mixer hierarchy once on first activation: master gain -> destination,
// ambience -> master gain, weather bus -> ambience, plus all voice/motor/SFX banks.
function buildAudioGraph(ctx,{basin,casts,soon,announce}){
  const volume=ctx.createGain();
  volume.gain.value=0;
  volume.connect(ctx.destination);
  const ambience=ctx.createGain();
  ambience.connect(volume);

  const banter=voices(ctx,volume,ambience,fetch,announce);
  const motor=motorBus(ctx,ambience);
  const effects=effectBank(ctx,ambience,fetch,soon);
  const wet=netSounds(ctx,ambience,effects.play,casts);
  const impact=impactSounds(effects.play);
  const birds=basin?marshCalls(basin,effects.play):undefined;

  const noise=createNoiseBuffer(ctx);
  const water=ctx.createBufferSource();
  water.buffer=noise;
  water.loop=true;
  const cutoff=ctx.createBiquadFilter();
  cutoff.type='lowpass';
  const hiss=ctx.createGain();
  hiss.gain.value=0;
  water.connect(cutoff);
  cutoff.connect(hiss);
  hiss.connect(ambience);
  water.start();

  const weatherBus=ctx.createGain();
  weatherBus.connect(ambience);
  const wind=createNoiseBand(ctx,noise,weatherBus,'lowpass',286,4,.78);
  const rain=createNoiseBand(ctx,noise,weatherBus,'bandpass',3540,.55,1.84);

  return {volume,banter,motor,effects,wet,impact,birds,noise,hiss,cutoff,weatherBus,wind,rain};
}

// The crack and its progressively lower echoes arrive after the visual discharge.
// Never queue these through the microphone bus.
function synthesizeThunder(ctx,noise,weatherBus,strength){
  for(const [delay,freq,len,gain] of THUNDER_LAYERS){
    const t=ctx.currentTime+delay,source=ctx.createBufferSource();
    source.buffer=noise;
    source.loop=true;
    source.playbackRate.value=.91+.18*Math.random();
    const echo=ctx.createBiquadFilter(),amp=ctx.createGain();
    echo.type='lowpass';
    echo.Q.value=2;
    echo.frequency.setValueAtTime(freq,t);
    echo.frequency.exponentialRampToValueAtTime(54,t+len);
    amp.gain.setValueAtTime(0,t);
    amp.gain.linearRampToValueAtTime(gain*strength,t+.026+.052*delay);
    amp.gain.exponentialRampToValueAtTime(.002,t+len);
    source.connect(echo);
    echo.connect(amp);
    amp.connect(weatherBus);
    source.start(t,Math.random()*3);
    source.stop(t+len+.01);
  }
}

// Keep the rising synthesized whoops if the decoded cheer clip is not ready.
function synthesizeCheer(ctx,volume){
  for(const voice of [0,1])for(const [start,len,pitch] of CHEER_PHRASES){
    const t=ctx.currentTime+start+voice*.092,base=pitch*(voice?.786:1);
    const osc=ctx.createOscillator(),amp=ctx.createGain();
    osc.type='sawtooth';
    osc.frequency.setValueAtTime(.73*base,t);
    osc.frequency.exponentialRampToValueAtTime(base*1.22,t+.091);
    osc.frequency.exponentialRampToValueAtTime(base,t+len*.73);
    osc.frequency.exponentialRampToValueAtTime(base*.71,t+len);
    amp.gain.setValueAtTime(0,t);
    amp.gain.linearRampToValueAtTime(.32,t+.064);
    amp.gain.linearRampToValueAtTime(.23,t+len*.81);
    amp.gain.linearRampToValueAtTime(0,t+len);
    for(const hz of CHEER_FORMANTS){
      const peak=ctx.createBiquadFilter();
      peak.type='bandpass';
      peak.Q.value=hz===338?3:9;
      peak.frequency.setValueAtTime(hz*.78,t);
      peak.frequency.linearRampToValueAtTime(hz*(voice?.92:1),t+.13);
      osc.connect(peak);
      peak.connect(amp);
    }
    amp.connect(volume);
    osc.start(t);
    osc.stop(t+len+.018);
  }
}

// Short two-tone snag chirp used both directly and as the pole-hit fallback.
function synthesizeChirp(ctx,volume){
  const tone=ctx.createOscillator(),gain=ctx.createGain(),t=ctx.currentTime;
  tone.frequency.setValueAtTime(990,t);
  tone.frequency.setValueAtTime(745,t+.067);
  gain.gain.setValueAtTime(.11,t);
  gain.gain.exponentialRampToValueAtTime(.001,t+.185);
  tone.connect(gain);
  gain.connect(volume);
  tone.start();
  tone.stop(t+.19);
}

// Synthesized fallback for a prop strike, blast, patrol siren, flare whistle,
// or two short horn blasts from an approaching skiff. Everything shares volume.
function synthesizeTowCue(ctx,volume,noise,weatherBus,event){
  const start=ctx.currentTime;
  if(event==='blast')synthesizeThunder(ctx,noise,weatherBus,1.18);
  const parts=TOW_CUE_PARTS[event]??TOW_CUE_PARTS.horn;
  for(const [delay,hz,end,length,power] of parts){
    const osc=ctx.createOscillator(),amp=ctx.createGain(),t=start+delay;
    osc.type=event==='flare'&&delay>.05?'sine':'triangle';
    osc.frequency.setValueAtTime(hz,t);
    osc.frequency.exponentialRampToValueAtTime(end,t+length);
    amp.gain.setValueAtTime(0,t);
    amp.gain.linearRampToValueAtTime(power,t+.012);
    amp.gain.exponentialRampToValueAtTime(.0001,t+length);
    osc.connect(amp);
    amp.connect(volume);
    osc.start(t);
    osc.stop(t+length+.01);
  }
}

// Tab snap, two bright aluminium partials and a short upward interval.
function synthesizeCanOpen(ctx,volume,rare){
  for(const [at,hz,end,duration,normalLevel,rareLevel] of CAN_PARTIALS){
    const level=rare&&rareLevel!==undefined?rareLevel:normalLevel;
    const t=ctx.currentTime+at,ring=ctx.createOscillator(),env=ctx.createGain();
    ring.frequency.setValueAtTime(hz,t);
    ring.frequency.exponentialRampToValueAtTime(end,t+duration);
    env.gain.setValueAtTime(0,t);
    env.gain.linearRampToValueAtTime(level,t+.004);
    env.gain.exponentialRampToValueAtTime(.0001,t+duration);
    ring.connect(env);
    env.connect(volume);
    ring.start(t);
    ring.stop(t+duration+.01);
  }
}

// A dry ratchet on the retrieve and a higher double click on a strike.
function synthesizeReelCue(ctx,volume,cue){
  const tones=REEL_TONES[cue]??REEL_TONES.wind;
  const pitchRatio=cue==='land'||cue==='bite'?.97:.27;
  const wave=cue==='land'?'sine':'triangle';
  for(const [delay,hz,length,level] of tones){
    const t=ctx.currentTime+delay,ring=ctx.createOscillator(),amp=ctx.createGain();
    ring.type=wave;
    ring.frequency.setValueAtTime(hz,t);
    ring.frequency.exponentialRampToValueAtTime(hz*pitchRatio,t+length);
    amp.gain.setValueAtTime(.001,t);
    amp.gain.linearRampToValueAtTime(level,t+.002);
    amp.gain.exponentialRampToValueAtTime(.0001,t+length);
    ring.connect(amp);
    amp.connect(volume);
    ring.start(t);
    ring.stop(t+length+.01);
  }
}

// Route tow/event cues to decoded clips first and synthesize only when missing.
function playTowEvent(graph,ctx,event,playChirp){
  if(event==='pole'){
    if(!graph.effects.play('snag',.64))playChirp();
    return;
  }
  if(event==='blast'&&graph.effects.play('blast',1.1))return;
  if(event==='horn'&&graph.effects.play('horn',.25)){
    graph.effects.play('horn',.22,.62);
    return;
  }
  synthesizeTowCue(ctx,graph.volume,graph.noise,graph.weatherBus,event);
}

// Drive the weather bus gain, thunder discharges, wind filter/gain and rain band.
function updateWeatherBed(graph,ctx,now,weather,boat,atRest){
  graph.weatherBus.gain.setTargetAtTime(weather?1:0,now,.064);
  if(!weather)return;
  if(!atRest&&weather.thunder)synthesizeThunder(ctx,graph.noise,graph.weatherBus,weather.thunder);
  graph.wind.filter.frequency.setTargetAtTime(127+271*weather.gust+274*boat.gust,now,.22);
  graph.wind.amp.gain.setTargetAtTime(weather.wind*(.4+weather.gust*.34)+boat.gust*.49,now,.21);
  graph.rain.amp.gain.setTargetAtTime(Math.sqrt(weather.falling??weather.rain)*.217,now,.12);
}

// Modulate hull spray hiss and lowpass cutoff with speed, slams and airtime.
function updateWaterSpray(graph,now,boat,t,atRest,splash){
  const speedRatio=atRest?0:Math.abs(boat.speed)/boat.top;
  const effectiveSplash=atRest?0:Math.max(splash,boat.slam);
  const spray=!atRest&&boat.air>.12?.09:1;
  graph.hiss.gain.setTargetAtTime(.059+spray*(effectiveSplash*.69+speedRatio*.24+.024*Math.cos(t*1.8)),now,.088);
  graph.cutoff.frequency.setTargetAtTime(470+effectiveSplash*3400+speedRatio*1910+144*Math.cos(t*1.46),now,.14);
}

// Coordinates voiced radio clips vs timed silent captions, victory-song ducking,
// and on-air indicator suppression for shore/special callers.
function createVoiceRouter(state,{interactive,preference:initialPreference,caption}){
  let preference=initialPreference,caller='',onShore=false,signal=()=>{};
  const silent=silentCalls(announce);

  const captions=()=>interactive&&(preference==='on'||(preference!=='off'&&(!state.enabled||!recordingsEnabled)));
  function player(){
    if(silent.busy)return silent;
    if(recordingsEnabled&&state.enabled&&state.ctx?.state==='running')return state.graph?.banter;
    return captions()?silent:null;
  }
  function announce(name,id){
    caller=name;
    state.graph?.effects.duckSong(!!id);
    const words=id&&captions()?callText[id]:'';
    caption(words?name||'Ramp':'',words);
    signal(words||onShore||SILENT_SIGNAL_CALLERS.has(name)?'':name);
  }
  function stopCall(){
    silent.stop();
    state.graph?.banter.stop();
  }
  function toggleCaptions(){
    preference=captions()?'off':'on';
    remember(captionKey,preference);
    if(!captions())silent.stop();
    if(state.graph?.banter.playing)announce(caller,state.graph.banter.playing);
  }
  function say(id,who,shore){
    if(!id||state.away||state.interrupted||state.speaking||state.handsFree){
      stopCall();
      return;
    }
    onShore=!!shore;
    return player()?.play(id,who,shore);
  }

  return {
    announce,captions,player,stopCall,toggleCaptions,say,
    onAir(fn){signal=fn}
  };
}

// Owns AudioContext reservation, user-gesture unlock, visibility/interruption
// ducking, master gain fades and the mute toggle.
function createDeviceLifecycle(state,{interactive,basin,soon,voice}){
  let {standby,casts}=reserveStandbyDevice(state.enabled,state.away);

  // iOS requires a user activation, including when reopening from the Home Screen.
  // Retain the listeners for interruptions and backgrounding.
  function mix(speed){
    if(!state.graph)return;
    const target=gameGain(state.enabled&&!state.away&&!state.interrupted,state.speaking);
    state.graph.volume.gain.setTargetAtTime(target,state.ctx.currentTime,speed);
  }
  function audible(){
    return state.enabled&&!state.away&&!state.interrupted&&state.ctx?.state==='running'&&!!state.graph;
  }
  // Menus freeze the boat. Only an actual interruption or the player's
  // mute switch cuts the mix, including while a menu is already open.
  function background(flag){
    if(flag){voice.stopCall();state.graph?.effects.stop()}
    state.away=flag;
    mix(.035);
  }
  function context(){
    // Resume on activation even if the earlier suspend is still queued.
    const reserved=standby&&standby.state!=='closed';
    state.ctx??=reserved?standby:new AudioContext();
    standby=undefined;
    state.resuming=reserved||state.ctx.state!=='running'?state.ctx.resume().catch(()=>{}):null;
    return state.ctx;
  }
  function unlock(){
    if(!window.AudioContext||(!state.enabled&&!state.ctx))return;
    try{context()}catch{return}
    if(state.enabled&&!state.graph){
      state.graph=buildAudioGraph(state.ctx,{basin,casts,soon,announce:voice.announce});
      mix(.09);
    }
  }
  // An output that a tap on the cover has opened already. Without it the game
  // would need another tap for sound. Stay silent until the song comes too.
  function adopt(ctx){
    if(state.ctx)return;
    standby?.close().catch(()=>{});standby=undefined;
    state.ctx=ctx;
    interrupt(true);
    unlock();
  }
  // `given` is a song that already plays, over the recorded film.
  function score(track,given){
    if(given)adopt(given.ctx);
    unlock();
    if(!state.score){
      const own=given?.ctx===state.ctx?given.source:null;
      if(own)state.graph.volume.gain.value=gameGain(!state.away,false);
      const source=own??state.ctx.createMediaElementSource(track),level=state.ctx.createGain();
      source.connect(level);
      level.connect(state.graph.volume);
      state.score={ctx:state.ctx,source,gain:level.gain};
    }
    return {...state.score,resuming:state.resuming};
  }
  function interrupt(flag){
    state.interrupted=flag;
    if(flag){voice.stopCall();state.graph?.effects.stop()}
    mix(.035);
  }
  function speech(active,open=false){
    state.handsFree=open;
    if(active||open)voice.stopCall();
    if(state.speaking===active)return;
    state.speaking=active;
    mix(active?.035:.21);
  }
  function toggle(){
    state.enabled=!state.enabled;
    voice.stopCall();
    if(!state.enabled){state.graph?.motor.quiet();state.graph?.effects.stop()}
    remember(soundKey,state.enabled?'on':'off');
    if(state.enabled){
      unlock();
      if(state.onCourse)state.graph?.effects.prepareSong();
    }
    mix(.09);
    return state.enabled;
  }

  document.addEventListener('visibilitychange',()=>background(document.hidden));
  window.addEventListener('pagehide',()=>background(true));
  window.addEventListener('pageshow',()=>background(document.hidden));
  if(interactive)for(const name of ['pointerdown','touchend','keydown','click']){
    window.addEventListener(name,unlock,{passive:true,capture:true});
  }

  return {audible,context,adopt,score,interrupt,speech,toggle};
}

// Exposes game-facing sound cues and mission/reel transitions over the active graph.
function createCueActions(state,audible){
  function cheer(){
    if(!audible()||state.graph.effects.play('cheer',.58))return;
    synthesizeCheer(state.ctx,state.graph.volume);
  }
  function chirp(){
    if(!state.ctx||!state.enabled)return;
    synthesizeChirp(state.ctx,state.graph?.volume);
  }
  function towCue(event){
    if(!audible())return;
    playTowEvent(state.graph,state.ctx,event,chirp);
  }
  function can(rare=false){
    if(!state.enabled||!state.graph)return;
    synthesizeCanOpen(state.ctx,state.graph.volume,rare);
  }
  function reel(cue){
    if(!audible()||(cue==='wind'&&state.graph.effects.play('reel',.10)))return;
    synthesizeReelCue(state.ctx,state.graph.volume,cue);
  }
  function mission(phase,line){
    state.onCourse=phase==='start';
    state.graph?.effects.stopSong();
    if(state.onCourse){
      if(state.enabled)state.graph?.effects.prepareSong();
    }else if(phase==='finished'&&audible()){
      if(!line?.quiet)cheer();
      // Two bars at 114 bpm leave room for Jo’s last word before the vocal.
      state.graph.effects.play(victorySong,1,8*60/114);
      if(state.graph.banter.playing)state.graph.effects.duckSong(true);
    }else if(phase==='failed')reel('break');
  }
  function endReel(){
    // A cut from a fast run must not leave the motor and spray at
    // full throttle behind the location picker.
    state.graph?.motor.quiet();
    state.graph?.hiss.gain.setTargetAtTime(0,state.ctx.currentTime,.09);
    state.graph?.weatherBus.gain.setTargetAtTime(0,state.ctx.currentTime,.09);
  }
  function key(kind){
    if(state.graph&&state.enabled&&!state.away&&!state.interrupted&&state.ctx.state==='running'){
      keyTone(state.ctx,state.graph.volume,kind);
    }
  }
  function jump(length,landing,distance){
    if(audible())jumpSound(state.graph.effects.play,length,landing,distance);
  }
  function contact(boat,damaged){
    if(audible()&&!state.graph.impact(state.ctx.currentTime,boat,damaged)&&damaged)towCue('hit');
  }
  function trailer(soft){
    if(audible())state.graph.effects.play('trailer',soft?.21:.4);
  }
  function net(cue,contacts){
    if(!cue||!audible())return;
    state.graph.wet(cue,contacts);
    if(cue==='spread'&&contacts!==0)state.graph.effects.play('weights',.19);
  }
  return {
    cheer,chirp,towCue,can,reel,mission,endReel,key,jump,contact,trailer,net,
    stopPour(){state.graph?.effects.stopPour()},
    report:()=>state.graph?.motor.report()
  };
}

export function soundscape({interactive=true,basin,caption=()=>{},opening,soon}={}) {
  const state={
    ctx:undefined,graph:undefined,score:undefined,resuming:undefined,
    enabled:interactive?(!!opening||recall(soundKey)!=='off'):false,
    speaking:false,handsFree:false,interrupted:false,
    away:document.hidden,onCourse:false
  };
  const preference=interactive?recall(captionKey):null;
  const voice=createVoiceRouter(state,{interactive,preference,caption});
  const device=createDeviceLifecycle(state,{interactive,basin,soon,voice});
  const cues=createCueActions(state,device.audible);

  return {
    ...cues,
    score:device.score,
    adopt:device.adopt,
    monitor(stream){return monitor(device.context(),stream)},
    interrupt:device.interrupt,
    speech:device.speech,
    toggle:device.toggle,
    toggleCaptions:voice.toggleCaptions,
    onAir:voice.onAir,
    say:voice.say,
    get celebrating(){return !!state.graph?.effects.celebrating},
    get playing(){return voice.player()?.playing||''},
    get loading(){return state.graph?.banter.loading},
    get captions(){return voice.captions()},
    get available(){return !!voice.player()&&!state.interrupted&&!state.away&&!state.speaking&&!state.handsFree},
    get clear(){return this.available&&!voice.player().busy},
    get calling(){return !!voice.player()?.busy},
    // For a sound that builds its own voice, such as the rocket.
    get bench(){
      if(!device.audible())return null;
      return {ctx:state.ctx,output:state.graph.volume,noise:state.graph.noise,play:state.graph.effects.play};
    },
    get enabled(){return state.enabled},
    update(b,t,atRest,trolling=false,splash=0,weather,night=1){
      if(!state.graph||!state.enabled)return;
      const now=state.ctx.currentTime;
      state.graph.banter.track(b);
      state.graph.motor.update(b,atRest,trolling);
      if(!atRest&&weather&&!b.disabled&&this.clear)state.graph.birds?.(now,b,weather,night);
      updateWeatherBed(state.graph,state.ctx,now,weather,b,atRest);
      updateWaterSpray(state.graph,now,b,t,atRest,splash);
    }
  };
}
