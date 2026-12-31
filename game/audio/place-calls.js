import {saturday} from '../missions/saturday-scenes.js';
import {readings} from '../missions/mission-scenes.js';
import {landmarks} from '../channel.js';
import {placeName} from '../locality.js';
import {excursions} from '../sites.js';
import {starts} from '../shore/wharf.js';

// East and south are positive. Project the actual displacement on the
// channel axis, even when the skipper is reversing or looking astern.
export const routes={
  'Live Oak Landing':[0,1,'blue','red'],
  'Pressley’s':[1,.46,'press','pie'],
  'Bennett’s Point':[.45,-1,'ice','bucket'],
  'Fenwick Cut':[.6,-1,'river','fenwick'],
  'Dawhoo Bridge':[1,-.39,'wave','dawhoo'],
  'Edisto Beach':[1,0,'chair','porch'],
  'St. Helena Sound':[1,-.65,'pine','helena']
};

const water={
  'Big Bay Creek':'blue','South Edisto River':'south','Ashepoo River':'ash',
  'St. Helena Sound':'helena','Otter Island':'visor','Pine Island':'pine',
  'Coosaw River':'coosaw','Edisto Beach':'beach','Fenwick Cut':'fenwick'
};
const sights={
  'Dawhoo Bridge':'wave','Morgan Island':'morgan','Botany Bay':'bay',
  'Deveaux Bank':'birds','North Edisto wrecks':'north','Edisto Forty Reef':'forty',
  'Hunting Island Light':'light','Offshore mast':'mast'
};
const passing=excursions.map(p=>({...p.site,id:sights[p.name]}));
const boats={
  Skiff:['blue','fenwick','south','morgan','mast','beans','mosquito'],
  'Salty Belle':['river','dawhoo','helena','birds','north','forty','light'],
  'Miss Dot':['wave','ash','coosaw','beach','dot-gators','dot-off'],'Miss June':['porch','pine','bay'],
  Sunshine:['visor'],'B&B Seafood':['bucket','dock'],Wade:['wade-poles','wade-chase']
};
const sources=new Map();
for(const [id,[name]] of Object.entries(saturday))if(id.endsWith('-turn'))sources.set(id,{id,name});
for(const id of ['live-oak-shirt','creek-plates','steamboat','dawhoo-road','pinball','foil']){
  sources.set(id,{id,name:readings[id][0]});
}
for(const [name,ids] of Object.entries(boats))for(const id of ids)sources.set(id,{id,name});
for(const [id,i,name] of [['red',0,'Live Oak'],['ramp',0,'Live Oak'],['press',1,'Pressley’s'],
  ['pie',1,'Pressley’s'],['ice',4,'B&B dock'],['chair',2,'Beach']]){
  const [x,z]=landmarks[i];
  sources.set(id,{id,name,shore:{x,z}});
}

// Restrict courses to recorded boat transmissions. Shore shouts and
// emergency traffic have their own triggers.
export const isBoatCall=id=>sources.has(id)&&!sources.get(id).shore;

export function areaCall(x,z){
  const [oakX,oakZ]=landmarks[0];
  if(Math.hypot(x-oakX,z-oakZ)<142)return 'ramp';
  for(const p of passing){
    if(Math.hypot(x-p.x,z-p.z)<Math.max(310,p.radius||0))return p.id;
  }
  return water[placeName(x,z)];
}

// One departure per outing. A chart jump never counts as a departure.
// Recheck the occupied water at 3 Hz rather than scanning the chart each frame.
export function placeCalls(boat){
  const heard=new Set();
  let home,route,x,z,origin,first,candidate,since,next;
  function cancel(){
    route=null;first=false;candidate='';next=0;
  }
  function reset(){
    cancel();heard.clear();first=true;home=null;
  }
  function departure(time){
    if(first){
      first=false;
      const start=starts[boat.port]??starts.find(p=>Math.hypot(boat.x-p.x,boat.z-p.z)<105);
      if(start&&Math.hypot(boat.x-start.x,boat.z-start.z)<105){
        home=start;route=routes[start.name];x=boat.x;z=boat.z;origin=time;
      }
    }
    if(!route)return;
    const east=boat.x-x,south=boat.z-z,d=Math.hypot(east,south);
    if(d>185||time-origin>40){route=null;return}
    if(Math.abs(boat.speed)<1.4)return;
    if(d<46)return 'leaving';
    const [u,v,a,b]=route,along=(east*u+south*v)/Math.hypot(u,v);
    if(Math.abs(along)<18)return 'leaving';
    return along>0?a:b;
  }
  function nearby(time){
    if(time<next)return;
    next=time+.34;
    if(home){
      if(Math.hypot(boat.x-home.x,boat.z-home.z)<370)return;
      home=null;
    }
    const id=areaCall(boat.x,boat.z);
    if(candidate!==id){candidate=id;since=time;return}
    if(id&&time-since>=2.1&&!heard.has(id))return id;
  }
  function take(id){
    if(route){
      // Don't hear the alternate fork, or a second landing line, on the way out.
      heard.add(route[2]);heard.add(route[3]);route=null;
    }
    // Once B&B has called it in, nobody else should still be searching
    // for the same cooler on this trip.
    if(id==='dock'){heard.add('blue');heard.add('bucket');heard.add('coosaw')}
    heard.add(id);
    return sources.get(id);
  }
  reset();
  return {reset,cancel,departure,nearby,take,heard:id=>heard.has(id)};
}
