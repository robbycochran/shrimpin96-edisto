import {MARSH} from '../cover.js';
import {coolerClips} from '../fishing/net-sounds.js';
import {jumpClips} from './jump-sounds.js';

export const recordingsEnabled=!globalThis.document?.head?.querySelector?.('meta[name="no-recordings"]');
export const effects=['cheer','reel','horn','marsh','trailer','weights','knock','scrape','mud','snag','blast',
  ...Object.values(coolerClips).map(([id])=>id),'jumps'];
export const effectFile=id=>'effects/'+id+'.m4a';
export const victorySong='mission';

// Short, local one-shots. Decode once after audio unlock. Never play
// a missed event late, especially a ratchet tooth or the second horn.
// Wait for `soon`, so a download can't hold up the first playable frame.
export function effectBank(ctx,output,fetchFile=fetch,soon){
  const buffers=new Map(),active=new Set();
  let loading,song,songLevel,pour;
  async function load(id){
    if(!recordingsEnabled)return;
    try{
      if(soon)await soon;
      const response=await fetchFile(new URL('../'+effectFile(id),import.meta.url));
      if(response.ok)buffers.set(id,await ctx.decodeAudioData(await response.arrayBuffer()));
    }catch{
      // Missing effects stay silent unless the caller provides a fallback.
    }
  }
  for(const id of effects)load(id);
  // Keep the longer music clip off the launch path. Share one decode
  // across attempts and let a later mission retry a failed download.
  function prepareSong(){
    if(!buffers.has(victorySong))return loading??=load(victorySong).finally(()=>{loading=null});
  }
  // The voice bus already lowers the boat. Give the sung part a deeper dip.
  function duckSong(speaking){
    if(song)songLevel.setTargetAtTime(speaking?.22:1,ctx.currentTime,speaking?.035:.28);
  }
  function stopSong(){
    if(!song)return;
    active.delete(song);
    song.stop();
    song=null;
  }
  function stopPour(){
    if(!pour)return;
    active.delete(pour);
    pour.stop();
    pour=null;
  }
  function play(id,level,delay=0,rate=1,duration=0,fade=duration*.35){
    const clip=Object.hasOwn(jumpClips,id)?jumpClips[id]:null;
    const buffer=buffers.get(clip?'jumps':id);
    if(!buffer||ctx.state!=='running')return false;
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    const start=ctx.currentTime+delay;
    source.buffer=buffer;
    source.playbackRate.value=rate;
    gain.gain.value=level;
    if(duration){
      gain.gain.setValueAtTime(level,start+Math.max(0,duration-fade));
      gain.gain.linearRampToValueAtTime(0,start+duration);
    }
    source.connect(gain);gain.connect(output);
    if(id===victorySong){stopSong();song=source;songLevel=gain.gain}
    if(id==='pour'||id==='bucket'||id==='handful'){stopPour();pour=source}
    active.add(source);
    source.onended=()=>{
      if(source===song)song=null;
      if(source===pour)pour=null;
      active.delete(source);source.disconnect();gain.disconnect();
    };
    if(clip)source.start(start,clip[0],clip[1]);
    else source.start(start);
    if(duration)source.stop(start+duration);
    return true;
  }
  function stop(){
    for(const source of active)source.stop();
    active.clear();
    song=pour=null;
  }
  return {play,stop,prepareSong,stopSong,duckSong,stopPour,get celebrating(){return !!song}};
}

// A brush can be audible well below the damage threshold. Ignore tiny
// corrections and pressure against a stationary dock between real hits.
export function impactSounds(play){
  let next=0;
  return function contact(now,b,damaged){
    const normal=damaged?b.strikeSpeed:b.contactSpeed;
    const kind=damaged?b.hitCause:b.softContact?'mud':'impact';
    const slide=kind==='impact'&&b.slideSpeed>Math.max(1.4,normal*1.25);
    if(!damaged&&(now<next||normal<(slide?.08:.62)))return false;
    const force=Math.min(1,normal/24);
    next=now+.36;
    if(kind==='pot')return play('snag',.38+.42*force,0,1.1-.24*force);
    if(kind==='mud'){
      next=now+.95;
      return play('mud',.27+.51*force,0,1.08-.23*force);
    }
    if(kind==='bar'||slide){
      const speed=Math.min(1,(slide?b.slideSpeed:normal)/18);
      const duration=.38+.83*speed;
      next=now+duration;
      const scraped=play('scrape',.24+.44*speed,0,.88+.26*speed,duration);
      if(!damaged)return scraped;
      // A prop digging into a bar or a heavy side swipe also gives a jolt.
      return play('knock',.32+.38*force,0,1.1-.3*force)||scraped;
    }
    return play('knock',.22+.7*force,0,1.16-.38*force);
  };
}

// Check the land cover on the far side of the bank. A beach, marina or
// open channel should not acquire a bird simply because the boat idles.
export function marshCalls(basin,play,random=Math.random){
  let next=0;
  return function update(now,boat,weather,night){
    // Use the local rain cell and the same twilight blend as the deck.
    // The key light follows the moon at night and stays above the horizon.
    if(now<next||night!==0||weather.rain>0||weather.thunder>0)return;
    next=now+2;
    if(Math.abs(boat.speed)>2.4||basin.distance(boat.x,boat.z)>35)return;
    for(let i=0;i<12;i++){
      const angle=i*Math.PI/6;
      if(basin.habitat(boat.x+44*Math.cos(angle),boat.z+44*Math.sin(angle))!==MARSH)continue;
      if(play('marsh',.115))next=now+47+random()*62;
      break;
    }
  };
}
