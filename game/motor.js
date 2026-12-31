import {motorDrive,Outboard} from './audio/outboard.js';

// AudioWorklet needs a secure context. For WebViews or LAN previews
// without it, synthesize a few overlapping takes at startup and crossfade.
// No samples, microphone or online service are needed for the motor.
function loopBank(ctx,out){
  const rate=24000,seconds=1.625;
  return [675,2190,3800,5650].map((rpm,i)=>{
    const drive={rpm,on:true,air:0,load:i?.71:0,count:1,gear:1,cylinders:4,jet:0,damage:0};
    const head=new Outboard(rate),n=Math.round(seconds*rate),fade=2260;
    const buf=ctx.createBuffer(1,n,rate);
    head.rpm=rpm;head.load=drive.load;
    const l=new Float32Array(n+2*fade),r=new Float32Array(l.length);
    head.render(l,r,drive);
    const p=buf.getChannelData(0);
    p.set(l.subarray(fade,fade+n));
    for(let j=0;j<fade;j++){
      const k=j/fade;
      p[j]=p[j]*k+l[fade+n+j]*(1-k);
    }
    const source=ctx.createBufferSource(),amp=ctx.createGain();
    source.buffer=buf;source.loop=true;amp.gain.value=0;
    source.connect(amp);amp.connect(out);source.start();
    return {rpm,source,amp};
  });
}

export function motorBus(ctx,bus){
  const muffler=ctx.createBiquadFilter(),out=ctx.createGain();
  muffler.type='lowpass';muffler.frequency.value=1600;muffler.Q.value=-2;
  out.gain.value=0;muffler.connect(out);out.connect(bus);
  let node,loops,live=false,drive;
  function fallback(){
    if(loops)return;
    node?.disconnect();node=null;
    loops=loopBank(ctx,muffler);
    if(live)play();
  }
  async function start(){
    try{
      if(!ctx.audioWorklet||!globalThis.AudioWorkletNode)return fallback();
      await ctx.audioWorklet.addModule(new URL('./audio/outboard.js',import.meta.url));
      node=new AudioWorkletNode(ctx,'marine-engine',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]});
      node.onprocessorerror=fallback;
      node.connect(muffler);
      // The launch tap may already have paused the simulation.
      if(live)play();
    }catch{fallback()}
  }
  start();
  return {
    quiet(){
      live=false;
      out.gain.setTargetAtTime(0,ctx.currentTime,.026);
      if(drive&&node)node.port.postMessage({...drive,on:false});
    },
    report(){return {mode:node?'worklet':loops?'loops':'loading',...drive,active:live}},
    update(b,atRest,trolling){
      drive=motorDrive(b,trolling,atRest);
      drive.towing=b.disabled&&drive.on;
      play();
    }
  };
  function play(){
    const now=ctx.currentTime;
    const {rpm,gear,on,load,air,electric}=drive;
    const gain=on?(electric?.42:drive.towing?.47:1):0;
    if(!gain&&!live)return;
    live=gain>0;
    out.gain.setTargetAtTime(gain,now,.036);
    muffler.frequency.setTargetAtTime(954+2170*load+1930*air+.23*rpm,now,.095);
    if(node){
      node.port.postMessage({...drive,on:live});
    }else if(loops){
      const pitch=electric?rpm*.64:rpm;
      const pick=loops.findIndex(l=>l.rpm>=pitch);
      const top=pick===-1?loops.length-1:pick;
      const low=Math.max(0,top-1);
      const k=top===low?1:Math.min(1,(pitch-loops[low].rpm)/(loops[top].rpm-loops[low].rpm));
      for(const [i,layer] of loops.entries()){
        const blend=i===top?k:i===low?1-k:0;
        layer.amp.gain.setTargetAtTime(Math.sqrt(blend)*(gear===1?1:.86),now,.055);
        layer.source.playbackRate.setTargetAtTime(Math.min(2.1,Math.max(.48,pitch/layer.rpm)),now,.085);
      }
    }
  }
}
