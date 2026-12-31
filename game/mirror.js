import {LinearSRGBColorSpace,WebGLCoordinateSystem,Quaternion,Vector3,Vector4,WebGLRenderTarget,HalfFloatType,PerspectiveCamera,Plane,Matrix4} from 'three';
import {drawInto} from './passes.js';

// Layer zero is shared. The main camera also sees rain and portrait
// detail. The water camera sees matching low-poly head shapes. Small
// fittings still need to appear in deck close-ups and cast shadows.
export const MAIN_DETAIL=1,REFLECTED_DETAIL=2,DECK_DETAIL=3,SHADOW_DETAIL=4;

// Every eye sees layer zero. The reduced sun uses the reflection silhouettes
// so it still gets one head per person, even on the frames the mirror holds.
const views={
  main:[MAIN_DETAIL,DECK_DETAIL],
  deck:[DECK_DETAIL],
  reflection:[REFLECTED_DETAIL],
  shadow:[REFLECTED_DETAIL,DECK_DETAIL,SHADOW_DETAIL],
  prepare:[MAIN_DETAIL,REFLECTED_DETAIL,DECK_DETAIL]
};
export function viewLayers(camera,role){
  camera.layers.set(0);
  for(const layer of views[role])camera.layers.enable(layer);
}

// Reproject the last rendered mirror for one frame, or up to two at
// reduced quality. The water, normals, spray and wake still run every
// frame. Skip no frames while moving quickly, casting or inspecting.
export function reflectionHistory(){
  const eye=new Vector3(),rotation=new Quaternion(),sun=new Vector3();
  let last=-Infinity,fov,aspect,seaLevel,reused=0;
  function reset(){last=-Infinity}
  function refresh(t,dt,camera,light,level,steady,holds=1){
    const age=t-last;
    if(steady&&reused<holds&&dt>0&&age>0&&age<(holds>1?.035:.025)&&
        Math.abs(level-seaLevel)<.004&&Math.abs(camera.fov-fov)<.1&&camera.aspect===aspect&&
        camera.position.distanceToSquared(eye)<.0025&&
        Math.abs(camera.quaternion.dot(rotation))>.999998&&sun.distanceToSquared(light)<.000004){
      reused++;
      return false;
    }
    last=steady?t:-Infinity;
    reused=0;
    eye.copy(camera.position);rotation.copy(camera.quaternion);sun.copy(light);
    fov=camera.fov;aspect=camera.aspect;seaLevel=level;
    return true;
  }
  return {reset,refresh};
}

// The target and the matrix that produced it are a pair. A held image
// must never be reprojected with the camera of the unrendered frame.
export function makeReflection(scene,coast,mobile,Target=WebGLRenderTarget){
  // Shared Three keeps one pipeline per object and target layout, and its
  // key includes this tag. Its own screen buffer is linear sRGB. If the
  // mirror differs, both views rebuild every shared pipeline each frame.
  const rt=new Target(768,432,{type:HalfFloatType,colorSpace:LinearSRGBColorSpace});
  const mirror=new PerspectiveCamera(),plane=new Plane(),clip=new Vector4(),q=new Vector4();
  viewLayers(mirror,'reflection');
  const history=reflectionHistory(),projection=new Matrix4(),candidate=new Matrix4();
  const target=new Vector3(),up=new Vector3(0,1,0);
  let width=rt.width,height=rt.height;
  let holdLimit=1;
  function reset(){history.reset()}
  function fit(){
    if(rt.width!==width||rt.height!==height)rt.setSize(width,height);
  }
  function pose(camera){
    // Planar reflection. Reflect the eye and use the water plane as an
    // oblique near clip so the submerged keel can't obscure the hull.
    camera.updateMatrixWorld();
    mirror.position.copy(camera.position);mirror.position.y*=-1;
    camera.getWorldDirection(target);target.y*=-1;
    mirror.up.set(0,1,0).applyQuaternion(camera.quaternion);mirror.up.y*=-1;
    mirror.lookAt(target.add(mirror.position));mirror.updateMatrixWorld();
    mirror.coordinateSystem=camera.coordinateSystem;
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    candidate.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    plane.set(up,.055).applyMatrix4(mirror.matrixWorldInverse);
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
    const m=mirror.projectionMatrix.elements;
    q.set((Math.sign(clip.x)+m[8])/m[0],(Math.sign(clip.y)+m[9])/m[5],-1,(1+m[10])/m[14]);
    // Oblique near plane at the waterline. GL clips at -w and
    // WebGPU clips at zero. Both use w for the far plane.
    const gl=camera.coordinateSystem===WebGLCoordinateSystem;
    clip.multiplyScalar((gl?2:1)/clip.dot(q));
    m[2]=clip.x;m[6]=clip.y;m[10]=clip.z+(gl?1:0);m[14]=clip.w;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  }
  function draw(renderer,camera,water,frame,sun,level){
    if(frame.opaque){history.reset();return false}
    if((mobile||holdLimit>1)&&!history.refresh(frame.time,frame.dt,camera,sun,level,frame.steady,holdLimit))return false;
    const shadows=renderer.shadowMap,visible=water.visible;
    const auto=shadows.autoUpdate,pending=shadows.needsUpdate;
    try{
      pose(camera);
      water.visible=false;
      // Reuse the main camera's shadow map.
      shadows.autoUpdate=false;
      shadows.needsUpdate=false;
      // Resizing disposes the image. A cooler close-up can still sample
      // the last reflection while the main camera is suspended, including
      // across phone rotations. Keep it alive until we can repaint it.
      fit();
      drawInto(renderer,rt,scene,mirror);
      projection.copy(candidate);
      return true;
    }catch(error){
      history.reset();
      throw error;
    }finally{
      shadows.autoUpdate=auto;
      shadows.needsUpdate=pending;
      water.visible=visible;
    }
  }
  function resize(w,h,{mirror=.55,holds=1}={}){
    history.reset();
    holdLimit=holds;
    width=Math.max(1,Math.round(w*mirror));
    height=Math.max(1,Math.round(h*mirror));
  }
  return {texture:rt.texture,projection,draw,resize,reset};
}
