// A director can place a boat on a crest, but the wake, the launch and the
// landing belong to the water and the helm. Run their vertical motion on a
// private hull. A seek and a slow frame then reach the same part of a jump
// without adding anything to the skipper's jump log.
import {Boat} from './drive.js';
import {Rollers} from './rollers.js';
import {motion,surfaceAt} from './swell.js';
import {crestJump,rampMotion} from './jumps.js';

const sample=1/60;
const motionKeys=['swell','bank','surge','slam','pounding','airborne','air','airPitch','vy','landKick',
  'launchKind','flight','coolOff','dip','nod','landing'];
export function ride(run,duration,boat,patrol,gap,depthAt){
  const {x,z,yaw,speed,sea,waveStart,cross}=run;
  const sn=Math.sin(yaw),cs=Math.cos(yaw);
  const rollers=cross?boat.rollers??new Rollers(depthAt):null;
  const traffic={fleet:[],peers:[],patrol};
  let at=-1;
  const hull=new Boat(boat.clearance,{x,z,yaw});
  hull.rollers=rollers;
  hull.levelAt=(a,b)=>surfaceAt(a,b,waveStart+at*sample,gap(a,b),sea,depthAt)+(rollers?.height(a,b)??0);
  function step(age){
    const time=waveStart+age,along=speed*(age-duration/2);
    hull.prevX=hull.x;hull.prevZ=hull.z;
    hull.x=x+sn*along;hull.z=z-cs*along;
    hull.speed=speed;
    if(rollers){
      // The cutter passes across our bow. Both the water mesh and the
      // underside of the boat read the two arms of its spreading wake.
      const across=(.32-age)*cross;
      Object.assign(patrol,{age,x:x+cs*across,z:z+sn*across,yaw:yaw-Math.PI/2,speed:cross});
      boat.x=hull.x;boat.z=hull.z;boat.air=hull.air;boat.airborne=hull.airborne;
      rollers.update(boat,traffic,time);
    }
    hull.coolOff=Math.max(0,hull.coolOff-sample);
    hull.pounding*=Math.exp(-sample*5);
    rampMotion(hull,sample,false);
    motion(hull,time,gap(hull.x,hull.z),at?sample:0,sea,null,gap,depthAt);
    if(at)crestJump(hull,sea,true);
    if(hull.airborne){
      hull.surge=hull.bank=hull.swell=hull.slam=0;
      hull.floatState=null;
    }else hull.slam=Math.max(hull.slam,hull.landKick);
  }
  return age=>{
    while(at<Math.floor(age/sample))step(++at*sample);
    for(const key of motionKeys)boat[key]=hull[key];
    // The camera and the horizontal track can refresh above 60 Hz.
    const along=speed*(age-duration/2);
    boat.x=x+sn*along;boat.z=z-cs*along;
    return waveStart+age;
  };
}
