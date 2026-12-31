// Stage representative surfaces while the loading screen is still up.
// Submit at most one background job per frame. Three still decides
// what to share and builds any missing variant on first use.
import {BufferGeometry,Group,HalfFloatType,InstancedBufferGeometry,LinearSRGBColorSpace,Uint16BufferAttribute,InstancedMesh,Line,LineSegments,Mesh,PerspectiveCamera,Points,RenderTarget,Sprite} from 'three/webgpu';
import {MAIN_DETAIL,viewLayers} from '../mirror.js';
import {drawInto} from '../passes.js';
import {kinds,traitsOf,wornAs} from '../finishes.js';
import {look} from '../governor.js';
import {lens} from '../whaler-fittings.js';
import {isHazed} from '../air.js';
import {lotPlacement} from './houses.js';
import {drawView} from './surfaces.js';
import {displaySpace} from './display.js';
import {needsWarmDraw} from './targets.js';
import {isThrow,isTarget,isVital,linkBehind} from './gather.js';

// Fidelity rules laps and seams on these two, in a shader of their own.
const ruled=look('relief')?['clapboard','roof'].map(k=>kinds.indexOf(k)):[];

const aimOf=o=>isTarget(o)||o.userData.early?-.4:isVital(o)?-.3:0;

// WebGPU bakes triangle winding (frontFace) into the render pipeline from the
// sign of matrixWorld's determinant on meshes. Walk ancestors so warm-up sees
// negative-scale parents even before the first scene matrixWorld update.
function isMirrored(o){
  if(!o.isMesh)return false;
  if(o.matrixWorldAutoUpdate===false)return o.matrixWorld.determinant()<0;
  let flip=false;
  for(let p=o;p;p=p.parent){
    const det=p.matrixAutoUpdate?p.scale.x*p.scale.y*p.scale.z:p.matrix.determinant();
    if(det<0)flip=!flip;
  }
  return flip;
}

/** Meshes with the same answer share their shaders. */
export function layout(o){
  const g=o.geometry,m=o.material,info=traitsOf(m);
  const attributes=Object.entries(g.attributes).map(([key,a])=>
    key+a.itemSize+(a.normalized?'n':'')).sort();
  // Distances are uniforms. Measuring from the origin or from each vertex
  // uses different code. Keep custom finishes and native graphs distinct.
  const custom=m.isNodeMaterial||m.name===lens.name||info&&Object.keys(info).some(k=>k!=='band'&&k!=='vertexBand');
  const surface=custom?m.id:info?.vertexBand?'vertexBand':!!info?.band;
  // Identical attributes can use different placement graphs. Let the
  // different index widths reuse one warm-up per house or skiff table.
  return [o.type,!!o.isInstancedMesh,isMirrored(o),attributes,lotPlacement(g)?.id,o.receiveShadow,!!o.instanceColor,m.type,surface,
    isHazed(m),!!wornAs(m),ruled.includes(wornAs(m)),!!m.userData.hazeRange,!!m.metalness,!!m.roughness,!!m.envMapIntensity,
    m.vertexColors,m.side,m.transparent,m.depthWrite,m.depthTest,m.fog,m.toneMapped,
    m.alphaTest>0,m.clearcoat>0,m.polygonOffset,m.alphaToCoverage,m.forceSinglePass,
    m.map?.minFilter,m.map?.wrapS,m.map?.wrapT,!!m.emissiveMap,!!m.bumpMap,!!m.normalMap,
    !!m.alphaMap,!!m.roughnessMap,!!m.metalnessMap].join('|');
}

export function representative(source,materialFor){
  const {geometry,material}=source;
  const paint=materialFor(material,geometry);
  if(!paint.isNodeMaterial&&!paint.isLineBasicMaterial&&!paint.isSpriteMaterial)return;
  let copy;
  if(source.isInstancedMesh){
    copy=new InstancedMesh(geometry,paint,0);
    copy.instanceMatrix=source.instanceMatrix;
    copy.instanceColor=source.instanceColor;
    copy.count=1;
  }else if(source.isSkinnedMesh){
    // Keep the palette binding for the empty warm-up triangle.
    copy=source.clone(false);
    copy.material=paint;
  }else if(source.isLine){
    copy=source.isLineSegments?new LineSegments(geometry,paint):new Line(geometry,paint);
  }else copy=source.isSprite?new Sprite(paint):source.isPoints?new Points(geometry,paint):new Mesh(geometry,paint);
  if(isMirrored(source))copy.scale.x=-1;
  copy.name=source.name;
  copy.userData.warmSample=true;
  if(source.userData.daymark)copy.userData.daymark=true;
  copy.receiveShadow=source.receiveShadow;
  copy.layers.mask=source.layers.mask;
  copy.frustumCulled=false;
  return copy;
}

function warmView(o,camera,waitForShape){
  if(!(o.isMesh||o.isSprite||o.isPoints||o.isLine&&!o.isLineLoop)||!o.material||Array.isArray(o.material)||!camera.layers.test(o.layers))return;
  if(o.isInstancedMesh&&o.instanceMatrix.count===0)return;
  if(!o.geometry.attributes.position?.count){
    if(o.geometry.userData.sculpt)waitForShape?.(o);
    return;
  }
  // Three caches a transparent mesh's sort center on its first compile
  // or draw. Capture the unculled net at rest so a delayed compile
  // cannot reorder its web, runoff and catch mid-haul.
  if(!o.frustumCulled&&!o.geometry.boundingSphere&&traitsOf(o.material)?.castMesh){
    o.geometry.computeBoundingSphere();
  }
  return drawView(o,o.material);
}

export function compileSample(renderer,sample,camera,world,display=false){
  // Three r187 includes the background in every compile list. Keep
  // the actual lights but restore the sky before the first yield.
  const background=world.background;
  try{
    world.background=null;
    const compile=()=>renderer.compileAsync(sample,camera,world);
    return display?displaySpace(renderer,compile):compile();
  }finally{world.background=background}
}

// A first shaded hull surface gives the current context a chance to
// reuse its programs. Only a long wait warrants batching the remaining
// layouts behind the loading screen. Three may run its own shadow pass.
// Return true from gathers() when the opening will gather its own programs.
// It needs far fewer than every layout here, and the idle queue has the rest.
export function warmCrew(renderer,scene,materialFor,prepare,now=()=>performance.now(),gathers=()=>false){
  let stopped=false,resume;
  const ready=new Promise(resolve=>{resume=resolve});
  const blocked=()=>stopped||renderer.getContext().isContextLost();
  async function run(){
    if(blocked())return;
    const eye=new PerspectiveCamera(),group=new Group(),seen=new Set();
    viewLayers(eye,'prepare');
    const roots=[];
    prepare(root=>roots.push(root));
    function collect(o){
      const view=warmView(o,eye);
      if(!view)return;
      const key=layout(view);
      if(seen.has(key))return;
      seen.add(key);
      const sample=representative(view,materialFor);
      if(sample)group.add(sample);
    }
    // A cached start needs only the hull. Leave the other roots alone
    // until the driver shows that it needs the parallel batch.
    let next=0;
    while(next<roots.length&&!group.children.length)roots[next++].traverse(collect);
    const first=group.children.find(o=>o.isMesh&&o.receiveShadow)??group.children[0];
    if(!first)return;
    first.removeFromParent();
    const start=now();
    await compileSample(renderer,first,eye,scene);
    // This includes the shadow pass. The title waits for about 60 programs in
    // its first frame, so let it gather them however quick this one was. A phone
    // can have the hull saved and the rest not, as after an update of the game.
    // An iPhone 17 Pro then built them on the spot for about 20 seconds.
    const took=now()-start;
    if(blocked()||gathers()||took<250)return;
    while(next<roots.length)roots[next++].traverse(collect);
    // The first creek and wharf can arrive before the idle queue gets
    // a turn. Include packed skiffs with the houses and dock surfaces.
    scene.traverse(o=>{
      if(o.userData.waterfront||lotPlacement(o.geometry))o.traverse(collect);
    });
    if(group.children.length)await compileSample(renderer,group,eye,scene);
  }
  const pending=run().catch(error=>{
    if(!stopped)console.warn('Crew will compile on demand',error);
  }).finally(resume);
  // A replacement can start immediately. Let the old GL renderer
  // survive until Three finishes polling its own program table.
  return {ready,stop(){stopped=true;resume();return pending}};
}

// Conversion needs the real placement table, keyed by the original
// geometry. Only replace the buffers after representative() did that.
function rowView(source,copy=a=>a){
  const row=source.isInstancedBufferGeometry?new InstancedBufferGeometry():new BufferGeometry();
  for(const [name,attribute] of Object.entries(source.attributes))row.setAttribute(name,copy(attribute));
  return row;
}

// The driver may defer native work until a complete primitive. Repeat one
// vertex for a zero-length line or a zero-area triangle. The cached
// render object in r187 can delete detached attributes on disposal.
// Own the small buffers, including instance streams, for this draw only.
export function submitPrimitive(sample,rows){
  const streams=new Map();
  function vertex(a){
    if(a.isInterleavedBufferAttribute){
      const d=a.data;
      if(!streams.has(d)){
        const stream=new d.constructor(d.array.slice(0,d.stride),d.stride,d.meshPerAttribute);
        streams.set(d,stream.setUsage(d.usage));
      }
      return new a.constructor(streams.get(d),a.itemSize,a.offset,a.normalized);
    }
    const copy=new a.constructor(a.array.slice(0,a.itemSize),a.itemSize,a.normalized,a.meshPerAttribute);
    copy.gpuType=a.gpuType;
    return copy.setUsage(a.usage);
  }
  const row=rowView(sample.geometry,vertex);
  row.setIndex(new Uint16BufferAttribute(sample.isLine?[0,0]:[0,0,0],1));
  if(row.isInstancedBufferGeometry)row.instanceCount=1;
  if(sample.isInstancedMesh){
    sample.instanceMatrix=vertex(sample.instanceMatrix);
    if(sample.instanceColor)sample.instanceColor=vertex(sample.instanceColor);
  }
  sample.count=1;
  sample.geometry=row;
  rows.push(row);
}
function retire(rows){
  for(const row of rows)row.dispose();
  rows.length=0;
}

// Run before the first world draw overwrites the loading view. Reuse
// the pickup's own lights. Clones can produce a different shader.
function preparePickup(renderer,{sample,world,camera}){
  if(!sample)return;
  const rows=[],hidden=world.children.filter(o=>o.visible&&!o.isLight);
  try{
    sample.traverse(o=>{if(o.isMesh||o.isLine)submitPrimitive(o,rows)});
    for(const child of hidden)child.visible=false;
    world.add(sample);
    renderer.render(world,camera);
  }finally{
    sample.removeFromParent();
    for(const child of hidden)child.visible=true;
    retire(rows);
  }
}

// Packed shore rows use the geometry's instance count even on a Mesh
// with count zero.
function emptyRow(source){
  const row=rowView(source);
  row.setIndex(source.index);
  row.instanceCount=0;
  return row;
}

// Give the browser a chance to paint first. Idle deadlines can expire
// in clusters during a busy launch and leave work queued well inland.
// Schedule at most one task per frame. Pausing the frame loop in a
// background tab also pauses new work.
function afterPaint(run,delay=0){
  let timer;
  const frame=requestAnimationFrame(()=>{timer=setTimeout(run,delay)});
  return ()=>{
    cancelAnimationFrame(frame);
    clearTimeout(timer);
  };
}

// Draw one real object and its shadow where nobody sees it. A linked
// program can still leave work for its first draw, and compileAsync never
// reaches the shadow pass. Match the layout of Three's own screen buffer.
function drawOffstage(renderer,part,show){
  const target=new RenderTarget(1,1,{type:HalfFloatType,colorSpace:LinearSRGBColorSpace,samples:renderer.samples||0});
  const paint=renderer.getRenderObjectFunction();
  try{
    renderer.setRenderObjectFunction((o,...rest)=>{if(o===part||Array.isArray(part)&&part.includes(o))paint(o,...rest)});
    show(part,(world,camera)=>drawInto(renderer,target,world,camera));
  }finally{
    renderer.setRenderObjectFunction(paint);
    target.dispose();
  }
}

/** @param {{schedule?:typeof afterPaint, inMenu?:()=>boolean, repaint?:()=>void, underway?:()=>boolean, now?:()=>number, last?:import('../../types/graphics.js').Rehearsal, linking?:()=>boolean, towing?:()=>boolean, gauges?:()=>boolean|Promise<void>, filter?:()=>boolean|Promise<void>, held?:()=>boolean, filming?:()=>boolean, choosing?:()=>boolean, restful?:()=>boolean}} [options] */
export function warmPasses(renderer,scene,coast,materialFor,prepare,options={}){
  const {schedule=afterPaint,inMenu=()=>true,repaint,underway,now=()=>performance.now(),linking=()=>false,towing=()=>false,held=()=>false,filming=()=>false,choosing=()=>false,restful=()=>false}=options;
  let {last,gauges,filter}=options;
  const quiet=last?.settled??(()=>true),sooner=()=>!!last?.sooner?.();
  const eye=new PerspectiveCamera();
  // The film moves the boat too, and so does a loss while it plays.
  const needsDraw=needsWarmDraw(renderer),moving=!inMenu()&&underway?.();
  const prime=needsDraw&&!moving;
  const atDock=prime&&inMenu();
  const lost=()=>renderer.getContext?.()?.isContextLost?.();
  const rows=[];
  // The two eyes use the same lights and half-float scene format. Compile
  // their union on the normal color path. Holding the live mirror as the
  // render target across a compiler yield can bind it as its own input.
  viewLayers(eye,'prepare');
  // Keep at most one background job in flight.
  const started=new Set(),first=new Set(),waterfront=new Set(),turns=new Map(),soon=new Set(),aims=new Map(),throws=new Set();
  let pending=new Map(),stopped=false,cancel,compiling,launch,menuOnly=false,stalls=0;
  // A worker can finish an animal after the initial scene traversal.
  // Its empty geometry has no usable layout yet. Listen once per mesh
  // and let the normal frame queue handle the finished attributes.
  const waiting=new Map();
  // The ibis, then the first throw up to the gold ring, then the dredger,
  // B&B's wharf and the DNR patrol. The tow can do the ring and what follows. It can't do the rest
  // of the throw, so a menu does that first.
  const ibis=-1.9,markRing=-1.5,farPlace=-1.4;
  function waitForShape(o){
    if(waiting.has(o))return;
    const geo=o.geometry;
    function clear(){
      geo.removeEventListener('sculpted',ready);
      waiting.delete(o);
    }
    function ready(){
      clear();
      if(!stopped&&o.geometry===geo&&geo.attributes.position.count)added({child:o});
    }
    waiting.set(o,clear);
    geo.addEventListener('sculpted',ready);
  }
  function stage(root,world=scene,camera=eye,pass='world'){
    root.traverse(o=>{
      const view=warmView(o,camera,world===scene?waitForShape:undefined);
      if(!view)return;
      const key=world.id+'|'+camera.id+'|'+layout(view);
      if(started.has(key))return;
      if(pass==='launch')first.add(key);
      // Leaving the trailer also reveals a pair of navigation signs
      // and packed skiffs. Keep those out of direct-start loading.
      if(world===scene&&(o.userData.waterfront||atDock&&(o.userData.daymark||lotPlacement(view.geometry)))){
        waterfront.add(key);
        if(turns.get(key)===farPlace)turns.delete(key);
      }
      // Docks a jump away. They lead the queue but stay out of the first frame.
      else if(o.userData.soon)soon.add(key);
      // What a mission needs, and the crew's gear for it. Each shader takes a
      // slow phone a second, and a mission waits at its start for the lot.
      // `early` is for what comes in after that start.
      if(world===scene&&isThrow(o))throws.add(key);
      if(world===scene&&aimOf(o))aims.set(key,Math.min(aims.get(key)??0,aimOf(o)));
      // The mullet jumps during the tow, so it goes ahead of the first houses.
      // The ibis can fly over soon after them. A direct start waits for neither.
      const {turn}=o.userData;
      // A house that shares a shader with a place further off keeps its own turn.
      if(turn&&!(turn===farPlace&&waterfront.has(key)&&!turns.has(key))){waterfront.add(key);turns.set(key,turn)}
      const size=view.geometry.attributes.position?.count;
      if(size&&size<(pending.get(key)?.size??Infinity))pending.set(key,{view,size,world,camera,pass});
    });
  }
  // A link never reaches the shadow pass. Draw these once more behind the
  // menu with their shadow on.
  function shade(root){
    root.traverse(o=>{
      const view=o.userData.shade&&warmView(o,eye);
      if(!view)return;
      const key=scene.id+'|shade|'+layout(view);
      if(started.has(key))return;
      waterfront.add(key);turns.set(key,o.userData.shade);
      pending.set(key,{view,world:scene,camera:eye,pass:'shade'});
    });
  }
  // Give separate passes their own camera and lights. Keep the broad
  // shoreline ahead of hidden gear and animated wildlife, then props.
  const prepared=new Set();
  // Work after the ibis is for the first throw. While the cover waits for a
  // tap it goes first, since Cast can be that tap. The film never shares its
  // frames with it.
  const forCast=key=>turns.get(key)>ibis&&turns.get(key)<=markRing;
  let mood='',resting=false,picking=false;
  function readMood(){
    const next=held()?'cover':filming()?'film':'';
    if(next===mood)return;
    mood=next;order();
  }
  function priority([key,{view,world,pass}]){
    // Its own lights need a draw that waits for its shaders, and the film never
    // shows it.
    if(picking&&throws.has(key))return -4;
    if(pass==='pickup')return mood==='film'?9:-3;
    if(forCast(key)&&mood)return mood==='film'?9:turns.get(key)-1;
    if(turns.has(key))return turns.get(key);
    if(waterfront.has(key))return -2;
    if(world!==scene)return -1;
    if(soon.has(key))return -.5;
    if(resting&&aims.has(key))return aims.get(key);
    const {lot,axis0}=view.geometry.attributes;
    if(lot||axis0)return lot?0:1;
    return prepared.has(key)||traitsOf(view.material)?.beat?2:3;
  }
  function order(){
    pending=new Map([...pending].sort((a,b)=>priority(a)-priority(b)));
  }
  // The Missions list covers a boat at rest, and most of what it offers starts
  // with a throw. Get the poles and the net ready while the player reads it.
  function readList(){
    const open=choosing()&&!underway?.();
    if(open===picking)return;
    picking=open;order();
  }
  const forList=()=>picking&&throws.has(pending.keys().next().value);
  function added({child}){
    try{
      stage(child);
      // A late mesh gets the same priority as a synchronous sculpt.
      if(child.geometry?.userData.sculpt)order();
      if(!cancel&&!compiling&&!waitingForDraw&&pending.size)cancel=schedule(step);
    }catch(error){fail(error)}
  }
  function clearLaunch(){
    launch?.removeFromParent();launch=null;
    retire(rows);submitted=false;
    if(waitingForDraw){
      waitingForDraw=false;
      if(!stopped&&(pending.size||last))cancel=schedule(step);
    }
  }
  // The V2 cover may freeze the scene between two scheduling callbacks.
  // Retire the copies only after a real render saw them.
  let submitted=false,waitingForDraw=false;
  function drewLaunch(){
    if(submitted)return;
    submitted=true;
    queueMicrotask(behind?drewUnlinked:clearLaunch);
  }
  // That draw only asked for the shaders. Three left the copy out, so the page
  // can still answer a tap and the film runs on. Draw it again once the links
  // are in, unless a tap has started the film or the trip meanwhile.
  // One list of links for each copy.
  let behind;
  async function drewUnlinked(){
    const jobs=behind.flat();
    behind=null;
    if(jobs.length){
      compiling=Promise.all(jobs);
      try{await compiling}catch{}finally{compiling=null}
      if(stopped)return;
      if(inMenu()&&!filming()&&launch){
        submitted=false;
        if(held())repaint?.();
        return;
      }
    }
    clearLaunch();
  }
  function launchSample(sample){
    if(prime&&(sample.isMesh||sample.isSprite||sample.isLine)){
      submitPrimitive(sample,rows);
      // One view is enough. Both eyes share these programs. A cover's sun
      // skips the deck's own layer, so show it a shadow on the common one.
      sample.layers.set(sample.castShadow?0:MAIN_DETAIL);
    }else{
      if(sample.geometry.isInstancedBufferGeometry)sample.geometry=emptyRow(sample.geometry);
      sample.count=0;
    }
    sample.userData.menuSample=true;
    sample.onAfterRender=drewLaunch;
    return sample;
  }
  // After a skipped tow the houses are seconds away and the mullet isn't, so
  // it falls in behind them and waits for the same rest as any shore job.
  // Only a menu hides the work for the first throw, so it leaves the tow alone
  // and returns to its usual place.
  function castOff(){
    if(!turns.size||inMenu())return;
    const tow=towing(),count=turns.size;
    for(const key of turns.keys()){
      const passing=!forCast(key)||turns.get(key)===markRing;
      if(passing&&tow)continue;
      turns.delete(key);waterfront.delete(key);
      if(passing)soon.add(key);
      // Its first real shadow can't be any later than this.
      else if(pending.get(key)?.pass==='shade')pending.delete(key);
    }
    if(turns.size<count)order();
  }
  let idleSince;
  function available(pickup){
    if(inMenu()){
      idleSince=undefined;
      return mood!=='film'||!pickup&&!forCast(pending.keys().next().value);
    }
    // The first houses come into view seconds after the boat leaves the ramp.
    // Built then, they froze an iPhone 13 mini for over three seconds. A hitch
    // while the truck backs down costs far less.
    const early=waterfront.has(pending.keys().next().value);
    if(early&&towing())return true;
    if(menuOnly)return false;
    if(pickup&&!underway?.())return true;
    // Each shore job can cost a frame. A boat also stops for every throw and
    // slows in a creek, so wait until this one is really resting. The few jobs
    // for the first houses can't wait that long.
    if(!quiet()){
      if(!sooner())idleSince=undefined;
      return false;
    }
    return parked(early?500:3000);
  }
  // Controls can open just before the first throttle event. Don't
  // fill that gap with a job that could stall the first turn.
  function parked(rest=500){
    if(!underway)return true;
    if(underway()){
      idleSince=undefined;
      return false;
    }
    const t=now();
    idleSince??=t;
    return t-idleSince>=rest;
  }
  function stop(){
    stopped=true;
    cancel?.();
    coast.removeEventListener('childadded',added);
    for(const clear of waiting.values())clear();
    pending.clear();clearLaunch();
    return compiling;
  }
  // The queue would build shore parts during the tow, and each one can hold the
  // page. While a cover hides the ramp, get ready what shows soon after it: the
  // first houses, the mullet, the ibis and the pickup. The rest wait until the boat is off
  // the trailer. Three can only compile one list at a time. A shader that never links must not hold the
  // cover, so stop waiting after a while. Nothing is drawn after that. The other
  // lists still link, and the queue stays put until they have.
  let holding=false,rampReady=false;
  async function ahead(limit=20000){
    if(stopped||!prime||holding||lost())return;
    rampReady=true;
    let late=false,timer;
    const cut=/** @type {Promise<void>} */(new Promise(resolve=>{timer=setTimeout(()=>{late=true;resolve()},limit)}));
    try{await Promise.race([linkAhead(()=>stopped||lost(),()=>late),cut])}finally{clearTimeout(timer)}
  }
  async function linkAhead(over,late){
    holding=true;
    try{
      while(compiling)await compiling.catch(()=>{});
      if(over())return;
      const parts=new Group(),pickups=new Map();
      for(const [key,{view,world,camera,pass}] of pending){
        const pickup=pass==='pickup';
        if(!pickup&&(world!==scene||pass!=='world'||!waterfront.has(key)||turns.get(key)>ibis))continue;
        pending.delete(key);started.add(key);
        const sample=representative(view,materialFor);
        if(!sample)continue;
        if(!pickup)parts.add(sample);
        else{
          if(!pickups.has(world))pickups.set(world,{sample:new Group(),world,camera});
          pickups.get(world).sample.add(sample);
        }
      }
      const drawn=parts.children.slice(),lists=[[parts,eye,scene]];
      // These copies are drawn with the next frame, ready or not.
      if(launch)lists.push([launch,eye,scene]);
      for(const {sample,world,camera} of pickups.values())lists.push([sample,camera,world]);
      for(const [sample,camera,world] of lists){
        if(!sample.children.length)continue;
        // A replacement waits for this before it lets go of the renderer.
        compiling=compileSample(renderer,sample,camera,world);
        try{await compiling}finally{compiling=null}
        if(over())return;
      }
      if(late())return;
      // The driver has more to do the first time it draws with a program.
      if(drawn.length){
        scene.add(parts);
        try{drawOffstage(renderer,drawn,(_,draw)=>draw(scene,eye))}
        finally{parts.removeFromParent()}
      }
      for(const job of pickups.values())preparePickup(renderer,job);
    }finally{holding=false}
  }
  stop.ahead=ahead;
  function fail(error){
    if(!stopped)console.warn('Coast will compile on demand',error);
    stop();
  }
  function nextJob(){
    const {world,camera,pass}=pending.values().next().value;
    // An immediate launch may get a single job before the player is
    // driving. Prepare the entire pickup pass with its own lights.
    const together=forList(),limit=pass==='pickup'||together?4:1;
    const samples=[];
    for(const [key,item] of pending){
      if(item.world!==world||item.camera!==camera||item.pass!==pass||together&&!throws.has(key))break;
      pending.delete(key);started.add(key);
      const sample=representative(item.view,materialFor);
      if(sample){
        sample.castShadow=pass==='shade';
        // Nothing is drawn behind the list, so these can go ahead of what is
        // left from the launch. See rankOf in gather.js.
        if(together)sample.userData.next=true;
        samples.push(sample);
      }
      if(samples.length===limit)break;
    }
    const sample=samples.length>1?new Group().add(...samples):samples[0];
    return {sample,world,camera,pass};
  }
  // The cooler is a view of its own, so the coast never leads to it. Build
  // it, link one layout at a time, then draw each part once offstage.
  let encore;
  function rehearse(){
    if(last.over){last=null;return}
    if(!encore){
      const parts=last.parts(),links=new Map();
      for(const part of parts){
        const view=warmView(part,eye);
        if(view&&!links.has(layout(view)))links.set(layout(view),view);
      }
      encore=[...links.values()].map(view=>()=>{
        const sample=representative(view,materialFor);
        return sample&&compileSample(renderer,sample,eye,scene);
      });
      const {show}=last;
      for(const part of parts)encore.push(()=>drawOffstage(renderer,part,show));
      return;
    }
    const job=encore.shift();
    if(!encore.length)last=null;
    return job?.();
  }
  async function step(){
    if(stopped)return;
    try{
      // Loss can precede the canvas event by one task. Don't start
      // another program on a context that can't make a shader.
      if(lost()){
        stop();return;
      }
      // The title is waiting for its own programs. A draw here would block
      // until the driver had finished all of them.
      readList();
      if(holding||linking()&&!forList()){
        cancel=schedule(step,100);return;
      }
      // A rest only helps a slow phone if nothing at all is drawn.
      if(restful()){
        cancel=schedule(step,100);return;
      }
      if(forList()&&renderer.getRenderTarget()===null){
        const {sample,world,camera}=nextJob();
        if(sample){
          compiling=compileSample(renderer,sample,camera,world);
          try{await compiling}finally{compiling=null}
          if(stopped)return;
        }
        cancel=pending.size||last?schedule(step):null;
        return;
      }
      // Let the first world submission finish before adding the creek
      // materials. Keep the samples for one menu frame, including its
      // mirror. Even an immediate tap can outrun an async float pipeline.
      if(launch&&!launch.parent){
        if(prime&&(held()||filming()))behind=launch.children.map(o=>linkBehind(renderer.backend,o));
        scene.add(launch);
        if(!pending.size&&!last){cancel=null;return}
      }
      castOff();readMood();
      // The drive down a prepared ramp has nothing left worth a stop.
      if(rampReady&&towing()){
        cancel=schedule(step,250);return;
      }
      // The gauges and the screen filter draw outside this scene. Give each a
      // turn once the first houses are done, while the menu or the ramp still
      // hides it. Both are for the helm, so the film leaves them alone, and a
      // waiting cover builds the filter first.
      const lead=pending.entries().next().value,place=lead?priority(lead):0;
      const free=(inMenu()||towing())&&mood!=='film'&&place>-2;
      let extra=filter&&(free||mood==='cover'&&place>-3)&&filter();
      if(extra===true)filter=null;
      else if(!extra&&gauges&&free){
        extra=gauges();
        if(extra===true)gauges=null;
      }
      if(extra){
        // Their shaders link in the background. The next turn draws them.
        if(extra!==true){
          compiling=extra;
          try{await compiling}finally{compiling=null}
          if(stopped)return;
        }
        cancel=pending.size||last?schedule(step):null;
        return;
      }
      // Suspend speculative work on throttle and while coasting. After a
      // driver stall, save the remaining jobs for setup or a pause.
      if(!pending.size||!available(pending.values().next().value.pass==='pickup')){
        // A slow shore job holds the rest for a menu. Each cooler job is
        // short and only runs beside a parked boat, so it can go ahead.
        const ready=(last?.settled()||sooner())&&(inMenu()||parked())&&renderer.getRenderTarget()===null;
        if(ready){
          compiling=rehearse();
          try{await compiling}finally{compiling=null}
          if(stopped)return;
        }
        cancel=pending.size||last?schedule(step,ready?0:250):null;
        return;
      }
      if(renderer.getRenderTarget()===null){
        // A boat that rests can start a mission next. Until then the order suits
        // the drive from the ramp, which gets no turn once it's under way.
        if(!resting&&aims.size&&!inMenu()&&!towing()&&place>-2){resting=true;order()}
        const menuDraw=prime&&!submitted&&inMenu()&&waterfront.has(pending.keys().next().value);
        const job=nextJob(),{sample,world,camera,pass}=job;
        if(prime&&sample&&pass==='pickup'){
          // The film puts these off, so they come first once it ends. Drawn
          // right away they held an iPhone 17 Pro for two seconds, just as a
          // landing was chosen. Link them in the background first.
          compiling=compileSample(renderer,sample,camera,world);
          try{await compiling}finally{compiling=null}
          if(stopped)return;
          // This draw clears the screen. A still page has no next frame to
          // cover it. The film or the drive may have begun meanwhile.
          readMood();
          if(available(true)){preparePickup(renderer,job);repaint?.()}
        }
        else if(sample&&menuDraw){
          const still=mood==='cover';
          // A page that moves is never worth a frame that waits for a link. It
          // may be about to get a tap.
          if(pass==='shade'||!still)behind=[linkBehind(renderer.backend,sample)];
          else if(still){
            // Link in the background so the page still answers a tap. If that
            // tap started the film, leave the draw to the part itself.
            compiling=compileSample(renderer,sample,camera,world);
            try{await compiling}finally{compiling=null}
            if(stopped)return;
            if(!held()){cancel=schedule(step);return}
          }
          // One layout per menu turn. The first turn can still have
          // the creek copies waiting for a frame under a frozen cover.
          (launch??=new Group()).add(launchSample(sample));
          if(!launch.parent)scene.add(launch);
          // The cover can skip rendering even while rAF runs. Let the
          // actual draw resume the queue so an idle menu cannot pile up
          // work for the first frame on the water.
          waitingForDraw=true;
          cancel=null;
          // The held cover has no next frame of its own. Without one the
          // queue stopped here, and everything left ran in the film.
          if(still)repaint?.();
          return;
        }else if(sample){
          const start=now(),frame=renderer.info.frame,menu=inMenu()||towing();
          compiling=compileSample(renderer,sample,camera,world,pass==='display');
          try{await compiling}finally{compiling=null}
          if(stopped)return;
          // A long promise is harmless if the boat kept moving smoothly.
          // Three increments info.frame once per animation callback.
          const ms=now()-start;
          const frames=renderer.info.frame-frame;
          // The title blocks frames with its own first draws, and the
          // departure does it once more. Blame the driver only for two
          // stalls in a row outside the menu and the tow.
          if(!menu){
            stalls=ms>=50&&ms>40*frames?stalls+1:0;
            menuOnly=stalls>1;
          }
        }
      }
      if(!stopped)cancel=pending.size||last?schedule(step):null;
    }catch(error){fail(error)}
  }
  try{
    if(prime&&lost())return stop;
    const firstFrame=root=>stage(root,scene,eye,'launch');
    // Reserve optional surfaces only when a zero-count sample works.
    // WebGL needs actual draws, which can stall the launch itself.
    prepare(stage,firstFrame,!needsDraw&&!moving?firstFrame:undefined);
    if(atDock)shade(scene);
    for(const key of pending.keys())prepared.add(key);
    stage(coast);
    order();
    // A direct departure has no menu frames for these programs. Include
    // just the first waterfront in the initial world submission.
    // Keep one job per frame behind the menu and skip an underway restore.
    if(!inMenu()&&!underway?.()){
      for(const key of waterfront)if(!turns.has(key))first.add(key);
    }
    // WebGPU can prepare a zero-count sample without issuing a draw.
    for(const key of first){
      const view=pending.get(key)?.view;
      if(!view||view.geometry.isInstancedBufferGeometry&&!waterfront.has(key))continue;
      const sample=representative(view,materialFor);
      if(!sample)continue;
      (launch??=new Group()).add(launchSample(sample));
      started.add(key);pending.delete(key);
    }
    first.clear();
    coast.addEventListener('childadded',added);
    // Nobody can reach a can from the menu, so let its first picture go ahead.
    const pickup=()=>pending.values().next().value?.pass==='pickup';
    if(prime&&!atDock&&pickup()&&renderer.getRenderTarget()===null){
      preparePickup(renderer,nextJob());
    }
    // The direct camera already sees the creek. The trailer waits for
    // the next view. On WebGPU submit the pickup as soon as the first
    // world draw has initialized its lighting.
    if(launch&&!inMenu())scene.add(launch);
    if(pickup()&&!atDock){
      cancel=()=>{}; // Reserve this turn. step checks stopped on entry.
      queueMicrotask(step);
    }else if((launch&&!launch.parent)||pending.size||last)cancel=schedule(step);
  }catch(error){fail(error)}
  return stop;
}
