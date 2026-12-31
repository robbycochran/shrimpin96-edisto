// This module runs on the audio thread, with the same sample generator
// available for offline tests and a loop bank for older WebViews. No time
// sources, imports, allocations or cross-thread calls in the sample loop.
const sq=x=>x*x;
const sat=x=>Math.max(0,Math.min(1,x));
const gain=(rate,f)=>1-Math.exp(-2*Math.PI*f/rate);
const sine=Float32Array.from({length:4096},(_,i)=>Math.sin(i*Math.PI/2048));
const sin=phase=>sine[(4096*phase)&4095];

// Motor speed is coupled to the prop. It rises on load-up before a hull
// planes, flares when the prop ventilates and drops as it bites again.
export function motorDrive(b,trolling=false,atRest=false){
  const tow=b.disabled&&b.towSpeed>0;
  const hp=tow?150:b.hp;
  const cylinders=hp>=400?10:hp>=250?8:hp>=175?6:4;
  const idle=hp===150?650:cylinders>4?610:715;
  const limit=cylinders===10?6240:hp===150?5620:5880;
  // A paused hull can still be at full throttle in the simulation.
  // Leave that state untouched while the menu plays an unloaded idle.
  if(atRest)return {rpm:trolling&&!tow?490:idle,run:0,load:0,gear:1,cylinders,
    air:0,jet:0,electric:trolling&&!tow,count:tow||trolling?1:b.engines,
    damage:tow?0:b.snags,on:!b.disabled||tow};
  const gear=b.speed<-.12||b.throttle<-.1?-1:1;
  const throttle=tow?.49:Math.abs(b.throttle);
  const run=tow?.315:sat(Math.abs(b.speed)/(gear===1?b.top:9.8));
  const air=b.air>.19||b.airborne?1:sat(b.vent);
  const jet=tow?0:b.jet;
  const load=tow?.55:sat(throttle*(1-air*.59)+.27*b.plow+.12*b.climb);
  const engage=throttle*(.365+.08*Math.max(0,b.climb))*(1-run);
  const coupled=run*(.43+.57*throttle);
  const raw=Math.min(1.09,engage+coupled+.106*jet+.075*Math.max(0,b.kick)+.039*b.snags*throttle);
  const rev=raw+air*throttle*(1.107-raw);
  const electric=trolling&&!tow;
  const rpm=electric?490+run*2800+throttle*510:idle+(limit-idle)*rev;
  return {rpm,run,load,gear,cylinders,air,jet,electric,
    count:tow||electric?1:b.engines,damage:tow?0:b.snags,
    on:!b.disabled||tow};
}

// Damped modes of the block and the wet exhaust chest. The state is a
// pair of samples. Frequency stays fixed as ignition sweeps through it.
class Mode{
  constructor(rate,hz,bandwidth){
    const r=Math.exp(-Math.PI*bandwidth/rate);
    this.a=2*r*Math.cos(2*Math.PI*hz/rate);
    this.b=-r*r;
    this.k=(1-r)*2*Math.sin(2*Math.PI*hz/rate);
    this.p=this.q=0;
  }
  tick(x){
    const y=this.k*x+this.a*this.p+this.b*this.q;
    this.q=this.p;this.p=y;
    return y;
  }
}

class Powerhead{
  constructor(rate,i){
    this.seed=719501+i*312529;
    this.trim=[1,.993,1.004,1.011][i];
    this.next=[0,.53,.28,.81][i];
    this.index=0;this.crank=i*.14;this.prop=i*.23;
    this.shake=this.nextWobble=this.drift=0;
    this.hiss=this.bubble=this.rough=this.bass=this.bleed=this.muffled=this.valve=0;
    this.pop=this.hit=0;
    this.tickGain=gain(rate,2000);
    this.reed=gain(rate,186);
    this.water=gain(rate,507);
    this.low=gain(rate,35);
    this.crackle=gain(rate,7);
    this.jitter=gain(rate,4);
    this.puff=Math.exp(-1/(rate*.00168));
    this.tail=Math.exp(-1/(rate*.008));
    this.chest=new Mode(rate,136-3*i,78);
    this.case=new Mode(rate,349+4*i,156);
    this.inlet=new Mode(rate,810-8*i,340);
    this.line=new Float32Array(Math.ceil(rate*(.00377+.000056*i)));
    this.write=0;
  }
  random(){
    let s=this.seed;
    s^=s<<13;s^=s>>>17;s^=s<<5;
    this.seed=s;return s*(1/2147483648);
  }
  block(l,r,drive,rpm,load,amount,pan,rate){
    const n=drive.cylinders,rev=rpm*this.trim/(rate*60);
    const firing=rev*n*.5,ratio=n===4?1.92:n===10?2.08:1.86;
    const idle=1-sat((rpm-710)*.00091);
    const power=1-idle,air=drive.air,gear=drive.gear,damage=drive.damage;
    const exhaust=.79+.35*load+.43*air;
    const suction=load*(.78+.36*drive.jet);
    const jitter=.017+.046*idle+.025*damage;
    const bright=.085+.32*load+.14*power+.31*air;
    const scale=amount*(.95+.29*idle);
    const left=scale*(1-pan),right=scale*(1+pan);
    let crank=this.crank,prop=this.prop,phase=this.next;
    for(let i=0;i<l.length;i++){
      const noise=this.random();
      this.drift+=this.jitter*(this.nextWobble-this.drift);
      const step=1+jitter*this.drift;
      crank+=rev*step;prop+=rev/ratio*step;
      phase+=firing*step;
      if(phase>=1){
        phase-=1;
        this.index=(this.index+1)%n;
        const bank=this.index%2?1:-1;
        const cylinder=1+.069*sin(this.index*.37)+bank*(n>4?.18:.038);
        this.nextWobble=this.random();
        const skip=damage&&this.index===1&&this.random()<-.62+damage*.35;
        const burn=cylinder*(1+(.08+idle*.133+damage*.04)*this.nextWobble)*(skip?.19:1);
        this.pop+=burn;
        this.hit=burn;
      }
      // Positive pressure impulse, valve and injector noise, and a slower
      // bubbling envelope at the underwater relief port.
      this.pop*=this.puff;this.hit*=this.tail;
      this.valve+=this.tickGain*(this.pop-this.valve);
      this.hiss+=this.tickGain*(noise-this.hiss);
      this.rough+=this.reed*(noise-this.rough);
      this.shake+=this.crackle*(noise-this.shake);
      const pulse=this.valve*(1+noise*(.33+.56*idle));
      const gas=pulse+.61*this.hit*(this.hiss+1.29*this.rough);
      const echo=this.line[this.write];
      this.line[this.write]=gas-.36*echo;
      if(++this.write===this.line.length)this.write=0;
      const actual=gas+.38*echo;
      this.muffled+=this.water*(actual-this.muffled);
      const bass=this.chest.tick(actual);
      const block=this.case.tick(actual+.23*this.rough);
      const throat=this.inlet.tick(this.hiss*(.46+this.hit)+.44*actual);
      const wet=(this.muffled+.72*bass)*(1+2.34*this.shake+.37*this.rough);
      this.bleed+=this.low*(wet-this.bleed);
      const intake=bright*(1.03*block+.39*throat+.113*(actual-this.muffled));
      const hub=sin(prop*3)*(.074+.026*sin(prop*2))+.16*this.rough;
      const shaft=.072*sin(crank)+.032*sin(crank*2.5)+.023*sin(crank*n*.5);
      const whir=.016*sin(prop*(gear<0?22:15))+.014*sin(crank*6);
      const churn=hub*load*(1-air)*(.63+.51*power);
      const motor=drive.electric?.07*sin(crank*9)+.021*whir+.055*this.rough:
        (.51*(wet-this.bleed)*exhaust+intake+shaft*(.31+.64*power)+whir*(.22+suction)+churn);
      l[i]+=motor*left;r[i]+=motor*right;
    }
    this.crank=crank%2;this.prop=prop%1;this.next=phase;
  }
}

export class Outboard{
  constructor(rate){
    this.rate=rate;
    this.engines=Array.from({length:4},(_,i)=>new Powerhead(rate,i));
    this.rpm=650;this.load=0;
    this.dcL=this.dcR=0;this.cut=gain(rate,30);
  }
  render(l,r,d){
    l.fill(0);r.fill(0);
    const dt=l.length/this.rate;
    const response=d.air>0?.074:this.rpm<d.rpm?.126:.193;
    this.rpm+=(d.rpm-this.rpm)*(1-Math.exp(-dt/response));
    this.load+=(d.load-this.load)*(1-Math.exp(-dt/.042));
    if(!d.on){this.dcL=this.dcR=0;return}
    const amp=(.61+.29*this.load+.131*d.jet)/Math.sqrt(d.count);
    for(let i=0;i<d.count;i++){
      const pan=d.count>1?(i/(d.count-1)-.5)*.69:0;
      this.engines[i].block(l,r,d,this.rpm,this.load,amp,pan,this.rate);
    }
    for(let i=0;i<l.length;i++){
      this.dcL+=this.cut*(l[i]-this.dcL);
      this.dcR+=this.cut*(r[i]-this.dcR);
      const x=l[i]-this.dcL,y=r[i]-this.dcR;
      l[i]=x/Math.sqrt(1+.9*sq(x));r[i]=y/Math.sqrt(1+.9*sq(y));
    }
  }
}

if(typeof registerProcessor==='function'){
  class MarineEngine extends AudioWorkletProcessor{
    constructor(){
      super();this.engine=new Outboard(sampleRate);this.drive=null;
      this.port.onmessage=e=>{this.drive=e.data};
    }
    process(inputs,outputs){
      const [left,right]=outputs[0];
      if(this.drive&&right)this.engine.render(left,right,this.drive);
      return true;
    }
  }
  registerProcessor('marine-engine',MarineEngine);
}
