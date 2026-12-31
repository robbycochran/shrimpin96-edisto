import {clamp} from '../math.js';
import {splashdown} from '../jumps.js';

// Going to the next mission. The chart shows the way there and waits for Jump.
// Then the boat runs along it and drops into the water while the camera swings
// around to the helm.
const ease=t=>t*t*(3-2*t);
const between=(t,from,to)=>ease(clamp((t-from)/(to-from)));

// Seconds on the chart after Jump: cross it while closing in on the flag.
const leave=.28,reach=2,ends=2.45;
// A slow phone can hold the chart this much longer while the arrival loads.
const patience=2;
export function crossing(from,to,still=false){
  // The boat can drift until Jump, so read it live.
  let start=from,seen,age=-1;
  const at=t=>{
    const dx=to.x-start.x,dz=to.z-start.z;
    // Bow the line a little to the north, like a hop on an airline map.
    const lift=4*t*(1-t)*(dx<0?-1:1)*.16;
    return {x:start.x+dx*t+dz*lift,z:start.z+dz*t-dx*lift};
  };
  return {to,at,loading:false,
    get going(){return age>=0},
    get distance(){return Math.hypot(to.x-start.x,to.z-start.z)},
    get along(){return between(age,leave,reach)},
    depart(view){start={x:from.x,z:from.z};seen=view;age=0},
    advance(dt){
      if(age<0)return false;
      age+=dt;
      return age>=ends+(this.loading?patience:0);
    },
    hurry(){if(age>=0)age=Math.max(age,ends)},
    // Keep the entire curved leg in the upper plot, clear of the Jump bar.
    // Include both banks even when the next flag is just around the bend.
    fit(width,height,closest,bar=0){
      const dx=to.x-start.x,dz=to.z-start.z,middle=at(.5);
      const across=Math.abs(dx)+Math.abs(dz)*.16,up=Math.abs(dz)+Math.abs(dx)*.16;
      const room=height-bar;
      const zoom=Math.min(closest,Math.min(width,room)/1800,
        .62*width/(across+1),Math.max(8,Math.min(.55*room,room-72))/(up+1));
      return {x:(start.x+to.x+2*middle.x)/4,z:(start.z+to.z+2*middle.z)/4+bar/(2*zoom),zoom};
    },
    // From wherever they were looking, ease in on where the boat lands unless
    // they asked for less motion.
    view(closest){
      const near=still?0:between(age,.48,ends),{x,z,zoom}=seen;
      return {x:x+(to.x-x)*near,z:z+(to.z-z)*near,zoom:zoom*(Math.max(zoom,Math.min(closest,zoom*2.7))/zoom)**near};
    }};
}

const height=7,gravity=9.81,fallTime=Math.sqrt(2*height/gravity),shot=3.3,turn=2.7;
export function plunge(boat,{reduced,landed}){
  let age=-1,falling=false,quick=false,then;
  function land(){
    falling=false;
    boat.air=0;
    const energy=.85;
    boat.landKick=boat.slam=boat.pounding=energy;
    boat.landing={since:0,fall:gravity*fallTime,nose:boat.airPitch,energy};
    boat.airPitch=0;
    splashdown(boat,0,boat.landing);
    landed();
    then?.();
  }
  return {
    get falling(){return falling},
    begin(afterwards){
      if(reduced()){afterwards?.();return}
      then=afterwards;
      age=0;falling=true;quick=false;
      // This fall replaces the little bob after a chart jump.
      boat.arrival=-1;boat.settleY=0;
      boat.air=height;
    },
    cancel(){
      if(falling){falling=false;boat.air=boat.airPitch=0}
      age=-1;
    },
    // The boat waits for the first throttle at a start, so its own physics
    // aren't running yet. `waiting` says to carry the landing here instead.
    // Casting early puts the boat straight on the water.
    advance(dt,waiting,steering,casting=false){
      if(age<0)return;
      if(falling&&casting)land();
      quick||=(steering||casting)&&!falling;
      age+=dt*(quick?5:1);
      if(falling){
        boat.air=height-gravity*age*age/2;
        boat.airPitch=.1-.17*clamp(age/fallTime);
        if(age>=fallTime)land();
      }else if(waiting){
        const fade=Math.exp(-dt*5.2);
        boat.landKick*=fade;boat.slam*=fade;boat.pounding*=fade;
        if(boat.landing)splashdown(boat,boat.landing.since+=dt,boat.landing);
      }
      if(age>=shot&&(!waiting||!boat.landing))age=-1;
    },
    // Circle down from above and come to rest exactly where the chase camera
    // wants to be.
    compose(camera,aim){
      if(age<0||age>=shot)return;
      const left=(1-age/shot)**2;
      // Let the boat fall through the picture instead of falling with it.
      if(falling){camera.position.y-=.77*boat.air;aim.y-=.5*boat.air}
      const x=camera.position.x-aim.x,y=camera.position.y-aim.y,z=camera.position.z-aim.z;
      const near=Math.hypot(x,z),radius=near+(27-near)*left,angle=Math.atan2(x,z)+turn*left;
      camera.position.set(aim.x+radius*Math.sin(angle),aim.y+y+8*left,aim.z+radius*Math.cos(angle));
    }
  };
}
