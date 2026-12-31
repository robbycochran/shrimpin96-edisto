import * as T from 'three';
import {artSampler,describe,traitsOf} from './finishes.js';
import {colors,shirts,decalImage,decalId} from './crew/skipper.js';
import {hazed,isHazed} from './air.js';
import {windCloth,windOverDeck} from './fabric.js';
import {cotton} from './crew/workwear.js';
import {boats,hullOf} from './boats.js';

// The fleet shares at most five mipmapped vinyl prints. Each gelcoat has
// its own uniform references so a clone can be repainted independently.
const prints=new Map(),hulls=new WeakMap();
function ink(material){
  if(!hulls.has(material))hulls.set(material,{vinyl:{value:null},printScale:{value:0}});
  return hulls.get(material);
}
export function dressHull(material,{hull,decal}){
  material.color.set(colors.hull[hull]);
  const uniform=ink(material),id=decalId(decal);
  if((uniform.vinyl.value?.name??'none')===id)return;
  if(id!=='none'&&!prints.has(id)){
    const image=decalImage(id),sheet=document.createElement('canvas');
    const texture=new T.Texture(sheet);
    texture.name=id;
    Object.assign(texture,artSampler);
    // Some browsers give WebGL the SVG's CSS thumbnail size. Rasterize
    // once at the artwork's aspect ratio, independent of the menu layout.
    function upload(){
      sheet.height=180;
      sheet.width=Math.round(image.naturalWidth*sheet.height/image.naturalHeight);
      sheet.getContext('2d').drawImage(image,0,0,sheet.width,sheet.height);
      texture.needsUpdate=true;
    }
    if(image.naturalWidth)upload();
    else image.addEventListener('load',upload,{once:true});
    prints.set(id,texture);
  }
  uniform.vinyl.value=prints.get(id)??null;
  uniform.printScale.value=id==='none'?0:1/(id==='club'?1.78:3.02);
}

// How far each hull's shading moves from the 190's, ready for a uniform.
const shades=new Map(Object.entries(boats).map(([id,{shade,sink,hull}])=>[id,Object.assign(new T.Vector4(...shade),{sink,id:hull})]));
export const hullShade=boat=>shades.get(hullOf(boat));

// Local distance fields soften the contact shadows beneath furniture, inside
// the coaming and under the rub rail, including when the deck is in shade.
export function cockpitFinish(source,finishType,covered){
  // The shared finish reads boat coordinates from this descriptor,
  // including on visiting decks.
  const mat=source.clone(),isHull=finishType==='gelcoat';
  describe(mat,{finish:finishType,covered,ink:isHull?ink(mat):null});
  if(isHull)mat.name='Hull gelcoat';
  if(['liner','enamel','vinyl','teak'].includes(finishType))mat.userData.deck=true;
  return mat;
}

export function dressBoat(shirt,paint,badge){
  shirt.setPrint(shirts.indexOf(badge.shirt));
  shirt.color.set(colors.cotton[badge.cotton]);
  dressHull(paint,badge);
}

// One set per berth, reused as players come and go. Cloning a Three
// material shares its maps but drops its descriptor. Restore it for
// cockpit finishes. Wind-driven fabric needs its own airflow instead.
export function visitingFinishes(covered){
  const air={value:new T.Vector3()},copies=new Map();
  const shirt=cotton(false,air);
  let paint;
  function forPart(source){
    if(source.name==='Skipper shirt')return shirt;
    if(copies.has(source))return copies.get(source);
    let mat;
    if(source.name==='Angler shirt')mat=cotton(true,air);
    else if(source.userData.cloth){
      // A clone loses the air mark. Restore the same atmosphere before
      // adding the visitor’s wind, just as on the player's head.
      const cloth=source.clone();
      mat=windCloth(isHazed(source)?hazed(cloth):cloth,source.userData.cloth,air);
    }else if(source.userData.deck||source.name==='Hull gelcoat'){
      mat=source.clone();
      describe(mat,{...traitsOf(source),covered,ink:source.userData.deck?null:ink(mat)});
      if(!source.userData.deck)paint=mat;
    }else return source;
    copies.set(source,mat);
    return mat;
  }
  function update(t,target){
    windOverDeck(t,target,air);
    dressBoat(shirt,paint,target.badge);
  }
  return {forPart,update};
}
