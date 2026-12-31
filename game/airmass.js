// A tile of cloud thickness and smaller eddies. Build once, retain the same
// bytes for the boat's CPU light and for the sun projected across the water.
import {DataTexture,LinearFilter,RGFormat,RepeatWrapping,Vector3,Vector4,Color} from 'three';
import {randomSeed} from './math.js';
import {ease,greenness} from './marsh-weather.js';
import {updateAir,beam} from './atmosphere.js';
import {breeze} from './weather.js';
import {turbulence} from './storm-sky.js';

const width=512,period=20800,base=1250;
export const march={distance:37,fade:14,spacing:3.54,performance:64,fidelity:84};
const tile=new Uint8Array(width*width*2);
const rng=randomSeed(71096);
function field(size){
  const values=Float32Array.from({length:size*size},rng);
  const at=(x,y)=>values[(x&(size-1))+size*(y&(size-1))];
  return (s,t)=>{
    const u=s*size,v=t*size,x=Math.floor(u),y=Math.floor(v);
    const a=ease(0,1,u-x),b=ease(0,1,v-y);
    return (at(x,y)*(1-a)+at(x+1,y)*a)*(1-b)+(at(x,y+1)*(1-a)+at(x+1,y+1)*a)*b;
  };
}
const [broad,hill,roll,tuft,trim,grain,dust]=[4,8,16,32,64,128,256].map(field);
const byte=x=>Math.round(Math.max(0,Math.min(1,x))*255);
// Groups of rising cells. Each lobe has a position, two horizontal
// radii and an updraft height in km. Wind carries the entire formation.
const cells=[
  [8.7,19.2,3.9,4.5,2.4],[8,18.7,2.5,2.6,4.2],[9.2,19.8,2.4,2.2,5.9],
  [10.1,18.4,1.65,1.7,4.68],[10.3,17.3,1.4,1.28,3.42],[10.9,20.4,1.3,1.6,4.5],
  [7.2,16.8,2.55,1.77,3.56],[8.9,15.9,1.8,1.8,2.1],[11.6,1.7,1.8,1.87,2.45],
  [9.4,6.2,1.73,2.9,2.6],[9.8,5.1,1.7,1.8,3.44],[9.1,6.5,1.65,1.6,2.7]
];
function updraft(x,z){
  let height=0;
  for(const cell of cells){
    let dx=x-cell[0];
    dx-=Math.round(dx/20.8)*20.8;
    if(Math.abs(dx)>=cell[2])continue;
    let dz=z-cell[1];
    dz-=Math.round(dz/20.8)*20.8;
    const cap=1-(dx/cell[2])**2-(dz/cell[3])**2;
    if(cap>0)height=Math.max(height,cell[4]*cap**.74);
  }
  return height;
}
// Yield between strips on slower devices so the cover can still paint.
let deadline=performance.now()+8;
for(let i=0;i<width*width;i++){
  if(i%4096===0&&performance.now()>=deadline){
    await (globalThis.scheduler?.yield?.()??new Promise(done=>setTimeout(done,0)));
    deadline=performance.now()+8;
  }
  const x=(i%width)/width,z=Math.floor(i/width)/width;
  const u=x+.046*(roll(x,z)-.5)+.015*(trim(x,z)-.5)+.005*(grain(x,z)-.5);
  const v=z+.048*(roll(z,x)-.5)+.018*(tuft(x,z)-.5)+.006*(grain(z,x)-.5);
  const detail=trim(u,v)*.52+grain(u,v)*.29+dust(u,v)*.19;
  const mass=broad(u,v)*.32+hill(u,v)*.26+roll(u,v)*.19+tuft(u,v)*.12+detail*.11;
  tile[i*2]=byte(mass);
  tile[i*2+1]=byte(updraft(u*20.8,v*20.8)/6);
}
const map=new DataTexture(tile,width,width,RGFormat);
map.wrapS=map.wrapT=RepeatWrapping;
map.magFilter=LinearFilter;
map.minFilter=LinearFilter;
map.needsUpdate=true;
export const layer={sun:new Vector3(),tone:new Vector4(),local:new Vector4(),volume:turbulence(),map,period,base,shown:new Vector4(0,0,0,0),snapshot:new Vector4(),offset:new Vector4(),projection:new Vector4()};
const channel=(x,z,k)=>tile[2*((x&(width-1))+(z&(width-1))*width)+k]/255;
export function density(s,t,k=0){
  const u=s*width-.5,v=t*width-.5,x=Math.floor(u),z=Math.floor(v),a=u-x,b=v-z;
  return (channel(x,z,k)*(1-a)+channel(x+1,z,k)*a)*(1-b)+(channel(x,z+1,k)*(1-a)+channel(x+1,z+1,k)*a)*b;
}

// Cache the volume around the boat. Pan it between lighting updates.
const epoch=Date.UTC(2026,6,3,19);
const shift=(ms,boat,flow)=>{
  const seconds=(ms-epoch)/1000;
  return [(boat.x+.83*seconds-7*flow.travelX)/period+.087,(boat.z+.45*seconds-7*flow.travelZ)/period+.274];
};
// Size the next interval by wind and boat travel as well as the sun.
// Even a held clock still has a breeze. Limit the forecast to one light tick.
export function horizon(rate,speed){
  return Math.min(rate?45/rate:Infinity,48/(7+.944*rate+Math.abs(speed)));
}
// A clear day is mostly blue. As the sun climbs, the broad banks thin out and
// the rising cells sink by up to this many km. Low sun keeps the fuller sky.
export const sink=3;
const fair=altitude=>ease(12,34,altitude);
const threshold=(ms,altitude)=>.619-.02*greenness(ms)+.16*fair(altitude);
export function anchor(ms,boat,time,altitude=0,sun){
  if(sun){
    const {w,night}=daylightAt(altitude);
    layer.sun.fromArray(sun);
    layer.tone.set(w,night,0,0);
  }
  updateAir(altitude);
  const flow={wind:0};
  breeze(flow,time,0);
  const [x,z]=shift(ms,boat,flow);
  layer.snapshot.set(x,z,threshold(ms,altitude),fair(altitude));
}
// Match the shader's trilinear sampling on the CPU. The field traces
// parallel rays across the creek, with no GPU readback.
function noise(x,y,z,fine=false){
  const {data,width:n}=layer.volume.image;
  const a=x*n-.5,b=y*n-.5,c=z*n-.5;
  const i=Math.floor(a),j=Math.floor(b),k=Math.floor(c);
  const u=a-i,v=b-j,w=c-k;
  const sample=(ix,iy,iz)=>{
    const index=2*((ix&(n-1))+n*((iy&(n-1))+n*(iz&(n-1))));
    return fine?data[index]*.19+(data[index+1]-127.5)*.026:data[index];
  };
  const row=(iy,iz)=>sample(i,iy,iz)*(1-u)+sample(i+1,iy,iz)*u;
  const plane=iz=>row(j,iz)*(1-v)+row(j+1,iz)*v;
  return (plane(k)*(1-w)+plane(k+1)*w)/255;
}
export function sunlight(x,z,dir,cutoff=layer.snapshot.z,clearing=layer.snapshot.w){
  if(dir.y<.97/march.distance)return 1;
  const scale=march.spacing/march.performance,end=Math.min(march.distance,7.6/dir.y);
  let depth=0;
  const first=Math.floor(Math.sqrt(.97/dir.y)/scale);
  for(let i=0;i<march.performance&&depth<5;i++){
    const mid=(first+i+.5)*scale,range=mid*mid;
    if(range>end)break;
    const a=x*period/1000+dir.x*range,b=dir.y*range,c=z*period/1000+dir.z*range;
    const h=b-base/1000,u=(a-h*.22)*1000/period,v=(c+h*.14)*1000/period;
    const mass=density(u,v),top=density(u,v,1)*6-sink*clearing;
    const edge=Math.min(.097,(top-h)*.133,top*.19-.315);
    const shape=Math.max(mass-cutoff-.152*(h-.38)**2,edge);
    if(shape<-.309)continue;
    const n=noise(a*.152,b*.152,c*.152)-.5;
    // The two fine channels together can only move the edge by .108.
    // Skip their trilinear read in empty air and in the solid interior.
    const ridge=shape+.376*n,baseHeight=h+n*.98;
    if(ridge<=-.121||baseHeight<=-.17)continue;
    const body=ridge>=.184?1:ease(-.013,.076,ridge+noise(a*.608,b*.608,c*.608,true)-.5*.19);
    const rho=body*ease(-.17,.29,baseHeight);
    depth+=rho*2*mid*scale*7.6*ease(0,march.fade,march.distance-range);
  }
  return Math.exp(-depth);
}
export function broadShade(x,z){
  const p=layer.projection;
  const u=x/period+p.x,v=z/period+p.y;
  return p.z*Math.max(ease(p.w,p.w+.08,density(u,v)),ease(.24,.4,density(u,v,1)-sink*layer.local.w/6));
}
export function shadeHere(x,z){
  const near=layer.local,t=ease(40,460,Math.hypot(x-near.x,z-near.y));
  return near.z*(1-t)+broadShade(x,z)*t;
}
export function advanceLayer(ms,flow,dir,overcast,boat,altitude,light){
  const [x,z]=shift(ms,boat,flow),at=layer.snapshot;
  const shown=layer.shown.w?layer.shown:at;
  layer.offset.set((x-shown.x)*period/base,(z-shown.y)*period/base,0,0);
  const cutoff=altitude===undefined?at.z:threshold(ms,altitude);
  const clearing=altitude===undefined?at.w:fair(altitude);
  if(light){
    light.follow(x*period-boat.x,z*period-boat.z,overcast);
    layer.local.set(boat.x,boat.z,light.shade(boat.x,boat.z),clearing);
    return;
  }
  const occult=(1-sunlight(x,z,dir,cutoff,clearing))*.88*(1-.78*overcast);
  layer.local.set(boat.x,boat.z,occult,clearing);
  const reach=base/period/(Math.max(0,dir.y)+.018);
  layer.projection.set(x-boat.x/period+dir.x*reach,z-boat.z/period+dir.z*reach,
    .75*ease(.045,.19,dir.y)*(1-.78*overcast),cutoff);
}

// The labels in the almanac stay available to gameplay. Light, fill and
// haze are continuous functions of altitude across all five periods.
export function daylightAt(elevation){
  const low=1-ease(.7,26,elevation),night=1-ease(-10,.5,elevation);
  const amber=1-ease(-2,8,elevation);
  const [r,g,b]=beam(0,Math.sin(Math.max(0,elevation)*Math.PI/180),[]);
  const key=new Color(1,.13+.86*g/r,.075+.98*b/r).lerp(new Color(0x99caff),ease(-.2,5,-elevation));
  const haze=new Color(0x98b6d2).lerp(new Color(0xa0adbf),low)
    .lerp(new Color(0x707c99),amber).lerp(new Color(0x18324b),night);
  return {w:low*(1-night),key,haze,night,intensity:(2.3+1.9*r)*ease(-1.5,4,elevation),
    fill:(1.31-.47*low)*(1-night)+.178*night};
}
