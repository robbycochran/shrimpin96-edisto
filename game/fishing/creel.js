import {clamp} from '../math.js';

// Play lengths in inches. Each species of rod fish has its own range and
// fighting style. Net finds have their own slots, separate from the ice.
export const species={
  whiting:{name:'Whiting',min:8,max:18,pull:.25},
  flounder:{name:'Southern flounder',min:12,max:25,pull:.4},
  trout:{name:'Spotted seatrout',min:13,max:26,pull:.46},
  red:{name:'Red drum',min:16,max:37,pull:.66},
  king:{name:'King mackerel',min:28,max:56,pull:.81},
  mahi:{name:'Mahi-mahi',min:25,max:58,pull:.96},
  drum:{name:'Black drum',min:17,max:52,pull:.92},
  tarpon:{name:'Atlantic tarpon',min:42,max:86,pull:1.18},
  cobia:{name:'Cobia',min:26,max:64,pull:1.05},
  spot:{name:'Spot',min:3,max:8},
  mullet:{name:'Striped mullet',min:7,max:15},
  pin:{name:'Pinfish',min:2,max:6},
  crab:{name:'Blue crab',min:2,max:6},
  whelk:{name:'Knobbed whelk',min:3,max:8},
  conch:{name:'Conch shell',min:3,max:7},
  coin:{name:'Gold doubloon',min:0,max:0}
};
export const schools={flat:['whiting','flounder','drum'],marsh:['trout','red','tarpon'],deep:['king','mahi','cobia']};
export function measured(kind,roll){
  const {min,max}=species[kind];
  return Math.round(min+(max-min)*clamp(roll)**1.53);
}
export function netFind(quality,depth,roll){
  // Even a lean net can pull a surprise. A fully opened net that settles
  // on the bottom is better at collecting shells and old treasure.
  if(!(quality>.065)||roll()>.23+.42*quality)return null;
  const n=roll(),bottom=clamp(depth/4);
  const kind=n<.041?'coin':n<.115?'conch':n<.224?'whelk':
    n<.47-.084*bottom?'crab':n<.73?'pin':n<.85?'mullet':'spot';
  return {kind,size:measured(kind,roll())};
}
export function describe(item){
  if(!item)return '';
  return species[item.kind].name+(item.size?' · '+item.size+' in':'');
}

// The chest displays one specimen at a time. Its landing surface depends
// on the rest of the creel, including fish brought aboard in the cast net.
const netFish=['spot','mullet','pin'];
export function fishImpact(creel,kind){
  if(!species[kind]?.pull&&!netFish.includes(kind))return;
  let count=creel.rodCount;
  for(const id of netFish)count+=creel.items.get(id)?.count??0;
  return count>1?'fishOnFish':'fishOnIce';
}

export class Creel{
  supper=null;
  rodCount=0;
  shrimp=0;
  missionShrimp=0;
  spare=0;
  finds=0;
  items=new Map();
  lastNet=null;
  lastRod=null;
  keep(item){
    const record=this.items.get(item.kind)??{count:0,best:0};
    record.count++;
    record.best=Math.max(record.best,item.size);
    this.items.set(item.kind,record);
  }
  land(item){
    this.keep(item);this.rodCount++;this.lastRod=item;
  }
  load(haul,quality,depth,roll,contest=false){
    this.shrimp+=haul.caught;this.spare+=haul.caught-haul.stored;
    // These two schools count toward the catch log and the sale, but the
    // giant school cannot by itself put the ordinary outing over its limit.
    if(contest){this.missionShrimp+=haul.caught;return}
    this.lastNet=netFind(quality,depth,roll);
    if(this.lastNet){this.keep(this.lastNet);this.finds++}
  }
  sell(){
    this.spare=0;
  }
}
export const aboard=t=>t.total+(t.creel?.spare||0);
