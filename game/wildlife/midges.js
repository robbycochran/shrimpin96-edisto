import {bankAt} from '../bank.js';
import {clamp,damp,randomSeed} from '../math.js';
import {ease} from '../marsh-weather.js';

// Where the midges gather over sheltered cordgrass in the last light, and how
// a passing bow scatters them. The shader moves each insect. This places a few
// swarms and hands over one position each.
export const swarms=5,perSwarm=110;
const cell=26,near=36,far=52;

// The hours, wind and rain a swarm needs, from 0 to 1. A morning sun has none,
// and midges can't hold a swarm together in much more than a light breeze.
export function calling({elevation,sun},{windX,windZ},{rain,cover},speed=0){
  if(sun[0]>0)return 0;
  return ease(-3.5,0,elevation)*(1-ease(8,14,elevation))*(1-ease(3.6,5,Math.hypot(windX,windZ)))*
    (1-ease(.02,.16,rain))*(1-ease(.35,.8,cover))*(1-ease(6,12,Math.abs(speed)));
}

// At most one swarm in each square of the chart, always in the same place.
// It hangs just inside the edge of the grass, along a creek and not the Sound.
export function swarmAt(basin,i,j){
  const random=randomSeed(Math.imul(i,73471)^Math.imul(j,19927)^640259);
  random();random();
  if(random()>.8)return null;
  let x=(i+random())*cell,z=(j+random())*cell;
  const d=basin.distance(x,z);
  if(Math.abs(d)>cell)return null;
  const gx=basin.distance(x+4,z)-basin.distance(x-4,z),gz=basin.distance(x,z+4)-basin.distance(x,z-4);
  const l=Math.hypot(gx,gz);
  if(l<1)return null;
  const nx=gx/l,nz=gz/l,inland=.6+1.6*random();
  x-=nx*(d+inland);z-=nz*(d+inland);
  const depth=-basin.distance(x,z);
  if(depth<.2||depth>5||basin.shore.clearance(x,z)<5)return null;
  const bank=bankAt(basin,x,z,depth);
  if(bank.reeds<.55||bank.land>.3||bank.slips||bank.strand||bank.ramp)return null;
  // Look straight out for the other bank.
  let across=0;
  for(let s=8;s<=160&&!across;s+=8)if(basin.distance(x+nx*s,z+nz*s)<0)across=s;
  if(!across)return null;
  return {x,z,y:bank.y+3.9+1.2*random(),size:.65+.35*random(),phase:random()*6.283};
}

// `places` and `stir` belong to the shader. A place is x, y, z and how much of
// the swarm shows. The stir is the bow's x and z and how hard it pushes.
export function midgeSwarms(basin,places,stir){
  // The first place is for the few that leave the bank and find the crew.
  const company=places[0].set(0,0,0,0);
  const slots=places.slice(1).map(()=>({site:null,shown:0}));
  const known=new Map();
  let mood=0,ix,iz,nearby=[],settled=false;
  const range=(site,b)=>Math.hypot(site.x-b.x,site.z-b.z);
  function survey(b){
    const i=Math.floor(b.x/cell),j=Math.floor(b.z/cell);
    if(i===ix&&j===iz)return;
    ix=i;iz=j;nearby=[];
    if(known.size>400)known.clear();
    for(let u=i-3;u<=i+3;u++)for(let v=j-3;v<=j+3;v++){
      const key=u*65536+v;
      if(!known.has(key))known.set(key,swarmAt(basin,u,v));
      const site=known.get(key);
      // Two squares can choose the same bend in the bank.
      if(site&&!nearby.some(p=>range(p,site)<12))nearby.push(site);
    }
  }
  /** Returns how many places to draw. */
  function update(b,t,dt,amount,wind){
    const first=!settled;
    mood=settled?damp(mood,amount,.7,dt):amount;
    settled=true;
    const s=Math.sin(b.yaw),c=Math.cos(b.yaw),bx=b.x+2.2*s,bz=b.z-2.2*c;
    // A jump on the chart starts over. Otherwise the push trails the bow a little.
    const jumped=Math.hypot(bx-stir.x,bz-stir.y)>30;
    stir.x=jumped?bx:damp(stir.x,bx,4,dt);stir.y=jumped?bz:damp(stir.y,bz,4,dt);
    const push=ease(.3,2,Math.abs(b.speed));
    // They open at once and take several seconds to gather again.
    stir.z=jumped?0:damp(stir.z,push,push>stir.z?1.6:.3,dt);
    if(mood<.01){
      for(const slot of slots){slot.site=null;slot.shown=0}
      company.w=0;
      return 0;
    }
    survey(b);
    for(const slot of slots)if(slot.site&&range(slot.site,b)>far)slot.site=null;
    const free=nearby.filter(site=>range(site,b)<far&&!slots.some(slot=>slot.site===site))
      .sort((p,q)=>range(p,b)-range(q,b));
    for(const slot of slots)slot.site??=free.shift()??null;
    // They gather around a boat that stops near the bank. Once it moves off
    // they fall behind and thin out.
    const close=nearby.reduce((d,site)=>Math.min(d,range(site,b)),far);
    const idle=1-ease(.6,2.2,Math.abs(b.speed)),found=mood*idle*(1-ease(22,34,close))*.5;
    const apart=Math.hypot(company.x-b.x,company.z-b.z);
    if(company.w<.01||apart>30)company.set(b.x,2.3,b.z,apart>30?0:company.w);
    company.x=damp(company.x,b.x,1.2*idle,dt);company.z=damp(company.z,b.z,1.2*idle,dt);
    company.w=first?found:damp(company.w,found,found>company.w?.35:1.4,dt);
    let count=1;
    for(const {site} of slots){
      if(!site)continue;
      const shown=mood*site.size*(1-ease(near,far,range(site,b)));
      if(shown<.01)continue;
      // The breeze leans on the whole swarm, which works its way back.
      const lean=clamp(Math.hypot(wind.windX,wind.windZ)/4)*(.45+.35*Math.sin(.61*t+site.phase)+.2*Math.sin(1.07*t+2*site.phase));
      const k=lean/Math.max(.01,Math.hypot(wind.windX,wind.windZ));
      places[count++].set(site.x+k*wind.windX,site.y+.1*Math.sin(.47*t+site.phase),site.z+k*wind.windZ,shown);
    }
    return count>1||company.w>.01?count:0;
  }
  return {update,get mood(){return mood}};
}
