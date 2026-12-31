import {guardPiles,landingFloat,powerPlatforms} from './shore/dawhoo-shore.js';
import {UNIT,worldLine,morganRun} from './channel.js';

// NOAA ENC Direct, Harbor layer 36 and Coastal layer 33. None of these
// points had a ship name. WATLEV and CATWRK determine the appearance.
// Bearings, dimensions and the remaining structure are imagined for play.
export const wrecks=worldLine([
  // x, z, WATLEV, bearing of the keel, length in metres
  [-1072,228,3,1.84,22],[1966,-1323,4,.27,15],[1980,-1310,2,1.25,14],
  [2582,-798,2,.55,18],[2012,-1295,3,2.14,16],[-2314,77,3,1.36,19],
  [2374,-918,2,2.14,13],[1962,-1311,2,1.78,23],[2626,-625,2,2.19,17],
  [-1978,309,2,.46,20],[-1441,-995,3,1.18,14],[-1294,-55,3,.39,16],
  [1246,1109,4,2.23,24]
]).map(([x,z,state,bearing,length],i)=>{
  const kind=state===3?'submerged':state===4?'mast':'hull';
  const label=kind==='hull'?'Exposed hull':kind==='mast'?'Wreck mast':'Submerged wreck';
  const dx=Math.sin(bearing),dz=Math.cos(bearing);
  return {x,z,kind,label,bearing,length,dx,dz,seed:15551+i*961};
});

// These points mark something to look at. The destination is a separate
// point on open water with the bow aimed at it. No jumps onto a sandbar.
function approach(name,site,x,z){
  return {name,site,x,z,yaw:Math.atan2(site.x-x,z-site.z)};
}
export function wreckApproach(w){
  const listed=excursions.find(p=>p.site===w);
  if(listed)return listed;
  const side=w.dz>0?-1:1;
  const d=w.kind==='submerged'?8:Math.max(24,w.length*1.46);
  return approach(w.label,w,w.x+w.dz*d*side,w.z-w.dx*d*side);
}
export const beacon={x:-1204*UNIT,z:2124*UNIT,label:'Hunting Island Light',radius:451};
export const reef={x:2262*UNIT,z:1332*UNIT,label:'Artificial reef',radius:156};
export const roost={x:2450*UNIT,z:-801*UNIT,label:'Seabird colony',radius:279};
export const boneyard={x:1712*UNIT,z:-747*UNIT,label:'Boneyard Beach',radius:370};
export const crossing={x:192.1*UNIT,z:-2342.5*UNIT,label:'Dawhoo Bridge',radius:302};
export const morgan={x:-2350.6*UNIT,z:679.7*UNIT,label:'Morgan Island · Macaques',radius:192};
export const excursions=[
  approach('Botany Bay',boneyard,1716*UNIT,-740*UNIT),
  approach('Dawhoo Bridge',crossing,161*UNIT,-2330*UNIT),
  approach('North Edisto wrecks',wrecks[7],1958*UNIT,-1306*UNIT),
  approach('Deveaux Bank',roost,2450*UNIT,-788*UNIT),
  approach('Edisto Forty Reef',reef,2260*UNIT,1335*UNIT),
  approach('Hunting Island Light',beacon,-1146*UNIT,2128*UNIT),
  approach('Offshore mast',wrecks[12],1246*UNIT,1114*UNIT),
  approach('Morgan Island',morgan,...morganRun.at(-1))
];
export const stops=[beacon,crossing,roost,boneyard,reef,morgan,...wrecks.map(w=>({...w,radius:131}))];

// SC 174 follows a shallow curve above the river. Use the same spans and
// centerline for the chart, deck, support bents and collision checks.
const bridgeSpan=43;
export function bridgePoint(t){
  const s=Math.min(506,Math.abs(t));
  const offset=.000334*s*s+Math.max(0,Math.abs(t)-s)*.338;
  const y=23.2-.000068*s*s-.009*Math.max(0,Math.abs(t)-s);
  return {x:crossing.x-offset,z:crossing.z+t,y,turn:-Math.sign(t)*Math.atan(.000668*s)};
}
export const piers=Array.from({length:40},(_,i)=>bridgePoint((i-19.5)*bridgeSpan));
export const oldPier=worldLine([[173,-2310],[170,-2321]]);
export const fenders=[-1,1].map(s=>({
  x:crossing.x,z:crossing.z+s*bridgeSpan*.5,dx:.91,dz:-.4146
}));

function segment(x,z,point,dx,dz,half,width){
  const a=x-point.x,b=z-point.z;
  const t=Math.max(-half,Math.min(half,a*dx+b*dz));
  return Math.hypot(a-t*dx,b-t*dz)-width;
}
function bridgeClearance(x,z){
  let d=Infinity;
  const t=z-crossing.z;
  if(Math.abs(t)>904||Math.abs(x-bridgePoint(t).x)>210)return d;
  for(const p of piers){
    if(Math.abs(z-p.z)>63)continue;
    d=Math.min(d,segment(x,z,p,Math.cos(p.turn),-Math.sin(p.turn),5.8,1.62));
  }
  for(const f of fenders)d=Math.min(d,segment(x,z,f,f.dx,f.dz,17,1.02));
  const [[u,v],[a,b]]=oldPier,h=Math.hypot(a-u,b-v);
  return Math.min(d,segment(x,z,{x:.5*(u+a),z:.5*(v+b)},(a-u)/h,(b-v)/h,h,3.3));
}
// The landing's float and the platforms and guard piles under the power line.
function landingClearance(x,z){
  const [[u,v],[a,b]]=landingFloat,h=Math.hypot(a-u,b-v);
  let d=segment(x,z,{x:.5*(u+a),z:.5*(v+b)},(a-u)/h,(b-v)/h,h*.5,1.05);
  for(const [p,q] of guardPiles)d=Math.min(d,Math.hypot(x-p,z-q)-.4);
  for(const [p,q] of powerPlatforms)d=Math.min(d,Math.max(Math.abs(x-p),Math.abs(z-q))-2.3);
  return d;
}
export function siteClearance(x,z){
  if(z< -14200)return x>950&&x<1250?Math.min(bridgeClearance(x,z),landingClearance(x,z)):bridgeClearance(x,z);
  if(Math.abs(x-reef.x)<40&&Math.abs(z-reef.z)<40)return Math.hypot(x-reef.x,z-reef.z)-.74;
  let d=Infinity;
  for(const w of wrecks){
    if(Math.abs(x-w.x)>46||Math.abs(z-w.z)>46||w.kind==='submerged')continue;
    if(w.kind==='mast')d=Math.min(d,Math.hypot(x-w.x,z-w.z)-1.28);
    else d=Math.min(d,segment(x,z,w,w.dx,w.dz,w.length*.418,w.length*.14));
  }
  return d;
}
