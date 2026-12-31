// Reuse the stencils from the landing names, with a little more space.
export function scriptLabel(text,face,letterSheet,separate=false){
 const sheet=document.createElement('canvas')
 const {letters,box}=letterSheet(sheet,text,2,15)
 const pen=sheet.getContext('2d')
 const pixels=pen.getImageData(0,0,sheet.width,sheet.height)
 const data=pixels.data
 // The sheet stores face, ink and outside rim in separate channels.
 for(let i=0;i<data.length;i+=4){
  const fill=data[i]/255
  data[i+3]*=data[i+1]/255
  data[i]=8+fill*(face[0]-8)
  data[i+1]=22+fill*(face[1]-22)
  data[i+2]=53+fill*(face[2]-53)
 }
 pen.putImageData(pixels,0,0)
 const space=16,words=text.split(' ')
 const width=Math.ceil((box[2]-box[0]+16+space*(words.length-1))*2)
 const label=document.createElement(separate?'span':'canvas')
 if(separate)label.className='letterLine'
 else{label.width=width;label.height=300}
 let word=0,remaining=words[0].length
 for(const {x,y,w,h,left,top,box:[,a,,b]} of letters){
  if(!remaining)remaining=words[++word].length
  remaining--
  const middle=(a+b)/2
  const dx=(left-box[0]+8+space*word)*2
  if(!separate){
   const dy=150+(top-middle)*2+(middle-32)*.65
   label.getContext('2d').drawImage(sheet,x,y,w,h,dx,dy,w,h)
   continue
  }
  // Match the shallow rise of the blue button on both words.
  const u=(dx+w/2)/width
  const dy=200+(top-middle)*2+48*(.5-u)
  const glyph=document.createElement('canvas')
  glyph.width=w;glyph.height=h
  glyph.getContext('2d').drawImage(sheet,x,y,w,h,0,0,w,h)
  Object.assign(glyph.style,{
   left:100*dx/width+'%',top:dy/4+'%',width:100*w/width+'%',height:h/4+'%',
   rotate:'-2deg'
  })
  label.append(glyph)
 }
 return label
}

// One short wave from the first P to the end of Trip. Only the letters
// move, and the same canvases survive rotation without replaying the wave.
const still=matchMedia('(prefers-reduced-motion: reduce)')
function ripple(line,delay=0){
 if(still.matches)return
 for(const glyph of line.children){
  for(const motion of glyph.getAnimations())motion.cancel()
  glyph.animate([
   {transform:'none'},
   {transform:'translateY(-29%) rotate(-6deg) scale(1.11)',offset:.36},
   {transform:'translateY(5%) rotate(2deg)',offset:.73},
   {transform:'none'}
  ],{duration:470,delay,easing:'ease-in-out'})
  delay+=38
 }
}

// Every glyph runs on the same playhead. Reverse it in place, even
// halfway through the roll, so the last raised letter settles first.
export function letterLift(progress,i,count){
 const t=Math.max(0,Math.min(1,progress*2-i/Math.max(1,count-1)))
 return t*t*(3-2*t)
}

export function reactToChoice(button,draw){
 let pointer=false,focus=false,position=0,frame,last
 function step(now){
  if(!button.isConnected)return
  const target=Number((pointer||focus)&&!still.matches)
  const delta=Math.max(0,Math.min(50,now-last))/460
  last=now
  const next=target?Math.min(1,position+delta):Math.max(0,position-delta)
  if(draw(next)!==false)position=next
  if(position!==target)frame=requestAnimationFrame(step)
 }
 function update(){
  cancelAnimationFrame(frame)
  last=performance.now()
  if(position!==Number((pointer||focus)&&!still.matches))frame=requestAnimationFrame(step)
 }
 button.onpointerenter=e=>{if(e.pointerType==='mouse'){pointer=true;update()}}
 button.onpointerdown=e=>{if(e.isPrimary){pointer=true;update()}}
 button.onpointerleave=button.onpointercancel=()=>{pointer=false;update()}
 button.onpointerup=e=>{if(e.pointerType!=='mouse'){pointer=false;update()}}
 button.onfocus=()=>{focus=button.matches(':focus-visible');update()}
 button.onblur=()=>{focus=false;update()}
}

const labels=new Map()
export function menuLabel(button,text,letterSheet){
 button.className='inkChoice'
 if(!letterSheet){button.textContent=text;return}
 let label=labels.get(text)
 if(!label){
  const plan=button.id==='plan',separate=plan||button.id==='start'
  label=scriptLabel(text,plan?[255,250,220]:[255,224,37],letterSheet,separate)
  label.setAttribute('aria-hidden','true')
  labels.set(text,label)
  if(separate)ripple(label,plan?300:35)
 }
 if(label.classList.contains('letterLine')){
  // A cached label can return after the player closed the planner.
  if(!label.isConnected)for(const glyph of label.children)glyph.style.transform=''
  let opening=true
  reactToChoice(button,progress=>{
   const letters=label.children
   for(let i=0;i<letters.length;i++){
    const glyph=letters[i],lift=letterLift(progress,i,letters.length)
    if(opening)for(const motion of glyph.getAnimations())motion.cancel()
    glyph.style.transform=lift?'translateY('+(-18*lift)+'%) rotate('+(-5*lift)+'deg) scale('+(1+.07*lift)+')':''
   }
   opening=false
  })
 }
 // On resize the cover keeps a button held under a finger. Leave its canvas in place.
 if(!label.isConnected)button.append(label)
}

// The steps from opening the page to Ready, in order, with the seconds each takes
// on a computer and on a phone the first time, and the words for it.
const loading=[
 ['entry',.1,.3,'Opening game'],['boot',1.2,3,'Loading game files'],['world',.4,1,'Starting graphics'],
 ['basin',.2,.5,'Building the basin and trees'],['coast',.1,.2,'Loading the coastline'],
 ['detail',.1,.2,'Unpacking the shoreline'],['marsh',.1,.3,'Preparing the marsh'],
 ['creeks',.1,.2,'Shaping the creeks'],['strand',.1,.2,'Shaping the beach'],['bed',.1,.3,'Preparing the seabed'],
 ['boat',.2,.6,'Preparing the boat'],['banks',.2,.8,'Planting the shoreline'],
 ['docks',.2,.8,'Building the landings'],['gear',.2,.8,'Rigging the gear'],['water',.4,1.5,'Preparing the water'],
 // The longest wait the first time. The first half is for the creek with the boat,
 // and the second for the film's first shots.
 ['draw',1,4,'Drawing the first frame'],
 ['ready',11,40,'Preparing the light and color','Preparing the boat and shore','Preparing the opening scenes'],
 ['title',.5,4,'Drawing the opening shots'],
 ['trip',10,40,'Heading for the creek'],['done',0,0,'Ready']
]
const order=loading.map(([name])=>name),opening=order.indexOf('boat'),last=order.indexOf('trip')
/** Where the light on the loading screen should be. Up to the boat a normal start
 * takes a tenth of the line, and the rest is shared out by time. `learned` has
 * the seconds this browser needed for a step before.
 * @param {{touch?:boolean,learned?:Record<string,number>}} [options] */
export function loadPace({touch=false,learned={}}={}){
 const start=.1,patience=4
 const seconds=loading.map(([name,computer,phone])=>learned[name]>0?learned[name]:touch?phone:computer)
 const sum=(from,to)=>seconds.slice(from,to).reduce((a,b)=>a+b,0)
 let step=0,part=0,since=0,begun=0
 const place=name=>order.indexOf(name)
 // What a step still needs. A slow one shows by how far it has come.
 function left(now){
  const spent=now-since,whole=part>.02?spent/part:Math.max(seconds[step],spent*2)
  return part>.3?whole-spent:Math.max(seconds[step]*(1-part),whole-spent)
 }
 const pace={
  place,
  get name(){return order[step]},
  get part(){return part},
  label(){
   const [,,,...words]=loading[step]
   return words[words.length===1||part<.25?0:part<.5?1:2]
  },
  enter(name,now){
   step=place(name);part=0;since=now
   if(!step)begun=now
  },
  // How much of this step is done. It only grows.
  reach(value){part=Math.max(part,Math.min(1,value))},
  // Seconds until the light should reach the end of its part of the line, and
  // where that is. A slow connection takes a longer part.
  ahead(now){
   if(step>=opening)return {to:1,seconds:step===last?seconds[step]*(1-part):left(now)+sum(step+1,last)}
   const early=left(now)+sum(step+1,opening),spent=now-begun
   const to=spent<patience?start:Math.max(start,(spent+early)/(spent+early+sum(opening,last)))
   return {to,seconds:early}
  },
  // The share that is done, whatever the time was.
  get done(){
   if(order[step]==='done')return 1
   if(step>=last)return .98
   if(step<opening)return start*(sum(0,step)+seconds[step]*part)/sum(0,opening)
   return start+(1-start)*(sum(opening,step)+seconds[step]*part)/sum(opening,last)
  }
 }
 return pace
}
// Keep the pace while the page is held, then ease off and never quite arrive.
// `from` is where the light is now, and the browser moves it by itself.
export function glide(from,{to,seconds}){
 const goal=Math.max(from,from+(Math.min(to,.985)-from)*.97)
 return {goal,seconds:Math.max(.4,seconds*2.5),curve:'cubic-bezier(.2,.5,.45,1)'}
}
