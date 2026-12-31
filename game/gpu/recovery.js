// A lost device invalidates every GPU resource, even when its DOM canvas
// can be reused. The owner holds the CPU state and binds input only once.
// A WebGL 2 connection that lasted this long earns another restart. A phone
// has no other backend, and can lose one each time it leaves the game.
const steady=60000;
export function supervise({requested,open,mount,stop,notice,fail,onFault,automatic=false,timeout=22000,now=()=>performance.now()}){
  let generation=0,active=null,timer,finished=false;
  const recovered=new Set(),attempted=new Set();
  function dispose(){
    ++generation;clearTimeout(timer);
    const prior=active;
    active=null;
    const compiling=stop();
    // Three r187 polls KHR_parallel_shader_compile on the next frame.
    // Keep that program's table alive until the last poll finishes.
    // Only defer teardown of this old GL renderer. The replacement can
    // start immediately, even with browser callbacks suspended.
    if(prior?.actual==='f'&&typeof compiling?.then==='function'){
      const release=()=>prior.dispose();
      compiling.then(release,release);
    }else prior?.dispose();
  }
  // A completed test intentionally retires this device. It must not
  // trigger a second renderer or be reported as a graphics failure.
  function close(){
    if(finished)return;
    finished=true;dispose();
  }
  function finish(error){
    if(finished)return;
    close();fail(error);
  }
  async function boot(api,why=''){
    if(finished)return;
    dispose();
    // stop() can synchronously end a benchmark on device loss.
    if(finished)return;
    attempted.add(api);
    const ticket=generation;
    const valid=()=>!finished&&generation===ticket;
    let mounted=false,since=0;
    function reject(error){
      if(!valid())return;
      // The benchmark needs the original failure before stop() reports
      // a generic loss or a successful fallback replaces the device.
      onFault?.(error);
      const invalid=api==='g'&&error.name==='GPUValidationError';
      if(mounted&&api==='f'&&now()-since>=steady)recovered.delete(api);
      if(mounted&&!invalid&&!recovered.has(api)){
        recovered.add(api);
        const original=api===requested?'':why+' ';
        return boot(api,original+'Graphics connection interrupted. Restored this view.');
      }
      // On a desktop Auto can start on a remembered GL win. If it no longer works,
      // give the other backend one chance without cycling between them.
      if(api==='g'&&!attempted.has('f'))return boot('f',error.message||'WebGPU could not start.');
      if(automatic&&api==='f'&&!attempted.has('g'))return boot('g',error.message||'WebGL 2 could not start.');
      finish(error);
    }
    notice(api,why);
    timer=setTimeout(()=>reject(new Error('The graphics device timed out.')),timeout);
    try{
      const opened=await open(api,reject,valid);
      if(!valid()){opened?.dispose();return}
      active=opened;
      await mount(opened,why,reject);
      if(valid()){
        clearTimeout(timer);
        mounted=true;since=now();
      }
    }catch(error){return reject(error)}
  }
  return {start:()=>boot(requested),finish,close};
}
