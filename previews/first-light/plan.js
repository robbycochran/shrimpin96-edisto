import {scriptLabel} from './labels.js?cover=12'

// One piece of paper for both sizes of the planner. Let the water show
// through the torn edges, as it does on the landing picker.
function paper(canvas){
 const w=canvas.width=720,h=canvas.height=600
 const ctx=canvas.getContext('2d')
 const image=ctx.createImageData(w,h)
 for(let x=0;x<w;x++){
  const slant=(1-x/w)*18
  const tear=()=>slant+4+Math.sin(x*.08)*2+Math.random()*5
  const top=Math.round(tear()),bottom=h-Math.round(tear())
  for(let y=top;y<bottom;y++){
   const i=(y*w+x)*4,grain=Math.random()*14
   image.data[i]=255-grain*.5
   image.data[i+1]=254-grain
   image.data[i+2]=241-grain
   image.data[i+3]=255
  }
 }
 ctx.putImageData(image,0,0)
}

const hulls={White:'#f4f3ec',Seafoam:'#80b5a3',Red:'#983e36',Ice:'#d2e4ef',Navy:'#254469',Ivory:'#ede1c4'}

// Leave the rest of the saved rig to the full editor at the helm.
export function tripPlanner(colors,boats,continueTrip){
 const get=id=>document.getElementById(id)
 const page=get('planner'),solo=get('planSolo'),fleet=get('planFleet')
 const name=get('tripName'),voice=get('tripVoice')
 const model=get('tripBoat'),paint=get('tripPaint'),mini=get('miniBoat')
 let multiplayer=false
 // Sheet rows follow the cover's boat list, columns its hull colors.
 for(const [id,boat] of Object.entries(boats))model.add(new Option(boat.word,id))
 for(const color of colors)paint.add(new Option(color,color))
 mini.style.backgroundSize=100*paint.length+'% '+100*model.length+'%'
 function refresh(animate=true){
  get('boatName').textContent=boats[model.value].word
  get('paintName').textContent=paint.value
  get('paintName').style.setProperty('--paint',hulls[paint.value])
  const position=field=>100*field.selectedIndex/Math.max(1,field.length-1)+'%'
  mini.style.backgroundPosition=position(paint)+' '+position(model)
  if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
   for(const motion of mini.getAnimations())motion.cancel()
   mini.animate([{transform:'translateY(3px) rotate(2deg)'},{transform:'translateY(-4px) rotate(-2deg)'},{transform:'none'}],
    {duration:300,easing:'ease-out'})
  }
 }
 function cycle(field,back,next){
  function step(delta){
   field.selectedIndex=(field.selectedIndex+delta+field.length)%field.length
   refresh()
  }
  field.onchange=refresh
  get(back).onclick=()=>step(-1)
  get(next).onclick=()=>step(1)
 }
 cycle(model,'prevBoat','nextBoat')
 cycle(paint,'prevPaint','nextPaint')
 function choose(online){
  multiplayer=online
  solo.setAttribute('aria-pressed',!online)
  fleet.setAttribute('aria-pressed',online)
  get('fleetOptions').hidden=!online
 }
 solo.onclick=()=>choose(false)
 fleet.onclick=()=>choose(true)
 get('closePlan').onclick=()=>page.close()
 get('tripForm').onsubmit=e=>{
  e.preventDefault()
  page.close()
  continueTrip({model:model.value,multiplayer,voice:multiplayer&&voice.checked,hull:paint.value,
   callsign:multiplayer?name.value.trim():undefined})
 }
 return {
  page,
  open(kit,available,previous,sheet){
   const stock=get('tripPaper')
   if(!stock.width)paper(stock)
   if(sheet&&!get('planTitle').firstElementChild){
    get('planTitle').replaceChildren(scriptLabel('Plan a Trip',[30,86,213],sheet))
   }
   get('crewMode').hidden=!available
   choose(available&&!!previous?.multiplayer)
   name.value=kit.callsign||''
   voice.checked=!!previous?.voice
   model.value=kit.model
   paint.value=kit.hull
   refresh(false)
   page.showModal()
   const focus=available?(multiplayer?fleet:solo):model
   focus.focus({preventScroll:true})
  }
 }
}
