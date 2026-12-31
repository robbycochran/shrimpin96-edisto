import {localNotices} from './messages.js'

const by=id=>document.getElementById(id)
const clamp=(n,min,max)=>Math.max(min,Math.min(n,max))

// The atlas owns geographic coordinates. Only the picker knows how to
// place the travel card and keep the list in sync with the current trip.
export function mountWaypoints(box){
  const picker=document.createElement('label')
  picker.id='placeList'
  picker.innerHTML='Places<select id="places" aria-label="Places"></select>'
  by('chartTools').append(picker)
  const destinations=by('destination'),places=by('places')
  // A neutral first option keeps the currently plotted point selectable.
  function refresh(){
    places.replaceChildren(new Option('Places',''),...Array.from(destinations.children,o=>o.cloneNode(true)))
    places.selectedIndex=0
    places.options[0].disabled=true
    const pin=places.querySelector('[value=pin]')
    if(pin)pin.disabled=false
  }
  refresh()
  new MutationObserver(refresh).observe(destinations,{subtree:true,childList:true})
  places.onchange=()=>{
    if(!places.value)return
    destinations.value=places.value;places.selectedIndex=0
    destinations.dispatchEvent(new Event('change'))
  }
  const well=by('plotWell')
  well.insertAdjacentHTML('beforeend',`
    <button id="travelTag" type="button" aria-expanded="false" aria-controls="travel" hidden></button>
    <div id="travel" role="group" aria-labelledby="travelTitle" hidden>
      <div class="travelHead"><b id="travelTitle"></b><button id="closeTravel" aria-label="Dismiss waypoint actions">×</button></div>
    </div>`)
  by('travel').append(by('autoDrive'),by('jump'))
  box.querySelector('.plotStrip').append(by('routeHint'))
  by('routeHint').setAttribute('role','status')
  by('routeHint').hidden=true
  return waypointPicker()
}

function waypointPicker(){
  const card=by('travel'),tag=by('travelTag'),well=by('plotWell')
  const hint=by('routeHint'),places=by('destination')
  const status=localNotices(hint)
  let selected=null,open=false,press
  function dismiss(){
    selected=press=null;open=false
    tag.hidden=card.hidden=true
    tag.setAttribute('aria-expanded','false')
    status.clear()
  }
  function feedback(message){
    status.post(message,'prompt')
  }
  function layout(){
    if(!selected)return
    const {x,y}=selected,w=well.clientWidth,h=well.clientHeight
    const visible=x>=-2&&x<=w+2&&y>=-2&&y<=h+2
    card.hidden=!visible||!open;tag.hidden=!visible||open
    if(!visible)return
    const item=open?card:tag
    const width=item.offsetWidth,height=item.offsetHeight
    const docked=open&&card.classList.contains('crossing')
    const left=docked?Math.round((w-width)/2):clamp(Math.round(x-width/2),4,w-width-4)
    const above=y>=height+14||y>h/2
    const top=docked?h-height-3:clamp(Math.round(above?y-height-14:y+14),3,h-height-3)
    const pos=left+','+top
    if(item.dataset.pos!==pos){
      item.dataset.pos=pos
      item.style.transform='translate('+left+'px,'+top+'px)'
    }
    const tip=clamp(Math.round(x-left),10,width-10)+'px'
    if(item.style.getPropertyValue('--tip')!==tip)item.style.setProperty('--tip',tip)
    item.classList.toggle('below',!above)
  }
  function expand(){
    if(!selected)return
    open=true;tag.setAttribute('aria-expanded','true')
    layout()
  }
  function choose(point,full,event){
    dismiss()
    if(!point)return
    selected={point,value:places.value}
    if(event)press={x:event.clientX,y:event.clientY,t:event.timeStamp}
    const label=places.selectedOptions[0]?.textContent||point.name||'Waypoint'
    by('travelTitle').textContent=label
    tag.textContent=label
    tag.setAttribute('aria-label',label+' travel options')
    open=full
    tag.setAttribute('aria-expanded',String(full))
  }
  function project(X,Y,crossing=false){
    if(!selected)return
    if(selected.value!==places.value){dismiss();return}
    card.classList.toggle('crossing',crossing)
    selected.x=X(selected.point.x);selected.y=Y(selected.point.z)
    layout()
  }
  function tap(e,dx,dy){
    if(open){dismiss();return true}
    if(!selected)return false
    const same=Math.hypot(dx+well.clientWidth/2-selected.x,dy+well.clientHeight/2-selected.y)<18
    const quick=press&&e.timeStamp-press.t<500&&Math.hypot(e.clientX-press.x,e.clientY-press.y)<19
    if(same||quick){expand();return true}
    dismiss();return false
  }
  tag.onclick=()=>{expand();if(!card.hidden)by('autoDrive').focus({preventScroll:true})}
  by('closeTravel').onclick=dismiss
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&selected&&by('radioPanel').hidden&&by('club').hidden&&!document.querySelector('dialog[open]')){
      e.preventDefault();e.stopImmediatePropagation();dismiss()
      by('places').focus({preventScroll:true})
    }
  },true)
  return {choose,project,tap,feedback,dismiss,get selected(){return !!selected}}
}
