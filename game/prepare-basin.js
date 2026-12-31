// One replaceable coast entry. No rig, trip or player data.
// IndexedDB is optional, including in private browsing and low storage.
function openCache(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('shrimpin96.coast',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('maps');
    request.onsuccess=()=>resolve(request.result);
    request.onblocked=request.onerror=reject;
  });
}
function read(db,key){
  return new Promise((resolve,reject)=>{
    // A miss must not deserialize the previous 40 MiB of arrays.
    const req=db.transaction('maps').objectStore('maps').get(key);
    req.onsuccess=()=>resolve(req.result);
    req.onerror=reject;
  });
}
function write(db,map){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('maps','readwrite');
    tx.oncomplete=resolve;
    tx.onabort=reject;
    // This dedicated store holds one map, including across rollbacks.
    const store=tx.objectStore('maps');
    store.clear();
    try{store.put(map,map.coastKey)}
    catch(error){tx.abort();throw error}
  });
}
// Storage is an optimization. An unresponsive browser database should
// neither hold up construction nor keep a finished coast off screen.
async function optional(task){
  let timeout;
  try{
    return await Promise.race([task,new Promise(resolve=>{timeout=setTimeout(resolve,600)})]);
  }catch{return undefined}
  finally{clearTimeout(timeout)}
}
function valid(map,coast,count){
  return map?.coastKey===coast.key&&map.seed===coast.seed&&
    map.field instanceof Int16Array&&map.field.length===count&&
    map.depth instanceof Uint8Array&&map.depth.length===count&&
    map.bed instanceof Uint8Array&&map.bed.length===count*2;
}

async function build(version,progress,chartDepth,soundings){
  let worker,timer;
  try{
    const start=performance.now();
    const depth=chartDepth(),chartMs=performance.now()-start;
    worker=new Worker(new URL('./shore-worker.js',import.meta.url),{type:'module'});
    return await new Promise(resolve=>{
      function watchdog(){
        clearTimeout(timer);
        timer=setTimeout(()=>resolve(null),20000);
      }
      watchdog();
      worker.onerror=event=>{event.preventDefault();resolve(null)};
      worker.onmessageerror=()=>resolve(null);
      worker.onmessage=({data})=>{
        if(data.phase){watchdog();progress(data.phase)}
        else resolve(data.map);
      };
      // The small relief grid stays available to the live sounder. Transfer
      // the depth bands outright, without a second download in the worker.
      worker.postMessage({version,depth,soundings,chartMs,touch:navigator.maxTouchPoints>0},[depth.buffer]);
    });
  }catch{return null}
  finally{clearTimeout(timer);worker?.terminate()}
}

// Start the lookup alongside the game's imports. On Safari, waiting to
// open IndexedDB from the worker can put it behind several seconds of
// tree painting. A hit needs neither a worker nor another chart decode.
export async function prepareBasin(version,progress,coast){
  let db;
  try{
    // An old page or a source preview has no independent coast identity.
    const keyed=version&&/^coast-[a-f0-9]{64}$/.test(coast?.key)&&Number.isInteger(coast.seed);
    if(keyed)db=await optional(openCache());
    const [{chartDepth,RES},{soundings},saved]=await Promise.all([
      import('./basin.js'),import('./tide.js'),db&&optional(read(db,coast.key))
    ]);
    if(keyed&&valid(saved,coast,RES*RES))return {...saved,version,source:'cached'};
    const map=await build(version,progress,chartDepth,soundings);
    // A newer page can briefly meet a stale worker or manifest. Let the
    // main thread regenerate the chart instead of caching that response.
    if(keyed&&!valid(map,coast,RES*RES))return null;
    if(db&&map)await optional(write(db,map));
    return map;
  }catch{return null}
  finally{db?.close()}
}
