// GLTFLoader requests one buffer view at a time. Share a single worker
// across both seats and release it as soon as the wardrobe is ready.
export function crewDecoder(signal){
  signal.throwIfAborted();
  const worker=new Worker(new URL('./crew-worker.js',import.meta.url),{type:'module'});
  const jobs=new Map();
  let next=0,failure,started,unavailable;
  const ready=new Promise((resolve,reject)=>{started=resolve;unavailable=reject});
  function stop(reason){
    if(failure)return;
    failure=reason;
    worker.terminate();
    unavailable(reason);
    signal.removeEventListener('abort',abort);
    for(const job of jobs.values())job.reject(reason);
    jobs.clear();
  }
  const abort=()=>stop(signal.reason);
  const fail=()=>stop(Error('Could not decode a crew model'));
  signal.addEventListener('abort',abort,{once:true});
  worker.onerror=event=>{event.preventDefault();fail()};
  worker.onmessageerror=fail;
  worker.onmessage=({data})=>{
    if(data.ready)return started();
    const {id,result,error}=data;
    const job=jobs.get(id);
    if(error||!job||result?.byteLength!==job.size)return fail();
    jobs.delete(id);
    job.resolve(result);
  };
  return {
    supported:true,ready,
    decodeGltfBufferAsync(count,stride,source,mode,filter){
      if(failure)return Promise.reject(failure);
      return new Promise((resolve,reject)=>{
        // The other views still need the GLB backing this subarray.
        const id=next++,bytes=source.slice();
        jobs.set(id,{size:count*stride,resolve,reject});
        worker.postMessage({id,count,stride,source:bytes,mode,filter},[bytes.buffer]);
      });
    },
    dispose(){stop(Error('Crew decoder closed'))}
  };
}
