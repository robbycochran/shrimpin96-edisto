// Compose a finished local transform once. Leave the world matrix under
// Three's control so parts still follow the boat, the tide or a new parent.
export function fixedPlacement(object){
  object.updateMatrix();
  object.matrixAutoUpdate=false;
  return object;
}

// Direct mesh children of a completed batch are rigid in its coordinates.
// Subgroups can still pivot independently (wheel, needles, flags).
export function fixedParts(group){
  for(const part of group.children)if(part.isMesh)fixedPlacement(part);
  return group;
}

// Water height is the only local movement of these shore groups. A change
// invalidates the whole subtree on the next normal world update.
export function setElevation(object,y){
  if(object.position.y===y)return;
  object.position.y=y;
  object.updateMatrix();
}

// For poses that replace the entire moving region on each update.
// A hidden pose can still have a pending update. Supersede it, then
// let the cameras share one upload. Arguments count vertices or instances.
export function uploadRange(attribute,count,first=0){
  if(!count)return;
  attribute.clearUpdateRanges();
  const size=attribute.itemSize??attribute.stride;
  attribute.addUpdateRange(first*size,count*size);
  attribute.needsUpdate=true;
}

// Three keeps a record of every mesh it has drawn, with its arrays and
// uniforms, until the mesh reports that it is gone. Removing a streamed tile
// or disposing its geometry isn't enough. Report each batch when the next one
// leaves, so the new tiles have already taken over the shared shaders.
export function farewell(){
  let last=[];
  return meshes=>{
    for(const mesh of meshes)mesh.geometry.dispose();
    for(const mesh of last)mesh.dispatchEvent({type:'dispose'});
    last=meshes;
  };
}

// The film plants a new shore at every cut. Fresh buffers would be about
// 270 MB a minute, and a small phone closes the page before it cleans up.
// Hand a buffer back once its mesh has left, and the next one is cut from it.
// What it held before is still there, so write every number.
// Shores differ, so once the shelves are full the oldest buffer makes room.
const spare=new Map(),spareLimit=24e6;
let kept=0,turn=0;
export function buffer(Kind,length){
  const shelf=spare.get(Kind)??[];
  let best=-1;
  for(let i=0;i<shelf.length;i++){
    const n=shelf[i].whole.length;
    if(n>=length&&n<=length*1.5+64&&(best<0||n<shelf[best].whole.length))best=i;
  }
  if(best<0)return new Kind(length);
  const [{whole}]=shelf.splice(best,1);
  kept-=whole.byteLength;
  return whole.length===length?whole:whole.subarray(0,length);
}
export function handBack(array){
  const Kind=array.constructor,whole=new Kind(array.buffer);
  if(whole.byteLength>spareLimit)return;
  while(kept+whole.byteLength>spareLimit){
    let oldest;
    for(const shelf of spare.values())if(shelf.length&&(!oldest||shelf[0].turn<oldest[0].turn))oldest=shelf;
    kept-=oldest.shift().whole.byteLength;
  }
  if(!spare.has(Kind))spare.set(Kind,[]);
  spare.get(Kind).push({whole,turn:turn++});
  kept+=whole.byteLength;
}
// Only for a geometry that shares its buffers with nothing that stays.
export function handBackAll(geometry){
  for(const {array} of Object.values(geometry.attributes))handBack(array);
  if(geometry.index)handBack(geometry.index.array);
}

// Safari lets its memory about double before it cleans up properly, and an
// iPhone can close the page first, in the film or on a drive. An empty
// WebAssembly memory counts in full as soon as it's made, but takes none of the
// phone's own until something writes to it. So making one now and then and
// letting it go brings the next cleanup forward for nothing. A plain buffer of
// that size did take real memory for a moment. The count is for the phone's log.
// Other browsers clean up in their own way, so leave them alone.
// Answers with the seconds between two of them, or 0 for none.
export function tidies({location,navigator}=globalThis){
  const asked=new globalThis.URLSearchParams(location?.search).get('tidy');
  // ?tidy=8 compares another gap.
  if(/^\d{1,2}$/.test(asked))return Number(asked);
  return asked==='on'||asked!=='off'&&(/iPhone|iPad|iPod/.test(navigator?.userAgent)||
    navigator?.platform==='MacIntel'&&navigator.maxTouchPoints>1)?4:0;
}
const pages=1024;
let due=0,times=0;
export function nudgeCleanup(gap=4,now=performance.now(),make=size=>new globalThis.WebAssembly.Memory({initial:size,maximum:size})){
  if(now<due)return false;
  due=now+1000*gap;
  // Lockdown Mode has no WebAssembly.
  try{make(pages)}catch{return false}
  times++;
  if(globalThis.document)globalThis.document.documentElement.dataset.tidy=String(times);
  return true;
}
