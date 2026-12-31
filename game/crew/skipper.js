import {recall,remember} from '../platform.js';
// The local skipper belongs to this browser. Trips and gear reset independently.
export const shirts=['Wake Maker','Net Flixx','Plain','B&B Seafood','Flowers Seafood','Food Lion','Pressley’s','Whaley’s'];
export const flagNames=['USA','Clemson','USC'];
// Detailed outfits stay in the link. They never overwrite a saved
// callsign, shirt, or the profile a skiff sends to nearby players.
export const crewNames=['biscuit','slick','earl'];
export function crewChoice(params,seat){
  // A link that names just one seat has always left the other original.
  // Benchmarks choose their own pair, independently of the play defaults.
  if(!params.has('skipper')&&!params.has('angler')&&!params.has('benchmark')){
    return seat==='skipper'?'earl':seat==='angler'?'slick':'';
  }
  const name=params.get(seat);
  return crewNames.includes(name)?name:'';
}
// Keep old skipper colours on existing outfits. New prints come on a matched tee.
const fabrics=['Moss','Rust','Khaki','Harbor','Khaki','Denim','Rust','Moss'];
// Stable ids are used for saves and for the optional fourth field of a
// multiplayer rig. Only artwork from this catalogue can go on a hull.
export const decals={
  none:{name:'None'},
  club:{name:'Shrimpin’ ’96',src:'decals/first-light-hull.webp'},
  balls:{name:'Big Bait Balls',src:'decals/big-bait-balls.svg'},
  tail:{name:'Haulin’ Tail',src:'decals/haulin-tail.svg'},
  pole:{name:'Pole Position',src:'decals/pole-position.svg'},
  sunset:{name:'Edisto Sunset',src:'decals/edisto.svg'}
};
export const decalId=id=>typeof id==='string'&&Object.hasOwn(decals,id)?id:'none';
// Every boat with the same print shares one image.
const artwork=new Map();
export function decalImage(id){
  const {src}=decals[decalId(id)];
  if(!src)return;
  if(!artwork.has(id)){
    const art=new Image();
    art.alt='';art.src=src;
    artwork.set(id,art);
  }
  return artwork.get(id);
}
export const colors={
  cotton:{Moss:'#727263',Khaki:'#b39e79',Rust:'#a35238',Harbor:'#467479',Denim:'#526186'},
  hull:{White:'#f4f3ec',Ice:'#d2e4ef',Ivory:'#ede1c4',Seafoam:'#80b5a3',Red:'#983e36',Navy:'#254469'}
};
const key='shrimpin96.skipper.v1';
export function profile(value){
  const name=typeof value?.name==='string'?value.name.replace(/[\p{C}]/gu,'').trim().replace(/\s+/g,' '):'';
  const valid=(kind,fallback)=>typeof value?.[kind]==='string'&&Object.hasOwn(colors[kind],value[kind])?value[kind]:fallback;
  return {name:Array.from(name).slice(0,16).join('')||'Cap’n Earl',
    shirt:shirts.includes(value?.shirt)?value.shirt:shirts[0],
    cotton:valid('cotton','Moss'),hull:valid('hull','Ice'),decal:decalId(value?.decal)};
}
export function saveSkipper(next){
  remember(key,JSON.stringify(next));
}
export function loadSkipper(){
  try{return profile(JSON.parse(recall(key)))}catch{return profile()}
}
export function skipperForm(form,trip){
  const fields=form.elements;
  for(const shirt of shirts)fields.shirt.add(new Option(shirt,shirt));
  for(const [id,{name}] of Object.entries(decals))fields.decal.add(new Option(name,id));
  for(const paint of Object.keys(colors.hull))fields.hull.add(new Option(paint,paint));
  const read=()=>profile({name:fields.callsign.value,shirt:fields.shirt.value,
    cotton:fields.shirt.value===trip.skipper.shirt?trip.skipper.cotton:fabrics[fields.shirt.selectedIndex],hull:fields.hull.value,decal:fields.decal.value});
  return {
    read,
    open(){
      fields.callsign.value=trip.skipper.name;
      for(const kind of ['shirt','hull','decal'])fields[kind].value=trip.skipper[kind];
    },
    save(){
      const next=read();
      if(Object.keys(next).every(k=>next[k]===trip.skipper[k]))return;
      trip.skipper=next;
      saveSkipper(next);
    }
  };
}
