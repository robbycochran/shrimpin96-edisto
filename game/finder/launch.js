import {truckControls} from '../binnacle.js'
import {backupCamera} from './backup.js'
import {laneLimit,zone} from '../ramp.js'

// Let the driver finish a tap before calling the other direction.
// Stop takes priority over chatter, even with a take still loading.
export function rampSpotter(say){
  const reactions=[
    ['ramp-had','Driver'],['ramp-move','Spotter'],['ramp-point','Driver'],
    ['ramp-seats','Onlooker'],['ramp-tape','Driver'],['ramp-rewind','Onlooker']
  ]
  let last,candidate,age,quiet,done,misses=0
  function reset(){
    last=candidate=''
    age=quiet=0
    done=false
    say('')
  }
  function step(tow,offset,wheel,dt){
    if(done)return
    quiet+=dt
    if(tow.failed||tow.afloat){
      // A quick release can float the boat in the very next frame.
      // Let the driver hear the stop before the dock starts cheering.
      if(tow.afloat&&last==='spot-stop'&&quiet<1.9)return
      done=true
      if(tow.failed){
        const [line,speaker]=reactions[misses++]||['','']
        say(line,speaker)
      }else say(tow.soft?'shrimp':tow.centered?'floating':'truck')
      return
    }
    if(tow.command<0){
      if(last)say('')
      last=candidate=''
      return
    }
    const parked=!tow.command
    const stop=!parked&&tow.z>=zone.start
    let next
    if(parked){
      // Match the classic ramp's pull-up warning. Projected drift high
      // on the ramp is still easy to correct with a small steering tap.
      const crooked=tow.z>1.8&&Math.abs(offset)>laneLimit
      if(!tow.seconds&&misses)return
      next=!tow.seconds?'spot-start':crooked?'spot-pull':'spot-back'
    }else{
      next=stop?'spot-stop':offset>.43?'spot-left':offset<-.43?'spot-right':'spot-easy'
    }
    if(next!==candidate){candidate=next;age=0}
    age+=dt
    const turn=next==='spot-left'||next==='spot-right'
    if(turn&&offset*wheel<0)return
    if(!stop){
      if(age<(turn?.13:parked?1.6:.55))return
      if(last===next&&(!turn||quiet<2.6))return
      if(last&&quiet<(turn?.55:1.8))return
    }else if(last===next)return
    say(next)
    last=next
    quiet=0
  }
  return {reset,step,newTrip(){misses=0}}
}

// A short tap changes the live picture. Keep ramp options on the same
// glass with a long press, a secondary click or the usual pause key.
function cameraButton(button,monitor,dialog,open){
  let timer,pointer=null
  function cancel(){clearTimeout(timer);pointer=null}
  function options(){
    cancel()
    if(button.offsetWidth&&!dialog.open)open()
  }
  function select(trailer){
    monitor.select(trailer)
    button.dataset.camera=trailer?'trailer':'truck'
    button.setAttribute('aria-label',trailer?
      'Mirror showing trailer. Switch to the truck hitch view':'Mirror showing truck hitch. Switch to the trailer view')
  }
  button.title='Tap to switch cameras. Hold for ramp options (P).'
  button.setAttribute('aria-description','Hold for ramp options or press P')
  button.setAttribute('aria-keyshortcuts','P')
  button.setAttribute('aria-controls',dialog.id)
  function toggle(){if(!dialog.open)select(button.dataset.camera==='truck')}
  button.onpointerdown=e=>{
    if(e.button!==0||pointer!==null)return
    pointer=e.pointerId
    button.setPointerCapture(pointer)
    timer=setTimeout(options,480)
  }
  // Browsers may omit click for a second finger while the first holds R.
  // Use pointerup for physical taps and keep native keyboard activation.
  button.onpointerup=e=>{
    if(e.pointerId!==pointer)return
    cancel()
    if(document.elementFromPoint(e.clientX,e.clientY)===button)toggle()
  }
  button.onpointercancel=button.onlostpointercapture=e=>{if(e.pointerId===pointer)cancel()}
  button.oncontextmenu=e=>{e.preventDefault();options()}
  button.onclick=e=>{if(e.detail===0)toggle()}
  window.addEventListener('blur',cancel)
  return {cancel,reset(){cancel();select(false)}}
}

export function launchPanel({el,scene,camera,pause,landings,say,switchAuto}){
  const ramp=el('ramp'),game=el('game')
  const view=el('towView'),skip=el('skipTow'),retry=el('retry'),crooked=el('crooked')
  ramp.classList.add('truck')
  for(const part of ramp.querySelectorAll('.instructions,.rampKeys,.rampActions'))part.hidden=true
  const controls=truckControls(ramp)
  const auto=document.createElement('button')
  auto.id='autoLaunch'
  auto.type='button'
  auto.setAttribute('role','switch')
  auto.setAttribute('aria-label','Auto launch')
  auto.onclick=switchAuto
  let automatic=false
  ramp.append(auto)
  const screen=document.createElement('button')
  screen.id='towCamera'
  screen.innerHTML='<span class="rearGlass"></span>'
  ramp.append(screen)
  const monitor=backupCamera(scene,camera,screen.firstElementChild)
  const dialog=document.createElement('dialog')
  dialog.id='rampOptions'
  dialog.setAttribute('aria-labelledby','rampTitle')
  dialog.innerHTML=`
    <header><h2 id="rampTitle"></h2><span id="rampRecord"></span></header>
    <button type="button" class="dismiss" autofocus>Resume</button>
    <button type="button" id="changeLanding">Change landing</button>`
  game.append(dialog)
  const resume=dialog.querySelector('.dismiss')
  const change=el('changeLanding')
  change.before(view,retry,crooked)
  dialog.append(skip)
  view.textContent='Change view'
  view.setAttribute('aria-keyshortcuts','C')
  retry.setAttribute('aria-keyshortcuts','R')
  skip.setAttribute('aria-keyshortcuts','Escape')
  resume.onclick=()=>dialog.close()
  for(const action of [view,retry,crooked,skip])action.addEventListener('click',()=>dialog.close())
  change.onclick=()=>{dialog.close();landings()}

  function open(){
    if(dialog.open||auto.disabled)return
    button.cancel()
    pause()
    el('rampTitle').textContent=el('laneName').textContent
    el('rampRecord').textContent=el('towBest').textContent
    dialog.showModal()
  }
  // A thumb that misses the shifter should never open a menu in reverse.
  const button=cameraButton(screen,monitor,dialog,()=>{
    if((automatic||!controls.throttle&&!controls.steer)&&!ramp.classList.contains('pulling'))open()
  })
  let refitting
  function drive(mode){
    const handsOff=mode!=='manual'
    ramp.classList.toggle('pulling',mode==='recover')
    automatic=mode==='auto'
    auto.textContent=automatic?'Auto on':'Auto off'
    auto.title=automatic?'Take the wheel':'Let the truck drive'
    if(refitting){
      const up=refitting.up,touch=matchMedia('(pointer:coarse)').matches
      const gear=touch?(up?'Drive':'Reverse'):(up?'Hold W':'Hold S')
      direction((automatic?'Auto':gear)+(up?' · Pull up to customize':' · Back down to launch'))
    }
    auto.setAttribute('aria-checked',String(automatic))
    for(const id of ['truckWheel','truckGate'])el(id).inert=handsOff
    if(handsOff){button.cancel();controls.reset()}
  }
  const cue=document.createElement('div')
  cue.id='truckDirection'
  cue.hidden=true
  ramp.append(cue)
  function direction(text){cue.textContent=text}
  function reset(refit){
    skip.hidden=change.hidden=crooked.hidden=!!refit
    cue.hidden=!refit
    refitting=refit
    skip.textContent='Skip to water'
    retry.textContent='Restart'
    auto.hidden=auto.disabled=false
    drive('manual')
    button.reset()
    monitor.hide()
  }
  function finish(){
    cue.hidden=true
    drive('auto')
    auto.hidden=auto.disabled=true
    skip.textContent='Take helm'
  }
  function hide(){
    button.cancel()
    controls.reset()
    monitor.hide()
  }
  return {reset,drive,finish,open,hide,direction,monitor,controls,spotter:rampSpotter(say),get paused(){return dialog.open}}
}
