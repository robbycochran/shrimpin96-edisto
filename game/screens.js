// @ts-check
// Who holds the trip: Pause, the chart, the on-board pages and the panels
// they open. main.js reads `paused` before each frame. Nothing here moves the
// boat or touches the catch. See docs/controls.md.
//
// `now` is read when it is needed. Most of these systems are built later.
export function makeScreens({el,boat,trip,record,instrument,clearHelm,now}){
  const {pages}=instrument;
  let paused=false,shortcut=null;
  const menuVisible=()=>!el('sheet').hidden||now.overhead;
  // The chart reports every open and close, including those made below.
  function chart(live){
    now.release();
    const {rod}=now;
    if(live){now.fleet.quiet();clearHelm();now.missions?.dismiss()}
    // Hold the whole trip while reading sonar. Closing and reopening
    // the rod would discard the cast, including a bite or hooked fish.
    if(rod.active){
      rod.suspend(live);
      if(live){paused=true;now.menuSound()}
    }
    instrument.visible(live,rod.active);
    if(!live)paused=false;
    el('hud').inert=live||rod.active;
    chartButtons();
  }
  function chartButtons(){
    instrument.pause(paused);
    syncMenu();
  }
  function syncMenu(){
    const {patrol,missions,crew}=now;
    el('relaunch').disabled=patrol.active||!!missions?.active;
    el('rig').disabled=boat.disabled||patrol.active||!!missions?.active;
    el('crew').disabled=boat.disabled;
    el('balance').hidden=!trip.earnings;
    el('balance').textContent='$'+trip.earnings.toLocaleString('en-US');
    el('iceCount').textContent=trip.total+'/'+trip.capacity;
    el('crewLabel').textContent=crew?(crew===1&&trip.active?'Net man':'Chase view'):'Crew view';
  }
  function pause(flag){
    const {atlas,lens,rod,fleet}=now;
    if(paused!==flag)record(flag?'pause':'play');
    if(flag){
      lens.close();rod.close();fleet.quiet();
      if(!atlas.visible())atlas.toggle();
      // A trip to a mission can't finish while the game is held.
      atlas.callOff();
      paused=true;now.release();chartButtons();now.menuSound();
    }else{
      atlas.close();paused=false;now.release();
      el('hud').inert=!el('radioPanel').hidden;
    }
  }
  // On the chart the Pause button plays without leaving the chart.
  function pressPause(){
    if(paused&&now.overhead){
      paused=false;record('play');chartButtons();return;
    }
    pause(true);
  }
  // Moving from the pause menu to a subpage never advances the boat.
  function holdTrip(quiet=true){
    clearHelm();
    if(quiet)now.fleet.quiet();
    now.atlas.close();now.release();paused=true;
    el('sheet').hidden=true;el('hud').inert=true;
    now.menuSound();
  }
  // Editing an on-board page briefly holds the simulation. Keep the
  // atlas and its parent page mounted, including a held depth trace.
  function dockPage(name,source){
    const embedded=now.overhead&&pages.open(name,source,paused);
    if(!embedded)return holdTrip(name!=='cooler');
    if(name!=='cooler')now.fleet.quiet();
    now.release();paused=true;now.menuSound();
  }
  function returnToDevice(){
    paused=pages.close();
    el('hud').inert=true;
    chartButtons();
  }
  function openPanel(page,from=undefined){
    const menu=menuVisible();
    shortcut=menu?from:null;
    dockPage(page,from);
    now.club.open(page,menu);
  }
  // Return focus to the menu button that opened the panel, once.
  function refocus(wanted){
    if(wanted)shortcut?.focus({preventScroll:true});
    shortcut=null;
  }
  return {get paused(){return paused},menuVisible,chart,pause,pressPause,holdTrip,returnToDevice,openPanel,refocus};
}

// Keep the caller mounted below a native modal so Escape, controller Back
// and the safe default all restore the original selection.
export function tripConfirmation(el,home='First Light'){
  const dialog=document.createElement('dialog');
  dialog.id='tripConfirm';
  dialog.setAttribute('aria-labelledby','tripQuestion');
  dialog.setAttribute('aria-describedby','tripLoss');
  dialog.innerHTML=`<h2 id="tripQuestion"></h2><p id="tripLoss"></p>
    <button type="button" class="dismiss" autofocus>Cancel</button>
    <button type="button" id="discardTrip"></button>`;
  el('game').append(dialog);
  const stay=/** @type {HTMLButtonElement} */(dialog.querySelector('.dismiss'));
  stay.onclick=()=>dialog.close();
  dialog.onkeydown=e=>{if(e.repeat&&e.key==='Enter')e.preventDefault()};
  el('discardTrip').onclick=()=>dialog.close('discard');
  return (fresh,accept,cancel)=>{
    if(dialog.open)return;
    el('tripQuestion').textContent=fresh?'Start a new trip?':'Reset the boat?';
    el('tripLoss').textContent=fresh?
      'Return to '+home+'. This clears your catch, trip progress and unsaved photos.':
      'Return to the starting point and clear your catch and trip progress.';
    el('discardTrip').textContent=fresh?'Start new trip':'Reset boat';
    dialog.returnValue='';
    dialog.onclose=()=>{if(dialog.returnValue==='discard')accept();else cancel?.()};
    dialog.showModal();
  };
}
