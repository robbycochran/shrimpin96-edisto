// Speech only. Times are on the uninterrupted recording, then offset and
// length in the short mono dialogue file. All six cues precede the first
// variable-length shot. No music is decoded into a buffer.
const lines=[
  [14.96,0,3.4],   // Back her down
  [21.15,3.5,3.1],   // Gators
  [24.98,6.7,4.16], // DNR again
  [38.57,11,1.97], // Big enough?
  [42.01,13.1,3.46], // Scales
  [52.62,16.7,5.56]  // Offset smoker
];
export const musicLevel=1.55;

export function reelRadio(){
  let turn=0,recording,busy=false,last,next=0;
  const playing=new Set();
  function quiet(){
    for(const {source,ctx,gain,level} of playing){
      const now=ctx.currentTime;
      level.gain.setTargetAtTime(0,now,.009);
      source.stop(now+.04);
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(musicLevel,now,.082);
    }
    playing.clear();next=0;last=undefined;
  }
  function frame(t,track,channel,bench){
    if(!bench||track.paused||track.seeking)return quiet();
    const {ctx,gain}=channel,now=ctx.currentTime;
    if(!busy&&t<58){
      busy=true;
      const mine=turn;
      // After PLAY only. A missing voice file never holds up the song.
      // A song the cover holds in memory says where it came from.
      fetch(new URL('airtime.m4a',track.dataset?.from??track.src))
        .then(r=>r.ok?r.arrayBuffer():Promise.reject())
        .then(data=>ctx.decodeAudioData(data))
        .then(data=>{if(mine===turn)recording=data}).catch(()=>{});
    }
    // Drop a line if the song stalls or seeks. Never fire a backlog after
    // unmuting, changing screens, or resuming a suspended tab.
    if(t<last)quiet(); // Repeat the calls when the song loops.
    for(const clip of playing){
      if(Math.abs(now-clip.at-(t-clip.t))>.32){quiet();break}
    }
    const previous=last;
    last=t;
    if(!recording||previous===undefined||t<=previous||t-previous>.32||t>59)return;
    // Queue both speech and ducking on the audio clock before each cut.
    // A first view of the truck can take longer to draw than its cue.
    while(next<lines.length&&lines[next][0]<=t+1){
      const [cue,offset,length]=lines[next++];
      if(cue<=previous)continue;
      const when=now+Math.max(0,cue-t),late=Math.max(0,t-cue);
      const source=ctx.createBufferSource(),level=ctx.createGain();
      source.buffer=recording;
      source.connect(level);level.connect(bench.output);
      level.gain.value=1.48;
      const clip={source,level,ctx,gain,at:now,t};
      playing.add(clip);
      source.onended=()=>{
        source.disconnect();level.disconnect();playing.delete(clip);
      };
      gain.cancelScheduledValues(when);
      gain.setTargetAtTime(.57,when,.043);
      gain.setTargetAtTime(musicLevel,when+length-late-.05,.11);
      source.start(when,offset+late,length-late);
    }
  }
  // The decoded calls take about 4 MB. Another film fetches them again.
  function close(){quiet();recording=undefined;busy=false;turn++}
  return {frame,quiet,close};
}
