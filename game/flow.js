import * as T from 'three';
import {withTargets} from './passes.js';
import {netRipples} from './fishing/net-ripples.js';

// Double-buffered free surface. RG = elevation and vertical velocity,
// B = entrained foam, A = wet mask. A second floating point attachment
// integrates horizontal velocity, signed curl and aeration energy.
// Both fields shift in lockstep with a single draw per substep.
// One cell is 16 cm. With a 20 ms
// step the Courant number is at most 0.55 (< 1/sqrt(2) for this stencil).
export const N=288, cell=.16, span=N*cell, step=.02;

export function movingGrid(shared,impact,Target,makePass){
  const targets=[0,1].map(()=>new Target(N,N,{type:T.HalfFloatType,depthBuffer:false,count:2}));
  const origin=new T.Vector2(),shift=new T.Vector2();
  const grid={value:new T.Vector4(0,0,1/span,1/N)},state={value:targets[0].texture};
  const momentum={value:targets[0].textures[1]},motor={value:new T.Vector3()};
  const source=new T.Vector4(),last=new T.Vector4();
  // Vector4 defaults w to 1. Here w is the southward change in current per metre.
  const controls={driftSlope:{value:new T.Vector4(0,0,0,0)},...netRipples.uniforms,...shared,fishHit:{value:impact},motor,momentum,boat:{value:source},origin:{value:origin},shift:{value:shift},prev:state,cold:{value:true}};
  const pass=new T.Scene();pass.userData.kept=true;
  const {material,camera,before}=makePass(controls);
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),material);
  quad.frustumCulled=false;pass.add(quad);
  let accumulator=0,i=0;
  function reset(){controls.cold.value=true;accumulator=0}
  function update(renderer,b,dt,trolling){
    if(b.airborne||b.air>.12)motor.value.set(0,0,0);
    else motor.value.set(b.throttle*(1-b.vent),b.yawRate,Number(trolling));
    accumulator+=Math.min(dt,.1);
    if(!controls.cold.value && accumulator<step)return;
    const x=cell*Math.round(b.x/cell),z=cell*Math.round(b.z/cell);
    try{withTargets(renderer,integrate,x,z)}
    catch(error){reset();throw error}
  }
  function integrate(renderer,x,z){
    if(controls.cold.value)last.copy(shared.boat.value);
    const steps=Math.max(1,Math.floor(accumulator/step));
    let j=0;
    // Shift by whole texels when the boat moves, leaving older waves at
    // their original world positions. Opposite edges never wrap around.
    while(j<steps){
      // At low frame rates distribute forcing along the travelled segment.
      source.lerpVectors(last,shared.boat.value,++j/steps);
      shift.set((x-origin.x)/span,(z-origin.y)/span);
      origin.set(x,z);
      before?.();
      renderer.setRenderTarget(targets[1-i]);renderer.render(pass,camera);
      i=1-i;
      state.value=targets[i].texture;
      momentum.value=targets[i].textures[1];
      accumulator=Math.max(0,accumulator-step);controls.cold.value=false;
    }
    last.copy(shared.boat.value);
    grid.value.set(x,z,1/span,1/N);
  }
  return {reset,update,uniforms:{fluid:state,grid,momentum,motor}};
}
