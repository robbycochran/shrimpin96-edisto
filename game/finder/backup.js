import * as T from 'three'
import {MAIN_DETAIL,viewLayers} from '../mirror.js'
import {drawInto} from '../passes.js'
import {lighting} from '../sky.js'

// Positions in metres from the ball. Both mounts look down the ramp (+Z).
// The high lens follows the liftgate. The low one follows the right rail.
const hatch={offset:new T.Vector3(0,1.31,-.18),pitch:25.5,yaw:0,fov:131}
const rail={offset:new T.Vector3(1.035,.97,7.39),pitch:7,yaw:-12,fov:70}

export function aimBackup(rear,truck,trailer,low){
  const mount=low?trailer:truck
  const {offset,pitch,yaw,fov}=low?rail:hatch
  if(rear.fov!==fov){rear.fov=fov;rear.updateProjectionMatrix()}
  rear.position.copy(offset).applyMatrix4(mount.matrixWorld)
  mount.getWorldQuaternion(rear.quaternion)
  rear.rotateY(Math.PI+T.MathUtils.degToRad(yaw))
  rear.rotateX(-T.MathUtils.degToRad(pitch))
}

// Keep the mirror on the main layer, clear of both offscreen views.
export function backupCamera(scene,eye,glass){
  const rear=new T.PerspectiveCamera(hatch.fov,1.6,.05,175)
  rear.coordinateSystem=eye.coordinateSystem
  viewLayers(rear,'reflection')
  const feed=new T.RenderTarget(576,224,{type:T.HalfFloatType,colorSpace:T.LinearSRGBColorSpace})
  const material=new T.MeshBasicMaterial({map:feed.texture,depthTest:false,depthWrite:false,
    fog:false,transparent:true})
  // Compensate for the vignette on the main game canvas.
  material.color.setScalar(1.84)
  const geometry=new T.PlaneGeometry(1,1,40,24)
  const {uv,position}=geometry.attributes
  // Both cameras sample the same unmodified grid. Resizing the rounded
  // glass must not compound the curve or warp the next lens switch.
  const grid=position.clone()
  const face=new T.Mesh(geometry,material)
  face.name='Trailer camera glass'
  face.userData.vital=true
  face.layers.set(MAIN_DETAIL)
  face.renderOrder=10000
  face.visible=false
  scene.add(face)

  let low=false,dirty=true,next=0,x,y,w,h
  function select(trailer){
    low=trailer
    // Mirror the view like a backup camera. The truck's wider lens bows
    // the edges slightly to keep the coupler and the bow in the same shot.
    for(let i=0;i<uv.count;i++){
      const u=grid.getX(i),v=grid.getY(i)
      const k=low?1:1-.5*(1-4*u*u)*(1-4*v*v)
      uv.setXY(i,.5-u*k,.5+v*k)
    }
    uv.needsUpdate=true
    next=0
  }
  // The water mesh is lit for a view from above. Below the surface,
  // shorten visibility to the nearby ramp, trailer and hull. Restore the
  // scene before the reflection and main camera render in the same frame.
  // Node materials cache their fog node by object identity. The ground
  // fades without scene fog, so it reads the same murk from a uniform.
  const creek=new T.Color(0x395545),sky=new T.Color()
  function capture(renderer){
    const immersed=low&&rear.position.y<0
    const far=immersed?6:175
    if(rear.far!==far){
      rear.far=far
      rear.updateProjectionMatrix()
      glass.classList.toggle('immersed',immersed)
    }
    if(!immersed)return drawInto(renderer,feed,scene,rear)
    const {fog,background}=scene
    const density=fog.density
    sky.copy(fog.color)
    try{
      fog.color.copy(creek)
      fog.density=.54
      lighting.murk.value.set(creek.r,creek.g,creek.b,fog.density)
      scene.background=creek
      drawInto(renderer,feed,scene,rear)
    }finally{
      fog.color.copy(sky)
      fog.density=density
      lighting.murk.value.w=0
      scene.background=background
    }
  }
  const watch=new ResizeObserver(()=>{dirty=true})
  watch.observe(glass)
  watch.observe(glass.closest('#game'))
  function hide(){face.visible=false;dirty=true;next=0}
  function draw(renderer,time,covered=false){
    if(dirty){
      const box=glass.getBoundingClientRect(),screen=renderer.domElement.getBoundingClientRect()
      if(!box.width||!screen.width||!screen.height)return hide()
      x=(box.left+box.width/2-screen.left)/screen.width-.5
      y=.5-(box.top+box.height/2-screen.top)/screen.height
      w=(box.width+2)/screen.width;h=(box.height+2)/screen.height
      // CSS cannot clip a feed drawn on the game canvas. Trim the ends
      // of each row to the mirror, with one pixel tucked under the rim.
      const radius=parseFloat(getComputedStyle(glass).borderTopLeftRadius)+1
      const half=(box.height+2)/2
      for(let i=0;i<position.count;i++){
        const arc=Math.max(0,2*Math.abs(grid.getY(i))*half-half+radius)
        const edge=radius-Math.sqrt(Math.max(0,radius*radius-arc*arc))
        position.setX(i,grid.getX(i)*(1-2*edge/(box.width+2)))
      }
      position.needsUpdate=true
      // WebGPU and shared WebGL 2 keep a target's top row first. A plain
      // WebGL renderer keeps the bottom row first, as the grid expects.
      const topFirst=renderer.isWebGPURenderer===true
      feed.texture.repeat.y=topFirst?-1:1
      feed.texture.offset.y=topFirst?1:0
      rear.aspect=box.width/box.height
      rear.updateProjectionMatrix()
      dirty=false
    }
    // Only render the selected lens. The glass follows the main camera
    // every frame even while it holds the last 15 Hz video sample.
    // Behind the launch cover time stands still, and each picture is one of
    // several that get this view's shaders and shapes ready.
    if(covered||time>=next){
      capture(renderer)
      next=time+1/15
    }
    const depth=eye.near*2
    const height=2*depth*Math.tan(eye.fov*Math.PI/360),width=height*eye.aspect
    face.position.set(x*width,y*height,-depth).applyQuaternion(eye.quaternion).add(eye.position)
    face.quaternion.copy(eye.quaternion)
    face.scale.set(w*width,h*height,1)
    face.visible=true
    face.updateMatrixWorld()
  }
  return {aim:(truck,trailer)=>aimBackup(rear,truck,trailer,low),select,draw,hide}
}
