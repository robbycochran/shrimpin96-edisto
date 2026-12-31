import {drawSignal,paperAt} from '../game/missions/errands.js';

// Used by the browser walkthrough and the low-water course tests. This
// driver can move the wheel and throttle. Scoring stays with the game.
const clip=v=>Math.min(1,Math.max(-1,v));
const gap=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
const bearing=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

export function driveErrand(boat,{course,index,elapsed},direction=1){
  const {marks,id}=course;
  const p=marks[index];
  const distance=gap(boat,p);
  const speed=boat.speed;
  let yaw=bearing(boat,p),want=15;
  const braking=Math.sqrt(Math.max(0,distance-6)*6);
  switch(id){
    case 'wedding':{
      // Aim for the tangent, then steer with the boat near the middle
      // of the two ropes. Either hand around the party should work.
      const radius=49;
      yaw+=direction*Math.PI/2;
      yaw-=direction*Math.atan((distance-radius)/24);
      want=13;
      break;
    }
    case 'stern':
      if(index){
        yaw=course.start.yaw;
        if(speed<-.2)yaw+=clip(wrap(bearing(boat,p)+Math.PI-yaw))*.72;
        want=-4;
      }else want=Math.min(13,Math.max(6,braking));
      break;
    case 'butter':
      want=index?Math.min(13,Math.max(6.3,braking-6)):15;
      break;
    case 'paper':{
      const {target,boat:skiff}=paperAt(course,elapsed);
      const a=skiff.yaw;
      const behind=(target.x-boat.x)*Math.sin(a)-(target.z-boat.z)*Math.cos(a);
      const across=(target.x-boat.x)*Math.cos(a)+(target.z-boat.z)*Math.sin(a);
      yaw=a+Math.atan2(across,Math.max(13,behind));
      want=Math.max(4,Math.min(18,8.55+.27*behind));
      break;
    }
    case 'radio':
    case 'photo':
      want=Math.min(15,braking);
      if(distance<11)yaw=course.start.yaw;
      if(id==='photo'&&distance<14)want=0;
      break;
    case 'bridge':{
      // Aim for the middle of the next green. The second draw runs
      // three seconds ahead. Slow down early enough to see it rise.
      const light=drawSignal(elapsed,index);
      const until=(index?34.5:17.5)-elapsed;
      want=until>1?Math.min(16,distance/until+.4):light.open?14:0;
      break;
    }
    case 'tow':want=14;break;
    case 'pinball':want=18;break;
    case 'ticket':want=19;break;
  }
  const wheel=clip((wrap(yaw-boat.yaw)*3.4-boat.yawRate*1.24)*(speed<-.2?-1:1));
  const power=Math.abs(speed)<.38&&want===0?0:clip((want-speed)*.48+(want>0?.18:0));
  return {wheel,power};
}
