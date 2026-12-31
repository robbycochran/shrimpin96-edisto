// One real minute per renderer. Only compact summaries cross page loads.
// Each page owns one graphics device, just like a normal renderer change.
import {services} from './fleet/services.js';
import {gain,rendererSlot} from './renderer-choice.js';
import {scenes,sceneDetail,faultCategory,deviceCauses} from './benchmark-info.js';
import {faultSite} from './journal.js';
import * as playReport from './fleet/play-report.js';
import {landing} from './fleet/estuary.js';

const apis={webgl2:'WebGL 2',webgpu:'WebGPU'};
// Reports saved before Classic retired keep their label.
const names={legacy:'Classic',...apis};
const backends={webgl2:'f',webgpu:'g'};
const passes=Object.keys(apis).length;
const key='shrimpin96.benchmark.v1';

// The one-minute course holds resolution fixed. Compare steady driving
// after entry in each location, keeping slow frames in the p95 guard.
// A generic startup error casts no vote.
const deviceFaults=new Set(deviceCauses);
export const courseSeeds={crew:3333155784,outfit:3148783310,wildlife:3904216606,net:1956139776,rod:0xed1570,luck:51996};
const validPair=(rate,tail)=>Number.isFinite(rate)&&rate>0&&rate<=500&&Number.isFinite(tail)&&tail>0&&tail<250;
function complete(row){
  return row&&!row.skip&&validPair(row.fps,row.p95)&&/^[1-9]\d*×[1-9]\d*$/.test(row.buffer)&&
    Array.isArray(row.stages)&&row.stages.length===4&&row.stages.every(s=>s&&validPair(s.cruise,s.p95));
}
const capped=row=>row.stages.some(s=>s.cruise>28&&s.cruise<32&&s.p95<37&&s.cpu<25);
function leads(a,b){
  if(a.fps<b.fps*.97||a.p95>b.p95*1.08)return false;
  let wins=0,freezes=0;
  for(let i=0;i<4;i++){
    const x=a.stages[i],y=b.stages[i];
    if(gain(y.cruise,y.p95,x.cruise,x.p95))return false;
    if(gain(x.cruise,x.p95,y.cruise,y.p95))wins++;
    // Sparse multi-second freezes can disappear from p95. Count each
    // location once, including its first presented frame.
    if(y.peak>=1000&&x.peak*3<y.peak)freezes++;
    if(x.peak>=1000&&y.peak*3<x.peak){
      if(x.cruise<y.cruise*.75)return false;
      freezes--;
    }
  }
  if(freezes<=-2)return false;
  return wins>=3||wins>=2&&freezes>=2&&a.fps>=b.fps*1.12;
}
const deviceFailed=row=>['Graphics failed','Unavailable'].includes(row.skip)&&deviceFaults.has(row.cause);
// A single game exception could be unrelated to graphics. Only match
// consecutive completed tests in this tab, with the same working buffer.
function failedDrive(rows){
  if(!Array.isArray(rows)||rows.length!==passes)return;
  const failed=rows.find(r=>r?.skip==='Graphics failed'&&r.cause==='Game error'&&
    (r.api==='webgpu'||r.api==='webgl2')&&scenes.includes(r.during));
  if(!failed)return;
  const peer=rows.find(r=>r?.api===(failed.api==='webgpu'?'webgl2':'webgpu'));
  if(complete(peer))return [failed.api,failed.during,peer.buffer].join('/');
}
export function previousFailure(state,build,size,now=Date.now()){
  if(state?.version!==2||state.build!==build||state.size!==size)return;
  const age=now-state.finishedAt;
  if(age>=0&&age<86400000)return failedDrive(state.rows);
}
function courseChoice(rows,previous){
  if(!Array.isArray(rows)||rows.length!==passes)return;
  const g=rows.find(r=>r?.api==='webgpu'),f=rows.find(r=>r?.api==='webgl2');
  if(!g||!f)return;
  if(complete(g)&&complete(f)){
    if(g.buffer!==f.buffer||capped(g)||capped(f))return;
    if(leads(g,f))return {api:'g',days:7};
    if(leads(f,g))return {api:'f',days:7};
  }else{
    // This is a temporary preference for a route proven to work. The
    // exception stays classified as a game error in the original report.
    if(previous&&previous===failedDrive(rows))return {api:g.skip?'f':'g',days:1};
    if(deviceFailed(g)&&complete(f))return {api:'f',days:1};
    if(deviceFailed(f)&&complete(g))return {api:'g',days:1};
  }
}

export function learnCourse(rows,host,mobile,now=Date.now,previous){
  if(mobile)return; // Auto has nothing to choose on a phone.
  const pick=courseChoice(rows,previous);
  if(!pick)return;
  const slot=rendererSlot(host,false,host.innerWidth>host.innerHeight,now);
  if(slot.save(pick.api,pick.days,undefined,'course'))return pick.api;
}

export function reportData({build,size,rows,version=1},device){
  return {version,build,size,device,seconds:60,quality:'fixed-auto',scenes,rows};
}
// Only a thrown game exception has a synchronous call site. Reuse the
// same site and class restrictions as the play report. An asynchronous
// graphics fault may refer to an earlier frame or a different scene.
export function driveFault(error,origin,elapsed,frames){
  const [type,...sites]=faultSite(error,origin).split(' · ');
  // A cached play-report predating the export can still run the course.
  const site=sites.find(file=>playReport.localFrame?.(file))||'';
  return {type,site,ms:Math.max(0,Math.min(120000,Math.round(elapsed))),frames};
}
const duration=60000,warmup=2000;
const round=x=>Math.round(x*10)/10;
const p95=values=>round(values.sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1]);

export function summarize(frames){
  const intervals=frames.map(f=>f.ms);
  const total=intervals.reduce((a,b)=>a+b,0);
  return {fps:round(1000*frames.length/total),p95:p95(intervals),cpu:p95(frames.map(f=>f.cpu)),
    slow:round(100*intervals.filter(ms=>ms>33.5).length/frames.length),
    peak:Math.round(intervals.reduce((high,ms)=>Math.max(high,ms),0))};
}

// A callback in each location is insufficient. A stalled page can skip
// every driving cue. Count the inputs actually drawn on the previous frame.
export function measuredPass(frames){
  const elapsed=frames.reduce((sum,f)=>sum+f.ms,0);
  // Keep real spikes in the distribution, including a late final callback.
  // Beyond half a second of overrun the timed route is no longer comparable.
  if(elapsed<duration-.01||elapsed>duration+500)return null;
  const groups=scenes.map((_,i)=>frames.filter(f=>f.stage===i));
  if(groups.some((g,i)=>!g.some(f=>f.look)||(i<3&&!g.some(f=>f.throttle))))return null;
  return {...summarize(frames),stages:groups.map(group=>({...summarize(group),...sceneDetail(group)}))};
}

// Match the timing replay's destinations and use elapsed time for both
// steering cues and cuts. A slower phone sees the same length of course.
export function course(ms){
  const index=Math.min(3,Math.floor(ms/(duration/4)));
  const age=ms-index*duration/4;
  return {index,name:scenes[index],weather:index===2?'spout':'clear',
    throttle:index<3&&age>=2000&&age<5200?1:0,
    look:age>8000&&age<12000?.19:0};
}

export function reportText(state,device){
  const lines=['Shrimpin’ ’96 · 60 s · '+state.build+' · '+state.size+' · fixed Auto'+(device?' · '+device:''),
    'FPS / p95 ms / >33.5 ms % / CPU p95 ms / worst ms'];
  const metrics=s=>[s.fps,s.p95,s.slow,s.cpu,s.peak].join(' / ');
  for(const row of state.rows){
    const name=names[row.api];
    if(row.skip){
      lines.push(name+' · '+row.skip+(row.cause?' · '+row.cause+' · '+row.during+' · '+row.at+' ms since launch':''));
      if(row.fault){
        const {type,site,ms,frames}=row.fault;
        lines.push('  '+type+(site?' · '+site:'')+' · '+ms+' ms into scene · '+frames+' frames completed');
      }
      continue;
    }
    lines.push(name+' · '+row.buffer+' · '+metrics(row)+(row.startup===undefined?'':' · '+row.startup+' ms startup'));
    row.stages.forEach((s,i)=>{
      lines.push(scenes[i]+' · '+metrics(s));
      if(s.frames)lines.push('  '+s.frames+' frames · '+s.entry+' ms first frame · '+s.p99+' ms p99 · '+s.cpuPeak+' ms peak CPU · '+
        (s.cruise??'—')+' fps after 2 s · '+s.draws+' median draws');
    });
  }
  return lines.join('\n');
}

const $=id=>document.getElementById(id);
function panel(state,message=''){
  $('benchRun').hidden=true;
  $('benchCard').hidden=false;
  $('benchNotice').textContent=message;
  $('benchRows').replaceChildren();
  const measured=state?.version===2||state?.rows.some(row=>!row.skip);
  if(!state?.rows.length){
    if(!message)$('benchNotice').textContent=matchMedia('(pointer:coarse)').matches?
      'Auto uses WebGL 2 on phones and tablets. This run only compares them.':'A clear result helps Auto choose graphics on this device.';
    return;
  }
  if(!message&&['g','f'].includes(state.learned)){
    $('benchNotice').textContent='Auto saved '+(state.learned==='g'?'WebGPU':'WebGL 2')+' for the tested orientation.';
  }
  $('benchTitle').textContent='Results';
  $('benchIntro').textContent='Lower p95 is smoother. It shows how long 95% of frames took or less. The last column counts frames slower than 30 fps.';
  $('benchStart').textContent='Run again';
  $('benchTable').hidden=false;
  for(const row of state.rows){
    const tr=$('benchRows').insertRow();
    tr.insertCell().textContent=names[row.api];
    if(row.skip){
      const cell=tr.insertCell();
      cell.colSpan=3;cell.textContent=row.cause?row.cause+' · '+row.during:row.skip;
    }else{
      for(const value of [row.fps,row.p95+' ms',row.slow+'%'])tr.insertCell().textContent=value;
    }
  }
  if(!measured)return;
  $('benchShare').hidden=false;
  const device=$('benchDevice'),send=$('benchSend'),copy=$('benchCopy'),status=$('benchStatus');
  const report=$('benchReport');
  function update(){
    report.value=reportText(state,device.value.trim());
  }
  device.oninput=update;update();
  copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(report.value);status.textContent='Copied.'}
    catch{
      $('benchDetails').open=true;report.focus();report.select();
      status.textContent='Select Copy in the text menu.';
    }
  };
  if(!services.feedback||!state.id)return;
  send.hidden=false;
  $('benchPrivacy').textContent='Only Send results shares the report below with the game owner.';
  if(state.device!==undefined){
    device.value=state.device;device.disabled=true;update();
  }
  if(state.sent){send.disabled=device.disabled=true;send.textContent='Sent';return}
  send.onclick=async()=>{
    send.disabled=device.disabled=true;
    // The server keeps the first write. A lost acknowledgement must retry
    // the exact same label, even after reloading the results page.
    state.device??=device.value.trim();
    device.value=state.device;update();
    status.textContent='Sending…';
    try{
      sessionStorage.setItem(key,JSON.stringify(state));
      const res=await fetch(landing,{method:'POST',credentials:'omit',
        headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(10000),
        body:JSON.stringify({action:'benchmark',requestID:state.id,report:reportData(state,state.device)})});
      if(!res.ok||!(await res.json()).saved)throw Error();
      send.textContent='Sent';status.textContent='Report sent.';
      state.sent=true;
      try{sessionStorage.setItem(key,JSON.stringify(state))}catch{}
    }catch{
      status.textContent='Couldn’t send. Retry or copy the report.';
      send.disabled=false;
    }
  };
}

export async function benchmark(boot,graphicsPort){
  const build=document.querySelector('meta[name=build]')?.content||'local';
  const query=new URLSearchParams(location.search);
  const api=query.get('renderer');
  const size=()=>innerWidth+'×'+innerHeight+' @'+devicePixelRatio;
  const game=$('game');
  game.inert=true;game.classList.add('clean');
  $('benchmark').hidden=false;
  document.title='Renderer test · Shrimpin’ ’96';
  boot.hide();
  const solo=query.has('solo'),menu=query.has('menu');
  if(solo&&query.get('benchmark')==='crew'&&['webgpu','webgl2'].includes(api)){
    const {crewCourse}=await import('./crew/crew-course.js');
    return crewCourse(boot,graphicsPort,{api,build,stock:query.get('stock')==='1',files:query.get('files')});
  }
  $('benchBack').onclick=()=>{
    if(!menu)return location.replace('/'+(solo?'?solo':''));
    // The Dev menu opens a separate tab. Do not join a second boat.
    window.close();
    $('benchNotice').textContent='Switch back to your game tab to resume the trip.';
  };
  let state;
  try{state=JSON.parse(sessionStorage.getItem(key))}catch{}
  function store(){
    try{sessionStorage.setItem(key,JSON.stringify(state));return true}
    catch{panel(null,'Allow tab storage to compare both runs.');return false}
  }
  function next(){
    if(!store())return;
    const url=new URL(location.pathname,location.origin);
    url.searchParams.set('benchmark',state.rows.length<passes?'run':'results');
    if(solo)url.searchParams.set('solo','');
    if(menu)url.searchParams.set('menu','');
    if(state.rows.length<passes)url.searchParams.set('renderer',state.order[state.rows.length]);
    location.replace(url);
  }
  $('benchStart').onclick=()=>{
    // A tab can still hold a three-way order from before Classic retired.
    const kept=state?.order?.filter(name=>Object.hasOwn(apis,name));
    const order=kept?.length===passes?kept:Object.keys(apis);
    if(state&&state.rows.length===state.order?.length)order.push(order.shift());
    const previous=previousFailure(state,build,size());
    state={version:2,id:globalThis.crypto?.randomUUID?.(),build,size:size(),rows:[],order,previous};
    next();
  };
  const phase=query.get('benchmark');
  if(!state)return panel();
  // Safari may restore the same ?benchmark=run page. Never start the
  // graphics device that was in progress a second time without a tap.
  if(state.active&&(phase==='run'||!phase)){
    return panel(state,state.rows.length?'Test interrupted. Your completed passes are below.':
      'Test interrupted before the first result. Start again when ready.');
  }
  if(!['run','results'].includes(phase))return panel();
  if(phase==='results'){
    $('benchDevice').value=state.device||'';
    return panel(state);
  }
  if(state.version!==2||!Object.hasOwn(apis,api)||api!==state.order[state.rows.length]||state.build!==build||size()!==state.size){
    return panel(state,'The build or screen changed. Start a fresh comparison.');
  }
  const index=state.rows.length;
  state.active=api;
  if(!store())return;
  $('benchRun').hidden=false;
  $('benchPass').textContent=(index+1)+' / '+passes+' · '+apis[api];
  $('benchScene').textContent='Loading…';
  let done=false,renderer,close;
  const lifetime=new AbortController();
  async function open(){
    const port=await graphicsPort(remember);
    if(done)port?.close?.();
    else close=port?.close;
    return port;
  }
  function retire(active){
    try{
      active?.setAnimationLoop(null);
      // Shared devices own pending compilation and recovery. Closing
      // through the supervisor also prevents a restart on a failed run.
      if(close)close();
      else if(active){
        active.dispose();
        active.forceContextLoss?.();
      }
    }catch{console.warn('Could not release the finished renderer.')}
  }
  function finish(result,reason){
    if(done)return;
    done=true;
    lifetime.abort();
    retire(renderer);
    if(reason){
      history.replaceState(null,'','?benchmark'+(solo?'&solo':'')+(menu?'&menu':''));
      return panel(state,reason);
    }
    delete state.active;
    state.rows.push({api,...result});
    // Learn only on completion. Reloading a report or resending it
    // must never renew the choice.
    if(state.rows.length===passes&&size()===state.size&&!document.hidden){
      state.finishedAt=Date.now();
      state.learned=learnCourse(state.rows,window,matchMedia('(pointer:coarse)').matches,Date.now,state.previous);
    }
    next();
  }
  const interrupt=()=>finish(null,'Run interrupted. Keep this tab visible at the same size and try again.');
  $('benchStop').onclick=()=>finish(null,'Stopped. Only complete passes are shown.');
  const events={signal:lifetime.signal};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)interrupt()},events);
  window.addEventListener('resize',()=>{if(size()!==state.size)interrupt()},events);
  if(document.hidden)return interrupt();
  const launch=performance.now();
  let during='Starting renderer',cause,entered,completed=0;
  const remember=error=>{cause??=faultCategory(error)};
  function failed(fallback,error,skip='Graphics failed'){
    const now=performance.now();
    const at=Math.min(120000,Math.round(now-launch));
    const row={skip,cause:cause??faultCategory(error,fallback),during,at};
    if(row.cause==='Game error'&&scenes.includes(during)){
      row.fault=driveFault(error,location.origin,now-entered,completed);
    }
    finish(row);
  }
  boot.crash=error=>failed('Game error',error);
  boot.lost=()=>failed('Context lost');
  boot.restoreFailed=error=>failed('Recovery failed',error);
  boot.graphics=error=>failed('Graphics error',error);
  const stick={throttle:0,steer:0,look:0};
  function run({video,renderer:active,clock,weather,jump,interrupted}){
    if(done){
      if(!close)retire(active);
      return;
    }
    renderer=active;
    const canvas=renderer.domElement;
    const buffer=canvas.width+'×'+canvas.height;
    const frames=[];
    let start,previous,work,calls,startup,stage=-1,lastSecond;
    during='Warm-up';
    clock.ms=Date.parse('2026-11-04T15:35:00Z');clock.rate=0;
    weather.select('clear');
    function draw(now){
      if(done)return;
      const at=performance.now();
      start??=at+warmup;
      if(at>=start&&previous===undefined)entered=start=at;
      const ms=at-start;
      if(size()!==state.size||document.hidden)return interrupt();
      if(video.blocked())return failed('Renderer stopped');
      if(document.documentElement.dataset.renderer!==backends[api])return failed('Renderer changed');
      if(interrupted())return finish(null,'Course interrupted. Please try again.');
      // Pair the previous submission with the next callback, including
      // transition stalls. Exclude startup and the initial warm-up.
      if(previous!==undefined)frames.push({stage,age:previous-start-stage*duration/4,
        ms:at-previous,cpu:work,calls,throttle:stick.throttle,look:stick.look});
      if(ms>=duration){
        const pass=measuredPass(frames);
        if(!pass)return finish(null,'A long pause interrupted the drive. Please try again.');
        return finish({buffer,startup,...pass});
      }
      const leg=course(Math.max(0,ms));
      if(ms>=0)during=leg.name;
      if(stage!==leg.index){
        stage=leg.index;
        entered=Math.max(start,at);completed=0;
        // Arrival work runs outside video.frame's crash handler. Attribute
        // exceptions to the new scene, but keep declined jumps as stops.
        let arrived;
        try{
          weather.select(leg.weather);
          arrived=!stage||jump(leg.name);
        }catch(error){return failed('Game error',error)}
        if(!arrived)return finish(null,'Course interrupted. Please try again.');
      }
      const second=Math.floor(ms/1000);
      if(second!==lastSecond){
        lastSecond=second;
        $('benchTime').textContent=ms<0?'Warm-up':(60-second)+'s';
        $('benchScene').textContent=leg.name;
        $('benchProgress').value=Math.max(0,ms);
      }
      stick.throttle=leg.throttle;stick.look=leg.look;
      video.frame(now);
      if(done)return;
      work=performance.now()-at;
      // One document per API. Include loading and the first warm draw,
      // but keep that startup cost outside the timed 60-second route.
      startup??=Math.min(120000,Math.round(at+work));
      const stats=renderer.info.render;
      calls=stats.drawCalls??stats.calls;
      if(ms>=0){previous=at;completed++}
    }
    video.start(draw);
  }
  try{
    const [{start},port,{makeSounder}]=await Promise.all([import('./main.js'),open(),import('./sounder.js')]);
    if(done)return;
    if(!port||document.documentElement.dataset.renderer!==backends[api])return failed('API missing',null,'Unavailable');
    during='Preparing game';
    boot.benchmark={run,stick,signal:lifetime.signal,seeds:courseSeeds};
    await start(boot,port,makeSounder);
  }catch(error){console.error(error);failed('Startup error',error)}
}
