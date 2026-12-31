import {crewChoice} from './skipper.js';

// The first world frame uses these sheets in the shadow and color
// passes. Decode at full size alongside the module graph. The same
// sheet must stay usable after a graphics context is replaced.
const sheets=new Map();
export function crewSheet(path){return sheets.get(path)}

// In a fleet the visitors still need the original artwork. In solo
// either original seat needs both sheets, including on a failed fit.
export function deferCrewArt(query,standalone=false){
  if(!standalone&&!query.has('solo'))return false;
  if(query.has('benchmark'))return query.get('benchmark')==='crew'&&query.get('stock')!=='1'&&
    ['webgpu','webgl2'].includes(query.get('renderer'));
  return !!(crewChoice(query,'skipper')&&crewChoice(query,'angler'));
}
// A fully fitted boat can still meet people on the ramp or a patrol.
// Their shirts are plain. Share a single face request across all of them.
let decide,faceNeeded;
export function crewFacesDeferred(){return !!faceNeeded}
export function requestCrewFaces(){
  if(!faceNeeded)return;
  faceNeeded();
  faceNeeded=undefined;
}
export function resolveCrewArt(fitted){
  if(!fitted)requestCrewFaces();
  decide?.(fitted);
  decide=undefined;
}

async function prepare(url){
  try{
    const response=await fetch(url);
    if(!response.ok)return null;
    const source=await response.blob();
    if(typeof createImageBitmap==='function'){
      try{
        // WebGL ignores pixel-store flipping for ImageBitmap. Bake the
        // flip once and disable the texture flip on both backends.
        // The page lets the picture go once it is uploaded, so keep the file.
        const decode=()=>createImageBitmap(source,{imageOrientation:'flipY',premultiplyAlpha:'none',colorSpaceConversion:'none'});
        return {image:await decode(),flipY:false,decode};
      }catch{/* Try the normal image decoder with the same bytes. */}
    }
    const src=URL.createObjectURL(source);
    try{
      const image=new Image();
      image.src=src;
      await image.decode();
      return {image,flipY:true};
    }finally{URL.revokeObjectURL(src)}
  }catch{return null}
}

// The game starts this module early. Studies that import the shared
// geometry helpers alone should not download either sheet. A separate
// preload link for the same fetch can download each image twice in WebKit.
const entry=typeof document!=='undefined'&&document.querySelector('script[data-crew]');
if(entry){
  // Standalone games can open at / without a solo query parameter.
  const pending=deferCrewArt(new URLSearchParams(location.search),entry.hasAttribute('data-solo'))?
    new Promise(resolve=>{decide=resolve}):null;
  for(const path of entry.dataset.crew.split(' ')){
    if(pending&&path==='crew/crew-faces.webp'){
      const visible=new Promise(resolve=>{faceNeeded=resolve});
      sheets.set(path,visible.then(()=>prepare(path)));
    }else sheets.set(path,pending?pending.then(fitted=>fitted?undefined:prepare(path)):prepare(path));
  }
}
