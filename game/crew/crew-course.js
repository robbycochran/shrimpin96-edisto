// Solo only. Both wardrobes get the same boat, weather, controls and
// seed. The original multi-renderer course and its upload format stay separate.
import {summarize,courseSeeds} from '../benchmark.js';
import {faultCategory,sceneDetail} from '../benchmark-info.js';

// The page, parallel loading, setup and first submission are separate costs.
// A driver may return control after submitting and block the next callback.
// Record that wait too. It is not a direct measurement of GPU execution.
export function preparation(start){
  const setup={page:Math.round(start)};
  let ready,first;
  return {
    loaded(at){
      ready=at;
      setup.load=Math.round(at-start);
    },
    frame(at,submitted,counted){
      if(first===undefined){
        first=submitted;
        setup.scene=Math.round(at-ready);
        setup.draw=Math.round(first-at);
      }else{
        setup.wait??=Math.round(at-first);
        if(counted)setup.warm??=Math.round(at-first);
      }
    },
    setup
  };
}

export function samples(){
  const frames=new Map();
  let pending;
  return {
    // Pair each submission with the next callback, even at a camera cut.
    arrive(at){
      if(!pending)return;
      const {name,at:start}=pending;
      if(!frames.has(name))frames.set(name,[]);
      frames.get(name).push({...pending,ms:at-start});
      pending=undefined;
    },
    draw(name,at,cpu,stats){
      if(name)pending={name,at,cpu,calls:stats.drawCalls??stats.calls,triangles:stats.triangles};
    },
    results(){
      return [...frames].map(([name,rows])=>{
        const first=rows[0].at,triangles=rows.map(f=>f.triangles).sort((a,b)=>a-b);
        const ms=Math.round(rows.at(-1).at+rows.at(-1).ms-first);
        if(rows.length<2||!Number.isFinite(ms)||ms<=0||rows.some(f=>!(f.calls>0&&f.triangles>0)))throw Error('Incomplete frames');
        let worst=rows[0],stalls=0,stallTime=0;
        for(const row of rows){
          row.age=row.at-first;
          if(row.ms>worst.ms)worst=row;
          if(row.ms>=100){stalls++;stallTime+=row.ms}
        }
        return {name,ms,...summarize(rows),...sceneDetail(rows),triangles:Math.round(triangles[Math.floor(rows.length/2)]),
          stalls,stallTime:Math.round(stallTime),peakAt:Math.round(worst.age),peakWork:Math.round(worst.cpu)};
      });
    }
  };
}

// Use the normal bait, cast and haul windows. A slow GPU can advance the
// clock less than wall time. Never count a missed throw as a fast frame.
export function route(deck,stick){
  const {setCrew,reset,shrimping,workNet,trip,cue}=deck;
  let chase=false,bow=false,cast=false,haul=false;
  setCrew(1,false);
  return ms=>{
    stick.throttle=ms>=600&&ms<3800?1:0;
    stick.steer=ms>=1800&&ms<3500?.16:0;
    stick.look=ms>=8100&&ms<10600?.19:0;
    if(ms<0)return '';
    if(ms<6500)return 'Helm';
    if(!chase){setCrew(0,false);chase=true}
    if(ms<11500)return 'Chase';
    if(!bow){
      reset();shrimping();
      if(!trip.active)throw Error('Poles unavailable');
      setCrew(2,false);
      workNet();
      if(trip.phase!=='bait')throw Error('Bait unavailable');
      bow=true;
    }
    if(haul&&trip.phase==='idle')return null;
    if(!cast&&trip.phase==='idle'&&cue().meter?.green){
      workNet();
      if(trip.phase!=='net')throw Error('Missed throw');
      cast=true;
    }
    if(cast&&!haul&&trip.phase==='net'&&cue().meter?.green){
      workNet();
      if(trip.phase!=='hauling')throw Error('Missed haul');
      haul=true;
    }
    return haul?'Haul':cast?'Cast':'Bait';
  };
}

const $=id=>document.getElementById(id);
export async function crewCourse(boot,graphicsPort,{api,build,stock,files:requested}){
  const parent=window.frameElement?.hasAttribute('data-crew-course')?window.frameElement:null;
  const signal=detail=>parent?.dispatchEvent(new CustomEvent('crewprogress',{detail}));
  const stick={throttle:0,steer:0,look:0},track=samples();
  const size=()=>[innerWidth,innerHeight,devicePixelRatio].join('×');
  const viewport=size(),started=performance.now(),backend=api==='webgpu'?'g':'f';
  const startup=preparation(started);
  let done=false,renderer,reason,files,close;
  const transfer=new AbortController();
  async function open(){
    const port=await graphicsPort(e=>{reason??=faultCategory(e)});
    if(done)port?.close?.();
    else close=port?.close;
    return port;
  }
  async function outfit(){
    // This course bypasses normal boot. Bound the optional work here
    // too, and never report a fallback as a measured fitted run.
    const timeout=setTimeout(()=>transfer.abort(),14000);
    try{
      const {loadCrew,crewLoader,crewFiles}=await import('./crew-study.js');
      files=crewFiles(requested);
      if(requested==='balanced'&&files!=='balanced')return finish('Balanced files unavailable on this device.');
      return await loadCrew(new URLSearchParams('solo&skipper=earl&angler=slick&shades=1'),crewLoader(transfer.signal),files);
    }finally{clearTimeout(timeout)}
  }
  document.title='Crew speed test · Shrimpin’ ’96';
  $('benchmark').hidden=!!parent;
  $('benchRun').hidden=false;
  $('benchPass').textContent=stock?'Original crew':'Earl & Slick';
  $('benchScene').textContent='Loading';
  $('benchProgress').max=28500;
  function finish(error,report){
    if(done)return;
    done=true;
    transfer.abort();
    renderer?.setAnimationLoop(null);
    // A paired run opens a fresh game. Release this one's renderer
    // and device before the host creates the next frame.
    close?.();
    if(parent)return signal({error,report});
    $('benchRun').hidden=true;
    $('benchCard').hidden=false;
    $('benchTitle').textContent='Crew speed test';
    $('benchIntro').textContent=error||[api,stock?'Original':({balanced:'Balanced',desktop:'Desktop files'})[files]||'Full files',report.buffer,build].join(' · ');
    $('benchStart').textContent='Run again';
    $('benchStart').onclick=()=>location.reload();
    $('benchBack').onclick=()=>location.replace(location.pathname+'?solo');
    if(!report)return;
    $('benchTable').hidden=false;
    $('benchTable').querySelector('th').textContent='Scene';
    for(const row of report.rows){
      const tr=$('benchRows').insertRow();
      for(const v of [row.name,row.fps,row.p95+' ms',row.slow+'%'])tr.insertCell().textContent=v;
    }
    $('benchShare').hidden=false;
    $('benchDevice').parentElement.hidden=true;
    const field=$('benchReport');
    field.value=JSON.stringify(report);
    $('benchCopy').onclick=async()=>{
      try{await navigator.clipboard.writeText(field.value);$('benchStatus').textContent='Copied.'}
      catch{$('benchDetails').open=true;field.focus();field.select()}
    };
  }
  function interrupt(){finish('Keep the test visible and the screen at one size.')}
  parent?.addEventListener('crewstop',()=>finish('Stopped.'),{once:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)interrupt()});
  window.addEventListener('resize',()=>{if(size()!==viewport)interrupt()});
  $('benchStop').onclick=()=>finish('Stopped.');
  boot.lost=()=>finish(reason||'Graphics connection lost');
  boot.crash=boot.graphics=boot.restoreFailed=error=>finish(faultCategory(error));
  const run=({video,renderer:active,clock,weather,deck,interrupted})=>{
    // A stop, resize or loss can arrive during asynchronous scene setup.
    if(done)return;
    renderer=active;
    const canvas=renderer.domElement;
    const buffer=canvas.width+'×'+canvas.height;
    const step=route(deck,stick);
    clock.ms=Date.parse('2026-09-15T16:00:00Z');clock.rate=0;
    weather.select('clear');
    let start,first,second,previous;
    function frame(now){
      if(done)return;
      const at=performance.now();
      if(document.hidden||size()!==viewport||buffer!==canvas.width+'×'+canvas.height)return interrupt();
      if(video.blocked()||interrupted()||document.documentElement.dataset.renderer!==backend)return finish('Drive interrupted');
      try{
        track.arrive(at);
        const ms=start===undefined?-2000:at-start;
        if(ms>65000)return finish('The course did not finish.');
        const name=step(ms);
        if(name===null){
          const rows=track.results();
          if(rows.map(r=>r.name).join()!=='Helm,Chase,Bait,Cast,Haul')return finish('Incomplete throw');
          return finish(null,{api,stock,files,build,viewport,buffer,startup:first,setup:startup.setup,rows});
        }
        if(name!==previous||second!==Math.floor(ms/1000)){
          previous=name;second=Math.floor(ms/1000);
          signal({scene:name||'Warming up',ms:Math.max(0,ms)});
          if(!parent){
            $('benchScene').textContent=name||'Warming up';
            $('benchTime').textContent=Math.max(0,second)+'s';
            $('benchProgress').value=Math.max(0,ms);
          }
        }
        video.frame(now);
        if(done)return;
        const submitted=performance.now();
        startup.frame(at,submitted,!!name);
        if(start===undefined){start=submitted+2000;first=Math.round(submitted-started)}
        track.draw(name,at,submitted-at,renderer.info.render);
      }catch(e){console.error(e);finish('Incomplete drive or throw')}
    }
    video.start(frame);
  };
  try{
    if(document.hidden)return interrupt();
    signal({scene:'Loading boat',ms:0});
    const [{start},port,{makeSounder},wardrobe]=await Promise.all([
      import('../main.js'),open(),import('../sounder.js'),
      stock?null:outfit()
    ]);
    if(done)return;
    if(!port||document.documentElement.dataset.renderer!==backend)return finish(reason||'Renderer unavailable');
    startup.loaded(performance.now());
    signal({scene:'Preparing river',ms:0});
    if(wardrobe)boot.styleCrew=wardrobe;
    boot.benchmark={run,stick,seeds:courseSeeds};
    await start(boot,port,makeSounder);
  }catch(error){console.error(error);finish('Could not load the course')}
}
