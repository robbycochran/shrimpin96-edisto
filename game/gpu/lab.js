import {outing,pilotControls} from './ride.js';
import {supervise} from './recovery.js';
import {openRenderer} from './device.js';
import * as T from 'three';
import {camera,skiff} from './skiff.js';
import {creek} from './bank.js';
import {skyLight} from './sun.js';
import {layers} from './volume.js';
import {tile} from './tide.js';
import {startPass,swing} from './pass.js';

const find=id=>document.getElementById(id);
const query=new URLSearchParams(location.search);
// The game stays on WebGL 2 on a phone. So does this page, until you ask.
const requested=['f','g'].includes(query.get('api'))?query.get('api'):matchMedia('(pointer:coarse)').matches?'f':'g';
const loadout=['four','open'].includes(query.get('rig'))?query.get('rig'):'single';
const passage=outing(loadout);
let driving=false,first=true;
const defaults={moments:'dawn',places:'rail',effect:'air'};
const opts={};
let canvas=find('creek');
const status=find('status'),metric=find('metric'),results=find('results');
const labels={g:'WebGPU',f:'WebGL 2'};
const stopped=()=>document.body.dataset.result==='error';
let renderer,scene,eye,coast,light,rig,tide,post,actual;
let live=!matchMedia('(prefers-reduced-motion: reduce)').matches,at=.86,turn=.225;
let held=null,pass=null,last=0,pending=0,begin=0,draws=0;
function links(){
  for(const rig of document.querySelectorAll('[data-rig]')){
    rig.href=location.pathname+'?'+new URLSearchParams({api:requested,rig:rig.dataset.rig,...opts,move:live?'1':'0'});
    if(rig.dataset.rig===loadout)rig.setAttribute('aria-current','page');
  }
  for(const api in labels){
    const link=find(api);
    link.href=location.pathname+'?'+new URLSearchParams({api,rig:loadout,...opts,t:at.toFixed(3),angle:turn.toFixed(4),move:live?'1':'0'});
    if(api===(actual||requested))link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
}
function controls(){
  for(const key in defaults){
    for(const el of find(key).querySelectorAll('button')){
      el.setAttribute('aria-pressed',el.value===opts[key]);
      el.disabled=!!pass;
    }
  }
  const messages={
    plain:'Watch the water mirror the T-top and the dock. Drag across the water to orbit.',
    air:opts.moments==='night'?'Look for the spotlight shining through the mist. Drag to orbit.':'Look for shafts of light between the pilings. Drag across the water to orbit.',
    ao:'Check the shadows under the bench and along the cooler lid. Drag to orbit.'
  };
  find('caption').textContent=messages[opts.effect];
  find('orbit').textContent=live?'Ⅱ Pause':'▶ Play';
  find('orbit').setAttribute('aria-label',live?'Pause the camera move':'Play the camera move');
  find('drive').disabled=!post||!!pass;
  find('orbit').disabled=find('home').disabled=!!pass;
  find('time').textContent=pass?'Stop test':'Run test';
  links();
}

// Keep one pair per tab. A different scene, size or build invalidates the pair.
const key='creek-pass-v1';
const description=()=>['Orbit',canvas.width+'×'+canvas.height,loadout,opts.moments,opts.places,opts.effect].join(' · ');
function display(sample){
  const view=description();
  let lines={};
  try{
    const stored=JSON.parse(sessionStorage.getItem(key));
    if(stored?.view===view&&stored.build===document.querySelector('[name=build]')?.content)lines=stored.lines||{};
  }catch{}
  if(sample){
    const info=renderer.info.render;
    lines[actual]=sample.fps.toFixed(1)+' fps · median '+sample.median.toFixed(1)+' ms · p95 '+
      sample.slow.toFixed(1)+' ms · '+sample.long+'/'+sample.count+' over 33 ms\n'+info.drawCalls+' draws · '+Math.round(info.triangles).toLocaleString()+' triangles';
    try{
      sessionStorage.setItem(key,JSON.stringify({build:document.querySelector('[name=build]')?.content,view,lines}));
    }catch{}
  }
  const pair=Object.keys(labels).filter(id=>typeof lines[id]==='string').map(id=>labels[id]+'\n'+lines[id]);
  results.textContent=pair.length?[view,...pair].join('\n\n'):'';
  if(pair.length)find('measure').open=true;
}
function redraw(){
  if(!pending&&post&&!stopped()&&!document.hidden){
    pending=requestAnimationFrame(loop);
  }
}
function stopPass(sample){
  if(!pass)return;
  ({at,turn}=pass);
  pass=null;last=begin=0;live=false;
  if(sample)display(sample);
  else results.textContent='Test interrupted. Run again without resizing or switching tabs.';
  controls();redraw();
}
function resize(){
  const width=canvas.clientWidth,height=canvas.clientHeight;
  if(!width||!height)return;
  const scale=Math.min(Math.sqrt(880000/(width*height)),1.5,devicePixelRatio);
  const w=Math.floor(width*scale),h=Math.floor(height*scale);
  if(w===canvas.width&&h===canvas.height&&eye.aspect===w/h)return;
  stopPass();
  eye.aspect=w/h;eye.updateProjectionMatrix();
  renderer.setSize(w,h,false);post.resize(w,h);
  display();redraw();
}
function drive(on){
  driving=on;
  held=null;passage.clear();last=begin=draws=0;
  document.body.classList.toggle('driving',driving);
  find('helm').hidden=!driving;
  if(!driving){eye.fov=44;eye.updateProjectionMatrix();links()}
  resize();redraw();
}
function frame(dt=0){
  if(driving){
    passage.step(dt,!!held);
    rig.drive(eye,passage,dt);
    const text=passage.knots+' kn';
    if(find('speed').textContent!==text)find('speed').textContent=text;
  }else{
    const place=opts.places;
    const distance=(place==='rail'?8.9:8.43)*Math.max(1,Math.pow(.93/eye.aspect,.74));
    rig.frame(eye,at,place==='helm'?turn-.19:turn,distance,place);
  }
  light.setLight(opts.moments,rig.model,driving?passage.time:at,coast);
  renderer.info.reset();
  tide.capture(renderer,eye,driving?passage:null,dt);
  post.paint(renderer,scene,opts.effect);
}
function loop(t){
  pending=0;
  if(stopped()||document.hidden)return;
  const helm=opts.places==='helm';
  let test;
  if(pass){
    test=pass.step(t);
    at=.86+test.seconds;
    turn=.225+swing(helm,at);
  }else if(!driving&&live&&last){
    const next=at+Math.min((t-last)/1000,.08);
    turn+=swing(helm,next)-swing(helm,at);at=next;
  }
  const dt=last?Math.max(0,Math.min((t-last)/1000,.08)):0;
  last=t;
  try{frame(dt)}catch(error){disconnect(error);return}
  draws++;
  if(!begin||t-begin>=500||(!live&&!pass&&!driving)){
    const speed=begin&&draws>2&&t>begin&&(live||pass||driving)?Math.round(draws*1000/(t-begin))+' fps':'';
    const size=canvas.width+' × '+canvas.height;
    metric.textContent=(pass?Math.min(8,Math.ceil(8-test.seconds))+' s left':size)+(speed?'\n'+speed:'');
    begin=t;draws=0;
    if(!driving)links();
  }
  if(test?.score)stopPass(test.score);
  if(driving||live||pass)redraw();
}
function stop(){live=false;last=begin=0;controls()}
function connect(){
  const leave=()=>{if(post)drive(false)};
  pilotControls(passage,()=>driving&&post&&!stopped(),leave);
  find('drive').onclick=()=>drive(true);
  find('views').onclick=leave;
  for(const key in defaults){
    const options=find(key).querySelectorAll('button');
    const current=query.get(key);
    opts[key]=[...options].some(b=>b.value===current)?current:defaults[key];
    for(const btn of options)btn.onclick=()=>{opts[key]=btn.value;display();controls();redraw()};
  }
  if(query.has('move'))live=query.get('move')==='1';
  if(query.has('t')&&Math.abs(+query.get('t'))<86400)at=+query.get('t');
  if(query.has('angle')&&Math.abs(+query.get('angle'))<10000)turn=+query.get('angle');
  find('home').onclick=()=>{turn=.225;at=.86;stop();redraw()};
  find('orbit').onclick=()=>{live=!live;last=begin=0;controls();redraw()};
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){passage.clear();stopPass();last=begin=0}
    else redraw();
  });
  find('time').onclick=()=>{
    if(pass)return stopPass();
    if(held||!post||stopped())return;
    stop();pass={at,turn,step:startPass()};controls();
    results.textContent='Testing '+labels[actual]+'…';
    find('box').scrollIntoView({block:'nearest'});redraw();
  };
  controls();
}

function gestures(){
  canvas.onpointerdown=e=>{
    if(pass||held)return;
    if(!driving)stop();
    canvas.setPointerCapture(e.pointerId);held={id:e.pointerId,x:e.clientX,turn:driving?passage.orbit:turn};
  };
  canvas.onpointermove=e=>{
    if(held?.id!==e.pointerId)return;
    const delta=(e.clientX-held.x)/canvas.clientWidth*3.75;
    if(driving){passage.orbit=held.turn-delta;passage.delay=passage.time+1.4}
    else turn=held.turn+delta;
    redraw();
  };
  canvas.onlostpointercapture=()=>{held=null;links()};
}

let observer=null,disconnect,round=0,interrupted=false;
function suspend(){
  post=null;
  if(pending)cancelAnimationFrame(pending);
  pending=0;held=null;passage.clear();
  observer?.disconnect();observer=null;
  if(pass)interrupted=true;
  stopPass();
  renderer=scene=eye=rig=tide=coast=light=disconnect=null;
  last=begin=draws=0;
  metric.textContent='';
  find('drive').disabled=find('time').disabled=true;
}
function mount(device,reason,lost){
  const {caps}=device;
  renderer=device.renderer;actual=device.actual;
  canvas.replaceWith(device.canvas);canvas=device.canvas;
  gestures();
  disconnect=lost;
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  scene=new T.Scene();eye=camera(1);
  eye.coordinateSystem=renderer.coordinateSystem;
  light=skyLight(scene);
  rig=skiff(scene,loadout);coast=creek(scene);
  tide=tile(scene,light);post=layers(eye,light);
  if(first&&query.get('drive')==='1')drive(true);
  first=false;
  find('engine').textContent=labels[actual]+(requested!==actual?' fallback':'');
  resize();frame();
  observer=new ResizeObserver(()=>{if(post)resize()});observer.observe(canvas);
  if(interrupted){results.textContent='Graphics restored. Run the interrupted test again.';interrupted=false}
  const label=actual===requested?labels[actual]+' · verified':'WebGPU unavailable\nRunning '+labels[actual];
  document.body.dataset.backend=actual;
  status.textContent=label;
  document.body.dataset.result='ready';
  find('help').hidden=true;
  const detail=[
    'Requested '+labels[requested]+' · running '+labels[actual],
    reason,
    'Color attachments '+caps.attachments+' · texture edge '+caps.maxSize,
    'Verified '+caps.targets+' × '+caps.format+' · '+caps.samples+' sample · '+caps.depth,
    'Filter, blend, depth and orientation passed',
    'Build '+(document.querySelector('[name=build]')?.content||'local')+' · setup '+Math.round(performance.now()-round)+' ms'
  ].filter(Boolean);
  find('diag').textContent=detail.join('\n');
  find('time').disabled=false;
  controls();
}
export function start(fail){
  connect();
  const session=supervise({
    requested,mount,stop:suspend,fail,
    open:(api,lost,valid)=>openRenderer(canvas.cloneNode(false),api,lost,valid),
    notice(api){
      round=performance.now();
      document.body.removeAttribute('data-result');
      status.textContent='Starting '+labels[api]+'…';
    }
  });
  return session.start();
}
