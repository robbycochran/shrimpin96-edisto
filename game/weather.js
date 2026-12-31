// @ts-check
import {clamp,damp,mix,randomSeed} from './math.js';
import {stormSlot,band,bandSpeed,along,across,exposureAt,spinsUp,smooth} from './squall.js';

// Simulated game weather. Never inferred from NOAA predictions. The much slower
// "runoff" value in tide.js is an independent estimate of water clarity.
export const weatherModes={
  auto:'Changing skies',clear:'Clear',shower:'Light rain',rain:'Heavy rain',
  thunder:'Thunderstorm',spout:'Waterspout'
};
const levels={clear:0,shower:.28,rain:.61,thunder:.84,spout:1};

// Let a weather system cross the Sound over several minutes of play.
// The day/night speed is independent so a held sunrise still has weather.
export function squall(time){
  const t=time%540;
  const first=smooth(75,110,t)*(1-smooth(128,164,t));
  const cell=smooth(197,286,t)*(1-smooth(358,461,t));
  return clamp(first*.31+cell*(.78+.21*smooth(271,307,t)*(1-smooth(324,353,t)))+.039*cell*Math.sin(.21*t));
}

// Average the last 48 s of local forcing squared, with a 12 s decay
// time. Use the current position even if the skipper just moved here.
// Within a slot the band translates rigidly, so we can move the sample
// instead of rebuilding a weather cell for every past instant.
const decay=Math.exp(-4/12),normalize=(1-decay)/(1-decay**12);
function windSea(b,t,cell,waves,distance){
  const phase=t%540,small=phase<180;
  const elapsed=small?phase:phase-180,speed=bandSpeed(t);
  let energy=0,weight=normalize;
  for(let age=2;age<48&&age<=elapsed;age+=4){
    const pressure=squall(t-age);
    if(pressure){
      const shift=age*speed;
      const local=exposureAt(cell,b.x+shift*across,b.z-shift*along);
      energy+=weight*(pressure*local)**2;
    }
    weight*=decay;
  }
  // Only the current centre travels over the wire. Let the small shower
  // settle in its dry interval before the host centres a new cell at 180 s.
  // The larger front already dies away well before the 540 s wrap.
  const tail=Math.sqrt(energy)*(small?1-smooth(164,180,phase):1);
  const sea=Math.max(waves,tail);
  if(sea<.001)return 0;

  // Look back into the approaching front. The first 58 m of shelter
  // already come from the local shore ramp in swell.js. More distant
  // banks limit growth gently as the boat rounds the end of a spit.
  let shelter=0;
  for(let run=60;run<=340;run+=40){
    const gap=distance(b.x-run*across,b.z+run*along);
    shelter=Math.max(shelter,(1-smooth(-12,16,gap))*(1-smooth(60,380,run)));
  }
  return sea*(1-.28*shelter);
}

// Prefer a visible stretch of channel. Search outwards from either side
// of the bow, testing the route as well as clearance under the spray ring.
export function findSpout(b,distance,side=1){
  let best=-Infinity,point=null;
  for(const offset of [.175,-.175,.105,-.105,.27,-.27,0,.39,-.39,.58,-.58,.85,-.85,1.38,-1.38,2.02,-2.02,3.1]){
    const a=b.yaw+offset*side,dx=Math.sin(a),dz=-Math.cos(a);
    let clear=1;
    for(let r=40;r<=410;r+=10){
      const x=b.x+r*dx,z=b.z+r*dz,d=distance(x,z);
      if(d<1)clear=.14;
      if(r<80||d<14)continue;
      const score=clear*(.7+.4*clamp(d/60))-.0023*Math.abs(312-r)
        -.72*Math.abs(offset-.175)+.12*clamp(Math.abs(offset)/.18);
      if(score>best){best=score;point={x,z,radius:Math.min(10,d*.22),height:clamp(r*.178,26,76)}}
    }
  }
  return point;
}

// windX/Z give metres per second toward the leeward side. Advect the
// water, rain and cloud textures with the *integral* of the changing
// direction. Rotating world coordinates would shear distant waves as the
// breeze veers. Analytic travel also agrees between late joiners.
export function breeze(flow,t,storm){
  const x=-.5+.32*Math.sin(.021*t)+.13*Math.sin(.055*t);
  const z=-.86+.22*Math.cos(.016*t);
  const scale=(.76+4.64*flow.wind+12.6*storm)/Math.hypot(x,z);
  flow.windX=x*scale;flow.windZ=z*scale;
  flow.travelX=-.5*t+.32/.021*(1-Math.cos(.021*t))+.13/.055*(1-Math.cos(.055*t));
  flow.travelZ=-.86*t+.22/.016*Math.sin(.016*t);
}

export class Weather {
  constructor(distance,seed=1996){
    this.distance=distance;this.seed=seed;this.local=this.cell=null;
    this.mode='auto';this.time=this.strength=this.cover=this.rain=this.sea=this.wind=0;
    this.flash=0;this.bolt=null;this.thunder=0;
    this.vortex=null;this.gust=this.wet=0;this.leftover=0;
    // What falls on the boat as drawn and heard. The sky sets it.
    this.falling=0;
  }
  // Join a passage already under way. The waves there ease into the sea this
  // weather makes instead of dropping flat in one frame.
  arrive(strength,sea){
    this.recenter();
    this.time=0;this.strength=strength;this.sea=this.leftover=sea;
  }
  recenter(){
    this.vortex=this.bolt=this.local=this.cell=null;
    this.flash=this.thunder=0;
    this.remnant=null;
  }
  select(mode){
    if(!Object.hasOwn(weatherModes,mode)||this.mode===mode)return;
    // The shared forecast starts a preset from air pressure. It can
    // already be zero while waves are still passing this particular hull.
    const remnant=mode!=='auto'&&(this.mode==='auto'&&this.cell||this.remnant)&&this.sea>0
      ?{sea:this.sea,x:this.seaX,z:this.seaZ}:null;
    this.recenter();
    this.remnant=remnant;
    this.mode=mode;
    this.time=0;
  }
  get label(){
    if(this.mode==='clear')return weatherModes.clear;
    if(this.mode!=='auto'&&this.localPower>.85)return weatherModes[this.mode];
    return this.vortex?.power>.15&&this.strength>.65?'Waterspout':this.strength>.68?'Thunderstorm':
      this.strength>.45?'Heavy rain':this.rain>.06?'Light rain':this.cover>.16?'Clouds gathering':'Clear';
  }
  air(w,t){
    this.strength=w;
    const gust=.52+.26*Math.sin(t*.693)+.13*Math.sin(t*2.38+.86)+.09*Math.cos(t*3.42);
    this.gust=gust*w;
    this.cover=smooth(0,.69,w);
    this.rain=smooth(.135,.83,w)*(.82+.18*gust);
    this.wind=clamp(w*(.79+.36*gust));
    return .888+.146*gust;
  }

  // A follower can join halfway through the squall. Sample its envelopes
  // directly so catch-up costs the same as a normal frame at any frame rate.
  sample(b,t,s){
    const auto=s.mode==='auto',from=s.from*.01;
    const pressure=lag=>auto?squall(Math.max(0,t-lag)):levels[s.mode];
    // A fleet follower gets the change here, without opening the panel.
    if(s.mode!==this.mode)this.select(s.mode);
    this.time=t;
    const power=damp(from,pressure(.8),1.24,t);
    const cell=this.cell=band(s,t,power);
    // A boat can outrun the shower. The surface and pennants feel
    // only the part of the front that is actually over this hull.
    const local=this.localPower=exposureAt(cell,b.x,b.z);
    const w=local*power;
    const chop=this.air(w,t);
    const fresh=damp(from,pressure(2.1),.77,t)*chop*local;
    let waves=auto?windSea(b,t,cell,fresh,this.distance):fresh;
    if(this.remnant){
      const {sea,x,z}=this.remnant;
      // Use schedule time, including any packet delay. A map jump or
      // a restart leaves the old water behind.
      if(t>=3||Math.hypot(b.x-x,b.z-z)>120)this.remnant=null;
      else waves=Math.max(waves,sea*(1-smooth(0,3,t)));
    }
    this.seaX=b.x;this.seaZ=b.z;
    this.sea=waves<.001?0:waves;
    const drying=Math.sqrt(smooth(.135,.83,from))*Math.exp(-.069*t);
    const trail=auto?.38*Math.sqrt(smooth(.135,.83,pressure(14)*local)):0;
    this.wet=Math.max(drying,trail,Math.sqrt(this.rain)*smooth(0,1.6,t));
    // A looping track fits inside the signed water clearance at
    // the storm's centre. Every chart and every hull uses the same track.
    const spin=smooth(.898,.96,power);
    if(spin>.001&&(auto?spinsUp(t):s.mode==='spout')){
      const clear=this.distance(s.x,s.z);
      const span=clamp(clear*.52,0,44);
      const u=t*2.31/Math.max(12,span);
      this.vortex=clear<12?null:{x:s.x+span*Math.sin(u),z:s.z+.38*span*Math.sin(1.62*u+.6),
        power:spin,radius:Math.min(10,clear*.22),height:55,age:t,dir:u};
    }else this.vortex=null;

    // A seeded bolt has a world position and a scheduled instant. Draw the
    // same fork everywhere, then play the peal once as its wavefront passes.
    this.flash=this.thunder=0;
    const first=auto?540*Math.floor(t/540)+266:0;
    const n=Math.floor((t-first)/14);
    if(power<.67||n<0||(!auto&&levels[s.mode]<.67)){this.bolt=null;return}
    const seed=(s.since+Math.imul(n+first+1,2654435761))>>>0;
    const random=randomSeed(seed);
    const time=first+n*14+2.4+random()*3.4,age=t-time;
    if(age<0||age>=10){this.bolt=null;return}
    if(this.bolt?.seed!==seed){
      const a=random()*Math.PI*2,r=290+random()*489;
      const strike=band(s,time,power);
      const x=strike.x+r*Math.sin(a),z=strike.z+r*Math.cos(a);
      const range=Math.hypot(x-b.x,z-b.z);
      this.bolt={time,x,z,range,seed,heard:age>range/343+.22};
    }
    const bolt=this.bolt;
    bolt.range=Math.hypot(b.x-bolt.x,b.z-bolt.z);
    this.flash=smooth(0,.052,age)*Math.exp(-Math.max(0,age-.052)*6.78)*(1-smooth(2400,6500,bolt.range));
    if(!bolt.heard&&age>=bolt.range/343){
      if(age<bolt.range/343+.22)this.thunder=clamp(520/Math.max(1,bolt.range))*(1-smooth(1400,3400,bolt.range));
      bolt.heard=true;
    }
  }
  step(b,dt){
    this.thunder=0;
    if(!(dt>0))return;
    const t=this.time+dt,slot=this.mode==='auto'?stormSlot(t):0;
    if(!this.local||slot!==this.local.slot){
      const p=this.mode==='clear'?null:findSpout(b,this.distance);
      this.local={mode:this.mode,x:p?.x??b.x,z:p?.z??b.z,slot,
        since:this.seed,from:Math.round(this.strength*100)};
    }
    const wet=this.wet;
    this.sample(b,t,this.local);
    this.leftover=this.leftover<.004?0:damp(this.leftover,0,.35,dt);
    this.sea=Math.max(this.sea,this.leftover);
    this.wet=damp(wet,Math.sqrt(this.rain),this.rain>.02?.82:.069,dt);
  }
  apply(flow,t=this.time){
    flow.wind=mix(flow.wind,1,this.wind);
    flow.clarity*=1-this.rain*.26;
    breeze(flow,t,this.wind);
    flow.u+=.02*flow.windX*this.wind;flow.v+=.02*flow.windZ*this.wind;
  }
}

// Draw the same spiral at both scales of the chart.
export function drawSpout(c,x,y,r,alpha){
  c.save();c.translate(x,y);c.globalAlpha*=alpha;c.lineCap='round';
  c.beginPath();
  for(let i=0;i<72;i++){
    const a=i*.16,d=r*(.085+.0127*i);
    c.lineTo(d*Math.cos(a),d*Math.sin(a));
  }
  c.lineWidth=r*.48;c.strokeStyle='#371c16';c.stroke();
  c.lineWidth=r*.235;c.strokeStyle='#ff955e';c.stroke();
  c.restore();
}
