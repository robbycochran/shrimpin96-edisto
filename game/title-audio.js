import {musicLevel,reelRadio} from './reel-radio.js';

// A streaming track on the existing game output. Never put four minutes of
// decoded stereo in memory, or open a second output device on the phone.
export function titleAudio(audio,mute,prepared){
  const radio=reelRadio();
  let at=-1,movedAt=0,behind=false;
  let track,channel,active=false,playing=false,starting=false,stuck=false,late=false,notify,fade,watch,attempt=0;
  function pauseTrack(){
    radio.quiet();
    attempt++;
    clearTimeout(fade);fade=null;
    clearTimeout(watch);
    track.pause();
    starting=stuck=playing=false;
  }
  function stop(){
    pauseTrack();
    audio.interrupt(true);
    notify?.(false);
  }
  // Safari can leave play() or a jump unanswered. The first tap has already
  // allowed this track to play, so load it again once by itself, and let any
  // later tap do the same. A download that is still arriving only needs time.
  function overdue(position,again){
    stuck=true;
    const loading=track.readyState<3;
    if(loading&&!track.seeking)return;
    if(loading&&!late){late=true;return arm(position,again)}
    if(again)return stop();
    const jumped=track.seeking;
    track.load();
    play(jumped?undefined:position?.(),true);
  }
  // The play and the jump each get this long. A 13 mini can need over three
  // seconds from tap to sound with nothing wrong.
  function arm(position,again){
    const id=attempt;
    clearTimeout(watch);
    watch=setTimeout(()=>{if(id===attempt)overdue(position,again)},5000);
  }
  function play(position,again=false){
    if(!active||!audio.enabled||document.hidden)return;
    clearTimeout(fade);clearTimeout(watch);
    const id=++attempt,asked=performance.now();
    const film=()=>(position+(performance.now()-asked)/1000)%(track.duration||Infinity);
    const join=Number.isFinite(position);
    starting=true;stuck=late=false;
    arm(join?film:undefined,again);
    try{
      if(track.error)track.load();
      // Both calls must happen on the tap itself in gesture-gated browsers.
      channel=audio.score(track);
      const {ctx,gain}=channel;
      gain.cancelScheduledValues(ctx.currentTime);
      // From the top, the song is at full level from its first note. Joining
      // partway stays silent until the track has caught up with the film.
      gain.setValueAtTime(join?0:musicLevel,ctx.currentTime);
      // Media can start one turn before the output device resumes. Keep
      // both calls within the gesture, then confirm this attempt is current.
      const started=track.play();
      const ready=channel.resuming?Promise.all([started,channel.resuming]):started;
      ready.then(()=>{
        if(id!==attempt)return;
        if(ctx.state!=='running')return stop();
        function heard(){
          if(id!==attempt)return;
          clearTimeout(watch);
          if(join)gain.setValueAtTime(musicLevel,ctx.currentTime);
          starting=stuck=false;
          playing=true;
          movedAt=performance.now();
          audio.interrupt(false);
          notify(true);
        }
        // Catch up with the film only once the track is moving. On an iPhone
        // a jump just before play() left both of them waiting for good.
        if(join)track.currentTime=film();
        if(join&&track.seeking){
          stuck=false;
          arm(film,again);
          track.addEventListener('seeked',heard,{once:true});
        }else heard();
      }).catch(()=>{if(id===attempt)stop()});
    }catch{stop()}
  }
  // The cuts stay on the recording. A song can stop moving and still count as
  // playing, so the film then runs on by its own clock and asks for it again.
  // Once it moves, the film slows a little to let a short gap close. A longer
  // one takes a jump in the song.
  function follow(film,dt){
    const next=film+dt;
    if(!playing){behind=false;return next}
    const time=track.currentTime,t=performance.now();
    if(time!==at){at=time;movedAt=t}
    const still=t-movedAt;
    if(still>300){
      behind=true;
      if(still>1500&&!track.seeking||still>5000){playing=false;play(next)}
      return next;
    }
    if(!behind)return time;
    const all=track.duration||Infinity,gap=all<Infinity?(next-time+all*1.5)%all-all/2:next-time;
    if(gap>3){track.currentTime=all<Infinity?next%all:next;return next}
    if(gap>.05)return film+dt*.6;
    behind=false;
    return time;
  }
  function hide(){
    if(active)stop();
    else if(fade)pauseTrack();
  }
  function visibility(){
    if(document.hidden)hide();
    else if(active&&!playing)play();
  }
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('pagehide',hide);
  window.addEventListener('pageshow',visibility);
  return {
    dialogue(){
      if(active&&playing)radio.frame(track.currentTime,track,channel,audio.bench);
    },
    quiet:radio.quiet,
    buffer(){
      if(!prepared||track&&track!==prepared||prepared.preload==='auto')return;
      prepared.preload='auto';
      // Loading again would cancel a play that is under way.
      if(!playing&&!starting)prepared.load();
    },
    // `from` is where the film is already, if a recording showed its start.
    open(src,update,from){
      notify=update;
      // Returning from the location picker rejoins the same song.
      if(active){notify(playing);if(!playing)play(from);return}
      active=true;
      if(!track){
        track=prepared??new Audio();
        track.loop=true;
        if(!prepared)track.src=src;
        track.onerror=()=>{if(active)stop()};
      }
      clearTimeout(fade);
      if(from===undefined&&track.readyState&&track.currentTime)track.currentTime=0;
      notify(false);
      play(from);
    },
    // Go on with a song that is playing already, over the recorded film.
    // Building the mixer takes a moment, so do that before the change.
    prepare(ctx){
      if(!audio.enabled)mute();
      audio.adopt(ctx);
    },
    // One that isn't playing starts where the film is.
    join(given,update,from){
      if(!audio.enabled)mute();
      notify=update;active=true;
      track=given.song;
      track.onerror=()=>{if(active)stop()};
      channel=audio.score(track,given);
      channel.gain.setValueAtTime(musicLevel,channel.ctx.currentTime);
      attempt++;
      // A song whose file failed doesn't count as paused.
      if(track.paused||track.error||!track.readyState){play(from);notify(false);return}
      starting=stuck=false;playing=true;movedAt=performance.now();
      audio.interrupt(false);
      notify(true);
    },
    unlock(position){
      if(active&&!playing&&(!starting||stuck)&&audio.enabled)play(position);
    },
    toggle(position){
      if(!active){mute();return}
      if(playing||starting&&!stuck){mute();stop();return}
      if(!audio.enabled)mute();
      play(position);
    },
    fadeOut(seconds=3.5){
      if(!active)return;
      radio.close();
      active=false;notify=null;
      if(!playing||seconds===0)return pauseTrack();
      // The trailer or helm is live now. Automate only the music bus so
      // ramp voices and engine sounds come through at their normal level.
      const {ctx,gain}=channel;
      const level=gain.value;
      gain.cancelScheduledValues(ctx.currentTime);
      gain.setValueAtTime(level,ctx.currentTime);
      gain.linearRampToValueAtTime(0,ctx.currentTime+seconds);
      fade=setTimeout(pauseTrack,seconds*1000);
    },
    follow,
    get live(){return playing},
    get starting(){return starting&&!stuck},
    get muted(){return !audio.enabled},
    get time(){return playing?track.currentTime:null}
  };
}
