import {autoLaunches,rememberAutoLaunch} from '../auto-launch.js'

const by=id=>document.getElementById(id)

// Move the original controls once. Their game handlers, dynamic labels,
// key bindings and disabled states belong to the simulation.
export function mountMenu(game,box,sheet){
  const area=document.createElement('div')
  area.id='boatMenu'
  area.innerHTML=`
    <div class="menuKeys" id="mainKeys"><button id="graphicsKey" data-go="graphics">Graphics</button><button id="setupUnit">Settings</button></div>
    <div class="menuKeys" id="settingsKeys" hidden>
      <button id="exitUnit">Back</button>
      <button id="chooseCrew" data-go="outfits">Crew</button>
      <label class="finderSize">Depthfinder size
        <select id="finderSize" title="Auto fits the depthfinder to the window">
          <option value="auto">Auto</option>
          <option value="small">Small</option>
          <option value="medium">Medium</option>
          <option value="large">Large</option>
        </select>
      </label>
      <button id="autoSetting" role="switch" title="Back down the ramp automatically">Auto launch</button>
    </div>`
  by('plotGrid').append(area)
  attachHeader(game,box)
  const primary=by('mainKeys'),settings=by('settingsKeys')
  primary.prepend(by('rig'),by('inspect'),sheet.querySelector('[data-go=time]'),sheet.querySelector('[data-go=controls]'))
  primary.classList.add('sixKeys')
  by('crew').hidden=true
  by('alertMenu').textContent='Join alerts'
  by('pauseRadio').prepend('Radio · ')
  by('inspectLabel').textContent='Catch log'
  by('inspectKey').textContent='Catch log'
  by('countLink').textContent=' · CATCH LOG ↗'
  by('cooler').title='Open catch log'

  by('exitUnit').after(by('audio'))
  settings.append(by('captions'),by('expand'),by('minimalHelm'),by('autoSetting'),by('pauseRadio'),by('alertMenu'),by('feedback'),by('devMenu'),by('updateGame'))
  const size=by('finderSize'),key='shrimpin96.finderSize'
  try{
    const saved=localStorage.getItem(key)
    if(Array.from(size.options).some(option=>option.value===saved))size.value=saved
  }catch{/* Use Auto when storage is unavailable. */}
  game.dataset.finderSize=size.value
  size.onchange=()=>{
    game.dataset.finderSize=size.value
    try{localStorage.setItem(key,size.value)}catch{/* Keep the current session. */}
  }
  by('captions').textContent='Captions'
  for(const [id,label] of [['resume','Resume'],['audio','Sound'],['expand','Fullscreen'],['minimalHelm','Minimal controls'],['devMenu','Developer tools']])by(id).textContent=label
  by('relaunch').textContent='New trip…'
  settings.append(by('relaunch'))
  for(const [id,title] of [['inward','Zoom\nIn'],['outward','Zoom\nOut'],['follow','Center'],['extent','Basin']]){
    by(id).textContent=title
  }
  by('chartClose').removeAttribute('aria-label')
  const automatic=by('autoSetting')
  const paintAuto=()=>automatic.setAttribute('aria-checked',String(autoLaunches()))
  automatic.onclick=()=>{rememberAutoLaunch(!autoLaunches());paintAuto()}
  function showSettings(open,focus=true){
    paintAuto()
    primary.hidden=open
    settings.hidden=!open
    settings.parentNode.classList.toggle('config',open)
    settings.scrollTop=0
    if(focus)by(open?'exitUnit':'setupUnit').focus({preventScroll:true})
  }
  return {showSettings}
}

function attachHeader(game,box){
  game.classList.add('combined')
  game.classList.add('compactPlot')
  box.setAttribute('aria-label','Map and boat menu')
  const pause=by('pause'),title=box.querySelector('.machineTitle')
  const map=by('overhead')
  map.setAttribute('aria-label','Open map and boat menu')
  map.title='Map and boat menu'
  map.removeAttribute('aria-keyshortcuts')
  // The map is the way into the menu. Opening it and stopping the boat are
  // separate actions, so Pause is a key inside the device.
  pause.title='Pause or continue drifting (P)'
  paintPause(false)
  title.querySelector('strong').replaceWith(pause,by('chartClose'))
  by('resume').hidden=true
  by('autoDrive').textContent='Auto Drive'
}
export function paintPause(paused){
  const key=by('pause')
  key.textContent=paused?'Paused':'Pause'
  key.setAttribute('aria-label',key.disabled?'Fishing paused':paused?'Unpause':'Pause')
  key.setAttribute('aria-pressed',String(paused))
}
