import {MAIN_DETAIL} from '../mirror.js';

// Three links one program at a time during a draw and waits for each.
// Draw once without waiting, so the driver can build the whole set
// together, then draw again when they are ready. Unready objects are
// skipped, so only do this behind a loading cover.
//
// Any other call to the driver can wait behind the links already asked for.
// Safari drops a canvas when one call waits 15 s, and an iPhone 13 mini can
// need that long for the 100 programs of a first view. So a collected draw
// only sends its pictures and shapes. Its programs follow in small groups, and
// nothing should draw until busy is false.
// Ranks up to this one are what a trip can't open without.
// Ranks up to `aimed` are what a mission needs as well.
const vital=3,aimed=vital+.35,pause=300,breath=120,slice=30,settling=120000;
// What a mission needs links a few at a time, and scenery waits for it this long.
const few=4,burst=120,patience=15000;
// Seconds before the frame a shot was prepared at, to reach back to its cut.
const runIn=5;
// The rank of the last pieces of something on screen, just ahead of later shots.
const closing=7.5;
// The open chart hides everything else. Its shader waits for what a throw needs,
// but not for the boat, floats and signs behind it.
const chart=.7;
// Under this share of half the picture's height nobody misses it.
const tiny=.1;
// A stand-in has the size of the row it stands in for, if that is known.
export function sizable(object,camera){
  const row=object.source??object,ball=row.isInstancedMesh?row.boundingSphere:row.geometry?.boundingSphere;
  if(!ball||!camera?.projectionMatrix)return true;
  const {x,y,z}=ball.center,m=object.matrixWorld.elements,c=camera.matrixWorld.elements;
  const away=Math.hypot(...[0,1,2].map(i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12]-c[i+12]));
  const radius=ball.radius*object.matrixWorld.getMaxScaleOnAxis();
  return away<=radius||radius/away*camera.projectionMatrix.elements[5]>tiny;
}
export const isVital=object=>{
  for(let o=object;o;o=o.parent)if(o.userData?.vital)return true;
  return false;
};
// Next comes what is marked `urgent`: 1 for what a mission aims for, 2 for the
// far shore, 3 for what a boat can hit. The bait poles and the net are .5,
// ahead of every other target, because a throw can't start without them. None
// of it holds back a launch.
export function urgencyOf(object){
  for(let o=object;o;o=o.parent)if(o.userData?.urgent)return o.userData.urgent;
  return 0;
}
export const isTarget=object=>{const urgent=urgencyOf(object);return urgent>0&&urgent<=1};
export const isThrow=object=>isTarget(object)&&urgencyOf(object)<1;
// A boat or a bird in pieces looks broken. Its parts belong to the outermost
// thing with a name, short of a group marked `apart`. The banks and trees are single meshes and need no company.
const wholeOf=object=>{
  let whole;
  for(let o=object;o.parent&&!o.userData?.apart;o=o.parent)if(o.name)whole=o;
  return whole&&whole!==object?whole:object.parent&&Object.keys(object.parent.userData??{}).length?object.parent:null;
};
// On the boat only what is marked `whole` has to wait for all its parts, like the
// cooler. A missing crew member looks worse than one without a boot's shadow.
// The shrimp in it are drawn by a stand-in, so ask the one it stands in for.
const partOf=object=>{
  if(object.source&&isVital(object.source))object=object.source;
  if(!isVital(object))return wholeOf(object);
  for(let o=object.parent;o;o=o.parent)if(o.userData?.whole)return o;
  return null;
};
// A shadow or a full-screen pass can be drawn once and kept, so it can't be
// missing. Three draws the sky and the light it casts as meshes without a
// parent. So are our stand-ins for packed shore rows, see scenery.js, so go by
// the names Three gives its own materials.
// The waves, the wake and the sky's light are small pictures with a scene of
// their own, marked `kept`. Without them the water is tan and the paint brown.
const threes=/^(Background\.|PMREM)/;
const alone=(object,scene)=>object.isQuadMesh||object.parent===null&&threes.test(object.material?.name)||!!scene?.userData?.kept;
const kept=(object,scene)=>alone(object,scene)||!!scene?.overrideMaterial;
// The sun draws its shadows again every frame, see sky.js. A shadow the boat's
// new crew or gear casts can come a moment later than they do.
const passing=(object,scene)=>scene?.overrideMaterial?.name==='ShadowMaterial'&&!!object?.parent;
export function gatherPrograms(renderer,{later=(fn,ms=0)=>setTimeout(fn,ms),limit=45000,share=120,most=8,now=()=>performance.now()}={}){
  const {backend}=renderer,create=backend.createRenderPipeline,createProgram=backend.createProgram;
  // A covered view that somebody is waiting for goes first. It wants what it
  // draws, also when another view asked for that before.
  const waiting=[],unfinished=new Map(),quiet=[];
  let wanted=null,giveUp=null,dropped=false,tight=false;
  const vitals=new Set();
  let pending=[],linking=null,open=0,asks=0,behind=0,out=0,gone=false,scheduled=false,show=null,showing=false,fresh=false,holding=false,short=false;
  const lost=()=>gone||=!!renderer.getContext?.()?.isContextLost?.();
  // Reading back a finished program waits behind its neighbors too. Leave the
  // whole group alone until the last one is ready.
  const {gl,parallel}=backend,asked=new Set(),ready=new Set();
  if(gl&&parallel){
    const query=gl.getProgramParameter;
    gl.getProgramParameter=function(program,key){
      const answer=query.call(this,program,key);
      if(key!==parallel.COMPLETION_STATUS_KHR||lost())return answer;
      // Three deleted this one while it was linking. It will never be ready.
      if(answer===null){
        asked.delete(program);ready.delete(program);
        return true;
      }
      asked.add(program);
      if(answer)ready.add(program);
      if(ready.size<asked.size)return false;
      // The others answer for themselves the next time they're asked.
      asked.clear();ready.clear();
      return true;
    };
  }
  const complete=backend._completeCompile;
  if(complete)backend._completeCompile=function(object,pipeline){
    // A deleted pipeline has nothing left to read back.
    if(this.get(pipeline).programGPU)complete.call(this,object,pipeline);
  };
  // Three lets go of a program with the last thing that uses it. Each new stretch
  // of shore is made of new meshes, and would link the same few shaders again.
  // Different programs are few, so keep one use of each for the whole visit.
  const lasting=new WeakSet();
  function hold(pipeline){
    if(!pipeline||lasting.has(pipeline))return;
    lasting.add(pipeline);
    for(const used of [pipeline,pipeline.vertexProgram,pipeline.fragmentProgram])if(used)used.usedTimes++;
  }
  function start(job){
    const {object,pipeline}=job,done=()=>{
      if(unfinished.get(pipeline)===job)unfinished.delete(pipeline);
      vitals.delete(job);
      job.done();
    };
    // The view can change before its turn comes. Three has then let go of the
    // pipeline and its shaders.
    if(lost()||pipeline?.usedTimes===0)return done();
    hold(pipeline);
    const link=[],then=()=>{
      out--;fresh=true;done();
      if(gl&&film&&job.view&&pipeline){
        untried.push({job,pipeline});
        // What has gone meanwhile, such as a bank, must not be kept for this.
        untried=untried.filter(({job:{object:{object:o}}})=>o.parent||o.source).slice(-40);
      }
      // One slow link says little about the next, and must not cost a whole shot.
      if(film&&job.late)each+=(Math.min((now()-began+breath)/1000,each*2)-each)*.4;
      if(!out)for(const go of quiet.splice(0))go();
      // Let a few frames through before the next one that nobody waits for.
      if((job.spare||sparse)&&!job.wanted)later(next,hurried()&&job.rank<=aimed||calm()?slice:film?breath:pause);
      else next();
    };
    out++;
    const began=now();
    try{
      // The object may have moved on to another pipeline. Finish this one.
      create.call(backend,object?.pipeline===pipeline?object:Object.create(object,{pipeline:{value:pipeline}}),link);
    }catch(error){
      if(!lost())console.warn('A program could not be linked',error);
    }
    Promise.all(link).then(then,then);
  }
  // A covered view shows what it has after each group. The driver has more to
  // do the first time it draws with a program, and saving that up for the last
  // draw holds the page for seconds. Nothing is linking here, so this draw
  // waits for no one.
  function between(){
    if(!lost()&&show?.())return later(between);
    showing=false;
    send();
  }
  function next(){
    if(out||showing||holding)return;
    if(!show||!fresh||!waiting.some(job=>job.wanted)||lost())return send();
    showing=true;
    later(between);
  }
  function send(){
    // A whole group can turn out to need nothing. Go on to the next one then.
    while(!out&&waiting.length){
      const due=nextShot();
      const first=waiting.sort((a,b)=>a.rank-b.rank||Number(!!due?.has(b))-Number(!!due?.has(a))||a.shot-b.shot||Number(a.shade)-Number(b.shade)).filter(job=>job.wanted&&(!tight||job.rank<=vital)).slice(0,ramp==='helm'&&!tight?1:most);
      // The draw that ends a wait would hold for anything else.
      if(!first.length&&show&&!lost())return;
      // What a hidden view asked for and nobody waits for now goes one at a
      // time, because the picture on screen waits behind it.
      // The open chart goes alone, because a group is ready when its last one is.
      const charted=waiting.some(job=>job.rank===chart);
      const aimedAt=hurried()?waiting.filter(job=>(coming.size?coming.has(job):job.rank<=aimed)&&(!charted||job.rank<chart)):[];
      // A group is ready when its last one is, so nothing else joins what a throw needs.
      const armed=casting?aimedAt.filter(job=>job.arms):[];
      // Once the cast is open the rest goes one at a time, because a group can
      // hold a slow phone's picture for seconds.
      const near=(armed.length?armed:aimedAt).slice(0,casting&&!armed.length&&!arming()?1:few);
      const [lead]=waiting;
      const group=first.length?first:near.length?near:lead.rank===chart?[lead]:lead.spare||sparse?[lead]:waiting.filter(job=>!job.spare).slice(0,most);
      for(const job of group)waiting.splice(waiting.indexOf(job),1);
      for(const job of group)start(job);
    }
  }
  // Without the full-screen passes and the sky there is no picture at all. The boat, the
  // ramp and the water come next, first for the main camera, then their
  // shadows, then in the truck's mirror and the water's reflection. Trees and
  // the rest of the scenery follow in the same order.
  function rankOf(object,scene,camera){
    if(alone(object,scene))return 0;
    if(object.userData?.covers)return chart;
    const view=scene?.overrideMaterial?2:camera?.layers.isEnabled(MAIN_DETAIL)?1:3;
    // The ramp's first picture needs its trees and marsh, marked `opening`. It
    // can do without shadows for a moment, and without what nobody sees from
    // behind the boat, marked `later`.
    if(view===1&&object.userData?.opening){
      if(ramp)return 1.5;
      // The rocks by the water come into view as the truck backs down.
      if(calm())return vital+.1;
    }
    // From the helm the moving sky can't be late. The plain one that would stand
    // in for it was never drawn there, and is built on the spot.
    if(ramp==='helm'&&object.userData?.missing)return view;
    if(ramp){
      if(object.userData?.later||passing(object,scene))return vital+.5;
    }
    if(isVital(object))return view;
    // The poles and the net, while the Missions list is open. See warm.js.
    if(object.userData?.next)return vital+.4;
    // The sunrise and the drive after it keep one order for everything else.
    const urgent=afterJump()?urgencyOf(object):0;
    return vital+(urgent?urgent*.3+view*.1-.3:view);
  }
  function want(job,object,scene,camera){
    if(!job)return;
    job.rank=Math.min(job.rank,rankOf(object,scene,camera));
    if(job.rank<=vital)vitals.add(job);
    if(job.wanted)return;
    job.wanted=true;
    wanted.push(job.promise);
  }
  function queue(object,list){
    let done;
    const promise=new Promise(resolve=>{done=resolve});
    const job={object,pipeline:object?.pipeline,promise,done,wanted:list===wanted,rank:7,spare:false,late:false,shot:0,shade:!!object?.scene?.overrideMaterial,first:list===pending};
    waiting.push(job);list.push(promise);
    if(object)settled.delete(object);
    if(job.pipeline)unfinished.set(job.pipeline,job);
    if(scheduled)return job;
    scheduled=true;
    later(()=>{scheduled=false;next()});
    return job;
  }
  // A background compile brings its own list. It shares the same limit.
  // A drive that began before its shaders were ready leaves things out until
  // they are, because each one built on the spot freezes the picture. A shadow
  // or a full-screen pass can be drawn once and kept, so those can't be missing.
  const known=new WeakSet(),settled=new WeakMap();
  // `calm` is true while nobody is steering, so a drive's shaders can come sooner.
  /** @type {boolean|string} */
  let ramp=false;
  let calm=()=>false;
  let sparse=false,ends=0,left=0,jumped=false,looked=false,collecting=false;
  const afterJump=()=>jumped&&(calm()||now()<ends);
  // Only a jump hurries. On any other drive the picture matters more, and a
  // group of four can hold a slow phone for two seconds.
  const hurried=()=>sparse&&!lost()&&jumped&&now()-left<=patience;
  // What a mission needs and doesn't have yet: its shaders on the way, and the
  // things whose turn to be prepared hasn't come, with the time they last asked.
  const coming=new Set(),held=new Map();
  const aiming=()=>{
    if(!hurried())return false;
    // It may have gone out of view since.
    for(const [item,at] of held)if(now()-at>2000)held.delete(item);
    return coming.size>0||held.size>0;
  };
  // The main view of them comes first. Their shadows and reflections can follow.
  const front=(scene,camera)=>!scene?.overrideMaterial&&!!camera?.layers.isEnabled(MAIN_DETAIL);
  const needed=object=>isVital(object)||isTarget(object);
  // A mission that starts with a throw can open on the pole, the net and the crew
  // alone. Its floats, boats and ramps may come in once the player can cast.
  let casting=false;
  const throws=object=>isVital(object)||isThrow(object);
  const arming=()=>aiming()&&([...coming].some(job=>job.arms)||[...held.keys()].some(item=>throws(item.object)));
  function aim(job,object,scene,camera){
    job.rank=Math.min(job.rank,rankOf(object,scene,camera));
    if(!hurried()||!front(scene,camera)||!needed(object))return;
    // The poles and the net, then other targets, then the shoes of whoever throws.
    // The shoes go ahead of other targets when the mission starts with a throw.
    job.rank=Math.min(job.rank,isTarget(object)?.4+.5*urgencyOf(object):casting?.8:1);
    // Things can share a shader. The throw needs it even if a float asked first.
    job.arms||=throws(object);
    if(coming.has(job))return;
    coming.add(job);
    job.promise.then(()=>coming.delete(job));
  }
  const leaveOut=item=>sparse&&!lost()&&item?.object&&(!kept(item.object,item.scene)||afterJump()&&passing(item.object,item.scene));
  // The first draw of a thing also builds its shader text and sends its
  // pictures and shapes. Do a little, then let the picture move before more.
  // Stay installed for the rest of the trip so late landmarks, reflections and
  // boats past two minutes still link in the background and appear whole.
  function drive(){
    const own=Object.hasOwn(renderer,'_renderObjectDirect'),handle=renderer._renderObjectDirect;
    const mainParts=new WeakMap(),mainIntact=new WeakSet();
    const sideParts=new WeakMap(),sideIntact=new WeakSet();
    let spent=0,rest=0,used=0,after=0,mainStarved=false,sawMain=false;
    sparse=true;
    const unwrap=()=>{
      sparse=false;jumped=false;
      if(!handle)return;
      if(own)renderer._renderObjectDirect=handle;
      else delete renderer._renderObjectDirect;
    };
    if(handle)renderer._renderObjectDirect=function(object,material,scene,camera,lights,group,clipping,pass){
      // A covered or collected view waits for everything in it, also during a drive.
      if(!sparse||show||collecting||lost()){
        if(lost()&&sparse)unwrap();
        return handle.call(this,object,material,scene,camera,lights,group,clipping,pass);
      }
      if(!looked&&front(scene,camera))looked=true;
      // The mirror pass renders before main in passes.js. If main had to skip
      // new work behind rest, let main take the next slice before mirror resumes.
      if(mainStarved){
        if(front(scene,camera)){if(!sawMain){sawMain=true;mainStarved=false}}
        else if(camera)sawMain=false;
      }
      const item=this._objects.get(object,material,scene,camera,lights,this._currentRenderContext,clipping,pass);
      const pipeline=item?.pipeline;
      // Once an item has a linked pipeline and its whole group is intact, skip
      // parent-chain walks and Object.keys() on every subsequent draw.
      if(pipeline&&settled.get(item)===pipeline){
        return handle.call(this,object,material,scene,camera,lights,group,clipping,pass);
      }
      // Its owner shows something else until both views have it. It may have
      // been asked for at the ramp, when others came first.
      const missing=object.userData?.missing;
      if(missing&&camera&&!scene?.overrideMaterial){
        const job=pipeline&&unfinished.get(pipeline);
        missing[front(scene,camera)?0:1]=!pipeline||!!job;
        if(job)job.rank=Math.min(job.rank,rankOf(object,scene,camera));
      }
      if(kept(object,scene)&&!(afterJump()&&passing(object,scene))||this._currentRenderBundle){
        if(pipeline&&!unfinished.has(pipeline))settled.set(item,pipeline);
        return handle.call(this,object,material,scene,camera,lights,group,clipping,pass);
      }
      const main=front(scene,camera);
      const side=!main&&!!camera;
      const whole=isVital(object)?null:wholeOf(object);
      if(whole){
        const groupParts=side?sideParts:mainParts;
        const groupIntact=side?sideIntact:mainIntact;
        if(!groupIntact.has(whole)){
          let seen=groupParts.get(whole);
          if(!seen)groupParts.set(whole,seen=new Set());
          if(!pipeline)seen.clear();
          else if(unfinished.has(pipeline)){
            // The reflection may have asked for it first.
            if(main)aim(unfinished.get(pipeline),object,scene,camera);
            return void seen.clear();
          }
          // Back at the same part, with nothing missing in between.
          else if(seen.has(item)){groupIntact.add(whole);groupParts.delete(whole)}
          else return void seen.add(item);
        }
        // Never draw a reflection or shadow while the main view is still holding the landmark back.
        if(side&&pipeline&&mainParts.has(whole))return;
      }
      // It may have been asked for before the jump.
      if(main&&hurried()&&unfinished.has(pipeline))aim(unfinished.get(pipeline),object,scene,camera);
      if(pipeline||known.has(item)){
        if(pipeline&&!unfinished.has(pipeline))settled.set(item,pipeline);
        return handle.call(this,object,material,scene,camera,lights,group,clipping,pass);
      }
      const from=now();
      // The net and the poles come before any scenery, and a lot at a time.
      if(hurried()&&needed(object)){
        if(!main&&(!looked||aiming()))return;
        // The poles and the net don't sit out a turn, or the first group goes without them.
        if(from<after&&!isThrow(object))return void(main&&held.set(item,from));
        held.delete(item);
        handle.call(this,object,material,scene,camera,lights,group,clipping,pass);
        known.add(item);
        if(main&&unfinished.has(item.pipeline))aim(unfinished.get(item.pipeline),object,scene,camera);
        used+=now()-from;
        if(used>=burst){after=now()+slice;used=0}
        return;
      }
      if(from<rest||(object.userData?.covers?casting&&arming():aiming())||side&&mainStarved){
        if(main){mainStarved=true;sawMain=true}
        return;
      }
      handle.call(this,object,material,scene,camera,lights,group,clipping,pass);
      known.add(item);
      spent+=now()-from;
      if(spent>=slice){rest=now()+spent;spent=0}
    };
  }
  // The film never waits for a shader. What isn't ready stays out of the picture,
  // and so does the rest of the thing it belongs to: a cooler full of loose
  // feelers looks worse than an empty deck. What is on screen links first, then
  // the next shots. A shot that has gone by waits for the next time round.
  let film=null,seen=null;
  // The next shot, if it can still have everything it needs in time, going by how
  // long the last links took. Half a bridge is no use. Otherwise the shot that
  // needs the fewest, so that there is soon more to show meanwhile.
  let each=1;
  function nextShot(){
    if(!film)return;
    // What is on screen already, if it's only a moment away.
    const current=needs.get(looking);
    if(current?.size&&current.size*each<=1)return current;
    const at=film(),shots=[...needs].filter(([,jobs])=>jobs.size);
    const [ahead]=shots.filter(([shot])=>shot>at).sort(([a],[b])=>a-b);
    if(ahead&&at+ahead[1].size*each<=ahead[0]+1)return ahead[1];
    return shots.sort(([a,m],[b,n])=>m.size-n.size||Number(b>at)-Number(a>at)||a-b)[0]?.[1];
  }
  // What each shot's own picture still waits for, by the time loading looked at
  // it. Shadows and reflections can follow, and so can what is tiny.
  const needs=new Map();
  function need(shot,job){
    let jobs=needs.get(shot);
    if(!jobs)needs.set(shot,jobs=new Set());
    if(jobs.has(job))return;
    jobs.add(job);
    job.promise.then(()=>{jobs.delete(job)});
  }
  let looking=0,missing=false;
  const lacking=new WeakMap();
  let rehearsed=0;
  function lacks(whole,job){
    let jobs=lacking.get(whole);
    if(!jobs)lacking.set(whole,jobs=new Map());
    // Loading looks at every shot. The marina at the start is whole without
    // what it needs in the rain, so count that from just before its own shot.
    const from=seen?seen():rehearsed-runIn;
    if(!jobs.has(job))job.promise.then(()=>{jobs.delete(job)});
    jobs.set(job,Math.min(from,jobs.get(job)??from));
  }
  function incomplete(whole){
    const jobs=lacking.get(whole);
    if(!jobs?.size)return false;
    const at=seen?.()??Infinity;
    let some=false;
    for(const [job,from] of jobs)if(from<=at){
      some=true;
      // With this little left it can still show in this shot, so don't leave it
      // for later with the shots that have gone by.
      if(film&&jobs.size<=2)job.rank=Math.min(job.rank,closing);
    }
    return some;
  }
  // The driver has more to do the first time it draws with a program. A shot full
  // of new things would hold the picture for all of them at its cut. So draw
  // each with its first pixel only, one at a time, while another shot plays.
  const trial=150,used=new WeakSet();
  let untried=[],tried=0;
  function firstUse(three,handle,args,context){
    const {state}=backend;
    state.setScissorTest(true);state.scissor(0,0,1,1);
    try{handle.apply(three,args)}finally{
      state.scissor(0,0,context.width,context.height);
      state.setScissorTest(context.scissor);
      if(context.scissor)backend.updateScissor(context);
    }
  }
  function tryOut(three,handle){
    if(now()<tried)return;
    const k=untried.findIndex(({job})=>job.view.context&&job.view.context===three._currentRenderContext);
    if(k<0)return;
    const [{job,pipeline}]=untried.splice(k,1),{context,args}=job.view,item=job.object;
    // It may have been drawn since, or let go.
    if(used.has(pipeline)||pipeline.usedTimes===0||item.pipeline!==pipeline||!args[0].parent&&!args[0].source)return;
    used.add(pipeline);
    firstUse(three,handle,args,context);
    tried=now()+trial;
  }
  // Draw with every unready thing left out whole, and note what the picture at
  // `at` lacks. While the cover waits, things in pieces can stay in.
  // With `budget`, stop adding new things after that many milliseconds, and return
  // true if there are more. Shadows are drawn once and kept, so they are whole.
  function wholly(draw,at,pieces=false,budget=Infinity){
    let spent=0,added=false,more=false;
    const handle=renderer._renderObjectDirect,own=Object.hasOwn(renderer,'_renderObjectDirect');
    looking=at;missing=false;
    if(!handle)return draw();
    renderer._renderObjectDirect=function(object,material,scene,camera,lights,group,clipping,pass){
      if(alone(object,scene)||this._currentRenderBundle)return handle.apply(this,arguments);
      if(film&&untried.length)tryOut(this,handle);
      const whole=pieces?null:partOf(object),main=front(scene,camera);
      const item=this._objects.get(object,material,scene,camera,lights,this._currentRenderContext,clipping,pass);
      const linked=item.pipeline&&!unfinished.has(item.pipeline);
      if(linked&&whole&&incomplete(whole)){
        if(main&&sizable(object,camera)){
          missing=true;
          for(const job of lacking.get(whole).keys())need(looking,job);
        }
        return;
      }
      if(linked)used.add(item.pipeline);
      if(budget<Infinity&&!known.has(item)){
        if(added&&spent>=budget&&!kept(object,scene))return void(more=true);
        const from=now();
        handle.apply(this,arguments);
        added=true;spent+=now()-from;known.add(item);
      }else handle.apply(this,arguments);
      const job=linked?undefined:unfinished.get(item.pipeline);
      if(!job)return;
      job.view??={context:this._currentRenderContext,args:[...arguments]};
      if(!main)return;
      // A shadow or a reflection can come in a little after the thing itself.
      if(whole)lacks(whole,job);
      if(sizable(object,camera)){missing=true;need(looking,job)}
    };
    try{draw()}finally{
      if(own)renderer._renderObjectDirect=handle;
      else delete renderer._renderObjectDirect;
    }
    return more;
  }
  // While the cover waits, do the same as fast as the graphics chip keeps up. All
  // of it in one draw holds the whole phone, and with it whatever plays on top.
  const eager=60;
  let fence=null,sent=0,several=2;
  function drained(){
    if(!fence||lost())return true;
    if(gl.getSyncParameter(fence,gl.SYNC_STATUS)!==gl.SIGNALED)return false;
    const took=now()-sent;
    several=took<eager?Math.min(several*2,16):took>eager*2?Math.max(1,several>>1):several;
    gl.deleteSync(fence);fence=null;
    return true;
  }
  function breakIn(draw){
    const handle=renderer._renderObjectDirect,own=Object.hasOwn(renderer,'_renderObjectDirect');
    if(!handle||!gl?.fenceSync||lost())return false;
    let room=several,more=false;
    renderer._renderObjectDirect=function(object,material,scene,camera,lights,group,clipping,pass){
      if(alone(object,scene)||this._currentRenderBundle)return handle.apply(this,arguments);
      const {pipeline}=this._objects.get(object,material,scene,camera,lights,this._currentRenderContext,clipping,pass);
      if(!pipeline||unfinished.has(pipeline)||used.has(pipeline))return;
      if(!room)return void(more=true);
      room--;used.add(pipeline);
      firstUse(this,handle,arguments,this._currentRenderContext);
    };
    try{draw()}finally{
      if(own)renderer._renderObjectDirect=handle;
      else delete renderer._renderObjectDirect;
    }
    if(room===several)return false;
    fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();sent=now();
    return more;
  }
  const ask=(object,promises)=>{
    if(promises){
      // A mission's things can be made ready by introduce.js.
      const job=queue(object,promises);
      if(sparse&&(object?.object?.userData?.next||urgencyOf(object?.object)))aim(job,object.object,object.scene,object.camera);
    }
    else if(leaveOut(object)||film&&object?.object&&(!kept(object.object,object.scene)||passing(object.object,object.scene))){
      const job=queue(object,[]);
      job.spare=true;
      aim(job,object.object,object.scene,object.camera);
    }
    else{
      hold(object?.pipeline);
      create.call(backend,object,promises);
    }
  };
  backend.createRenderPipeline=ask;
  // The first draw of anything also builds its shader text and sends its
  // pictures and shapes. All of a landing at once holds an iPhone for seconds.
  // Take a share of what's new, leave out the rest and say the view is short.
  // Shadows and full-screen passes can be drawn once and kept, so those are
  // always whole. Their time still counts. Every draw adds at least one thing.
  function inShares(draw){
    const handle=renderer._renderObjectDirect;
    if(!handle)return draw();
    let spent=0,added=false;
    renderer._renderObjectDirect=function(object,material,scene,camera,lights,group,clipping,pass){
      const item=this._objects.get(object,material,scene,camera,lights,this._currentRenderContext,clipping,pass);
      if(known.has(item)){
        handle.apply(this,arguments);
        return want(unfinished.get(item.pipeline),object,scene,camera);
      }
      const whole=kept(object,scene)||this._currentRenderBundle;
      if(!whole){
        if(added&&spent>=share){short=true;return}
        added=true;
      }
      const from=now();
      handle.apply(this,arguments);
      spent+=now()-from;
      known.add(item);
      want(unfinished.get(item.pipeline),object,scene,camera);
    };
    try{draw()}finally{renderer._renderObjectDirect=handle}
  }
  const batch={
    // True if there is more to draw. Only a covered view can ask for shares.
    collect(draw,shares=false){
      const list=shares?wanted??=[]:pending,from=list.length,was=collecting;
      fresh=short=false;
      collecting=true;
      if(!shares)for(const job of waiting)job.spare=job.late;
      backend.createRenderPipeline=(object,promises)=>queue(object,promises??list);
      // Compiling is work for the driver too. The link asks for any stage
      // that is missing, see dropShaders in device.js.
      backend.createProgram=function(stage){
        if(stage.stage==='compute')createProgram.call(this,stage);
      };
      try{shares?inShares(draw):draw()}finally{
        collecting=was;
        backend.createRenderPipeline=ask;
        backend.createProgram=createProgram;
        for(const job of list.slice(from)){
          open++;asks++;
          job.then(()=>{open--});
        }
      }
      return short;
    },
    // Ask for what a later shot needs and wait for none of it. Three leaves a
    // thing out until its program is in. They link one at a time after
    // release(), behind anything else, so no upload here waits for a link.
    // Both take a `budget`, for a page that something else plays on. See wholly.
    postpone(draw,shot=0,budget){
      const already=new Set(waiting),before=pending;
      holding=true;pending=[];rehearsed=shot;
      try{return wholly(()=>batch.collect(draw),shot,false,budget)}finally{
        for(const job of waiting)if(!already.has(job)){
          job.spare=job.late=true;job.rank=8;job.shot=shot;behind++;asks--;
          job.promise.then(()=>{if(job.late)behind--});
        }
        pending=before;
      }
    },
    // The same for the first shots, which PLAY does wait for.
    rehearse(draw,shot,budget){return wholly(()=>batch.collect(draw),shot,true,budget)},
    // Use what `draw` shows for the first time, a few programs at a time. True if
    // there are more. Ask again once `drained` says the driver has caught up.
    breakIn,
    get drained(){return drained()},
    // About how many seconds until the picture at `shot` has all it needs.
    wait(shot){return (needs.get(shot)?.size??0)*each},
    // PLAY has waited long enough. Keep it only for what the picture can't do
    // without, the sky, the water and the banks, and for the shots in `keep`,
    // so there is something to show. The rest comes in while the film runs.
    hurry(keep=[]){
      const wantedFirst=new Set(keep.flatMap(shot=>[...needs.get(shot)??[]]));
      // The loading picture may have asked for some of it, and been put off.
      for(const job of wantedFirst)if(job.late){job.late=job.spare=false;job.rank=vital;behind--}
      for(const job of waiting)if(job.first&&!job.late&&!wantedFirst.has(job)){
        const item=job.object;
        if(!item?.object||kept(item.object,item.scene)&&!passing(item.object,item.scene))continue;
        if(item.object.userData?.vital&&front(item.scene,item.camera))continue;
        job.late=job.spare=true;job.rank=8;behind++;
        job.promise.then(()=>{if(job.late)behind--});
      }
    },
    // Send no more links until release().
    hold(){holding=true},
    release(){if(holding&&!show){holding=false;next()}},
    // One frame of the film. No shader is built on the spot. `at` tells the time
    // in the song, and `picture` is where in the film the shot on screen is, if
    // it stands in for another. True if something in view is missing, which is
    // then noted for the shot that loading looked at as `of`.
    reel(draw,at,picture=at,of=picture()){
      film=at;seen=picture;
      wholly(draw,of);
      return missing;
    },
    cut(){film=seen=null},
    settle(){
      const jobs=pending;
      pending=[];
      const all=Promise.all([linking,...jobs]).then(()=>{if(linking===all)linking=null});
      return linking=all;
    },
    // Draw a covered view until everything in it has its program. It also draws
    // after each group, and the second pass takes whatever is left. False if
    // the graphics were lost or the driver took too long. What the view can't
    // open without has until `longest` milliseconds, also when that is later.
    // `opening` is for the ramp, whose first picture has an order of its own, or
    // 'helm' for the view Play Now opens. Past what that can't open without, its
    // shaders link one at a time, because the visitor can tap at any moment and
    // the first picture would wait behind the whole group.
    async fill(draw,after,wait=limit,longest=wait,opening=false){
      ramp=opening;tight=wait<=0;
      let late=false,over=false,timer,end;
      const wake=[],soon=/** @type {Promise<void>} */(new Promise(resolve=>wake.push(resolve)));
      const cut=/** @type {Promise<void>} */(new Promise(resolve=>wake.push(resolve)));
      giveUp=()=>{late=over=true;for(const go of wake)go()};
      timer=setTimeout(()=>{late=tight=true;wake[0]()},wait);
      end=setTimeout(giveUp,Math.max(wait,longest));
      try{
        // Let the group that is out finish, and hold back the rest until this
        // view has said what it needs.
        holding=true;
        if(out)await Promise.race([new Promise(resolve=>quiet.push(()=>resolve(undefined))),longest>wait?cut:soon]);
        // The ramp ranks everything anew. The boat page may have asked for
        // the same face or shadow, and there it couldn't wait.
        for(const job of waiting){job.spare=true;if(opening)job.rank=7}
        // The next pass reports a draw that fails.
        show=()=>{let more=false;try{more=batch.collect(draw,true)}catch{}after?.();return more};
        for(let pass=0;pass<2&&!over&&!(late&&longest<=wait)&&!lost();pass++){
          try{
            // Ask for no links until the whole view has been through. The next
            // share would wait behind them.
            while(batch.collect(draw,true)&&!over&&!(late&&longest<=wait)&&!lost()){
              after?.();
              await new Promise(resolve=>later(()=>resolve(undefined)));
            }
          }catch(error){
            if(lost())return false;
            throw error;
          }finally{holding=false;next()}
          await Promise.race([Promise.all(wanted??[]),soon]);
          if(late&&longest>wait)await Promise.race([Promise.all([...vitals].map(job=>job.promise)),cut]);
          if(lost())return false;
          after?.();
        }
        return !late&&!lost();
      }finally{
        clearTimeout(timer);clearTimeout(end);
        tight=ramp=false;vitals.clear();
        show=wanted=giveUp=null;holding=false;
        // Out of time, or nobody is waiting any more. A group of these would
        // hold the picture on screen for seconds.
        for(const job of waiting)if(job.wanted){job.wanted=false;job.spare=true}
        // The view that takes over says first what it needs.
        if(dropped){dropped=false;later(next)}
        else next();
      }
    },
    // Leave out what isn't ready for the rest of the trip so late landmarks,
    // reflections and boats still link in the background and appear whole.
    // After a jump, what a mission needs comes first for the settling window.
    leaveOut(during=()=>false,jump=false){calm=during;ends=now()+settling;if(jump){left=now();jumped=true;casting=false}held.clear();looked=false;if(!sparse&&!lost())drive()},
    // How many shaders the view that is waited for can't open without.
    get needed(){return vitals.size},
    // True while something in view that a mission needs isn't ready.
    get aiming(){return aiming()},
    // Call this after the jump to a mission that starts with a throw.
    throwFirst(){casting=true},
    // True while the pole, the net or the crew aren't ready.
    get arming(){return arming()},
    get linking(){return linking},
    // Anything that draws or links on demand now would wait behind these.
    get busy(){return open>behind},
    // Where the queue stands, for the console when a wait is cut short.
    get state(){return {open,behind,out,waiting:waiting.length,asked:asked.size,ready:ready.size,holding,showing,lost:lost()}},
    // True while a later shot's programs are still on their way.
    get behind(){return behind>0},
    // How much of what has been asked for is in. Later views can ask for more.
    get share(){return asks?Math.max(0,1-(open-behind)/asks):0},
    // Another view is wanted instead. Stop waiting for this one.
    drop(){if(giveUp){dropped=true;giveUp()}},
    // A draw now would wait behind the group that is out.
    get linkingNow(){return out>0},
    // True if the last covered draw is still missing something.
    get wanting(){return !!wanted?.length},
    // Stays true after the browser gives the old canvas back.
    get lost(){return lost()}
  };
  return batch;
}

// Let one object's shaders link in the background, in whichever view asks for
// them, its shadow included. Three skips the object until its link is done.
// Everything else on screen keeps linking on demand.
const links=new WeakMap(),wrapped=new WeakSet();
export function linkBehind(backend,object){
  const create=backend.createRenderPipeline,jobs=[];
  links.set(object,jobs);
  if(!wrapped.has(create)){
    backend.createRenderPipeline=function(item,promises){
      return create.call(this,item,promises??links.get(item.object)??null);
    };
    wrapped.add(backend.createRenderPipeline);
  }
  return jobs;
}
