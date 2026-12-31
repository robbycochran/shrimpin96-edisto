import {jumpClips} from '../audio/jump-sounds.js';

// The worker prepares the cast, splashes and retrieve. Cooler impacts use
// the same locally packaged AAC bank as the boat and dock sounds.
const rate=24000;
const length={cake:.39,swing:.60,flick:.26,spread:.95,drain:.73,tray:.25};
export const coolerClips={
  ice:['ice-shift',.28],canOnIce:['can-ice',.54],
  fishOnIce:['fish-ice',.55],fishOnFish:['fish-fish',.55],
  shrimp:['shrimp',.52],handful:['handful',.56],pour:['pour',.54],bucket:['bucket',.62]
};

export function shrimpCue(count){
  if(count>0)return count===1?'shrimp':count<10?'handful':count<50?'pour':'bucket';
}

export function texture(kind){
  const out=new Float32Array(Math.round(length[kind]*rate));
  let seed=731;
  const random=()=>((seed=Math.imul(16807,seed)>>>0)/4294967296);
  // A damped mode. Small bubbles rise in pitch, hard surfaces ring at
  // two or more unrelated frequencies for a shorter, brighter attack.
  function ring(start,hz,amp,decay,bend=0){
    const begin=Math.floor(start*rate),end=Math.min(out.length,Math.ceil(begin+rate*decay*6));
    const fall=Math.exp(-1/(rate*decay)),cycle=hz*Math.PI*2/rate;
    let phase=0;
    for(let i=begin;i<end;i++){
      phase+=cycle*(1+bend*(i-begin)/(rate*decay));
      out[i]+=Math.sin(phase)*amp;
      amp*=fall;
    }
  }
  // Band of noise between two one-pole filters. Keep a little space
  // between the impacts so the lead line sounds like a spreading circle.
  function spray(start,span,attack,low,high,amp){
    const begin=Math.floor(start*rate),end=Math.min(out.length,Math.ceil(begin+span*rate));
    const l=1-Math.exp(-low*6.283/rate),h=1-Math.exp(-high*6.283/rate);
    let a=0,b=0;
    for(let i=begin;i<end;i++){
      const x=random()*2-1,t=(i-begin)/(rate*span);
      a+=l*(x-a);b+=h*(x-b);
      out[i]+=(b-a)*amp*Math.min(t/attack,1)*(1-t)*(1-t);
    }
  }
  function beads(n,span,scale){
    for(let i=0;i<n;i++){
      const t=random(),hz=417+random()**1.2*2970;
      ring(.014+span*t,hz,scale*(1.22-t)*(.34+random()),.003+5.5/hz,.019);
    }
  }
  switch(kind){
    case 'cake':
      spray(0,.23,.062,81,680,.52);
      spray(.026,.30,.053,270,1560,.21);
      ring(.004,154,.28,.028,.10);
      ring(.031,293,.12,.017,.099);
      beads(24,.31,.058);break;
    case 'swing':
      spray(0,.55,.28,120,758,.62);
      spray(.062,.29,.14,1050,4350,.122);
      for(let i=0;i<9;i++)ring(.045+random()*.09,1860+random()*380,.03,.009);
      break;
    case 'flick':
      spray(0,.145,.045,440,3420,.44);
      ring(.009,528,.105,.013,.15);
      beads(9,.143,.057);break;
    case 'spread':
      spray(0,.67,.09,68,690,.96);
      for(let i=0;i<19;i++){
        const t=random()**2*.25;
        spray(t,.30+random()*.28,.028,210,1275+random()*2150,.112+random()*.139);
        ring(t,85+random()*151,.148,.026,.057);
      }
      spray(.12,.788,.09,163,914,.49);
      beads(150,.68,.062);break;
    case 'drain':
      spray(0,.50,.20,160,1240,.43);
      beads(52,.54,.054);
      break;
    case 'tray':
      spray(0,.224,.05,110,870,.38);
      for(const f of [132,265,374,815])ring(random()*.015,f,.092,.028);
      ring(.026,1897,.035,.018);
      break;
    default:throw Error('Unknown net sound');
  }
  // A short, uneven reflection from the nearby hull and deck.
  for(const [n,k]of [[373,.14],[788,.1],[1249,.078]]){
    for(let i=out.length-1;i>=n;i--)out[i]+=out[i-n]*k;
  }
  for(let i=0;i<out.length;i++)out[i]=.56*Math.tanh(out[i])*Math.min(1,(out.length-1-i)/96);
  return out;
}

export function soundBank(){
  return Object.keys(length).map(kind=>[kind,texture(kind)]);
}

// The worker runs once and hands the samples over. If the worker is
// blocked or slow, play() uses the very same synthesizer on demand.
function prepare(store){
  if(typeof Worker==='undefined')return;
  let worker;
  try{worker=new Worker(new URL('./net-worker.js',import.meta.url),{type:'module'})}
  catch{return}
  worker.onerror=e=>{e.preventDefault();worker.terminate()};
  worker.onmessage=({data})=>{
    worker.terminate();
    for(const [key,samples] of data)store(key,samples);
  };
}

// The live and offline mixes use the same edits and playback rates.
export function netSequence(){
  let cycle=0;
  return function next(kind,count=1){
    if(!kind||!count)return;
    cycle=(cycle+1)%13;
    const speed=.95+.10*(cycle*7%13)/12;
    if(kind==='shrimpOut'||kind==='shrimpIn')return {clip:kind,level:jumpClips[kind][2],speed,fallback:'flick'};
    if(!Object.hasOwn(coolerClips,kind))return {speed};
    const [clip,level]=coolerClips[kind];
    // The nine taps in the handful edit follow the bucket's release
    // interval. Fade just before the next tap on smaller catches.
    if(kind==='handful')return {clip,level,speed:1,duration:count*.155-.018};
    return {clip,level,speed};
  };
}

// Prepare the six cast and splash buffers while the reserved output is silent.
// The effects bank and the rest of the mix still wait for activation.
export function castBuffers(ctx,warm=prepare){
  const cache=new Map();
  function store(key,data){
    if(cache.has(key))return;
    const buffer=ctx.createBuffer(1,data.length,rate);
    buffer.copyToChannel(data,0);
    cache.set(key,buffer);
  }
  warm(store);
  return kind=>{
    if(!cache.has(kind))store(kind,texture(kind));
    return cache.get(kind);
  };
}

export function netSounds(ctx,mix,playEffect,buffer=castBuffers(ctx)){
  const next=netSequence();
  return function play(kind,count=1){
    const take=next(kind,count);
    if(!take)return;
    if(take.clip){
      if(playEffect(take.clip,take.level,0,take.speed,take.duration,.05)||!take.fallback)return;
      kind=take.fallback;
    }
    const source=ctx.createBufferSource();
    source.buffer=buffer(kind);
    source.playbackRate.value=take.speed;
    source.connect(mix);
    source.start();
  };
}
