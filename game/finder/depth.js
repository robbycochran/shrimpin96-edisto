import {autoRange,depthSnapshot,echogram} from '../echo.js'

const by=id=>document.getElementById(id)
const ranges=[6,12,18,24,36,48,60,90,120,180,240]

// The depth page reads the same four samples per second as the helm.
// Holding the trace never pauses the boat or stops the live sampler.
export function mountDepth(select){
  const grid=by('plotGrid')
  grid.insertAdjacentHTML('beforeend',`
    <button id="depthKey" type="button" aria-controls="depthPage"></button>
    <div id="depthStrip"><b>DEPTH</b><span id="rangeLabel"></span></div>
    <div id="depthPage">
      <canvas id="historyPlot" aria-label="Last 24 seconds of water depth, feet"></canvas>
      <div class="times"><span>−24 s</span><span>−18</span><span>−12</span><span>−6</span><span id="latest">NOW</span></div>
    </div>`)
  const canvas=by('historyPlot')
  const tools=by('chartTools')
  const trigger=by('depthKey')
  const current=by('latest'),label=by('rangeLabel')
  let active=false,held,range

  function key(id,text,description,action){
    const button=document.createElement('button')
    button.id=id
    button.type='button'
    button.className='depthTool'
    button.textContent=text
    button.setAttribute('aria-label',description)
    button.onclick=action
    tools.append(button)
    return button
  }
  function adjust(direction){
    const target=range??autoRange(held)
    const options=direction>0?ranges:[...ranges].reverse()
    range=options.find(n=>(n-target)*direction>0)??target
    draw()
  }
  const less=key('shallower','Range\n−','Decrease depth range',()=>adjust(-1))
  const more=key('deeper','Range\n+','Increase depth range',()=>adjust(1))
  const auto=key('autoRange','Auto','Automatic depth range',()=>{range=undefined;draw()})
  const hold=key('holdTrace','Hold','Hold depth history',()=>{
    held=held?undefined:depthSnapshot()
    draw()
  })
  // Snacks aboard never call for a decision, so the count waits here
  // instead of appearing beside the gauges.
  const badge=by('snackCount'),tally=by('canTally')
  const snacks=key('snackKey','Snacks\n0','No snacks aboard',()=>badge.click())
  function stock(){
    const count=badge.hidden?0:Number(tally.textContent)
    if(snacks.disabled===!count&&snacks.dataset.count===String(count))return
    snacks.dataset.count=String(count)
    snacks.disabled=!count
    snacks.textContent='Snacks\n'+count
    snacks.setAttribute('aria-label',count?count+(count===1?' snack':' snacks')+' aboard. Open the cooler':'No snacks aboard')
  }
  function draw(){
    if(!active)return
    stock()
    const width=canvas.clientWidth,height=canvas.clientHeight
    if(!width||!height)return
    if(canvas.width!==width)canvas.width=width
    if(canvas.height!==height)canvas.height=height
    const feet=range??autoRange(held)
    echogram(canvas,false,{history:held,range:feet,large:true})
    const text=(range?'':'AUTO  ')+'0–'+feet+' FT'
    if(label.textContent!==text)label.textContent=text
    less.disabled=feet<=ranges[0]
    more.disabled=feet>=ranges.at(-1)
    auto.setAttribute('aria-pressed',String(!range))
    if(hold.getAttribute('aria-pressed')!==String(!!held)){
      current.textContent=held?'HELD':'NOW'
      hold.setAttribute('aria-pressed',String(!!held))
      hold.textContent=held?'Live':'Hold'
      hold.setAttribute('aria-label',held?'Resume live depth':'Hold depth history')
    }
  }
  new ResizeObserver(draw).observe(canvas)
  trigger.onclick=()=>select(active?'chart':'depth')
  function show(next){
    const changed=active!==next
    active=next
    if(!next)held=undefined
    trigger.textContent=active?'‹ Map':'Sonar ›'
    trigger.setAttribute('aria-label',active?'Show map':'Open depth history')
    trigger.setAttribute('aria-expanded',String(active))
    if(changed){
      if(active)draw()
      if(!by('chartroom').hidden)trigger.focus({preventScroll:true})
    }
  }
  show(false)
  return {show,sample(){if(active&&!held)draw()}}
}
