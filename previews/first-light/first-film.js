// A slow phone can need more than a minute before the game can draw its film.
// This plays a recording of the film's first minute meanwhile, with the song
// from the top. The song runs through to the game's own film, which takes over.
// Loaded only when it's needed.
//
// The recording is one file for each way to hold the phone. The phone plays a
// file by itself, also while the page is too busy loading to do anything.
// `node scripts/record-film.mjs` makes it, and it isn't in the repository.
// Without it nothing here shows.
const folder=new URL('film/',import.meta.url)
// As loud as the game will play it: its volume times the song's own level.
const loud=.28*1.55
// A connection that needs longer than this for the start of the recording is
// better spent on the game. It is about three seconds of film.
const sample=500000,patience=5000
// The whole file has to be here before the tap, or the picture stands still soon
// after it, because the game's own files take most of the connection.
const hold=30000,songPatience=4000
// The song can need over a second from the tap to its first note. The picture
// waits that long, so that both start together, but no longer than this.
const together=2500

// The song leads, also after the page has been too busy to draw for a while. If
// it stops moving, never starts or begins again, the picture runs on alone.
export function filmClock(clock,dt,song){
 if(!(song>0)||song<clock-3)return clock+dt
 return Math.max(clock,song)
}
// Where the song is, or 0 once it has stood still for a while. A song that waits
// for its file isn't paused, and the picture must not wait with it.
export function songAt(){
 let last=0,since=0
 return (now,time)=>{
  if(time!==last){last=time;since=now}
  return now-since<700?time:0
 }
}
// How far the picture is from the song, once enough fresh pictures in a row agree
// on it, else 0. The phone plays both by itself while the page stands still, for
// five seconds at times, and they stay together. The first pictures it reports
// afterwards can be from before, and going by those did all the harm: a jump
// takes an iPhone two seconds. So a pause in the reports starts afresh.
export function agreedGap(){
 let last=-Infinity,since=0,count=0,first=0
 return {
  reset(){count=0},
  note(now,gap){
   if(now-last>400){since=now+1000;count=0}
   last=now
   if(now<since)return 0
   if(!count||Math.abs(gap-first)>.3){first=gap;since=now;count=0}
   count++
   return count>=20&&now-since>=2000?gap:0
  }
 }
}

// When the game's own film takes over: at a cut, or in the middle of a long
// shot, which both films show alike. Never sooner than `soon` seconds.
export function changeOver(cuts,t,soon=.5,longest=2){
 const cut=cuts.find(at=>at>=t+soon)
 return cut<=t+longest?cut:t+soon
}

// Runs `done` after this much time in which the page could work. While the game
// loads, a phone can stand still for five seconds at a stretch, and its film or
// file may well arrive meanwhile. An ordinary timer would be the first to be heard
// afterwards, and give up on what is already here.
export function patient(ms,done){
 let left=ms,last=performance.now()
 const timer=setInterval(()=>{
  const now=performance.now()
  left-=Math.min(now-last,250);last=now
  if(left>0)return
  clearInterval(timer);done()
 },100)
 return ()=>clearInterval(timer)
}

const slowLink=()=>{
 const link=navigator.connection
 return !!link&&(link.saveData||/2g|3g/.test(link.effectiveType??''))
}
// The whole recording, or an error if the connection is too slow for it or nobody
// waits for it any more. An iPhone fetches next to nothing of a video before it
// plays. Playing it out of sight to make it do so, and winding it back, left it
// running there: the page was told that it had stopped, and the picture was ten
// seconds ahead of the song. So the page fetches the file, and the video doesn't
// play at all before the tap.
export async function fetchFilm(file,wanted=()=>true){
 const stop=new AbortController(),{signal}=stop
 const quit=(ms,why)=>patient(ms,()=>stop.abort(Error(why)))
 const slow=quit(patience,'the connection is slow'),longest=quit(hold,'the film takes too long')
 const watch=setInterval(()=>{if(!wanted())stop.abort(Error('nobody waits for it'))},250)
 const get=async range=>{
  const answer=await fetch(file,{priority:'low',headers:{Range:'bytes='+range},signal})
  if(!answer.ok)throw Error('film '+answer.status)
  return answer
 }
 try{
  const first=await get('0-'+(sample-1))
  const parts=first.status===206?[await first.arrayBuffer()]:[]
  slow()
  if(parts.length){
   const size=Number(first.headers.get('Content-Range')?.split('/')[1])
   if(!(size<=sample)){
    const rest=await get(sample+'-')
    // A server may send everything again.
    if(rest.status!==206)parts.length=0
    parts.push(await rest.blob())
   }
  }else parts.push(await first.blob())
  return new Blob(parts,{type:'video/mp4'})
 }finally{slow();longest();clearInterval(watch)}
}
// The song's file, so that its first note doesn't wait for the connection. From
// the tap it took an iPhone 1.2 to 1.9 seconds. Without it the song is asked for
// in the tap, as ever.
export async function fetchSong(file,wait=songPatience){
 const stop=new AbortController(),enough=patient(wait,()=>stop.abort(Error('the song is slow')))
 try{
  const answer=await fetch(file,{signal:stop.signal})
  if(!answer.ok)throw Error('song '+answer.status)
  return URL.createObjectURL(new Blob([await answer.arrayBuffer()],{type:'audio/mp4'}))
 }catch(error){console.info('The song comes with the tap',error.message)}finally{enough()}
}
// Resolves with the film once this phone can open it, or null if the phone
// should do without.
export async function firstFilm({song:recording,box,wanted}){
 if(slowLink())return null
 const v=document.createElement('video')
 let film,address,tune
 try{
  film=(await import(new URL('film.js',folder).href)).default
  const file=new URL(film.version+'/'+(innerWidth>innerHeight?'sideways':'upright')+'.mp4',folder).href
  address=URL.createObjectURL(await fetchFilm(file,wanted))
  v.muted=v.playsInline=true;v.disableRemotePlayback=true
  v.setAttribute('muted','');v.setAttribute('playsinline','')
  v.preload='auto'
  // The file is here, so it costs nothing to wait until the phone has opened it.
  let watch
  const open=new Promise((resolve,reject)=>{
   v.onloadedmetadata=resolve;v.onerror=()=>reject(Error('the film does not open'))
   watch=setInterval(()=>{if(!wanted())reject(Error('nobody waits for it'))},250)
  }).finally(()=>clearInterval(watch))
  v.src=address;box.append(v)
  await open
  tune=await fetchSong(recording)
 }catch(error){
  console.info('No recorded film',error.message)
  v.removeAttribute('src');v.load();v.remove()
  if(address)URL.revokeObjectURL(address)
  return null
 }
 const {cuts,calm}=film
 // `skipped` is how far the picture is from its own place in the song, once it
 // has been through and goes on from the calm shots.
 let raf=0,ctx,source,gain,muted=false,clock=0,last=0,onSound,over=false,lent=false,skipped=0,begun=false,late=0,again=0,caught=false,sounding=false,jumps=0,watched=false,moving=false,started=0
 const agreed=agreedGap()
 // It opens its file in the tap. Opened sooner, the file failed to load in five
 // of seven visits on an iPhone.
 const song=new Audio()
 song.loop=true;song.dataset.from=recording
 const heard=songAt()
 const shut=()=>{song.pause();if(tune)URL.revokeObjectURL(tune);if(!lent)ctx?.close().catch(()=>{})}
 const play=()=>v.play().catch(error=>console.info('The recorded film stopped',error.message))
 // Ask for the song until it plays. When its file has failed to load, play() is
 // refused until it is loaded again. The first call is in the tap, which lets
 // the later ones play too. A phone that allows no song at all keeps the button
 // for it.
 function ask(tries=0){
  clearTimeout(again)
  // One that doesn't open from memory comes from its own address.
  if(song.error){
   if(song.src!==recording)song.src=recording
   else song.load()
  }
  song.play().catch(error=>{
   if(over)return
   sounding=false;onSound?.(false);clearTimeout(again)
   if(error.name==='NotAllowedError')return begin()
   again=setTimeout(()=>{if(!over&&!document.hidden&&(song.paused||song.error))ask(tries+1)},Math.min(8000,250*2**tries))
  })
 }
 // A song that comes in late goes on from where the picture is.
 function heardSong(){
  sounding=true;onSound?.(!muted)
  begin()
  if(!begun||caught||clock-song.currentTime<1)return
  caught=true;song.currentTime=clock
 }
 // An iPhone says the song plays 0.3 seconds before its first note, and needs as
 // long to start the picture. So the picture is asked for at that word, or
 // without the song.
 function begin(){
  if(begun||over)return
  begun=true;clearTimeout(late);last=0;started=performance.now()
  if(!document.hidden)play()
 }
 v.onended=()=>{if(!over){skipped=clock-calm;v.currentTime=calm;play()}}
 v.onplaying=()=>{
  v.classList.add('shown')
  if(!watched&&v.requestVideoFrameCallback){watched=true;v.requestVideoFrameCallback(frame)}
 }
 // Both start together and are then left alone. Only a picture that is far from
 // its place for good jumps there, by the frames on screen: on an iPhone the
 // video's own clock can be seconds wrong. A phone that keeps missing is left.
 function frame(now,{mediaTime}){
  if(over)return
  v.requestVideoFrameCallback(frame)
  if(v.paused||v.seeking)return agreed.reset()
  const gap=agreed.note(now,clock-skipped-mediaTime)
  if(Math.abs(gap)<1.2||jumps>1)return
  jumps++;agreed.reset()
  v.currentTime=Math.min(v.duration-.1,Math.max(0,clock-skipped+.2))
 }
 function tick(now){
  raf=requestAnimationFrame(tick)
  if(!begun)return
  // The film's time starts with the song's first note, not with its word.
  if(!moving){
   if(sounding&&!song.paused&&!(song.currentTime>0)&&now-started<1500)return
   moving=true
  }
  const dt=last?Math.min(.5,(now-last)/1000):0
  last=now
  const time=song.seeking?0:heard(now,song.paused?0:song.currentTime)
  clock=filmClock(clock,dt,time)
  // Without the song the picture leads. It moves on while the page is busy.
  if(!time&&!v.paused&&!v.seeking)clock=Math.max(clock,v.currentTime+skipped)
 }
 function hidden(){
  if(over)return
  if(document.hidden){song.pause();v.pause();cancelAnimationFrame(raf);raf=0}
  else if(!raf){
   last=0;agreed.reset();raf=requestAnimationFrame(tick)
   if(ctx?.state!=='running')ctx?.resume().catch(()=>{})
   ask()
   if(begun)play()
  }
 }
 function close(){
  over=true;cancelAnimationFrame(raf);clearTimeout(late);clearTimeout(again)
  document.removeEventListener('visibilitychange',hidden)
  v.pause();v.removeAttribute('src');v.load();v.remove()
  URL.revokeObjectURL(address)
 }
 return {
  // Call this from the tap. Browsers allow sound only then, so the song and its
  // output are opened here and handed to the game later.
  start(quiet,sound){
   onSound=sound;muted=quiet
   song.src=tune??recording;song.onplaying=heardSong
   try{
    ctx=new AudioContext()
    source=ctx.createMediaElementSource(song);gain=ctx.createGain()
    gain.gain.value=muted?0:loud
    source.connect(gain).connect(ctx.destination)
    ctx.resume().catch(()=>{})
   }catch(error){console.info('The song plays by itself',error.message);song.muted=muted}
   ask()
   // Opened in the tap, the video may start later, also on a phone that saves
   // power, and an iPhone gets it ready meanwhile.
   v.load()
   late=setTimeout(begin,together)
   document.addEventListener('visibilitychange',hidden)
   raf=requestAnimationFrame(tick)
  },
  toggle(){
   // The button says Enable audio until there is a song, so start it. One that
   // only waits for its file can still be muted.
   if(!muted&&!sounding){
    if(ctx?.state!=='running')ctx?.resume().catch(()=>{})
    ask()
    return muted
   }
   muted=!muted
   if(gain)gain.gain.value=muted?0:loud
   else song.muted=muted
   if(!muted){
    if(ctx?.state!=='running')ctx?.resume().catch(()=>{})
    if(song.paused||song.error)ask()
   }
   onSound?.(!muted)
   return muted
  },
  get muted(){return muted},
  // The output the song plays on, unless this browser refused one.
  // Once the game has it, only the game may close it.
  lend(){lent=!!source&&!muted;return lent?ctx:null},
  time:()=>clock,
  change:()=>changeOver(cuts,clock),
  // For the game's own film: the song as it plays now, and the picture gone. A
  // song that isn't playing goes along too, because the tap allowed this one.
  handOver(){
   close()
   if(muted||!source){shut();return null}
   gain.disconnect();source.disconnect()
   song.onplaying=null
   return {song,ctx,source}
  },
  // A trip, a failure or a new start needs none of it.
  stop(){
   if(over)return
   close();shut()
   song.removeAttribute('src');song.load()
  }
 }
}
