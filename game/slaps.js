import {stands} from './shore/piling-growth.js';

// When a passing wake reaches the pilings near the boat. The waves come from
// rollers.js, so the first post in their path is hit first. Nothing here
// touches the water, the boat or what it can run into.
export const slapLimit=48,slapLife=5.6;
const range=23,posts=24,fresh=1.5;
// Metres a second the water has to climb. A ripple under this stays quiet.
const least=.08,most=1.1;
const smooth=x=>(x=Math.min(1,Math.max(0,x)),x*x*(3-2*x));

// The posts of one pier on the chart. The tide only lifts a pier.
function plant({inverse,piles}){
  const [a,,b,,,,,,c,,d,,e,,f]=inverse.elements,det=a*d-b*c;
  return piles.map(({x,z,r})=>({x:(d*(x-e)-c*(z-f))/det,z:(a*(z-f)-b*(x-e))/det,r,h:0,peak:0,last:0,top:-Infinity,ready:true}));
}

export class Slaps{
  constructor(piers=stands){
    this.piers=piers;this.planted=new Map();
    this.near=[];this.x=this.z=Infinity;this.count=0;this.time=0;
  }
  gather(b){
    this.x=b.x;this.z=b.z;this.count=this.piers.length;
    const near=[];
    for(const pier of this.piers){
      if(!this.planted.has(pier))this.planted.set(pier,plant(pier));
      for(const post of this.planted.get(pier)){
        post.d=Math.hypot(post.x-b.x,post.z-b.z);
        if(post.d<range)near.push(post);
      }
    }
    near.sort((a,c)=>a.d-c.d).length=Math.min(posts,near.length);
    // A post that comes into range has no history. Wait for its next wave.
    for(const post of near)if(!this.near.includes(post)){post.h=NaN;post.peak=post.last=0;post.top=-Infinity;post.ready=false}
    this.near=near;
  }
  around(b){
    if(this.count!==this.piers.length||Math.hypot(b.x-this.x,b.z-this.z)>fresh)this.gather(b);
    return this.near;
  }
  // Calls hit() once for each crest at each post, as the water climbs fastest.
  update(b,dt,hit){
    const {rollers}=b;
    if(!rollers||!(dt>0))return;
    if(!this.around(b).length)return;
    const still=!rollers.near.length;
    for(const post of this.near){
      const h=still?0:rollers.height(post.x,post.z),rate=(h-post.h)/dt;
      post.h=h;
      if(!(rate>0)){
        // Wait for the water to drop back. Packets overlap, so one crest wavers.
        post.top=Math.max(post.top,h);
        if(post.top-h>.03||still||Math.abs(h)<.008){post.ready=true;post.peak=0;post.top=-Infinity}
        continue;
      }
      post.top=Math.max(post.top,h);
      post.peak=Math.max(post.peak,rate);
      // A small ripple just ahead of a big wave must not use up its splash.
      if(!post.ready&&rate>2*post.last){post.ready=true;post.peak=rate}
      if(!post.ready||post.peak<least||rate>.82*post.peak)continue;
      // Water filling a trough climbs too, but it has nothing to throw.
      if(h<.015){post.peak=0;continue}
      const calm=smooth((b.bed?.gap(post.x,post.z)??3)/3),power=smooth((post.peak*calm-least)/(most-least));
      if(power<.02){post.peak=0;continue}
      post.ready=false;post.last=post.peak;
      // The slope of the rising water points back the way the wave came.
      const e=.3,dx=rollers.height(post.x+e,post.z)-rollers.height(post.x-e,post.z);
      const dz=rollers.height(post.x,post.z+e)-rollers.height(post.x,post.z-e),n=Math.hypot(dx,dz);
      if(n>1e-4)hit(post,dx/n,dz/n,power,calm);
    }
  }
}
