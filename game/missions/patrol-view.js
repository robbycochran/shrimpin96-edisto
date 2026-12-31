import {clamp,mix} from '../math.js';
import {escapeRange} from './patrol.js';

// Compose over the normal, spring-following chase camera. Never change the
// skipper's orbit, zoom or heading. One camera and one scene draw per frame.
export function pursuitView(boat,officer){
  let pull=0,span=0,turn=0,slide=0,course=false;
  function reset(){
    pull=span=turn=slide=0;
  }
  function compose(camera,aim,dt,auto,reduced,watch,victory=0,ship=officer){
    // A patrol can start while the boat is high over the marina. Let
    // the driving camera finish the jump before widening to both boats.
    // A chase that is already wide stays wide, or the officer drops out
    // of view on every ramp.
    const jumping=boat.riding||(boat.airborne&&boat.launchKind==='ramp')||
      (boat.landing&&boat.lastKind==='ramp');
    const wide=ship.active&&auto&&!ship.caught&&(!jumping||pull>0);
    if(!wide&&!pull&&!watch&&!victory)return;
    const eye=camera.position;
    const heading=Math.atan2(boat.x-eye.x,eye.z-boat.z);
    const dx=ship.x-boat.x,dz=ship.z-boat.z;
    const range=Math.max(1,ship.range);
    if(wide){
      course=ship!==officer;
      // Cap the pullback as the officer drops away. On a narrow phone the
      // skiff can start a long way off either quarter. Move the boom partway
      // toward that side and leave the course ahead in the frame.
      const side=(dx*Math.cos(heading)+dz*Math.sin(heading))/range;
      const swing=.7*side*clamp((1.7-camera.aspect)*.93);
      // Leave room for passing at the stern. Ease in more slowly than
      // we pull out, so a closing skiff doesn't pump the lens each turn.
      const extent=clamp(range,14,escapeRange);
      const across=dx*Math.cos(heading-swing)+dz*Math.sin(heading-swing);
      const bias=clamp(across*.71,-.27*extent,.27*extent);
      const snap=!pull||reduced;
      const follow=snap?1:1-Math.exp(-3.2*dt);
      span=mix(span,extent,snap?1:1-Math.exp(-(extent>span?5:2.25)*dt));
      turn=mix(turn,swing,follow);
      slide=mix(slide,bias,follow);
    }
    const seconds=wide?1.38:ship.caught?1.18:ship.active?.48:2.25;
    pull=reduced?Number(wide):clamp(pull+(wide?dt:-dt)/seconds);
    if(watch){
      // A held glance cuts to the other side of the bow. Keep the wide
      // camera tracking underneath so release goes straight back to driving.
      const x=dx/range,z=dz/range,reach=13.1+clamp((.6-camera.aspect)*8)*3;
      eye.set(boat.x-reach*x+2.6*z,5.88+boat.swell*.38,boat.z-reach*z-2.6*x);
      aim.set(boat.x+4*x,.74,boat.z+4*z);
      camera.fov=44;
      return;
    }
    if(pull){
      const blend=pull*pull*(3-2*pull);
      const sn=Math.sin(heading-turn),cs=Math.cos(heading-turn);
      // On a course the timer and the caller occupy the top of the view.
      // Leave the bow below them and retain this framing on the way back.
      const high=6+span*.53,back=10+span*(course?1.52:1.34);
      const pitch=Math.atan2(high,back-span)-.205;
      const x=boat.x-back*sn+slide*cs,z=boat.z+back*cs+slide*sn;
      // Interpolate distance on a log scale. A metre near the hull changes
      // its apparent size much more than a metre at the far end of the boom.
      const ratio=back/Math.max(1,Math.hypot(eye.x-boat.x,eye.z-boat.z));
      const travel=Math.abs(ratio-1)<.001?blend:(ratio**blend-1)/(ratio-1);
      const ax=aim.x-eye.x,ay=aim.y-eye.y,az=aim.z-eye.z;
      const reach=Math.max(1,Math.hypot(ax,az));
      eye.set(mix(eye.x,x,travel),mix(eye.y,high,travel),mix(eye.z,z,travel));
      aim.set(eye.x+mix(ax,sn*reach,blend),eye.y+mix(ay,-Math.tan(pitch)*reach,blend),
        eye.z+mix(az,-cs*reach,blend));
      camera.fov=mix(camera.fov,61,blend);
    }
    if(victory>0&&victory<3.8&&auto&&!reduced){
      // Sweep past the starboard quarter on the way back to the helm.
      const arc=.55*Math.sin(Math.PI*victory/3.8)**2;
      const c=Math.cos(arc),s=Math.sin(arc);
      for(const point of [eye,aim]){
        const x=point.x-boat.x,z=point.z-boat.z;
        point.x=boat.x+c*x+s*z;point.z=boat.z+c*z-s*x;
      }
    }
  }
  return {compose,reset};
}
