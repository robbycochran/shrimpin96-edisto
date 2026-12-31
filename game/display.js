// A Home Screen launch has no fullscreenElement to exit. The same icon
// controls instrument visibility there, without requesting fullscreen again.
const current=doc=>doc.fullscreenElement||doc.webkitFullscreenElement;
export function homeScreen(win=window){
  return !!win.navigator.standalone||win.matchMedia('(display-mode: standalone)').matches||
    (!current(win.document)&&win.matchMedia('(any-pointer: coarse)').matches&&win.matchMedia('(display-mode: fullscreen)').matches);
}

export function screenControls({game,buttons,help,resize,toast,win=window}){
  const doc=win.document;
  const touch=win.matchMedia('(any-pointer: coarse), (max-width: 600px)');
  const native=doc.fullscreenEnabled!==false&&game.requestFullscreen&&doc.exitFullscreen;
  const prefixed=doc.webkitFullscreenEnabled!==false&&game.webkitRequestFullscreen&&doc.webkitExitFullscreen;
  const apple=/iPhone|iPad|iPod/.test(win.navigator.userAgent)||
    (win.navigator.platform==='MacIntel'&&win.navigator.maxTouchPoints>1);
  const installed=homeScreen(win);
  const canExpand=!!(native||prefixed)&&!installed&&!win.matchMedia('(display-mode: fullscreen)').matches;
  let quiet=false,pending=false,deadline;
  function sync(){
    const full=!!current(doc),on=full||quiet;
    game.classList.toggle('immersive',on&&touch.matches);
    game.classList.toggle('gaugesOff',quiet&&!full);
    const label=full?'Exit full screen':quiet?'Show instruments':
      installed?'Hide instruments':canExpand?'Full screen':'How to play full screen';
    for(const button of buttons){
      button.setAttribute('aria-pressed',String(on));
      button.setAttribute('aria-label',label);
      button.title=label+' (F)';
      button.hidden=!canExpand&&!touch.matches&&!on;
    }
  }
  function changed(){
    pending=quiet=false;clearTimeout(deadline);
    sync();resize();
  }
  function clearView(){
    quiet=!quiet;sync();resize();
    toast(quiet?'Instruments hidden · Tap again to restore':'Instruments on');
  }
  function fallback(){
    if(!pending)return;
    clearTimeout(deadline);pending=false;
    if(current(doc)||!touch.matches)toast('Full screen is unavailable in this window');
    else help(apple,clearView);
    sync();
  }
  async function toggle(){
    if(pending)return;
    if((quiet||installed)&&!current(doc))return clearView();
    pending=true;
    try{
      if(current(doc)){
        if(doc.exitFullscreen)await doc.exitFullscreen();
        else doc.webkitExitFullscreen();
      }else if(!canExpand)return fallback();
      else if(native)await game.requestFullscreen({navigationUI:'hide'});
      else game.webkitRequestFullscreen();
      // WebKit's legacy API returns void. Until the event arrives keep the
      // control unchanged. Recover from silent rejections as well.
      if(pending){
        if(current(doc))sync();
        deadline=setTimeout(()=>current(doc)?changed():fallback(),1500);
      }
    }catch{fallback()}
  }
  for(const button of buttons)button.onclick=toggle;
  for(const name of ['fullscreenchange','webkitfullscreenchange'])doc.addEventListener(name,changed);
  for(const name of ['fullscreenerror','webkitfullscreenerror'])doc.addEventListener(name,fallback);
  // Pinching a menu magnifies the whole page, even after Resume. V2
  // owns that page one level above the game. Its iframe stays at 1×.
  let viewport=win.visualViewport;
  try{viewport=win.parent?.visualViewport||viewport}catch{/* Third-party embed */}
  if(viewport){
    const magnified=()=>game.classList.toggle('pageZoom',viewport.scale>1.001);
    viewport.addEventListener('resize',magnified);
    // The cover outlives this game. A listener left on it would keep the whole
    // game in memory while the next one loads.
    win.addEventListener('pagehide',e=>{if(!e.persisted)viewport.removeEventListener('resize',magnified)});
    magnified();
  }
  touch.addEventListener('change',sync);
  sync();
  return toggle;
}
