import {stops as sights} from './sites.js';
import {UNIT,beachAt,landmarks,worldLine} from './channel.js';
import {cells,names,nameRows} from './place-data.js';
import {unpackRuns} from './packed.js';

// Runs are in the same north-up raster order as the bottom soundings.
// Index the ends once. Find a cell without expanding eight million IDs.
const ends=[],ids=[];
unpackRuns(nameRows,cells,names.length,(id,_,end)=>{
  // Open water carries on from one row to the next.
  if(id===ids.at(-1))ends[ends.length-1]=end;
  else{ends.push(end);ids.push(id)}
});
const end=Uint32Array.from(ends),named=Uint8Array.from(ids);
export function placeName(east,south){
  const x=east/UNIT,z=south/UNIT;
  const i=Math.floor((x+cells)/2),j=Math.floor((z+cells)/2);
  if(!(i>=0&&j>=0&&i<cells&&j<cells))return '';
  const k=j*cells+i;
  let lo=0,hi=end.length-1;
  while(lo<hi){
    const m=(lo+hi)>>>1;
    if(end[m]<=k)lo=m+1;else hi=m;
  }
  const name=names[named[lo]];
  // Tides can put the boat on the dry side of the 13 m foreshore cells.
  if(!name&&x>92&&x<1110&&z<465&&z+.8*x<750&&beachAt(east,south))return 'Edisto Beach';
  return name;
}

// These are the six broad cruising areas on the basin chart. Keep exact
// water and landmark names for the instruments, route calls and logbook.
const island='Edisto Island',north='North Edisto',south='South Edisto';
const backwaters='ACE Backwaters',sound='St. Helena Sound',offshore='Offshore';
export const regionText=worldLine([
  [-1870,-1910,backwaters],[-385,-1600,south],[1850,-2010,north],
  [960,-860,island],[-1130,1020,sound],[1480,1410,offshore]
]);

// Follow the named channels through their bends. On the open Atlantic
// keep the approaches to Hunting Island and Deveaux Bank with their coasts.
function regionAt(name,east,southward){
  const x=east/UNIT,z=southward/UNIT;
  switch(name){
    case 'Big Bay Creek':case 'Edisto Beach':case 'Edingsville Beach':return island;
    case 'South Edisto River':case 'South Edisto Inlet':case 'Fenwick Cut':
    case 'Dawhoo River':case 'Watts Cut':case 'Edisto River':return south;
    case 'North Edisto River':case 'Bohicket Creek':case 'Deveaux Bank':case 'Botany Bay':return north;
    case 'Combahee River':return z>0?sound:backwaters;
    case 'Ashepoo River':case 'Mosquito Creek':
    case 'Ashepoo–Coosaw Cutoff':case 'Rock Creek':case 'Long Ashepoo Creek':return backwaters;
    case 'St. Helena Sound':case 'Coosaw River':case 'Morgan Island':
    case 'Hunting Island':case 'Otter Island':case 'Pine Island':return sound;
    case 'Atlantic Ocean':
      if(x< -970&&z>1650)return sound;
      if(x>1400&&z< -300)return north;
      if(x>0&&x<=1400&&z+.72*x<800)return island;
      return offshore;
  }
  // Smaller creeks, banks and unlabelled shallows.
  if(z>0&&x<0)return sound;
  if(z>600)return offshore;
  if(x< -940)return backwaters;
  if(x>1400||x>1030&&z< -1000)return north;
  if(x<0||z< -1950)return south;
  return island;
}

const stops=[
  [...landmarks[0].slice(0,2),'Live Oak Landing',107],
  [...landmarks[1].slice(0,2),'Pressley’s',102],
  [182*UNIT,91*UNIT,'Edisto Marina',113],
  [...landmarks[4].slice(0,2),'B&B Seafood',112],
  [271*UNIT,381*UNIT,'Bay Point',93]
].map(([x,z,label,radius])=>({x,z,label,radius}));

// A chart jump is immediate. Otherwise ignore drift and short seams.
// A regional crossing can happen within one stretch of open water.
function settledLabel(){
  let candidate,since,fromX,fromZ;
  return (current,next,x,z,time,jump)=>{
    if(candidate!==next){
      candidate=next;since=time;fromX=x;fromZ=z;
    }
    if(current===next||jump||time-since>(next?.54:1.15)||Math.hypot(x-fromX,z-fromZ)>(next?20:45))return next;
    return current;
  };
}

export function makeLocality(aids=[]){
  let lastX,lastZ,near;
  const water=settledLabel(),region=settledLabel();
  const here={name:'',region:'',detail:'',color:'',entered:false};
  const points=stops.concat(sights,aids.map(p=>({...p,radius:p.game?94:147,
    label:(p.buoy?'Buoy ':'Marker ')+p.label})));
  function update(x,z,time){
    const name=placeName(x,z);
    const first=lastX===undefined,jump=first||Math.hypot(x-lastX,z-lastZ)>65;
    lastX=x;lastZ=z;
    const next=water(here.name,name,x,z,time,jump);
    here.entered=!first&&!!next&&next!==here.name;
    here.name=next;
    here.region=region(here.region,regionAt(name,x,z),x,z,time,jump);
    let closest,best=Infinity;
    for(const point of points){
      const radius=point.radius+(point===near&&!jump?15:0);
      const dx=point.x-x,dz=point.z-z;
      if(Math.abs(dx)>radius||Math.abs(dz)>radius)continue;
      const d=Math.hypot(dx,dz);
      const score=d-(point===near&&!jump?12:0);
      if(d<=radius&&score<best){best=score;closest=point}
    }
    near=closest;
    here.detail=near?.label||'';
    here.color=near?.red===undefined?'':near.red?'red':'green';
    return here;
  }
  return {here,update};
}
