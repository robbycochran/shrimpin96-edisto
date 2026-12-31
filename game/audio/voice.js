// A short envelope on measured PCM. This is a display and mix control,
// never a gate on the WebRTC track. Quiet words still reach the other boat.
export function voiceLevel(){
  let until=0,peak=0;
  return (rms,now)=>{
    // Start near -40 dBFS. A lower release threshold and a short hold bridge
    // the gaps between words without ducking for an entire open-mic session.
    if(rms>=(now<until?.006:.010))until=now+310;
    if(now>=until)return peak=0;
    const bars=rms>=.14?5:rms>=.075?4:rms>=.035?3:rms>=.018?2:1;
    return peak=Math.max(bars,peak-1);
  };
}

export function monitor(ctx,stream){
  const source=ctx.createMediaStreamSource(stream),meter=ctx.createAnalyser();
  meter.fftSize=2048;
  const samples=new Float32Array(meter.fftSize),level=voiceLevel();
  // The analyser has no output connection. A remote stream plays once,
  // via its own media element. The skipper never hears a local sidetone.
  source.connect(meter);
  return {
    read(now){
      if(ctx.state!=='running')return 0;
      meter.getFloatTimeDomainData(samples);
      let power=0;
      for(const x of samples)power+=x*x;
      return level(Math.sqrt(power/samples.length),now);
    },
    close(){source.disconnect();meter.disconnect()}
  };
}

// Only the synthesized game bus changes level. Voice remains at full volume.
// A fast attack clears room for consonants and a slower release avoids pumping.
export function gameGain(enabled,speaking){
  return enabled?(speaking?.07:.28):0;
}
