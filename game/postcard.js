import {Quaternion,Vector3} from 'three'
import {oakAngle} from './shore/live-oak.js'
import {pointAngle} from './shore/point.js'
import {atMarina} from './shore/marina.js'
import {starts} from './shore/wharf.js'
import {practiceClock} from './boat-drift.js'
import {crossing} from './sites.js'

function toward(port,[x,z]){
 return Math.atan2(x-starts[port].x,starts[port].z-z)
}
// Arrival bearing, pitch, distance, field of view, local hour, and the
// signed angle from the launch view to the shoreline in the picker.
// At the marina, track from the opposite side to keep Pressley's in view.
const shots=[
 [-oakAngle-.49,.215,48,56,8.1,1.08],
 [toward(1,atMarina(190,-8)),.105,38,55,10.75,-.32,1],
 [-pointAngle-.53,.205,57,58,16.9,-.32],
 [Math.atan2(-105,-64),.21,64,61,17.2,-.46],
 [toward(4,[crossing.x,crossing.z]),.073,50,64,15.7,-.39],
 [Math.atan2(125,135),.097,49,53,9.5,.16],
 [Math.atan2(10,14),.118,26,51,17.25,-.53],
 [starts[7].lookYaw,.091,32,51,8.5,-.23,1]
]
export function scenicClock(port,tide){
 // Show the selected berth during the zoom, before sail commits the tide.
 if(starts[port].lowWater){
  const ms=practiceClock(tide)
  if(ms!==undefined)return ms
 }
 return Date.parse('2026-11-04T05:00:00Z')+shots[port][4]*3600000
}
const radians=Math.PI/180
const mix=(a,b,t)=>a+(b-a)*t

// The hull stays at its real heading and position. Pan toward it as the
// paper opens, then hold the end of the move until the player drives.
export function postcard(port){
 const [heading,pitch,distance,angle,,turn,edge=Math.sign(turn)]=shots[port]
 const ramp=port===0||port===2
 const center=new Vector3(),direction=new Vector3(),local=new Vector3()
 const rotation=new Quaternion(),inverse=new Quaternion()
 let yaw=heading,release=0
 function frame(camera,hull,time,pan,zoom=0,aspect=camera.aspect,scale=1){
  if(!zoom)yaw=heading+.053*Math.sin(time*.27)+pan
  const bearing=yaw+turn*(1-zoom)
  const narrow=Math.max(0,1.33-aspect)
  const lens=(ramp?48:43)+14*narrow
  const spread=Math.max(0,camera.aspect-1.08)
  const widen=1+Math.min(.78,spread*.448)
  const wide=Math.tan(angle*radians/2)*widen/camera.aspect
  // Scale compensates for the last CSS enlargement of the paper cutout.
  const half=Math.tan(lens*radians/2)
  const focus=half*scale
  // Leave room for the motor when the hull is broadside on a tall phone.
  const beam=ramp?4.7:3.1+2.15*Math.abs(Math.sin(yaw-starts[port].yaw))
  const close=Math.max((ramp?14:10.65)*(1+narrow*.44),beam/(half*aspect))
  const d=distance*(close/distance)**zoom
  const sn=Math.sin(bearing),cs=Math.cos(bearing)
  direction.set(sn*Math.cos(pitch),-Math.sin(pitch),-cs*Math.cos(pitch))
  center.copy(hull)
  center.y=ramp?hull.y+1.05:1.62
  if(ramp)center.addScaledVector(direction,2)
  // Start one half-frame plus clearance to the side of the real rig.
  // Track across it on a curve so it enters from the edge, never pops in.
  const tangent=wide*camera.aspect
  const clearance=(ramp?10:6)*Math.hypot(1,tangent)
  const side=edge*(tangent*distance+clearance)*(1-zoom)**2
  center.x+=cs*side
  center.z+=sn*side
  camera.position.copy(center).addScaledVector(direction,-d)
  camera.near=.24
  camera.fov=2*Math.atan(mix(wide,focus,zoom))/radians
  camera.lookAt(center)
  // Keep the shoreline below the headline on short landscape screens.
  if(port!==0)camera.rotateX(Math.min(1,spread)*(1-zoom)*pitch*.85)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return bearing
 }
 function hold(camera,hull,dt,moving){
  if(!moving&&!release)return frame(camera,hull,0,0,1)
  release=Math.min(1,release+dt/.72)
  if(release>=1)return
  // Interpolate around the hull in camera space. A straight line between
  // opposing views would take the eye through the boat on first throttle.
  rotation.copy(camera.quaternion)
  local.subVectors(camera.position,hull).applyQuaternion(inverse.copy(rotation).invert())
  const fov=camera.fov,near=camera.near
  frame(camera,hull,0,0,1)
  const t=release*release*(3-2*release)
  direction.subVectors(camera.position,hull).applyQuaternion(inverse.copy(camera.quaternion).invert())
  camera.quaternion.slerp(rotation,t)
  camera.position.copy(direction.lerp(local,t)).applyQuaternion(camera.quaternion).add(hull)
  camera.near=mix(camera.near,near,t)
  camera.fov=mix(camera.fov,fov,t)
  camera.updateProjectionMatrix()
  camera.getWorldDirection(direction)
  return Math.atan2(direction.x,-direction.z)
 }
 return {frame,hold,ramp}
}
