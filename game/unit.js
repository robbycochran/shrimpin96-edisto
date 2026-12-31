import {pairScreens} from './panel.js'
import {mountWaypoints} from './waypoints.js'
import {mountMenu,paintPause} from './finder/menu.js'
import {mountDepth} from './finder/depth.js'
import {mountPages} from './finder/pages.js'

// Pause belongs to the boat, independently of which page is displayed.
// Settings is a temporary page above either instrument.
export function navigation(){
  let page='chart'
  let settings=false
  return {
    get mode(){return settings?'settings':page},
    get page(){return page},
    select(next){
      if(next==='settings')settings=true
      else if(next==='chart'||next==='depth'){
        page=next
        settings=false
      }else throw new RangeError('Unknown instrument page')
    },
    back(){
      if(settings)settings=false
      else if(page==='depth')page='chart'
      else return false
      return true
    }
  }
}

const by=id=>document.getElementById(id)
const LOCATOR_SEA='#102c54'
const RETRY_DELAY_MS=2000

// Load the North America map only when a player zooms past the ACE Basin
// overview, keeping locator.js and its vector paths out of cold startup (#278).
// Retries append a fresh ?attempt query so the browser bypasses its cached
// failed-module entry after a transient network error, and schedule a repaint
// so a paused chart recovers without waiting for pointer input.
export function lazyLocator(repaint,{load=n=>n?import(`./finder/locator.js?attempt=${n}`):import('./finder/locator.js'),retryMs=RETRY_DELAY_MS,now=()=>Date.now(),schedule=(fn,ms)=>setTimeout(fn,ms)}={}){
  let draw=null,pending=null,retryAt=0,attempt=0,retryScheduled=false
  return function drawLocator(ctx,w,h){
    if(draw)return draw(ctx,w,h)
    // Paint the locator ocean color immediately so the basin chart never lingers
    // behind the North America title while the module downloads.
    ctx.fillStyle=LOCATOR_SEA
    ctx.fillRect(0,0,w,h)
    if(!pending&&now()>=retryAt){
      const n=attempt++
      pending=new Promise(resolve=>resolve(load(n))).then(mod=>{
        if(typeof mod?.drawLocator!=='function')throw new TypeError('Missing drawLocator')
        draw=mod.drawLocator
        pending=null
        retryAt=0
        repaint()
      }).catch(()=>{
        pending=null
        retryAt=now()+retryMs
        if(!retryScheduled){
          retryScheduled=true
          schedule(()=>{
            retryScheduled=false
            retryAt=0
            if(!draw&&!pending)repaint()
          },retryMs)
        }
      })
    }
    return null
  }
}

// Called once after the physical helm and before the chart are mounted.
// The game owns pause, drift and travel. Page changes only change the LCD.
export function mountInstrument({audio,redraw,openChart}){
  const game=by('game')
  if(!game.classList.contains('slimHelm'))return
  document.fonts.load('32px "Basin Panel"').catch(()=>{})
  game.classList.add('unitStudy')
  const port=by('portUnit'),sheet=by('sheet'),chart=by('chartroom')
  const chartCase=pairScreens(game,chart)
  const menu=mountMenu(game,chartCase,sheet)
  const picker=mountWaypoints(chartCase)
  const pages=mountPages(chartCase)
  const nav=navigation()
  const depth=mountDepth(select)
  game.classList.add('finderKeys')
  by('rodDepth').insertAdjacentHTML('afterend','<button id="rodSonar" aria-controls="chartroom" aria-expanded="false" title="Pause fishing to check depth history">Sonar ›</button>')
  const sonar=by('rodSonar')
  sonar.onclick=openChart
  bindKeys(game,audio)

  function paint(focus=true){
    chart.dataset.mode=nav.mode
    chart.dataset.page=nav.page
    menu.showSettings(nav.mode==='settings',focus)
    depth.show(nav.page==='depth')
    repaint()
  }
  function select(next,focus=true){
    picker.dismiss()
    nav.select(next)
    paint(focus)
  }
  function back(){
    if(!nav.back())return false
    paint()
    return true
  }
  by('setupUnit').onclick=()=>select('settings')
  by('exitUnit').onclick=back
  window.addEventListener('keydown',e=>{
    if(pages.active||e.key!=='Escape'||chart.hidden||chart.hasAttribute('data-fishing')||!by('radioPanel').hidden||document.querySelector('dialog[open]'))return
    if(!e.repeat&&!back())return
    e.preventDefault()
    e.stopImmediatePropagation()
  },true)
  watchCase({game,port,chart,chartCase})

  // Coalesce paused panning, zoom and resize into one frame. The game
  // clock is stationary and no animation loop is needed for the device.
  let paused=false,queued=false
  function repaint(){
    if(!paused||pages.active||chart.hidden||queued)return
    queued=true
    requestAnimationFrame(()=>{
      queued=false
      if(paused&&!pages.active&&!chart.hidden)redraw()
    })
  }
  for(const type of ['pointermove','pointerup','click','wheel','change'])
      chart.addEventListener(type,repaint,{passive:true})
  new ResizeObserver(repaint).observe(by('region'))

  const drawLocator=lazyLocator(repaint)

  return {
    picker,pages,drawLocator,
    get depthActive(){return nav.page==='depth'},
    sample(){depth.sample()},
    closeSettings:()=>nav.mode==='settings'&&back(),
    visible(active,fishing){
      const fromRod=active&&fishing
      chart.toggleAttribute('data-fishing',fromRod)
      by('chartClose').textContent=fromRod?'Fish':'Drive'
      const pauseKey=/** @type {HTMLButtonElement} */(by('pause'))
      pauseKey.disabled=fromRod
      select(fromRod?'depth':'chart',false)
      sonar.setAttribute('aria-expanded',String(fromRod))
    },
    pause(value){
      paused=value
      paintPause(value)
      repaint()
    }
  }
}

// The parts below are the rest of the device: how its case moves and how its
// keys sound. Only mountInstrument() starts them, once, so they share this
// file instead of each being one more script to fetch before the title.

// Case motion.
// Both faces grow from the same physical display. There is only one
// device per trip, so assign its observers once at startup.
function watchCase({game,port,chart,chartCase}){
 const reduced=matchMedia('(prefers-reduced-motion:reduce)')
 let dock
 function remember(){
  if(!port.offsetWidth)return
  const box=port.getBoundingClientRect()
  if(box.width>0)dock=box
 }
 function motion(target,enter){
  const node=chartCase
  target.getAnimations().forEach(a=>a.cancel())
  node.getAnimations().forEach(a=>a.cancel())
  target.classList.remove('unitOut')
  target.inert=false
  // The helm dock isn't visible while fishing. Never fly back to a
  // stale dock position or cover a resumed strike with the exit animation.
  if(reduced.matches||!dock||game.classList.contains('outdoors'))return
  if(!enter){
   if(!document.getElementById('club').hidden||!document.getElementById('viewer').hidden||game.classList.contains('postcard'))return
   target.inert=true
   target.classList.add('unitOut')
  }
  const b=node.getBoundingClientRect()
  if(!b.width){target.classList.remove('unitOut');target.inert=false;return}
  const x=dock.left+dock.width/2-b.left-b.width/2, y=dock.top+dock.height/2-b.top-b.height/2
  const move='translate3d('+x+'px,'+y+'px,0) scale('+dock.width/b.width+','+dock.height/b.height+')'
  const time={duration:enter?315:220,easing:enter?'cubic-bezier(.16,.76,.22,1)':'cubic-bezier(.4,0,.6,.82)'}
  const small={transform:move,opacity:.61},large={transform:'none',opacity:1}
  const anim=node.animate(enter?[small,large]:[large,small],time)
  if(node!==target)target.animate(enter?[{opacity:0},{opacity:1}]:[{opacity:1},{opacity:0}],time)
  anim.onfinish=()=>{target.classList.remove('unitOut');target.inert=false}
 }
 const measure=new ResizeObserver(remember)
 measure.observe(port);measure.observe(game)
 window.addEventListener('pointerdown',remember,true)
 window.addEventListener('keydown',remember,true)
 new MutationObserver(()=>{
  // Settings or a rotation may have resized the dock while the chart was open.
  if(chart.hidden)remember()
  motion(chart,!chart.hidden)
 }).observe(chart,{attributes:true,attributeFilter:['hidden']})
}

// Key sounds.
const opens=new Set(['overhead','rodSonar','setupUnit','missions','radioSetup','radioBoats','inspect','trailerRig','rig','travelTag','jump','autoDrive'])
const closes=new Set(['exitUnit','closeRig','back','chartClose','closeTravel','radioClose','radioBack'])

// One cue per committed activation. Native click covers touch, mouse and
// keyboard without also sounding on a canceled press or a chart drag.
function bindKeys(game,audio){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const chart=document.getElementById('chartroom')
  game.addEventListener('click',event=>{
    const button=event.target.closest('button,summary')
    if(!button||!event.isTrusted)return
    // Back may have restored its original DOM parent before this listener runs.
    if(!event.composedPath().includes(chart)&&!button.matches('#overhead,#toggleTrace,#rodSonar')&&
      !button.closest('.deviceDialog,#radioCard,#rampOptions,#towCamera'))return
    const {id}=button
    const entering=opens.has(id)||button.hasAttribute('data-go')
    const kind=id==='depthKey'?(button.getAttribute('aria-expanded')==='true'?'enter':'back'):
      entering?'enter':closes.has(id)?'back':'tap'
    audio.key(kind)
    if(!button.offsetWidth||!button.closest('#chartroom,.deviceDialog,#radioCard'))return
    // A quick tap should register even if the browser never painted :active.
    const pressed={boxShadow:'inset 1px 3px 4px #00142a99',filter:'brightness(.78)'}
    if(!reduced.matches)pressed.translate='0 1px'
    button.animate([pressed,pressed,{}],{duration:145,easing:'ease-out'})
  })
  game.addEventListener('change',event=>{
    if(!event.isTrusted)return
    if(event.target.id==='places')audio.key('enter')
    else if(event.target.id==='finderSize'||event.target.closest('[data-screen],.deviceDialog'))audio.key('tap')
  })
}
