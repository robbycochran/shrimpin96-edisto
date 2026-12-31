import {el} from '../hud.js';
import {feedback} from '../feedback.js';

// Identify the actual browser files, including local art, without exposing
// repository metadata. A new release never interrupts a trip in progress.
export function releases(describe,quiet,tripKept){
  const build=document.querySelector('meta[name=build]')?.content;
  const update=el('updateGame');
  const report=feedback(build,describe,quiet);
  if(!build)return report;
  el('buildTag').textContent='Build '+build;
  watchRelease(build,update,()=>{
    // Reload the cover and water together. Enter from the stable root
    // even if the new version rolls back to a release without /v2/play/.
    if(window.frameElement?.hasAttribute('data-fleet')){
      const entry=new URL(window.parent.location.href);
      entry.pathname='/';
      window.parent.location.replace(entry.href);
    }else if(window.frameElement&&location.pathname.startsWith('/v2/water/')){
      window.parent.location.reload();
    }else location.reload();
  },tripKept);
  return report;
}

// A visible offer can go stale when a bad release is rolled back. Check
// again after confirmation before discarding an in-progress catch.
export function watchRelease(build,update,restart,tripKept){
  const label=update.textContent;
  let pending;
  async function check(confirmed=false){
    if(document.hidden||(pending&&!confirmed))return;
    pending?.abort();
    const request=new AbortController();
    pending=request;
    const timeout=setTimeout(()=>request.abort(),5000);
    try{
      const res=await fetch('release.json',{cache:'no-store',signal:request.signal});
      const next=res.ok&&(await res.json()).build;
      if(request.signal.aborted||typeof next!=='string'||!/^[a-f0-9]{8}$/.test(next))return;
      update.hidden=next===build;
      update.textContent=label;
      return !update.hidden;
    }catch{/* Keep playing while offline. */}
    finally{
      clearTimeout(timeout);
      if(pending===request)pending=undefined;
    }
  }
  update.onclick=async()=>{
    if(document.hidden||update.hidden||update.disabled||
      !confirm('Restart with the new build? '+(tripKept?.()?'You can resume this trip afterwards.':'This ends your trip and clears the cooler.')))return;
    update.disabled=true;
    // A new tap or key can leave Settings and return before the reply.
    const cancel=()=>pending?.abort();
    document.addEventListener('pointerdown',cancel,true);
    document.addEventListener('keydown',cancel,true);
    try{
      const ready=await check(true);
      // A crew page or native dialog can cover the button without
      // removing its layout box.
      if(ready&&!document.hidden&&!update.closest('[inert],[hidden]')&&
        !document.querySelector('dialog[open]')&&update.getClientRects().length)restart();
      else if(!update.hidden)update.textContent='Retry update';
    }finally{
      document.removeEventListener('pointerdown',cancel,true);
      document.removeEventListener('keydown',cancel,true);
      update.disabled=false;
    }
  };
  setInterval(()=>check(),60000);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      pending?.abort();
      pending=undefined;
    }else check();
  });
}
