// Keep recovery available even if the renderer bundle cannot load.
const find=id=>document.getElementById(id);
let stopped=false;
find('retry').href=location.href;
find('help').hidden=true;
function fail(error){
  if(stopped)return;
  stopped=true;
  document.body.dataset.result='error';
  clearTimeout(slow);find('time').disabled=true;
  find('status').textContent='Test stopped';
  find('message').textContent=error?.message||'Could not start the graphics test in this browser.';
  find('warn').hidden=false;
}
window.addEventListener('unhandledrejection',event=>fail(event.reason));
window.addEventListener('error',event=>fail(event.error||new Error(event.message)));
const slow=setTimeout(()=>{
  if(!stopped){
    find('status').textContent='Still loading…';
    find('help').classList.add('prompt');find('help').hidden=false;
  }
},12000);
import('./lab.js').then(({start})=>!stopped&&start(fail)).catch(fail).finally(()=>clearTimeout(slow));
