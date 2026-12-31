import {layout,ports,kitChoices,kitBoats,choicesFor,fitPower,firstBoat,original,titles,portColors,quickPlays,coverFile,titleSheet,titleCuts} from './windows-ink.js?cover=14'
import {menuLabel,scriptLabel,reactToChoice,letterLift,loadPace,glide} from './labels.js?cover=12'
import {tripPlanner} from './plan.js?cover=12'
const $=id=>document.getElementById(id)
const menu=$('menu'),sea=$('water'),sheet=$('sheet'),paper=$('paper'),keys=$('keys')
const creditsPage=$('creditsPage'),quick=$('quick')
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const params=new URLSearchParams(location.search)
const shortcuts=$('shortcuts')
// The hosted cover counts how far a visit gets. See visit.js.
globalThis.visitSteps??=[]
const reach=(step,choice)=>{globalThis.visitSteps.push([step,performance.now(),choice])}
document.addEventListener('click',e=>{
 if(shortcuts.open&&!shortcuts.contains(e.target)){
  shortcuts.open=false
  // Closing the choices over a rolling film must not launch a trip.
  if(e.target.id==='film'||e.target.closest('#readyCue'))e.stopPropagation()
 }
},true)
const assets={},key='paper96-boat'
let cutouts,lettering,moving,shownName,flying=false,fromPause=false,caller
let kit={model:firstBoat,...kitBoats[firstBoat].stock,top:'Navy'}
try{
 let data=JSON.parse(localStorage.getItem(key))
 if(!data){
  // Players moving from the original launch may only have a saved rig.
  const rig=JSON.parse(localStorage.getItem('shrimpin96.rig'))
  const skipper=JSON.parse(localStorage.getItem('shrimpin96.skipper.v1'))
  if(rig||skipper)data={model:rig?rig.model??original:firstBoat,hull:skipper?.hull,
   power:Number(rig?.hp),top:rig?.canopy,callsign:skipper?.name,shirt:skipper?.shirt,
   flag:rig?.flag,decal:skipper?.decal,cooler:rig?.cooler}
 }
 if(data){
  // Saves from before the choice, or from a newer build, get the 190.
  kit.model=kitChoices.model.includes(data.model)?data.model:original
  Object.assign(kit,kitBoats[kit.model].stock)
  for(const k of ['hull','power','top'])if(choicesFor(k,kit).includes(data[k]))kit[k]=data[k]
 }
 for(const k of ['callsign','shirt','flag','decal','cooler'])if(typeof data?.[k]==='string')kit[k]=data[k]
}catch{}
let practiceBookmark=params.has('solo')&&['ebb','slack','flood','trip'].includes(params.get('tide'))?params.get('tide'):null
const route=location.hash.slice(1)||params.get('view')||(practiceBookmark?'0':'title')
const direct=['rig','loadout'].includes(route)
const demo=route==='helm'
// Jump straight into the same on-water actions from a bookmarked view.
let demoAction=demo?new Map([['fish','openRod'],['photo','openLens'],['shrimp','fish'],['map','overhead']]).get(params.get('activity')):null
const initial=ports.findIndex(p=>p[2]===(demo?1:route?Number(route):-1))
const state={screen:direct?'loadout':initial<0?'title':'landing',n:Math.max(initial,0),kit:{...kit},returnTo:'title'}
const atCover=()=>state.screen==='title'
const recording=document.head.querySelector('meta[name="no-recordings"]')?'':new URL('shrimply-happy.m4a',import.meta.url).href
let asked=false,ready=false,active=false,locked=false,requested=demo?'helm':false,inTrip=false
let picked,ownKit,borrowed
let magazine,dim,aperture,api,raf,drag,tapLock=0
let playhead=0,previous=0,audible=false,warming,rolling=false
// Watch the film's first few seconds before it can be touched to play.
const tooSoon=()=>!reduced.matches&&playhead<4
function soundLabel(on){
 audible=on
 const button=$('introAudio')
 if(!button)return
 if(!recording)button.style.display='none'
 const muted=early.film?early.muted:!!api?.music?.muted
 const prompt=$('readyCue')
 if(prompt){
  const verb=matchMedia('(pointer: coarse)').matches?'Tap':'Click'
  const hint=verb+(!recording?' to start':muted?' to start without sound':' to start with sound')
  prompt.dataset.hint=hint
  prompt.setAttribute('aria-label','Ready? '+hint)
 }
 // A phone can take seconds to start the song. That isn't a refusal.
 const refused=rolling&&!on&&!api?.music?.starting||early.on&&!on
 button.setAttribute('aria-label',muted?'Unmute audio':refused?'Enable audio':'Mute audio')
 button.dataset.playing=String(on)
 button.dataset.muted=String(muted||refused)
}
function playIntro(from){
 if(!recording)return
 if(rolling&&ready&&atCover()&&!root.classList.contains('dawn')&&$('problem').hidden){
  api.music?.open(recording,soundLabel,from)
 }
}
// Retry an interrupted playback on a later gesture, never before the film.
function unlockSong(e){
 if(!recording)return
 if(!rolling||audible||!ready||inTrip||e.target.closest('#introAudio,#problem'))return
 api.music?.unlock?.(playhead)
}
menu.addEventListener('click',unlockSong,true)
function showCredits(e){
 if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return
 e.preventDefault()
 const page=document.createElement('iframe')
 page.title='Credits and sources'
 page.src=e.currentTarget.href
 creditsPage.append(page)
 // The hidden reel stops updating the throttle. Quiet its looping
 // sounds until the first visible frame, leaving the song running.
 api.quietReel?.()
 creditsPage.showModal()
 creditsPage.onclose=()=>{page.remove();redraw()}
}
$('closeCredits').onclick=()=>creditsPage.close()
// A drawing with its word below. Each letter is one frame of a picture as big
// as the word, so CSS can bounce them in turn without waking the page.
function dress(button,title){
 const icon=new Image(),word=document.createElement('span'),count=title.replace(' ','').length
 icon.src=coverFile('icons',title);icon.alt=title;icon.draggable=false
 word.setAttribute('aria-hidden','true')
 word.style.setProperty('--n',count)
 for(let i=0;i<count;i++){
  const letter=document.createElement('i')
  letter.style.setProperty('--i',i)
  letter.style.backgroundImage=`url(${coverFile('words',title)})`
  word.append(letter)
 }
 button.append(icon,word)
}
dress($('longWay'),'Free Roam')
// The logo is one picture with a piece for each letter, moved the same way.
function hangLogo(picture){
 const [W,H,tall]=titleSheet,at=(n,all)=>n/all*100+'%'
 const piece=([x,y,w,h,left,top],i)=>{
  const part=document.createElement(i<titleCuts.length-1?'i':'b')
  part.style.setProperty('--i',i)
  Object.assign(part.style,{left:at(left,W),top:at(top,tall),width:at(w,W),height:at(h,tall),
   backgroundImage:`url(${picture.src})`,backgroundSize:at(W,w)+' '+at(H,h),backgroundPosition:at(x,W-w)+' '+at(y,H-h)})
  return part
 }
 $('logo').replaceChildren(piece([0,0,W,tall,0,0],titleCuts.length),...titleCuts.map(piece))
}
// The choices work from the first second. A tap while the creek is still loading
// is kept, and the loading that only the film needs is skipped.
quick.prepend(...quickPlays.map(play=>{
 const button=document.createElement('button')
 button.type='button';button.id='play-'+play.id
 dress(button,play.title)
 button.onclick=()=>pick(play)
 return button
}))
$('longWay').onclick=()=>pick(null)
function pick(play){
 if(locked||!atCover()||!$('problem').hidden)return
 reach('choice',play?play.title.toLowerCase():'roam')
 endEarly()
 picked=play?{...play}:{roam:true}
 // The game reads this before its first frame.
 sea.toggleAttribute('data-tapped',!!play)
 // The others fade. The film's loading line already says how far along it is.
 for(const button of quick.children){
  const chosen=button.id===(play?'play-'+play.id:'longWay')
  button.toggleAttribute('data-picked',chosen)
  button.setAttribute('aria-pressed',chosen)
 }
 label(play?play.title:titles.loadout)
 // Through the saved trip question, if the artwork has kept it waiting.
 if(ready)openScene()
}
function unpick(){
 picked=null
 sea.removeAttribute('data-tapped')
 for(const button of quick.children){
  button.removeAttribute('data-picked')
  button.removeAttribute('aria-pressed')
 }
}
// A borrowed boat is never saved over the visitor's own. Everything else they
// change on that trip is, and so is a different boat they pick instead.
function saveKit(){
 if(ownKit&&kit.model===borrowed){
  const {model,hull,power,top}=ownKit
  ownKit={...kit,model,hull,power,top}
 }else ownKit=null
 try{localStorage.setItem(key,JSON.stringify(ownKit??kit))}catch{}
}
function borrowBoat(loan){
 ownKit??={...kit};borrowed=loan.model
 Object.assign(kit,loan)
}
function returnKit(){
 if(ownKit)kit=ownKit
 ownKit=null
}
// The cover holds the game in a window of another size than the screen. An
// iPhone can show a frame from the old size after a change, so make it under
// the cover and let it reach the screen first.
async function fillScreen(){
 sea.style.cssText=''
 for(let i=0;i<2;i++)await painted()
}
// A page the game hasn't drawn before needs shaders first. Show it at once with
// the sunrise in its window, and the picture when it's ready. Everything on the
// page works meanwhile.
let fitting=null
// A plan that needs another game than the one that is loaded. The landings can be
// picked at once, with the sunrise in their window. A tap on Launch is kept until the game is ready,
// and the loading that only the film needs is skipped.
let filmSkipped=false
function pickAhead(){
 stopWarming()
 endEarly()
 filmSkipped=true
 fitting={ahead:true}
 // The game reads this before its first frame.
 if(!ready)sea.setAttribute('data-tapped','')
 sea.classList.add('covered')
 root.classList.remove('dawn')
 root.classList.add('fitting','daybreak')
 $('sunrise').hidden=true
 $('loader').hidden=$('daybreak').hidden=false
}
// Back to the film, which still has its own loading to do.
function backToSunrise(){
 filmSkipped=false;fitting=null
 sea.removeAttribute('data-tapped')
 sea.classList.add('covered')
 root.classList.remove('fitting')
 root.classList.add('dawn','daybreak')
 $('sunrise').hidden=$('daybreak').hidden=false
 $('loader').hidden=true
 shown=0
 if(ready)stage('ready')
 else{report();progress()}
 // Back from a landing opens the plan again, as it does later on.
 if(planning){planning=false;planTrip()}
}
function stopWarming(){
 const film=warming
 warming=null
 try{film?.return()}catch(error){console.warn(error)}
}
function waitFor(picture){
 const early=root.classList.contains('dawn'),going=!!fitting
 fitting=picture
 sea.classList.add('covered')
 root.classList.add('fitting','daybreak')
 $('daybreak').hidden=false
 place($('daybreak'),aperture)
 stage('trip')
 if(!early&&!going){light(0);$('morning').getBoundingClientRect()}
 light(.985,20)
 const done=()=>{if(fitting===picture)showWater()}
 picture.then(done,error=>{console.warn('This page will link on demand',error);done()})
}
function showWater(){
 fitting=null
 root.classList.remove('fitting')
 sea.classList.remove('covered')
 stage('done')
 redraw()
}
// The turn after a frame. A busy iPhone may keep drawing while a timer waits, so
// the next frame will do as well.
const painted=()=>new Promise(resolve=>requestAnimationFrame(()=>{
 setTimeout(resolve,0);requestAnimationFrame(resolve)
}))
// A tap to leave ends on the water or with a way to try again. Whatever gets
// stuck in between, this many seconds with the page in view are enough. The
// game stops waiting for shaders after 50 of them, and a warm iPhone can need
// more for the frames around that. Frames and a timer both count, in case one of
// them stops.
const patience=Math.max(1,Number(params.get('patience'))||100)
let leaving=null
function leave(){
 arrive()
 const trip=leaving={since:performance.now()}
 let spent=0,last=performance.now()
 const seen=()=>{last=performance.now()}
 function check(){
  const now=performance.now()
  if(!document.hidden)spent+=now-last
  last=now
  if(spent>patience*1000)tripFailed(new Error('The trip did not start in '+patience+' seconds'))
 }
 const timer=setInterval(check,1000)
 let tick=requestAnimationFrame(function step(){
  tick=requestAnimationFrame(step);check()
 })
 document.addEventListener('visibilitychange',seen)
 trip.end=()=>{
  clearInterval(timer);cancelAnimationFrame(tick)
  document.removeEventListener('visibilitychange',seen)
 }
 return trip
}
function arrive(){leaving?.end();leaving=null}
// A step that comes back after the notice must not start the trip under it.
function still(trip){if(leaving!==trip)throw new Error('This trip was given up')}
async function setOff(){
 const {roam,id,port,boat}=picked
 // Whatever the film still had to prepare can wait for a visitor who wants it.
 warming=null
 if(roam){
  $('loader').hidden=true
  unpick();requested=false
  change('loadout')
  if(!fitting)stage('done')
  uncover()
  return
 }
 locked=true
 // Under the sunrise the light keeps climbing until the boat is ready.
 const early=root.classList.contains('dawn')
 if(early){
  stage('trip')
  // Nothing shows yet, so let the game prepare at its full size.
  sea.style.cssText=''
 }
 const trip=leave()
 // Paint the picked button before the first helm frame holds the page.
 await painted()
 try{
  still(trip)
  if(boat){
   // Borrowed for this trip. The visitor's own boat stays saved.
   borrowBoat({model:boat,...kitBoats[boat].stock})
   Object.assign(kit,api.fit(kit))
  }
  const begin=async()=>{
   await fillScreen()
   still(trip)
   if(early)stage('done')
   uncover();$('loader').hidden=true
   state.n=ports.findIndex(p=>p[2]===port)
   state.screen='landing'
   sea.classList.remove('covered')
   inTrip=true;toGame()
  }
  await (boat?api.rocket(port,driftMode,begin,early):api.mission(id,port,driftMode,begin,early))
 }catch(e){
  if(leaving===trip)tripFailed(e)
 }finally{
  locked=false;unpick()
 }
}
let printed=false,lastSea=0,epoch=0,az=-1.15,changedAt=0
const root=document.documentElement
// The paper and the game load in parallel. The last step waits for both.
const percent=$('percent'),amount=$('amount')
// Preparing shaders takes seconds the first time and next to nothing after that,
// so go by what the last visit to this version needed.
const paceKey='shrimpin96.loading',release=document.querySelector('meta[name=build]')?.content
let learned={}
try{
 const saved=JSON.parse(localStorage.getItem(paceKey))
 if(saved?.release===release)learned=saved.seconds
}catch{}
const touch=matchMedia('(pointer:coarse)').matches,pace=loadPace({touch,learned})
const trace=$('startupTrace'),debug=params.get('debug')==='1'
// On direct links the collapsed report would sit over the Back button.
if(debug)trace.addEventListener('toggle',()=>{
 if(!trace.open&&!atCover())trace.hidden=true
})
let phase,started,stageAt,watch,took={}
function resources(doc){
 try{return doc?.defaultView?.performance.getEntriesByType?.('resource')??[]}
 catch{return []}
}
const scriptCount=()=>resources(sea.contentDocument).filter(r=>r.initiatorType==='script').length
function transfers(label,doc){
 const build=doc.querySelector('meta[name=build]')?.content
 const entries=resources(doc)
 const bytes=entries.reduce((sum,r)=>sum+r.transferSize,0)
 const size=Number.isFinite(bytes)?' · '+(bytes/1e6).toFixed(2)+' MB':''
 return label+(build?' '+build:'')+(entries.length?' · '+entries.length+' resources'+size:'')
}
// Under the recording the last step is most of the wait. Count what it needs.
const share=()=>Math.round(wheel?.on?35+65*api.aheadPart:Math.min(35,shown))
function report(){
 const files=phase==='boot'?scriptCount():0
 if(files){
  // Count completed files while the module graph loads. No filenames,
  // query strings or player data are collected or sent anywhere.
  pace.reach(files/300)
  progress()
 }
 const label=pace.label()
 const status=label+(files?' · '+files+' scripts':'')
 $('loadPhase').textContent=wheel?.go?'':early.on?shown<100?'You can drive at 100% · '+share()+'% loaded':'You can drive in a moment':early.film?'':!debug&&phase!=='done'?status:''
 if(debug)trace.querySelector('summary').textContent=phase==='done'?'Startup · '+Math.round(performance.now()-started)+' ms':status
}
function stage(name,source){
 const now=performance.now()
 if(debug&&phase&&phase!==name){
  const files=phase==='boot'?scriptCount():0
  const row=Math.round(now-stageAt).toString().padStart(5)+' ms  '+pace.label()+(files?' ('+files+' scripts)':'')
  trace.querySelector('pre').textContent+=row+'\n'
  if(source)trace.querySelector('pre').textContent+='          Map · '+source+'\n'
 }
 // A film that starts over goes back to the start of its own step.
 const again=name==='entry'||pace.place(name)<pace.place(phase)
 if(phase&&!again&&!document.hidden)took[phase]=(now-stageAt)/1000
 stageAt=now;phase=name
 pace.enter(name,now/1000)
 if(again){took={};light(name==='entry'?0:pace.done)}
 if(name==='done'){
  clearInterval(watch)
  remember()
  if(debug){
   const doc=game(),c=doc.getElementById('view')
   const renderer={f:'WebGL 2',g:'WebGPU'}[doc.documentElement.dataset.renderer]
   trace.querySelector('pre').textContent+=(renderer||'Preview')+' · '+c.width+' × '+c.height+
    '\n'+transfers('Cover',document)+'\n'+transfers('Game',doc)+'\nTransfers exclude worker downloads'
  }
 }
 report();progress()
}
// Only a whole start says how long the steps take. After the first one most of the
// shaders are saved, and getting them ready takes about a quarter of the time.
function remember(){
 const {draw,ready:paint,title}=took
 took={}
 if(!draw||!paint||!title)return
 try{localStorage.setItem(paceKey,JSON.stringify({release,seconds:{draw,ready:learned.ready?paint:paint/4,title}}))}catch{}
}
let printing=1,shown=0,counting=0,aimed=0
// The first drawing can stop the page for seconds. Send the light on in one long
// transition, which the browser carries on by itself.
function light(t,seconds=0,curve='linear'){
 const time=reduced.matches?'0s':seconds+'s'
 for(const [id,opacity,transform] of [
  ['morning',Math.max(0,(t-.1)/.9),''],['sunGlow',.85*t*t,`scale(${.3+.7*t})`],
  ['sunLine','',`scaleX(${t})`],['spark','',`translateX(${t*100}%)`]
 ])Object.assign($(id).style,{transition:`transform ${time} ${curve},opacity ${time} ${curve}`,opacity,transform})
}
function lightAt(){
 const {transform}=getComputedStyle($('sunLine'))
 return transform==='none'?0:new DOMMatrix(transform).a
}
function brighten(){
 const now=performance.now()
 aimed=now
 if(reduced.matches)return light(pace.done)
 if(phase==='done')return light(1,.25)
 const {goal,seconds,curve}=glide(lightAt(),pace.ahead(now/1000))
 light(goal,seconds,curve)
}
let aimedAt
function progress(){
 const target=phase==='done'&&!printing?100:Math.min(99,Math.round(100*pace.done))
 // Aim again at every step, and in a long one about once a second.
 if(phase!==aimedAt||performance.now()-aimed>900)brighten()
 aimedAt=phase
 // A busy frame can skip every animation tick between two messages.
 // Paint the bulk of each new milestone immediately and ease the rest.
 const from=Math.max(shown,target-4),began=performance.now()
 cancelAnimationFrame(counting)
 function count(now){
  const t=reduced.matches?1:Math.min(1,Math.max(0,now-began)/(target===100?150:370))
  shown=Math.max(shown,Math.round(from+(target-from)*t*(2-t)))
  if(percent.textContent!==shown+'%'){
   percent.textContent=amount.textContent=shown+'%'
   if(early.on)report()
  }
  if(shown<target)counting=requestAnimationFrame(count)
  // A launch right after this keeps its own sunrise.
  else if(target===100)counting=requestAnimationFrame(reveal)
 }
 count(began)
}
// On a phone that is still loading after ten seconds, a recording of the film can
// start before the game can draw it. The game takes over within two seconds.
const early={film:null,on:false,muted:false,cut:undefined}
// The notice on screen only says that the load is slow.
let tardy=false
// The build says whether it has a recording.
const mayRecord=()=>$('early').hasAttribute('data-film')&&matchMedia('(pointer: coarse)').matches
async function offerEarly(){
 const loading=()=>root.classList.contains('dawn')&&atCover()&&!picked&&!requested&&!reduced.matches&&($('problem').hidden||tardy)
 if(!mayRecord()||!loading())return
 // While the game's own files arrive, more of them would only slow it down.
 if(pace.place(phase)<pace.place('world'))return void setTimeout(offerEarly,500)
 try{
  const {firstFilm}=await import('./first-film.js')
  const film=await firstFilm({song:recording,box:$('early'),wanted:loading})
  if(!film)return
  if(!loading())return film.stop()
  // It replaces the notice about a slow load, however late it is.
  if(tardy){hideNotice();$('loader').hidden=false}
  early.film=film
  root.classList.add('early');report()
  if(active)compose()
  if(ready&&asked&&!savedTrip.open)getWheel()
  // The game reads this before its first frame.
  else if(!ready)sea.setAttribute('data-tapped','')
 }catch(error){console.info('No recorded film',error)}
}
setTimeout(offerEarly,1000*(Number(params.get('early'))||10))
// Under the recording the game's own film isn't needed. Get the view ready that
// Play Now opens instead, afloat at the first landing.
let wheel=null
async function getWheel(){
 if(wheel||!root.classList.contains('dawn')||!atCover()||picked)return
 const mine=wheel={}
 clearTimeout(waited)
 stopWarming()
 filmSkipped=true
 stage('trip')
 // Nothing shows yet, so let the game prepare at its full size.
 sea.style.cssText=''
 try{
  const ahead=api.ahead(ports[0][2],driftMode)
  mine.on=true
  const count=setInterval(report,250)
  const go=await ahead.finally(()=>clearInterval(count))
  if(wheel!==mine)return
  mine.go=go
  reach('ready')
  report()
  if(active)compose()
 }catch(error){if(wheel===mine){wheel=null;openingFailed(error)}}
}
async function takeReady(){
 const {go}=wheel
 reach('choice','play')
 locked=true
 const trip=leave()
 await painted()
 try{
  await go(async()=>{
   await fillScreen()
   still(trip)
   uncover();$('loader').hidden=true
   state.n=0;state.screen='landing'
   sea.classList.remove('covered')
   inTrip=true;toGame()
  })
 }catch(e){
  if(leaving===trip)tripFailed(e)
 }finally{locked=false;wheel=null}
}
function startEarly(){
 if(early.on)return
 clearTimeout(timer)
 early.on=true
 reach('tap')
 early.film.start(early.muted,soundLabel)
 report();compose()
}
function endEarly(){
 if(!early.film)return
 if(!locked)wheel=null
 early.film.stop()
 early.film=null;early.on=false
 root.classList.remove('early')
 // Without it, a slow load has to say so again.
 if(!ready&&$('problem').hidden){clearTimeout(timer);timer=setTimeout(slow,30000)}
 // What it had to say about loading is no longer true.
 if(phase)report()
 if(active&&root.classList.contains('dawn'))compose()
}
// The game is ready. Draw the picture for a moment from now under the recording,
// and change over when the song gets there.
function handOver(){
 const t=early.film.time()
 if(early.cut===undefined||t>early.cut+.1){
  const output=early.film.lend()
  if(output)api.music.prepare(output)
  early.cut=early.film.change()
  api.show(early.cut,0,true)
  return false
 }
 if(t<early.cut-.02)return false
 const given=early.film.handOver()
 playhead=early.cut;previous=0;rolling=true
 early.film=null;early.on=false
 if(given)api.music.join(given,soundLabel,playhead)
 else if(early.muted&&!api.music.muted)api.music.toggle()
 root.classList.remove('early')
 uncover()
 // The song wasn't playing. Start it where the film is, or it would pull the
 // film back to the top.
 if(!given)playIntro(playhead)
 return true
}
function uncover(){
 if(!root.classList.contains('dawn'))return
 if(ready)reach('ready')
 endEarly()
 root.classList.remove('dawn')
 $('sunrise').hidden=true
 if(active)compose()
 loadRest()
}
// Sounds and the film's song wait until the first picture has been drawn, so
// they can't hold it up. A trip asks for its own sounds from its first frame.
function loadRest(){
 if(!ready||root.classList.contains('dawn'))return
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  if(inTrip||picked)return
  api.shown()
  if(atCover())api.music.buffer()
 }))
}
function reveal(){
 $('loader').hidden=true
 if(!root.classList.contains('dawn'))return
 if(early.on){
  if(!handOver())requestAnimationFrame(reveal)
  return
 }
 // Hold the opening frame until PLAY. That tap also lets the browser play sound.
 rolling=false
 playhead=previous=0
 uncover()
}
function failed(message='A game file didn’t load. Check your connection and try again.',waiting=false){
 clearTimeout(timer);clearInterval(watch)
 tardy=false
 $('problemText').textContent=message
 $('problem').hidden=false
 $('problem').toggleAttribute('data-waiting',waiting)
 $('loader').hidden=true
 // A landing can still be picked while a slow load goes on.
 keys.inert=!waiting||requested||!fitting?.ahead
 // A slow load can still finish, so keep the visitor's choice and the sunrise.
 // Under it the film gets ready before PLAY, as on any other load.
 if(waiting&&(root.classList.contains('dawn')||fitting?.ahead))return
 if(!waiting)unpick()
 // Uncovering Retry must neither start the score nor leave it playing.
 api?.music?.fadeOut(0)
 uncover()
}
// A choice made under a notice starts the wait again.
function hideNotice(){
 clearTimeout(timer)
 tardy=false
 $('problem').hidden=true;keys.inert=false
 if(ready)return
 timer=setTimeout(slow,30000)
 clearInterval(watch);watch=setInterval(report,200)
}
function slow(){
 // The recording can be played meanwhile, and says how far the game is.
 if(early.film)return
 failed('Still loading. You can keep waiting or try again.',true)
 tardy=true
}
let timer=setTimeout(slow,30000)
// One dropped file, or graphics that the page before this one still held, ends a
// load that would work a moment later. Load the game's frame once more before
// saying so. The sunrise, the recording and the visitor's choice stay as they are.
let secondTry=false,between
function tryAgain(reason){
 if(secondTry)return false
 secondTry=true
 console.info('Loading the game once more. '+reason)
 const page=game(),load=between=started
 oldPage=page&&new WeakRef(page)
 stage('entry')
 // Leave the first game now, so a phone needn't hold two.
 sea.contentWindow.location.replace('about:blank')
 setTimeout(()=>{
  between=null
  // The planner can have opened another game meanwhile.
  if(load!==started)return
  hideNotice()
  $('loader').hidden=root.classList.contains('dawn')
  sea.contentWindow.location.replace(sea.src)
 },1000)
 return true
}
sea.addEventListener('load',()=>{
 if(ready||between===started)return
 const waterDoc=game()
 if(waterDoc?.URL==='about:blank')return
 const help=waterDoc?.getElementById('launchHelp')
 if(!help){if(!tryAgain('No page'))failed();return}
 let trying=false
 const error=()=>{
  if(help.hidden||ready||trying)return
  // A file failure, a refused device and a slow launch have different
  // remedies. Mirror the water page without copying any interactive HTML.
  const title=waterDoc.getElementById('startTitle').textContent
  if(['The game didn’t load','Graphics couldn’t start'].includes(title)&&(trying=tryAgain(title)))return
  if(!help.classList.contains('managed'))failed()
  // Lost graphics usually come back by themselves. Until that takes too long
  // the sunrise can stay up, and the visitor's choice is still wanted.
  else if(title!=='Still loading'&&title!=='Graphics paused')failed(title+'. '+waterDoc.getElementById('startDetail').textContent,title==='Graphics are still paused')
 }
 new MutationObserver(error).observe(help,{attributes:true,attributeFilter:['hidden'],childList:true,subtree:true})
 error()
})
const reducedTime=()=>reduced.matches?0:(performance.now()-epoch)/1000
const center=box=>[box.x+box.w/2,box.y+box.h/2]
const place=(node,{x,y,w,h})=>Object.assign(node.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'})
const game=()=>sea.contentDocument
const label=word=>{$('spoken').textContent=word}
// The optional fields edit the same draft as the printed choices.
const details=$('rigDetails'),form=$('extras')
function openDetails(){
 if(!ready)return
 const fields=game().getElementById('quickStart').elements
 for(const k of ['hp','shirt','flag','cooler','decal']){
  const select=form.elements[k]
  select.replaceChildren(...[...fields[k].options].filter(o=>!o.disabled).map(o=>new Option(o.text,o.value)))
  select.value=fields[k].value
 }
 form.elements.callsign.value=fields.callsign.value
 $('detailsNote').textContent=''
 details.showModal()
}
$('discardDetails').onclick=()=>details.close()
form.onsubmit=e=>{
 e.preventDefault()
 const {hp,...extra}=Object.fromEntries(new FormData(form))
 const next={...state.kit,...extra,power:Number(hp)}
 const error=api.equip(next)
 if(error){$('detailsNote').textContent=error;api.equip(state.kit);return}
 state.kit=next
 details.close();compose()
}
// Every new trip follows the tide. A dated solo practice link can
// still hold the clock at a particular phase, with drift enabled.
let driftMode='on'
// A reload, an update or a stopped game can leave a solo trip behind. Ask
// before a landing opens, because launching clears the record.
const savedTrip=$('savedTrip')
savedTrip.oncancel=e=>e.preventDefault()
function closeOffer(){
 savedTrip.onclose=null
 savedTrip.close()
}
function ago(ms){
 const minutes=Math.max(1,Math.round(ms/60000)),hours=Math.round(minutes/60)
 return minutes<60?minutes+' min ago':hours<36?hours+' h ago':Math.round(hours/24)+' days ago'
}
function offerTrip(next){
 const saved=api.savedTrip
 if(!saved)return false
 $('savedNote').textContent=[saved.place,saved.shrimp+' shrimp aboard',ago(Date.now()-saved.at)].join(' · ')
 $('freshTrip').onclick=()=>{closeOffer();api.dropTrip();next()}
 $('resumeTrip').onclick=()=>{
  closeOffer()
  reach('choice','resume')
  // A helm link or an early Launch must not start a new trip over this one.
  requested=false;demoAction=null;unpick()
  // The plan can be open already, and would cover the helm.
  if(planner.page.open)planner.page.close()
  try{
   state.n=Math.max(0,ports.findIndex(p=>p[2]===saved.port))
   if(!inTrip)change('landing')
   inTrip=true
   uncover();$('loader').hidden=true
   toGame()
   if(!api.resumeTrip())throw Error('Saved trip unavailable')
  }catch(e){
   console.warn(e)
   unfold()
   active=inTrip=false
   sea.inert=true;sea.tabIndex=-1
   if(aperture)place(sea,aperture)
   failed('Couldn’t resume this trip. Try again.')
  }
 }
 // A second Back or Escape can close a dialog without asking. Only the two
 // buttons lead on from here, so put the question back.
 savedTrip.onclose=()=>savedTrip.showModal()
 savedTrip.showModal()
 // The opening waits for this answer, so a controller has to work here first.
 if(pads().some(Boolean))watchPad()
 return true
}
function greet(){
 // A graphics restart reloads only the game. It should neither request
 // the title again nor override a sound choice made at the helm.
 delete sea.dataset.song
 // Only mirror display choices. The water document's fleet, paper and
 // solo flags belong to its route and must never escape to the cover.
 const current=new URLSearchParams(sea.contentWindow.location.search)
 const before=params.toString()
 for(const field of ['renderer','skipper','angler']){
  if(current.has(field))params.set(field,current.get(field))
  else if(field!=='renderer')params.delete(field)
 }
 if(params.toString()!==before)history.replaceState(history.state,'',location.pathname+(params.size?'?'+params:'')+location.hash)
 api=sea.contentWindow.firstLight;ready=true
 if(!picked)sea.removeAttribute('data-tapped')
 loadRest()
 pad=null
 if(!inTrip)stage('ready')
 driftMode='on'
 if(practiceBookmark&&api.canPractice){
  const choice=Array.from(game().getElementById('launchDrift').options).find(option=>
   option.text.toLowerCase().startsWith(practiceBookmark+' ·'))
  if(choice)driftMode=choice.value
  practiceBookmark=null
 }
 if(active&&state.screen==='landing')compose()
 api.edit=editRig
 api.syncRig=changes=>{
  Object.assign(kit,changes)
  saveKit()
 }
 api.newTrip=()=>act('newTrip')
 // The trailer is still part of departure. Return to the same landing
 // without reloading the creek, replaying the title or rolling a new rig.
 api.chooseLanding=()=>{
  inTrip=requested=fromPause=false
  sea.tabIndex=-1;sea.inert=true;menu.hidden=false
  change('landing')
  window.focus()
  $('launch').focus({preventScroll:true})
 }
 Object.assign(kit,api.fit(kit))
 // Changing renderer restarts just the game frame. Its boot screen freezes
 // the boat for the paper windows, which are already closed during a trip.
 asked=false
 if(inTrip&&menu.hidden){
  asked=true
  const sail=()=>{
   api.sail(ports[state.n][2]);toGame()
   if(demo&&current.get('crewView')==='cast'&&params.get('activity')==='shrimp')game().getElementById('fish').click()
  }
  if(!offerTrip(sail))sail()
  return
 }
 if(active||picked)openScene()
}
window.addEventListener('message',e=>{
 // The game being replaced can still speak up until the new page arrives.
 if(e.origin!==location.origin||e.source!==sea.contentWindow||game()===oldPage?.deref())return
 if(e.data==='creek-ready')greet()
 else if(!ready&&e.data?.type==='creek-progress'){
  if(pace.place(e.data.stage)>pace.place(phase))stage(e.data.stage,e.data.source)
 }
})
// Whether the loaded game is the fleet's. A plan can change that without loading.
let oldPage=null,inFleet=false
function loadWater(opening){
 rolling=audible=false
 // Only the hosted play cover has the fleet capability. The original
 // preview, shared solo bookmarks and offline studies never opt in.
 const fleet=canJoin&&!params.has('solo')&&(plan?.multiplayer??true)
 const path=fleet?'/v2/play/water/index.html?paper':
   sea.hasAttribute('data-fleet')?'/v2/water/index.html?solo&paper':'water/index.html?solo&paper'
 const target=new URL(path,document.baseURI)
 if(opening&&recording)sea.dataset.song=recording
 if(fleet&&(plan?.multiplayer||params.has('online')))target.searchParams.set('online','')
 const renderer=params.get('renderer')
 if(['auto','webgpu','webgl2'].includes(renderer))target.searchParams.set('renderer',renderer)
 if(['on','off'].includes(params.get('specimens')))target.searchParams.set('specimens',params.get('specimens'))
 if(params.get('programs')==='together')target.searchParams.set('programs','together')
 if(/^(on|off|\d{1,2})$/.test(params.get('tidy')))target.searchParams.set('tidy',params.get('tidy'))
 if(/^(off|\d{1,4})$/.test(params.get('rest')))target.searchParams.set('rest',params.get('rest'))
 if(params.get('sky')==='classic')target.searchParams.set('sky','classic')
 // Switches that compare Fidelity's looks, read by the game itself.
 for(const look of [
  'looks',
  'native',
  'bodycam',
  'picture',
  'haze',
  'salt',
  'age',
  'ice',
  'shell',
  'reflections',
  'tracks',
  'plankton',
  'ripples',
  'gusts',
  'splash',
  'backlight',
  'spraylight',
  'foam',
  'rolling',
  'swash',
  'cumulus',
  'squall',
  'sheet',
  'midges',
  'rig',
  'creek',
  'finder',
  'plotter',
  'mud',
  'sand',
  'reef',
  'lap',
  'slap',
  'waterline',
  'floatwake',
  'foliage',
  'crowns',
  'lights',
  'patrol',
  'docks',
  'helmwear',
  'windshield',
  'cockpit',
  'fiberglass',
  'relief',
  'hull',
  'castfocus',
  'wildfocus',
  'lens',
  'contact',
  'sunlight',
  'steady'
 ])if(params.has(look))target.searchParams.set(look,params.get(look))
 for(const field of ['skipper','angler']){
  const name=params.get(field)
  if(name!==null)target.searchParams.set(field,['earl','slick','biscuit'].includes(name)?name:'original')
 }
 for(const field of ['cap','shades'])if(['0','1'].includes(params.get(field)))target.searchParams.set(field,params.get(field))
 if(!fleet&&demo&&['cast','drive'].includes(params.get('crewView')))target.searchParams.set('crewView',params.get('crewView'))
 started=performance.now();phase=null
 trace.hidden=!debug;trace.open=debug
 trace.querySelector('pre').textContent=''
 stage('entry')
 watch=setInterval(report,200)
 // A page that failed to load has no document to remember.
 const last=game()
 oldPage=last&&new WeakRef(last)
 inFleet=fleet
 sea.src=target.href
}
// The hosted planner keeps both choices after a solo reload. Only submitting
// a multiplayer plan removes the solo flag. Dedicated solo pages have no fleet.
const canJoin=sea.hasAttribute('data-fleet')&&params.get('ui')!=='v2'
// Remember only the choices for this history entry. Names stay out of URLs.
let plan=history.state?.tripPlan,planning=!!plan&&state.screen==='landing'
if(plan)sea.dataset.voice=plan.voice?'on':'off'
// A plan changes the solo flag for its own trip. This is how the page was opened.
const openedSolo=history.state?.openedSolo??params.has('solo')
function dropPlan(){
 plan=null;planning=false;delete sea.dataset.voice
 if(canJoin&&params.has('solo')!==openedSolo){
  if(openedSolo)params.set('solo','')
  else params.delete('solo')
 }
}
const planner=tripPlanner(kitChoices.hull,kitBoats,choice=>{
 const current=new URL(sea.src),loading=root.classList.contains('dawn')
 // A second load fills a phone's memory while the first game is still in it.
 if(canJoin&&ready&&inFleet!==choice.multiplayer&&api.alone(!choice.multiplayer)){
  inFleet=choice.multiplayer
  // A solo trip kept on this phone is offered as the solo page would.
  asked=false
 }
 const needsJoin=choice.multiplayer&&!current.searchParams.has('online')&&(!ready||api.canPractice)
 plan={multiplayer:choice.multiplayer,voice:choice.voice}
 if(canJoin){
  if(choice.multiplayer)params.delete('solo')
  else params.set('solo','')
 }
 planning=true
 sea.dataset.voice=choice.voice?'on':'off'
 if(kit.model!==choice.model){
  kit.model=choice.model
  kit.power=kitBoats[kit.model].stock.power
 }
 kit.hull=choice.hull
 if(choice.multiplayer)kit.callsign=choice.callsign
 saveKit()
 // Keep the loaded game when we can. While it still loads, a solo trip gets
 // the page that never asks for a room or a microphone.
 if(inFleet!==choice.multiplayer||needsJoin){
  stopWarming()
  ready=false;api=null
  clearInterval(watch)
  shown=0
  pickAhead()
  loadWater(false)
  hideNotice()
 }else{
  if(loading)pickAhead()
  if($('problem').hasAttribute('data-waiting'))hideNotice()
  if(ready)Object.assign(kit,api.fit(kit))
 }
 change('landing')
})
// Back from a landing whose water was loaded again finds the film not started.
// Closing the planner is a tap too, so it starts the film as Ready? does.
planner.page.addEventListener('close',startFilm)
$('closePlan').addEventListener('click',startFilm)
function startFilm(){
 if(!ready||rolling||!atCover()||root.classList.contains('dawn'))return
 reach('tap')
 rolling=true;playhead=previous=0
 playIntro()
 compose()
}
function planTrip(){
 if(!locked&&!picked&&$('problem').matches('[hidden],[data-waiting]')){
  reach('choice','plan')
  planner.open(kit,canJoin,plan,lettering?.sheet)
 }
}
loadWater(atCover())
function frame(now){
 raf=0
 if(menu.hidden||document.hidden||!active||creditsPage.open)return
 if(inkChanged&&!locked){
  try{printSheet()}catch(error){return openingFailed(error)}
 }
 const t=reducedTime()
 // Keep the ink at display resolution and reuse it between page changes.
 // The water and title reel can spend the intervening frames on motion.
 if(magazine&&!printed){
  try{
   magazine.draw(now,true)
   if(sheet.hidden){sheet.hidden=false;paper.hidden=true}
  }catch{flatPaper()}
  printed=true
 }
 const title=atCover()&&rolling&&!reduced.matches
 const waiting=root.classList.contains('dawn')
 if(waiting&&warming){
  let step
  // The light moves by itself meanwhile, so a computer can do a few steps in one
  // go. One that only looked whether something is ready ends the turn.
  const from=performance.now()
  try{
   for(let before=from,after;;before=after){
    step=warming.next();after=performance.now()
    if(step.done||touch||after-from>30||after-before<1)break
   }
  }catch(error){return openingFailed(error)}
  if(!step.done){
   // First its shaders, then one drawing of each view.
   if(step.value>0&&phase==='ready')stage('title')
   pace.reach(phase==='ready'?api.linked:step.value)
   progress();request();return
  }
  warming=null
  stage('done')
 }
 // Show the film on every refresh up to 100 Hz and every other one above.
 if(ready&&!waiting&&!fitting&&!locked&&(!atCover()||rolling||!lastSea)&&(now-lastSea>(title?9.5:31)||!lastSea||drag)){
  const pan=state.screen!=='loadout'?0:az+(reduced.matches||drag?0:Math.min(Math.max(0,t-changedAt-1.5),2)*.065*Math.sin(t*.78))
  if(title){
   // Keep the cuts on the recording, with a silent clock while it's blocked or stalled.
   const dt=previous?Math.min(.16,(now-previous)/1000):0
   playhead=api.music?.follow?.(playhead,dt)??playhead+dt
   previous=now
  }
  if(title&&$('film'))$('film').hidden=tooSoon()
  api.show(title?playhead:atCover()?rolling?api.stillCast:0:t,pan,atCover()&&!rolling)
  lastSea=now
 }
 if(!reduced.matches&&(!atCover()||rolling))request()
}
function request(){
 if(!raf&&!menu.hidden&&!document.hidden)raf=requestAnimationFrame(frame)
}
function redraw(){
 printed=false;lastSea=0
 request()
}
function resize(){
 endName()
 const padding=getComputedStyle($('inset'))
 const [t,b,l,r]=['Top','Bottom','Left','Right'].map(k=>parseFloat(padding['padding'+k])||0)
 const w=innerWidth,h=innerHeight
 root.classList.toggle('cover',atCover()&&!menu.hidden)
 if(!atCover())shortcuts.open=false
 dim={w,h,t:Math.max(5,t),b:Math.max(7,b),l,r,cutouts,lettering,fullBleed:true}
 if(menu.hidden||!active)return
 const W=w+46,H=h+44,ratio=Math.min(Math.max(devicePixelRatio,1.6),3,2450/Math.max(W,H))
 if(paper.width!==Math.round(W*ratio)||paper.height!==Math.round(H*ratio)){
  paper.width=Math.round(W*ratio);paper.height=Math.round(H*ratio)
 }
 if(magazine)try{magazine.resize(w,h)}catch{flatPaper()}
 Object.assign(paper.style,{left:'-23px',top:'-19px',width:W+'px',height:H+'px'})
 compose()
}
async function plate(name){
 const im=new Image()
 im.src='windows/'+name+'.webp'
 await im.decode()
 return im
}
// Request each optional illustration once, from the layout that uses it.
// Paint late arrivals together without replacing a focused key or a drag.
const extras=new Map()
let inkChanged=false
function illustration(name){
 if(!extras.has(name)){
  const page=state.screen
  extras.set(name,null)
  plate(name).then(im=>{
   extras.set(name,im)
   if(active&&page===state.screen&&!menu.hidden){
    inkChanged=true
    redraw()
   }
  },()=>{}) // Keep the base illustration if the extra file is unavailable.
 }
 return extras.get(name)
}
function printSheet(){
 inkChanged=false
 if(state.screen==='loadout')assets.loadout=illustration('loadout')||assets.landing
 const {w,h}=dim,ctx=paper.getContext('2d')
 ctx.setTransform(paper.width/(w+46),0,0,paper.height/(h+44),0,0)
 // The recording can start under the sunrise. Only its own tap works there.
 dim.loading=root.classList.contains('dawn')&&(!early.film||early.on)&&!wheel?.go
 dim.readyCue=atCover()&&!rolling&&!(wheel?.go&&early.on)
 dim.recorded=early.on
 dim.holding=atCover()
 const here=layout(ctx,assets,state,dim)
 magazine?.print()
 return here
}
function compose(){
 const {w}=dim,here=printSheet()
 shownName=here.name
 const focus=document.activeElement?.id
 // The page can be laid out again under a finger, when its art arrives or the
 // browser's bar moves. Keep the button being pressed, or the tap is lost.
 const held=drag&&[...keys.children].find(sign=>sign.id&&sign.id===drag.start)
 for(const sign of [...keys.children])if(sign!==held)sign.remove()
 let kept=!held
 const add=sign=>{
  if(kept)keys.append(sign)
  else if(sign.id!==held.id)held.before(sign)
  else{
   kept=true
   for(const {name,value} of sign.attributes)held.setAttribute(name,value)
   held.disabled=sign.disabled;held.onclick=sign.onclick
   if(sign.id==='launch')held.replaceChildren(...sign.children)
  }
 }
 $('logo').hidden=!here.logo
 if(here.logo)place($('logo'),here.logo)
 if(here.aperture){
  aperture=here.aperture
  if(!wheel)place(sea,aperture)
  if(root.classList.contains('dawn')||fitting)place($('daybreak'),aperture)
  if(early.film)place($('early'),aperture)
  const [x,y]=center(aperture)
  $('loader').style.left=x+'px';$('loader').style.top=y+'px'
 }
 if(here.aperture&&!atCover()){
  const rig=state.screen==='loadout'
  const peek=document.createElement(rig?'div':'button')
  const left=Math.max(dim.l,aperture.x+12),right=Math.min(w-dim.r,aperture.x+aperture.w-12)
  place(peek,{x:left,y:aperture.y+aperture.h*.145,w:right-left,h:aperture.h*.63})
  peek.id='scene'
  peek.setAttribute('aria-label',rig?'Rotate boat on trailer':'Start at '+ports[state.n][0]+'. Swipe to change location.')
  if(rig){
   peek.tabIndex=0;peek.setAttribute('role','slider')
   peek.setAttribute('aria-valuemin','-180');peek.setAttribute('aria-valuemax','180')
   peek.setAttribute('aria-valuenow',Math.round(az*180/Math.PI))
  }else peek.onclick=()=>act('launch')
  add(peek)
 }
 if(here.aperture&&atCover()&&rolling){
  const film=document.createElement('button')
  film.id='film'
  film.setAttribute('aria-label','Take the wheel in this scene')
  film.hidden=tooSoon()
  film.onclick=()=>void takeWheel('film')
  place(film,here.aperture);add(film)
 }
 if(dim.loading&&!atCover())$('openingStatus').removeAttribute('style')
 for(const z of here.zones){
  if(dim.loading&&z.id==='start'){
   place($('openingStatus'),{x:z.x+z.w/2-w/2,y:z.y,w,h:z.h})
   continue
  }
  if(z.id==='credits'){
   const link=document.createElement('a')
   link.id=z.id;link.href='credits.html';link.textContent=z.label
   link.onclick=showCredits
   place(link,z);add(link)
   continue
  }
  const button=document.createElement('button')
  button.id=z.id
  if(['start','plan','readyCue'].includes(z.id))menuLabel(button,z.label,lettering?.sheet)
  if(z.id==='launch'&&shownName){
   // Leave the hit target and subtitle still while the name moves.
   const {image,x,y,w:width,h}=shownName
   image.setAttribute('aria-hidden','true')
   place(image,{x:x-z.x,y:y-z.y,w:width,h})
   button.append(image)
   reactToChoice(button,rollName)
  }
  button.setAttribute('aria-label',z.label)
  if(z.disabled||z.id==='details'&&!ready)button.disabled=true
  button.onclick=()=>act(z.id)
  place(button,z)
  add(button)
 }
 if(!kept)held.remove()
 soundLabel(audible)
 if(focus&&$(focus))$(focus).focus({preventScroll:true})
 menu.setAttribute('aria-label',titles[state.screen])
 redraw()
}
// The film ends its own wait after 75 seconds, or 105 at the most. Should even that
// fail, open the cover from here. It must never keep a visitor from PLAY for good.
const longest=1000*(Number(params.get('longest'))||120)
let waited
function endWait(){
 clearTimeout(waited)
 const getting=warming
 waited=setTimeout(()=>{
  if(warming!==getting||!root.classList.contains('dawn'))return
  console.warn('PLAY opened without waiting for the film')
  warming=null
  try{getting.return()}catch(error){console.warn(error)}
  stage('done');redraw()
 },Math.max(longest-performance.now(),longest/2))
}
function openScene(){
 // Both the printed menu and the water page must be ready. If the menu
 // failed first, a late water page must leave Retry on screen.
 if(pads().some(Boolean))watchPad()
 clearTimeout(timer);$('problem').hidden=true;keys.inert=false;tardy=false
 if(root.classList.contains('dawn'))$('loader').hidden=false
 if(!asked){
  asked=true
  if(offerTrip(openScene))return
 }
 if(picked&&atCover())return void setOff()
 epoch=performance.now();changedAt=0
 let picture
 if(state.screen==='landing'||atCover()){
  if(atCover()){
   // Back can arrive before the water frame finishes reloading. Restore
   // the planner here, once it is safe to fit another rig or switch modes.
   if(planning){planning=false;planTrip()}
   playhead=previous=0
   if(early.film){
    label(titles.title)
    return void getWheel()
   }
   try{
    warming=api.reel(root.classList.contains('dawn')&&!reduced.matches,()=>early.on,mayRecord())
    if(warming)endWait()
    playIntro()
    if(reduced.matches)api.show(rolling?api.stillCast:0,0)
   }catch(error){return openingFailed(error)}
  }else{
   // A helm bookmark sails in this turn. Keep the landing time and
   // reset, but skip the postcard that would never reach the screen. So does
   // a launch that waited for the game, unless it zooms in on the picture.
   const straight=requested&&root.classList.contains('dawn')&&api.steady===false
   picture=api.view(ports[state.n][2],requested!=='helm'&&!straight,driftMode)
   if(straight){
    requested=false
    label(ports[state.n][0]+', '+ports[state.n][1])
    return void launch()
   }
  }
  label(atCover()?titles.title:ports[state.n][0]+', '+ports[state.n][1])
 }else if(state.screen==='loadout'){
  picture=api.park(state.kit,fromPause);$('details').disabled=false
  label(titles.loadout+'. Drag the boat to turn it.')
 }
 // Another page, or the same one again, while the last is still on its way.
 picture??=api.readying
 if(picture)waitFor(picture)
 else if(fitting)showWater()
 else sea.classList.remove('covered')
 redraw()
 if(phase!=='done'&&!warming&&!fitting)stage('done')
 sketchNext()
 if(requested){launch();requested=false}
}
// The film is the game, so nothing loads here. The water fills the page under
// the paper, the trip starts, and the paper flies off over it.
async function takeWheel(how){
 if(!ready||!active||warming||picked||locked||root.classList.contains('dawn'))return
 reach('choice',how)
 if(api.loan)borrowBoat(api.loan)
 if(api.trailering){
  // The film truck is at Live Oak. Use the regular launch warmup and timeout.
  state.n=ports.findIndex(p=>p[2]===0)
  state.screen='landing'
  return launch()
 }
 locked=true
 try{
  sea.style.cssText=''
  const port=api.takeWheel()
  state.n=Math.max(0,ports.findIndex(p=>p[2]===port))
  state.screen='landing';inTrip=true
  sea.inert=false;sea.tabIndex=0
  menu.style.pointerEvents='none'
  if(!reduced.matches)await menu.animate([{opacity:1,transform:'none'},{opacity:0,transform:'scale(1.5)'}],
   {duration:420,easing:'cubic-bezier(.5,0,.9,.6)',fill:'forwards'}).finished
  toGame()
 }catch(e){tripFailed(e)}
 finally{
  locked=false
  menu.style.pointerEvents=''
  for(const motion of menu.getAnimations())motion.cancel()
 }
}
function change(next){
 drag=null
 if(next==='loadout')state.returnTo=inTrip?'pause':'title'
 state.screen=next
 if(debug)trace.hidden=!atCover()
 if(next==='title'&&filmSkipped&&!inTrip)backToSunrise()
 else if(next==='title'&&ready&&!reduced.matches&&!planning)rolling=true
 if(next==='loadout'){state.kit={...kit};az=-1.15}
 if(!inTrip)history.replaceState({tripPlan:plan,openedSolo},'',location.pathname+(params.size?'?'+params:'')+
  (next==='loadout'?'#rig':next==='title'?'#title':'#'+ports[state.n][2]))
 resize()
 if(ready)openScene()
}
// Each sign is drawn once and kept, so moving between landings and turning
// the boat never repeat the work. Large ones are softened a little by scale.
function makeSigns({canLetter,drawLettering,inks,letterSheet,plainLine}){
 const kept=new Map()
 const idOf=(text,width,height)=>[text,Math.round(width),Math.round(height)].join()
 const signs=(text,width,height)=>{
  if(!canLetter(text))return
  const w=Math.round(width),h=Math.round(height),id=idOf(text,width,height)
  let sign=kept.get(id)
  if(!sign){
   if(kept.size>11)kept.delete(kept.keys().next().value)
   sign=document.createElement('canvas')
   drawLettering(sign,text,{colors:{...inks,face:portColors[text]??inks.face},width:w,height:h,ratio:Math.min(2.4,Math.max(1.6,devicePixelRatio),900/w)})
   kept.set(id,sign)
  }
  return sign
 }
 // Reuse the subtitle stencil while the paper redraws or turns.
 let caption
 signs.subtitle=text=>{
  if(!canLetter(text))return
  if(caption?.text!==text)caption={text,image:scriptLabel(text,[28,58,108],letterSheet)}
  return caption.image
 }
 signs.line=text=>canLetter(text)?plainLine(text):undefined
 signs.sheet=letterSheet
 signs.has=(...sign)=>kept.has(idOf(...sign))
 return signs
}
// Draw the names on either side while the menu is quiet, one at a time, so
// the first tap on an arrow doesn't wait for them.
let sketching
function sketchNext(){
 clearTimeout(sketching)
 sketching=setTimeout(()=>{
  if(state.screen!=='landing'||menu.hidden||locked||!ready||!lettering||!shownName)return
  const {w,h}=shownName
  const next=[1,-1,2].map(step=>ports[state.n+step]?.[0]).find(name=>name&&!lettering.has(name,w,h))
  if(!next){readyStage();return}
  if(!flying)lettering(next,w,h)
  sketchNext()
 },300)
}
// The same letter animation canvas handles arrivals and short responses.
// Reuse the current lettering when the pointer comes back.
let stand,standPen,popping,stampKey
function readyStage(){
 if(standPen||!moving)return standPen
 stand?.remove();stampKey=null
 const canvas=stand=document.createElement('canvas')
 canvas.id='stamp';canvas.hidden=true;canvas.setAttribute('aria-hidden','true')
 // Start over next time if the phone takes the context back.
 canvas.addEventListener('webglcontextlost',()=>{if(stand===canvas){standPen=undefined;endName()}})
 menu.append(canvas)
 const gl=moving.context(canvas)
 return standPen=gl&&moving.letterPen(gl)
}
function endName(){
 cancelAnimationFrame(popping)
 if(stand)stand.hidden=true
 flying=false
}
function nameStage(){
 const name=shownName
 if(!name)return endName()
 const air=name.h*.35,w=name.w+air*2,h=name.h+air*2,ratio=Math.min(2.4,Math.max(1.6,devicePixelRatio))
 const stampId=[name.text,w,h,ratio].join()
 const gl=stand.getContext('webgl')
 if(stampId!==stampKey){
  stand.width=Math.round(w*ratio);stand.height=Math.round(h*ratio)
  gl.viewport(0,0,stand.width,stand.height)
  standPen.set([{text:name.text,color:portColors[name.text],gap:8,pad:name.w<330?13:9,
   box:{x:w/2,y:h/2,w:name.w,h:name.h}}],ratio)
  stampKey=stampId
 }
 place(stand,{x:name.x-air,y:name.y-air,w,h})
 return gl
}
function rollName(position){
 // Let a change of destination finish before lifting its new letters.
 if(flying)return false
 if(!position){endName();return}
 if(!readyStage())return
 const gl=nameStage()
 if(!gl)return
 gl.clear(gl.COLOR_BUFFER_BIT)
 standPen.draw({lift:(i,count)=>letterLift(position,i,count)})
 stand.hidden=false
}
function popName(){
 const gl=nameStage()
 if(!gl)return
 flying=true
 // A slow frame holds the letters back instead of skipping their jump.
 let last,age=0
 const step=now=>{
  age+=Math.min(50,now-(last??now))/1000;last=now
  gl.clear(gl.COLOR_BUFFER_BIT)
  standPen.draw({age,calm:true})
  stand.hidden=false
  if(age<moving.ARRIVE)popping=requestAnimationFrame(step)
  else endName()
 }
 cancelAnimationFrame(popping)
 popping=requestAnimationFrame(step)
}
function switchPort(direction){
 if(state.screen!=='landing'||locked||!ports[state.n+direction])return
 requested=false
 state.n+=direction
 change('landing')
 if(!reduced.matches&&shownName&&readyStage())popName()
}
function act(id){
 if(performance.now()<tapLock||locked)return
 if(id==='prev'||id==='next')return switchPort(id==='next'?1:-1)
 if(id==='introAudio'&&early.film){
  if(early.on){early.muted=early.film.toggle();soundLabel(audible)}
  else{early.muted=!early.muted;soundLabel(false)}
  return
 }
 if(id==='introAudio'){
  api?.music?.toggle(playhead)
  soundLabel(!!api?.music?.live)
  return
 }
 if(id==='launch')return launch()
 if(id==='details')return openDetails()

 if(id==='plan')return planTrip()
 if(id==='newTrip'){
  dropPlan()
  inTrip=ready=requested=fromPause=false
  returnKit()
  root.classList.add('dawn','daybreak')
  $('sunrise').hidden=$('daybreak').hidden=false
  shown=0
  $('loader').hidden=false
  sea.classList.add('covered')
  menu.hidden=false;sea.inert=true;sea.tabIndex=-1;api=null
  // The old landing or pause screen is still mounted until change().
  loadWater(true)
  timer=setTimeout(slow,30000)
  change('title');return
 }
 if(id==='start'&&wheel?.go)return takeReady()
 if(id==='start'&&rolling)return takeWheel('play')
 if(id==='readyCue'){
  if(early.film)startEarly()
  else startFilm()
  return
 }
 if(id==='titleBack'){
  requested=false
  change('title')
  return
 }
 if(id in kitChoices){
  const a=choicesFor(id,state.kit)
  state.kit[id]=a[(a.indexOf(state.kit[id])+1)%a.length]
  if(id==='model')fitPower(state.kit)
  if(id==='power')az=-.48
  if(id==='hull'||id==='model')az=-1.51
  if(id==='top')az=-1.05
  changedAt=reducedTime()
  if(ready)api.equip(state.kit)
  compose();label($(id).getAttribute('aria-label'));return
 }
 if(id==='save'||id==='cancel'){
  if(id==='save'){
   kit={...state.kit,...(ready?api.putAway(true):{})}
   saveKit()
  }else if(ready)api.putAway(false)
  if(inTrip){
   resume()
   if(id==='cancel')caller?.focus({preventScroll:true})
   caller=null
   fromPause=false
   return
  }
  change(id==='cancel'?state.returnTo:'landing')
 }
}
function toGame(){
 reach('helm')
 endName()
 planning=false
 arrive()
 trace.hidden=true
 // The rig opened from pause may still be waiting for its picture.
 fitting=null
 root.classList.remove('fitting')
 sea.classList.remove('covered')
 menu.hidden=fromGame=true
 // The sunrise may still be fading if a choice was tapped right after it.
 $('daybreak').hidden=true
 root.classList.remove('cover')
 shortcuts.open=false
 // The hidden menu holds about 60 MB on a phone. Opening it again resizes
 // and prints both layers.
 try{magazine?.rest()}catch{flatPaper()}
 paper.width=paper.height=1
 sea.style.cssText=''
 sea.inert=false;sea.tabIndex=0
 sea.contentWindow.focus()
}
// Print the menu again after a trip failed to start. Its frame loop is
// about to stop, so leave the flat sheet up.
function unfold(){
 menu.hidden=false
 resize();flatPaper()
 watchPad()
}
async function zoomIn(){
 const began=performance.now()
 let t=0
 while(t<1){
  // Await each frame here so a draw error reaches launch's Retry path.
  const now=await new Promise(resolve=>requestAnimationFrame(resolve))
  t=reduced.matches?1:Math.min(1,Math.max(0,now-began)/1850)
  const u=t*t*(3-2*t)
  // A rotation can move and resize the paper window during the approach.
  const [x,y]=center(aperture),big=Math.max(innerWidth/aperture.w,innerHeight/aperture.h)
  const dx=innerWidth/2-x,dy=innerHeight/2-y
  menu.style.transformOrigin=x+'px '+y+'px'
  // Keep the torn edge over water until the frame fills the screen.
  // Only then let the paper move faster than the camera.
  const fill=1-Math.max(0,1-3*u)**2
  const move='translate('+dx*fill+'px,'+dy*fill+'px) scale('
  const scale=1+(big*1.05-1)*fill
  sea.style.transform=move+scale+')'
  menu.style.transform=move+(scale+big*1.65*Math.max(0,(3*u-1)/2)**1.4)+')'
  api.approach(u,innerWidth/innerHeight,aperture.h*big*1.05/innerHeight,reducedTime())
 }
}
function tripFailed(e){
 arrive()
 console.warn(e)
 try{unfold()}catch(error){console.warn(error)}
 active=inTrip=false
 returnKit()
 uncover()
 sea.inert=true;sea.tabIndex=-1
 if(aperture)place(sea,aperture)
 failed('Couldn’t start this trip. Try again.')
}
async function launch(){
 if(!ready){
  requested=true
  // The sunrise fills the page, as it does before any first launch.
  if(fitting?.ahead){
   root.classList.remove('cover');root.classList.add('dawn')
   $('sunrise').hidden=false
   compose()
  }
  return
 }
 if(locked||state.screen!=='landing')return
 locked=true
 const trip=leave()
 try{
  if(driftMode!=='on')await api.prepareDrift()
  still(trip)
  // A direct helm link starts afloat, away from the trailer.
  const fromWindow=requested!=='helm'
  if(fromWindow&&(api.trailering||api.steady===false)){
   // Bring the sunrise back until the ramp can play without a stop.
   if(api.trailering)root.classList.remove('cover')
   const going=!!fitting
   fitting=null;root.classList.remove('fitting')
   sea.classList.add('covered')
   root.classList.add('dawn','daybreak')
   $('sunrise').hidden=$('daybreak').hidden=false
   stage('trip')
   // An iPhone can need most of a minute, so let the sun come up slowly from
   // the dark. The browser carries that on while the page is held.
   // A sunrise that is already up carries on.
   if(!going){light(0);$('morning').getBoundingClientRect()}
   light(.985,45)
   compose()
   // The ramp gets ready at the size it will be seen.
   await fillScreen()
   still(trip)
   await api.launch(ports[state.n][2],driftMode,async()=>{
    await fillScreen()
    still(trip)
    inTrip=true
    stage('done');uncover()
    sea.classList.remove('covered')
    toGame()
   },performance.now()-trip.since)
   return
  }
  if(fromWindow&&reduced.matches)api.approach(1,innerWidth/innerHeight,1)
  else if(fromWindow)await zoomIn()
  still(trip)
  inTrip=true;toGame()
  api.sail(ports[state.n][2],driftMode)
 }catch(e){
  if(leaving===trip)tripFailed(e)
  return
 }finally{
  menu.style.transform=menu.style.transformOrigin=sea.style.transform=''
  locked=false
 }
 if(demoAction){
  const button=game().getElementById(demoAction)
  demoAction=null
  button.click()
 }
}
function editRig(menuOpen){
 if(!menu.hidden||!ready)return
 fromPause=menuOpen
 caller=game().getElementById(menuOpen?'rig':'brand')
 api.freeze();sea.tabIndex=-1;sea.inert=true
 menu.hidden=false
 change('loadout')
 if(!reduced.matches)menu.animate([{opacity:0},{opacity:1}],{duration:160,easing:'ease-out'})
 window.focus()
 $('hull').focus({preventScroll:true})
}
function resume(){toGame();api.resume()}
$('reload').onclick=()=>location.reload()
menu.onpointerdown=e=>{
 if(!e.isPrimary||locked||keys.inert||e.button!==0||e.target.closest('#problem'))return
 tapLock=0
 drag={x:e.clientX,y:e.clientY,az,start:(e.target.closest('button')??e.target).id}
 e.target.setPointerCapture(e.pointerId)
}
function spin(a){
 az=Math.atan2(Math.sin(a),Math.cos(a))
 changedAt=reducedTime()
 $('scene').setAttribute('aria-valuenow',Math.round(az*180/Math.PI))
 redraw()
}
menu.onpointermove=e=>{
 if(!e.isPrimary||!drag)return
 if(state.screen==='loadout'&&drag.start==='scene'){
  spin(drag.az-(e.clientX-drag.x)*5.35/aperture.w)
 }
}
menu.onpointerup=e=>{
 if(!drag||!e.isPrimary)return
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y
 drag=null
 if(Math.hypot(dx,dy)>10)tapLock=performance.now()+260
 if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.15)switchPort(-Math.sign(dx))
}
menu.onpointercancel=()=>{drag=null}
{
 // Ignore residual trackpad momentum so a flick advances just one landing.
 let last=0,travel=0,used=false
 menu.addEventListener('wheel',e=>{
  if(state.screen!=='landing'||locked||keys.inert||e.ctrlKey||e.metaKey)return
  const now=performance.now()
  if(now-last>185){travel=0;used=false}
  last=now
  if(used)return
  travel+=(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY)*(e.deltaMode?18:1)
  if(Math.abs(travel)>=34){used=true;switchPort(Math.sign(travel))}
 },{passive:true})
}
window.addEventListener('keydown',e=>{
 if(locked||keys.inert||menu.hidden||details.open||savedTrip.open||creditsPage.open||planner.page.open||root.classList.contains('dawn')||e.metaKey||e.altKey||e.ctrlKey)return
 if(e.target===document.body&&$('readyCue')&&['Enter',' '].includes(e.key)){
  e.preventDefault()
  if(!e.repeat)act('readyCue')
  return
 }
 // The focused scene changes from Start to Launch under the same key.
 if(e.key==='Enter'&&e.repeat&&['readyCue','start','scene'].includes(e.target.id)){e.preventDefault();return}
 if(e.key==='Escape'){
  if(e.repeat)return
  if(shortcuts.open){shortcuts.open=false;shortcuts.querySelector('summary').focus();return}
  if(state.screen==='loadout')act('cancel')
  else if(inTrip)resume()
  else if(state.screen==='landing')act('titleBack')
  else location.href=location.pathname+location.search
 }
 if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
  const d=e.key==='ArrowLeft'?-1:1
  if(state.screen==='landing')switchPort(d)
  else if(state.screen==='loadout')spin(az+d*.32)
 }
})
// A controller works the cover too. Until the D-pad has picked something, A or
// Start presses the page's main button. Wait for the release, so the same press
// can't also reach the boat.
let pad,polling=0,armed=null,fromGame=false
const mainButton=()=>!$('problem').hidden?$('reload'):atCover()?$('readyCue')||$('start')||$('longWay'):$('launch')||$('save')
const openDialog=()=>[details,savedTrip,creditsPage,planner.page].find(d=>d.open)
function padAction(action,panel,button){
 const focus=document.activeElement
 if(panel.tagName==='DIALOG'){
  // Resume leads straight to the boat, so wait for the release here too.
  if(action==='press'&&panel.contains(focus)){armed=focus;return true}
  if(action!=='back')return false
  // Closing the saved trip would leave its question unanswered.
  if(panel===details)$('discardDetails').click()
  else if(panel===creditsPage||panel===planner.page)panel.close()
  return true
 }
 if(action==='press'||button===9){
  armed=action==='press'&&panel.contains(focus)?focus:mainButton()
  return true
 }
 if(action==='back')return atCover()
 const d=action==='left'?-1:action==='right'?1:0
 if(d&&state.screen==='landing'){switchPort(d);return true}
 if(d&&state.screen==='loadout'&&focus?.id==='scene'){spin(az+d*.32);return true}
 return false
}
function readPad(){
 polling=0
 if(!padWorks()||!api){pad=armed=null;return}
 pad??=api.gamepads({
  // A blocked menu still needs its panel, so nothing falls through to driving.
  menuOpen:()=>openDialog()||($('problem').hidden?menu:$('problem')),
  handle:(action,panel,button)=>fromGame||locked||
   root.classList.contains('dawn')&&panel!==savedTrip||padAction(action,panel,button),
  send:(name,down)=>{if(down)window.dispatchEvent(new KeyboardEvent('keydown',{key:name}))}
 })
 pad.poll()
 // The press that opened this page from the boat was not a choice on it.
 fromGame=false
 if(armed&&!held()){
  const button=armed
  armed=null
  if(!locked&&button.isConnected)button.click()
 }
 if(pad?.connected)watchPad()
}
const pads=()=>{try{return [...navigator.getGamepads?.()??[]]}catch{return []}}
const held=()=>pads().some(p=>p?.connected&&(p.buttons[0]?.pressed||p.buttons[9]?.pressed))
// A graphics restart can ask about the trip while the cover is still away.
const padWorks=()=>!menu.hidden||savedTrip.open
function watchPad(){if(!polling&&padWorks())polling=requestAnimationFrame(readPad)}
window.addEventListener('gamepadconnected',watchPad)
window.addEventListener('resize',resize)
document.addEventListener('visibilitychange',()=>{previous=0;if(!document.hidden)redraw()})
reduced.addEventListener('change',()=>ready&&active&&atCover()?openScene():redraw())
function flatPaper(){
 magazine=null
 sheet.hidden=true
 // A browser can restore a lost sheet nobody draws. Leave it nothing to hold.
 sheet.width=sheet.height=1
 paper.hidden=false
}
async function openPaper(){
 try{
  const {makeMagazine}=await import('./magazine.js')
  magazine=await makeMagazine(sheet,paper)
  sheet.addEventListener('webglcontextlost',flatPaper,{once:true})
  if(active&&!menu.hidden){
   magazine.resize(dim.w,dim.h)
   magazine.print()
   redraw()
  }
 }catch{flatPaper()}
}
async function start(){
 const landing=plate('landing')
 // The buttons use the flat canvas immediately. Swap only after a
 // successful draw, without repainting the menu or moving focus.
 flatPaper()
 void openPaper()
 // The original layout has its own controls. If the optional cutouts or
 // typeface are unavailable, keep the printed menu and all three pages.
 const title=plate('title').then(picture=>{hangLogo(picture);assets.logo=true}).catch(()=>{})
 const artwork=import('./paper-cuts.js?cover=14').then(m=>m.createCutouts(illustration)).catch(()=>undefined)
 const type=document.fonts.load('100px "Basin Panel"').catch(()=>{})
 const signs=import('./logo-lettering.js').then(makeSigns).catch(()=>undefined)
 void import('./letter-show.js').then(m=>{moving=m}).catch(()=>{})
 const tasks=[artwork,landing,type,signs,title]
 let done=0
 const [cut,art,,letters]=await Promise.all(tasks.map(async task=>{
  const result=await task
  printing=tasks.length-++done;if(!printing)progress()
  return result
 }))
 cutouts=cut
 keys.classList.toggle('printed',!cut)
 lettering=letters
 assets.title=assets.landing=art
 active=true;resize()
 if(ready&&!inTrip&&!locked&&!savedTrip.open)openScene()
}
function openingFailed(e){
 // Neither a broken paper surface nor a failed warmup can repaint on Retry.
 warming=null
 const message=active?'Couldn’t show the opening screen. Try again.':undefined
 active=false
 console.warn(e);failed(message)
}
start().catch(openingFailed)
