// Wind ripples and tracks in beach sand, drawn into one small tile. The tile
// is worked out a few rows a frame once the game is running, and until then
// the sand keeps its plain look.
import * as T from 'three';
import {If,dFdx,dFdy,dot,float,length,max,mix,smoothstep,step,texture,uniform,vec2} from 'three/tsl';
import {randomSeed} from '../math.js';
import {night,sun} from './field.js';
import {fall} from './shore.js';

export const SIDE=512;
const wrap=v=>v&(SIDE-1),TAU=2*Math.PI;
// Red is wind ripples with their crests along u, green sand that feet and
// tires have churned, with the tire tracks along v. Both are heights, and
// both meet themselves at every edge.
export function* drawSand(data=new Uint8Array(SIDE*SIDE*2)){
  const roll=randomSeed(5309),ease=t=>t*t*(3-2*t);
  const noise=(across,down)=>{
    const v=Float32Array.from({length:across*down},roll);
    return (x,y)=>{
      const u=x/SIDE*across,w=y/SIDE*down,i=Math.floor(u),j=Math.floor(w),a=ease(u-i),b=ease(w-j);
      const at=(p,q)=>v[(q%down)*across+p%across];
      return (at(i,j)*(1-a)+at(i+1,j)*a)*(1-b)+(at(i,j+1)*(1-a)+at(i+1,j+1)*a)*b-.5;
    };
  };
  // Two trains of slightly different spacing cross and part, so crests fork
  // and end the way they do on a beach.
  const bend=noise(5,6),wander=noise(17,13),other=noise(7,5),sway=noise(23,17),strength=noise(9,14),share=noise(11,19),lump=noise(73,73),grit=noise(171,171);
  const put=(i,k,v)=>{data[i*2+k]=Math.min(255,Math.max(0,(.5+v)*255))};
  const crest=phase=>{const s=Math.sin(phase);return s+.28*Math.sin(2*phase+1.1)};
  for(let y=0;y<SIDE;y++){
    for(let x=0;x<SIDE;x++){
      const a=TAU*(58*y/SIDE+bend(x,y)*3.2+wander(x,y)*1.3),b=TAU*(51*y/SIDE+other(x,y)*3.4+sway(x,y)*1.2);
      const blend=ease(Math.min(1,Math.max(0,share(x,y)*2.6+.5)));
      put(y*SIDE+x,0,(crest(a)*(1-blend)+crest(b)*blend)*(.19+strength(x,y)*.16)+grit(x,y)*.06);
    }
    if(y%12===11)yield;
  }
  const churn=new Float32Array(SIDE*SIDE);
  for(let y=0;y<SIDE;y++)for(let x=0;x<SIDE;x++)churn[y*SIDE+x]=lump(x,y)*.26+grit(x,y)*.12;
  yield;
  // Each step leaves a hollow deeper at the heel, and pushes up a soft rim.
  const steps=5200;
  for(let k=0;k<steps;k++){
    const x=roll()*SIDE,y=roll()*SIDE,way=roll()*TAU,c=Math.cos(way),s=Math.sin(way);
    const long=3.2+roll()*2.6,wide=2+roll()*1.5,deep=.06+roll()**2*.34,reach=Math.ceil(long*1.8);
    for(let j=-reach;j<=reach;j++)for(let i=-reach;i<=reach;i++){
      const u=(i*c+j*s)/long,v=(j*c-i*s)/wide,d=u*u+v*v;
      if(d>4)continue;
      const at=wrap(Math.round(y)+j)*SIDE+wrap(Math.round(x)+i);
      churn[at]+=deep*(.42*Math.exp(-((Math.sqrt(d)-1.35)**2)*7)-Math.exp(-d*1.5)*(1-.25*u));
    }
    if(k%130===129)yield;
  }
  // Beach patrol and turtle walkers drive along the shore. A tire flattens what was there,
  // presses in a tread and leaves a lip on both sides.
  const cars=[[96,14,1,.4],[151,20,1,3.3],[372,9,1,5.2]];
  for(const [middle,swing,turns,start] of cars){
    for(let y=0;y<SIDE;y++){
      const t=TAU*y/SIDE,path=middle+swing*Math.sin(t*turns+start)+swing*.3*Math.sin(t*3+start*2);
      const fresh=.62+.3*Math.sin(t*2+start*3);
      for(const side of [-27,27])for(let i=-10;i<=10;i++){
        const x=Math.round(path+side)+i,d=Math.abs(x-path-side)/4.2;
        if(d>2)continue;
        const at=y*SIDE+wrap(x),press=ease(Math.min(1,Math.max(0,(1.25-d)*3)))*fresh;
        const tread=.07*Math.sin(TAU*(y/4+Math.abs(x-path-side)*.13));
        churn[at]=churn[at]*(1-press)+press*(tread-.16)+.2*fresh*Math.exp(-((d-1.45)**2)*14);
      }
    }
    yield;
  }
  for(let i=0;i<churn.length;i++)put(i,1,churn[i]*.8);
  return data;
}

const sheet=new T.DataTexture(null,1,1,T.RGFormat);
Object.assign(sheet,{wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,magFilter:T.LinearFilter,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true,anisotropy:4});
const shown=uniform(0);
let work,ready=false,over=false;
// Called every frame. One short piece of the drawing at a time.
export function rakeSand(dt){
  if(over)return;
  if(!ready){
    work??=drawSand();
    const {done,value}=work.next();
    if(!done)return;
    sheet.image={data:value,width:SIDE,height:SIDE};
    sheet.needsUpdate=true;
    ready=true;work=null;
  }else if(shown.value<1)shown.value=Math.min(1,shown.value+dt);
}
export function smoothSand(){shown.value=0;over=true}

// Wind leaves ripples along the open beach. On the town's strand feet and
// tires churn the dry sand above them. The sea wipes both flat.
const near=.035;
export function sandRelief(sand,{p,dune,wet,b}){
  const pixel=max(length(dFdx(p)),length(dFdy(p))).toVar();
  const seaward=vec2(.616,.788),along=vec2(.788,-.616);
  If(pixel.lessThan(.6).and(shown.greaterThan(0)),()=>{
    const from=sun.xz.div(max(.3,sun.y)).toVar(),reach=length(from).toVar();
    const town=step(600,p.x).mul(step(p.x,5900),step(-900,p.y));
    const trodden=smoothstep(4.5,8.5,dune.x.add(b.sub(.5).mul(5))).mul(town).toVar();
    const lit=float(0).toVar();
    // Compare each spot with the one a little nearer the sun. Under low light a
    // full step reaches the next ripple and turns the crests into flat stripes,
    // so shorten it and ease the shading. Moonlight counts as low.
    const add=(channel,u,v,size,clear,share)=>{
      const high=smoothstep(.15,clear,sun.y).mul(night.oneMinus()).toVar();
      const toward=from.div(max(1,reach.div(mix(1.2,3.4,high)))).mul(near);
      const at=q=>texture(sheet,vec2(dot(q,u),dot(q,v)).div(size))[channel];
      const here=at(p).toVar(),there=at(p.add(toward));
      const tone=here.sub(there).mul(mix(1.5,3,high)).add(here.sub(.5).mul(.35)).toVar();
      lit.addAssign(tone.div(tone.abs().mul(high.oneMinus()).mul(1.1).add(1)).mul(share));
    };
    If(trodden.lessThan(1),()=>add('r',along,seaward,12,.9,trodden.oneMinus()));
    If(trodden.greaterThan(0),()=>add('g',seaward,along,15,.45,trodden));
    const amount=wet.mul(.85).oneMinus().mul(shown,fall(.25,.6,pixel));
    sand.mulAssign(lit.clamp(-.5,.4).mul(amount).add(1));
  });
}
