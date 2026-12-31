// A slow connection can take longer than the original generator. Scale
// the transfer budget with source chart decode time. Allow half a second
// on a fast desktop. On slower devices the browser can queue worker
// fetches behind painting, while generating the grid takes over 15 s.
// A phone decodes the chart quickly but can take over a minute to generate
// the grid while it builds the scene. Give its transfers longer, within the
// page's 20 second watchdog.
export function coastBudget(chartMs=0,touch=false){
  return touch?15000:Math.min(5500,Math.max(550,chartMs*300));
}

// Measure the transfer separately from native decompression. Subresource
// integrity ties each half to the same chart even across a rolling update.
async function download(part,signal){
  const {file,integrity,bytes}=part;
  const response=await fetch(new URL(file,import.meta.url),{integrity,signal});
  if(!response.ok)throw Error('Missing coast asset');
  const blob=await response.blob();
  if(blob.size!==bytes)throw Error('Incomplete coast asset');
  return blob;
}
async function inflate(blob,length,take){
  const reader=blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  let offset=0;
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      if(offset+value.length>length)throw Error('Oversized coast grid');
      take(value,offset);
      offset+=value.length;
    }
    if(offset!==length)throw Error('Incomplete coast grid');
  }finally{reader.releaseLock()}
}
async function unpack(blob,target){
  await inflate(blob,target.length,(value,offset)=>target.set(value,offset));
  return target;
}

// The file holds the first byte of every sample, then every second byte, each
// as its difference from the row above. Pair them up as they arrive, so the
// grid never needs a second copy. Then add the rows, four bytes at a time.
export async function unpackBed(blob,count){
  const bytes=new Uint8Array(count*2),words=new Uint32Array(bytes.buffer);
  const stride=Math.sqrt(count)/2;
  if(!Number.isInteger(stride))throw Error('Invalid seabed dimensions');
  await inflate(blob,bytes.length,(value,offset)=>{
    let i=0;
    if(offset<count){
      const n=Math.min(value.length,count-offset);
      for(let at=2*offset;i<n;i++,at+=2)bytes[at]=value[i];
    }
    for(let at=2*(offset+i-count)+1;i<value.length;i++,at+=2)bytes[at]=value[i];
  });
  // Add alternate bytes apart, so none of them carries into its neighbor.
  const even=0x00ff00ff,odd=0xff00ff00;
  for(let i=stride;i<words.length;i++){
    const a=words[i],b=words[i-stride];
    words[i]=(a&even)+(b&even)&even|(a&odd)+(b&odd)&odd;
  }
  return bytes;
}

// The seabed is useful on its own. If either contour strip is slow or
// damaged, keep the bed and rebuild both strips from untouched inputs.
export async function loadCoast(files,count,budget,progress){
  if(!files||typeof DecompressionStream==='undefined'||new Uint8Array(new Uint16Array([1]).buffer)[0]!==1)return null;
  const controller=new AbortController();
  const get=part=>download(part,controller.signal);
  let timer,bed;
  function limit(ms){
    clearTimeout(timer);
    timer=setTimeout(()=>controller.abort(),ms);
  }
  try{
    const start=performance.now();
    // Give the small probe up to a fifth of the budget. A stalled
    // transfer still has to fit inside the shared deadline.
    limit(budget*.2);
    const bands=await get(files.depth);
    const began=performance.now();
    limit(budget*.3);
    const packed=await get(files.bed);
    clearTimeout(timer);
    const elapsed=performance.now()-began;
    const estimate=elapsed*(files.north.bytes+files.south.bytes)/files.bed.bytes;
    bed=await unpackBed(packed,count);
    const remaining=budget-(performance.now()-start);
    if(estimate>remaining)return {bed};
    progress('coast');
    limit(remaining);
    // Dynamic imports ignore fetch cancellation. Stop waiting for the
    // codec at the same deadline even if both strips arrived in time.
    const aborted=new Promise((_,reject)=>{
      controller.signal.addEventListener('abort',()=>reject(controller.signal.reason),{once:true});
    });
    // Finish the transfers and the import, then inflate one grid at a time.
    // An iPhone 13 mini often stopped responding while they overlapped.
    async function strips(){
      const [north,south,{restoreCoast}]=await Promise.all([
        get(files.north),get(files.south),import('./coast-codec.js')
      ]);
      // Everything is here. Unpacking it is far quicker than starting over.
      controller.signal.throwIfAborted();
      clearTimeout(timer);
      const grids=[];
      for(const [blob,size] of [[bands,count],[north,files.north.raw],[south,files.south.raw]]){
        grids.push(await unpack(blob,new Uint8Array(size)));
      }
      return [...grids,restoreCoast];
    }
    const [depth,north,south,restoreCoast]=await Promise.race([strips(),aborted]);
    clearTimeout(timer);
    progress('detail');
    const field=restoreCoast(north,south,files.seed);
    return {field,depth,bed,seed:files.seed};
  }catch{return bed?{bed}:null}
  finally{clearTimeout(timer);controller.abort()}
}
