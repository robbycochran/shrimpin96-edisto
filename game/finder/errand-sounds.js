// One-shot mechanical sounds. Share the boat's gain, mute and noise buffer.
// No extra downloads or running sound source between jobs.
export function jobSound(bench,kind,index=0){
  if(!bench)return;
  const {ctx,noise,output}=bench;
  const now=ctx.currentTime;
  function hit(delay,hz,length,level,metal=false){
    const t=now+delay,gain=ctx.createGain();
    gain.gain.setValueAtTime(.0001,t);
    gain.gain.linearRampToValueAtTime(level,t+.003);
    gain.gain.exponentialRampToValueAtTime(.0001,t+length);
    gain.connect(output);
    if(metal){
      const ring=ctx.createOscillator();
      ring.frequency.value=hz;
      ring.connect(gain);
      ring.start(t);ring.stop(t+length);
    }else{
      const tap=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
      tap.buffer=noise;
      filter.type='bandpass';filter.frequency.value=hz;filter.Q.value=1.1;
      tap.connect(filter);filter.connect(gain);
      tap.start(t,delay+.1,length);
    }
  }
  if(kind==='photo'){
    hit(0,3700,.058,.68);
    hit(.081,1560,.085,.84);
    hit(.185,610,.27,.3);
  }else if(kind==='pinball'){
    hit(0,560,.096,.77);
    hit(.014,1315,.47,.122,true);
    hit(.015,2171,.22,.039,true);
    // The bell has a short decay. A wash and two uneven wingbeats trail it.
    hit(.054,426,.29,.33);
    hit(.152,1720,.146,.235);
    hit(.339,1190,.19,.195);
    // Two answers from the existing marsh recording. Leave the third
    // bird to Skiff and the last one to the victory call.
    if(index===0)bench.play('marsh',.49,.15,1.19,.7,.15);
    if(index===3)bench.play('marsh',.41,.085,1.07,.44,.11);
  }else if(kind==='radio'){
    hit(0,1710,.147,.16);
    hit(.028,972,.12,.04,true);
  }
}
