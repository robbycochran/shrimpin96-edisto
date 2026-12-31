import * as T from 'three';
import {BURN,BLAST} from './impacts.js';
import {clamp,randomSeed} from './math.js';
import {lighting} from './sky.js';

// Load fire-volume.js only once the boat is running fast enough to risk a fire
// or a hull starts burning, keeping the WGSL compute solver out of startup (#278).
// Prefetching starts below the 18 m/s GPU prewarm threshold so the module is
// already cached before the first fire, while the analytic flame renders until
// the 3D transport field is ready.
const SOLVER_FETCH_SPEED=14;
const SOLVER_WARM_SPEED=18;
const RETRY_DELAY_MS=2000;

// A tileable noise volume resolves the last curls below the simulation
// grid. It also drives the complete analytic flame when no transport
// field is available. Both integrate actual optical depth along a ray.
let grain;
function turbulence(){
  if(grain)return grain;
  const n=32,bytes=new Uint8Array(n**3*4),r=randomSeed(0x1996);
  for(let j=0;j<bytes.length;j++)bytes[j]=Math.floor(256*r());
  grain=new T.Data3DTexture(bytes,n,n,n);
  grain.wrapS=grain.wrapT=grain.wrapR=T.RepeatWrapping;
  grain.minFilter=grain.magFilter=T.LinearFilter;grain.needsUpdate=true;
  return grain;
}
function sparks(group,mobile,particles,age){
  const count=mobile?55:114,rng=randomSeed(1962);
  const data=[],random=[];
  for(let i=0;i<count;i++){
    const a=rng()*Math.PI*2,r=1.4+6.1*rng();
    data.push(Math.sin(a)*r,3.5+8.2*rng(),Math.cos(a)*r);random.push(rng());
  }
  const points=particles.embers(data,random,age);
  group.add(points);
  points.renderOrder=24;points.frustumCulled=false;
  return points;
}
function plume(scene,mobile,port){
  const uniforms={foot:{value:new T.Vector3()},span:{value:new T.Vector3()},clock:{value:new T.Vector4()},
    gas:{value:turbulence()},detail:{value:grain},night:lighting.night,projected:{value:new T.Matrix4()}};
  const node=port.fire(uniforms,mobile),material=node.material;
  const group=new T.Group();group.name='Stern fire';
  const box=new T.Mesh(new T.BoxGeometry(1,1,1),material);
  group.add(box);scene.add(group);
  box.renderOrder=23;
  box.onBeforeRender=(_,s,camera)=>uniforms.projected.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const since={value:0},embers=sparks(group,mobile,port.particles,since);
  let blend=0,priorPhase;
  return {group,show(b,phase,age,field){
    const blast=Number(phase===BLAST);
    if(phase!==priorPhase)blend=0;
    priorPhase=phase;
    blend=field?Math.min(.89,blend+.13):0;
    const size=uniforms.span.value;
    if(blast)size.set(13,15,13);else size.set(5,7,5);
    group.visible=true;
    // The fuel flash is aft of the leaning post, in front of the motor.
    const start=uniforms.foot.value;
    start.set(b.x-2.37*Math.sin(b.yaw),Math.max(-.12,b.swell||0),b.z+2.37*Math.cos(b.yaw));
    group.position.copy(start);box.scale.copy(size);box.position.y=size.y*.5;
    uniforms.clock.value.set(age,blast,blend,blast?clamp(7.8-age):1);
    node.field(field);
    embers.visible=!!blast&&age<1.68;since.value=age;
    return start;
  }};
}

// Retries append a fresh ?attempt query so the browser bypasses its cached
// failed-module entry after a transient network error.
export function fireEffects(scene,mobile,traffic,port,{load=n=>n?import(`./fire-volume.js?attempt=${n}`):import('./fire-volume.js'),retryMs=RETRY_DELAY_MS,clock=()=>Date.now()}={}){
  const shape=mobile?[64,48,32]:[64,72,48];
  const noWebGPU=()=>port?.fields===null||(mobile&&!port?.fields);
  let createSolver=null,solver=null,pending=null,wantPrepare=false,failedReason='',retryAt=0,epoch=0,attempt=0;
  function warmSolver(prepare){
    if(prepare&&!wantPrepare){wantPrepare=true;retryAt=0}
    if(noWebGPU()){
      if(wantPrepare)failedReason='WebGPU unavailable';
      return;
    }
    if(!solver&&createSolver)solver=createSolver(mobile,port?.fields);
    if(solver){
      if(prepare)solver.prepare();
      return;
    }
    if(pending||clock()<retryAt)return;
    failedReason='';
    const gen=epoch,n=attempt++;
    pending=new Promise(resolve=>resolve(load(n))).then(mod=>{
      if(gen!==epoch)return;
      if(typeof mod?.smokeSolver!=='function')throw new TypeError('Missing smokeSolver');
      createSolver=mod.smokeSolver;
      const next=createSolver(mobile,port?.fields);
      solver=next;
      if(wantPrepare)next.prepare();
      pending=null;
      retryAt=0;
    }).catch(err=>{
      if(gen!==epoch)return;
      pending=null;
      failedReason=err?.message||'Fire volume unavailable';
      retryAt=clock()+retryMs;
    });
  }
  function stepSolver(key,age,blast){
    warmSolver(true);
    return solver?solver.step(key,age,blast):null;
  }
  function report(){
    if(solver)return solver.report();
    if(wantPrepare&&pending)return {state:'loading',reason:'',frames:0,shape,resident:false};
    if(wantPrepare&&failedReason)return {state:'fallback',reason:failedReason,frames:0,shape,resident:false};
    return {state:'idle',reason:'',frames:0,shape,resident:false};
  }
  const pool=[];
  // Share one light response between water and all gelcoat finishes.
  const lamp=traffic.flashFire=lighting.fuel.value;
  function update(boat,now,enabled,reduced){
    lamp.w=0;let count=0;
    function show(key,b,stage,age){
      const fx=pool[count]??=plume(scene,mobile,port);
      const field=count?null:stepSolver(key+':'+stage,age,Number(stage===BLAST));
      const spot=fx.show(b,stage,age,field);
      if(!count){
        const pulse=stage===BURN?.78:Math.exp(-age*(reduced?2.1:4))*(reduced?2.6:7.5)+.84*clamp((3.8-age)*.46);
        lamp.set(spot.x,spot.y+1.,spot.z,pulse*(1+.12*Math.sin(33*age)));
      }
      count++;
    }
    if(enabled){
      if(boat.wreck===BURN||boat.wreck===BLAST)show('local',boat,boat.wreck,boat.wreckAge);
      else if(boat.speed>SOLVER_WARM_SPEED||boat.snags)warmSolver(true);
      else if(boat.speed>SOLVER_FETCH_SPEED)warmSolver(false);
      for(const [seat,b] of traffic.peers){
        const w=b.target.work;
        if(!w||(w.wreck!==BURN&&w.wreck!==BLAST)||Math.hypot(b.x-boat.x,b.z-boat.z)>205)continue;
        show(seat,b,w.wreck,w.wreckAge+(w.paused?0:clamp((now-b.seen)*.001,0,.42)));
      }
    }
    for(let i=count;i<pool.length;i++)pool[i].group.visible=false;
  }
  return {
    update,
    report,
    refresh(){
      epoch++;
      solver=null;
      pending=null;
      wantPrepare=false;
      failedReason='';
      retryAt=0;
    }
  };
}
