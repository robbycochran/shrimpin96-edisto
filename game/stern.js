import * as T from 'three';
import {finish,box,rod,pipe,batch} from './shapes.js';
import {viewLayers} from './mirror.js';
import {clamp} from './math.js';
import {boats,fits,original} from './boats.js';

// The molded chest's drawing is in its own units. Sit its base just above
// the nonskid, between the leaning post, port stern rail and motor well.
// Length runs fore and aft, latch toward the crew, hinges toward the water.
const chestScale=.135;
export function aboard(group){
  const fit=group.userData.fit=fits('cooler');
  for(const id in fit)fit[id]={...fit[id],size:chestScale};
  const {at,turn}=boats[original].cooler;
  group.position.fromArray(at);
  group.rotation.y=turn;
  group.scale.setScalar(chestScale);
  return group;
}

// One solid draw per closed chest. This is the only part copied onto
// other boats. Ice, tins, catch and the hinged liner stay with the owner.
export function travelChest(){
  const g=new T.Group();
  g.name='Port cooler';
  const skin=finish(0xffffff,.44,.025,{name:'Port cooler',vertexColors:true});
  const red=0xc32b1b,white=0xfff9e9,seal=0x59403a;
  function tint(obj,hex){
    const color=new T.Color(hex),geo=obj.geometry,n=geo.getAttribute('position').count;
    const colors=new T.BufferAttribute(new Float32Array(n*3),3);
    for(let i=0;i<n;i++)colors.setXYZ(i,color.r,color.g,color.b);
    geo.setAttribute('color',colors);
  }
  tint(box(g,skin,0,1.18,0,6.36,2.31,3.49,.21),red);
  tint(box(g,skin,0,2.267,0,6.52,.266,3.64,.095),red);
  tint(box(g,skin,0,2.409,0,6.36,.084,3.55,.036),seal);
  tint(box(g,skin,0,2.69,.017,6.51,.44,3.61,.15),white);
  tint(box(g,skin,0,2.927,.023,6.325,.165,3.386,.082),red);
  tint(box(g,skin,0,3.013,.02,1.67,.019,.546,.009),white);
  tint(box(g,skin,0,3.028,.02,1.55,.013,.45,.006),red);
  for(const end of [-1,1]){
    tint(pipe(g,skin,[[end*3.18,1.94,-.53],[end*3.42,1.8,-.53],[end*3.48,1.17,-.49],
      [end*3.48,1.17,.49],[end*3.42,1.8,.53],[end*3.18,1.94,.53]],.067,13,false,5),white);
    tint(rod(g,skin,[end*2.09-.39,2.6,-1.83],[end*2.09+.39,2.6,-1.83],.076,.076,9),seal);
  }
  tint(box(g,skin,0,1.54,1.755,1.54,.48,.023),white);
  tint(box(g,skin,0,1.54,1.775,1.415,.37,.02),red);
  return aboard(batch(g));
}

export const closedLid=Math.PI/2;
export const openLid=-.125;
export function lidAngle(time,quiet){
  const t=quiet?1:clamp(time/.41);
  return closedLid+(openLid-closedLid)*(t*t*(3-2*t));
}

// Keep the eye on the inboard side of the lid. Widen the lens in portrait
// instead of backing through the leaning post or the other crewman.
export function deckView(){
  const camera=new T.PerspectiveCamera(40,1,.024,32),look=new T.Vector3();
  viewLayers(camera,'deck');
  const heading=new T.Quaternion();
  return (rack,aspect,yaw,tilt,zoom,time,quiet)=>{
    const approach=quiet?0:(1-clamp(time/.77))**3;
    const az=yaw-approach*.63,distance=10.45+1.7*approach;
    // Rise over the seat back on a swing toward the bow. Leave room
    // for the standing angler on the other side and the motor aft.
    const forward=Math.sin(az),reach=distance*chestScale;
    const clearance=clamp(.76-.5*forward,.39,1.08);
    const floor=Math.acos(clearance/reach);
    const angle=Math.max(tilt-approach*.31,floor);
    const fit=Math.max(14.5,14.95/aspect)/zoom;
    camera.fov=2*Math.atan(Math.tan(Math.PI*16/180)*fit/distance)*180/Math.PI;
    camera.aspect=aspect;
    camera.updateProjectionMatrix();
    const high=2.07+.22*approach;
    camera.position.set(Math.sin(az)*Math.cos(angle),Math.sin(angle),Math.cos(az)*Math.cos(angle)).multiplyScalar(distance);
    camera.position.add(look.set(0,high,-.21));
    rack.localToWorld(camera.position);
    rack.localToWorld(look);
    rack.getWorldQuaternion(heading);
    camera.up.set(0,1,0).applyQuaternion(heading);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    return camera;
  };
}
