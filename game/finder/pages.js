const by=id=>document.getElementById(id)

// The on-board pages borrow the existing game forms.
// Leave a marker so that the same controls still work outside the device.
function borrow(node,host){
  const slot=document.createComment(node.id)
  node.before(slot)
  host.append(node)
  return ()=>slot.replaceWith(node)
}

function createLeaves(){
  const schedule=by('schedule')
  const weather=document.createElement('div')
  weather.id='conditions'
  weather.append(...schedule.childNodes)
  schedule.innerHTML='<div id="tidePreview"></div>'
  schedule.append(weather)
  const tide=by('tidePreview')
  tide.after(by('forecast'))

  const dev=by('dev')
  dev.insertAdjacentHTML('afterbegin',`
    <div id="quickBoat" hidden>
      <div id="rigSpecs"></div>
      <label>Boat<select id="quickModel"></select></label>
      <label>Hull<select id="quickHull"></select></label>
      <label>Motor<select id="quickPower"></select></label>
      <label>T-top<select id="quickTop"></select></label>
    </div>
    <button id="trailerRig" type="button" hidden>
      <span></span><small></small>
    </button>`)

  // Retain the original help text and shortcuts, with a compact topic list.
  const how=by('howTo')
  const guide=document.createElement('div')
  guide.id='fieldGuide'
  const topics=['Map & waypoints','Shrimping','Selling at B&B','Rod fishing','Wildlife camera','Catch limits','Ramps & jumps','Engine trouble']
  function topic(label,content){
    const details=document.createElement('details')
    const title=document.createElement('summary')
    title.textContent=label
    details.append(title,...content)
    guide.append(details)
  }
  topic('At the helm',Array.from(how.querySelectorAll('.touchHelp')))
  const cooler=document.createElement('p')
  cooler.textContent='Open Catch log on the chart to see this trip or browse the Field guide. Tap the eye or press C for Chase, Helm, Wide, Cooler, Skipper and Bow. Press G for the crew close-ups. Choose your crew under Settings. Picture settings are under Graphics.'
  topic('Catch log & views',[cooler])
  const list=how.querySelector('ol')
  for(const [i,row] of Array.from(list.children).entries()){
    if(!topics[i])continue
    const copy=document.createElement('p')
    copy.append(...row.childNodes)
    topic(topics[i],[copy])
    row.hidden=true
  }
  list.before(guide)
  guide.firstElementChild.open=true
  by('chartHelp').textContent='Tap the mini map or Menu for the chart. Tap water or choose a place, then Drive for a bearing. Pick your own route. Tap the bearing to clear it. Tap a waypoint twice for Auto Drive or Jump. The arrow under the mini map shows rising or falling tide. Tap speed or depth to see bottom history and, with drift on, current and speed over ground. Tap again to close. Tap Sonar on the chart for depth history. Choose Depthfinder size in Settings. Auto fits the display to your window.'
}

// Keep native focus trapping, keyboard dismissal and the game's draft and
// confirmation handlers. Position the browser's top layer on the LCD.
function dockDialogs(screen){
  const game=by('game'),chart=by('chartroom')
  const radio=by('radioCard')
  const supported='#tripConfirm,#historyPanel,#feedbackPanel,#screenGuide,#missionBoard'
  const dialogs=new Set()
  function fit(){
    if(!dialogs.size)return
    for(const node of dialogs){
      const host=node.classList.contains('radioDialog')?radio:screen
      const {left,top,width,height}=host.getBoundingClientRect()
      const rim=host===radio?radio.clientLeft:0
      node.style.setProperty('--lcd-x',(left+rim)+'px')
      node.style.setProperty('--lcd-y',(top+rim)+'px')
      node.style.setProperty('--lcd-w',(width-2*rim)+'px')
      node.style.setProperty('--lcd-h',(height-2*rim)+'px')
    }
  }
  function update(node){
    // Feedback can be reached through the helm or the sounder. The
    // radio owns the dialog in either case while its panel is open.
    const onRadio=node.open&&node.id==='feedbackPanel'&&!by('radioPanel').hidden
    node.classList.toggle('radioDialog',onRadio)
    const inside=node.open&&(onRadio||!chart.hidden)
    node.classList.toggle('deviceDialog',inside)
    if(inside){dialogs.add(node);fit()}
    else dialogs.delete(node)
  }
  new MutationObserver(changes=>{
    for(const {target} of changes)if(target.matches(supported))update(target)
  }).observe(game,{attributes:true,attributeFilter:['open'],subtree:true})
  const resize=new ResizeObserver(fit)
  resize.observe(screen)
  resize.observe(radio)
  chart.addEventListener('animationend',fit)
  window.addEventListener('resize',fit)
  return dialogs
}

export function mountPages(box){
  const screen=box.querySelector('.readout')
  const chart=by('chartroom')
  const instruments=[screen.querySelector('.machineTitle'),by('plotGrid')]
  createLeaves()
  const dialogs=dockDialogs(screen)
  let active
  function open(name,source,paused){
    if(chart.hidden||active)return false
    const node=by('club')
    const restore=[borrow(node,screen)]
    active={name,source,paused,restore,node}
    for(const face of instruments)face.inert=true
    screen.dataset.screen=name
    node.dataset.screen=name
    restore.push(borrow(by('apply'),node.querySelector('header')))
    by('closeRig').textContent='Back'
    // These two are sections of the Developer tools form on a plain page.
    const own={outfits:'crewSettings',graphics:'videoSettings'}[name]
    if(own){
      const section=by(own),wasOpen=section.open
      section.open=true
      restore.push(()=>{section.open=wasOpen})
    }
    if(name==='quick'){
      by('quickBoat').hidden=false
      // The full loadout is on the paper menu.
      by('trailerRig').hidden=!window.firstLight
      for(const id of ['driving','fishing']){
        const group=by(id).closest('details')
        const wasOpen=group.open
        group.open=id==='driving'
        restore.push(()=>{group.open=wasOpen})
      }
    }
    return true
  }

  function close(){
    const {source,paused,restore,node,name}=active
    active=null
    if(name==='quick'){
      for(const id of ['quickBoat','trailerRig'])by(id).hidden=true
    }
    by('closeRig').textContent='×'
    for(const undo of restore.reverse())undo()
    delete screen.dataset.screen
    delete node.dataset.screen
    for(const face of instruments)face.inert=false
    source?.focus({preventScroll:true})
    return paused
  }
  return {open,close,get active(){return !!active},get dialogOpen(){return dialogs.size>0}}
}
