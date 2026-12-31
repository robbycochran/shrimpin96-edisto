import {atPoint} from '../game/shore/point.js';
import {waypoints} from '../game/channel.js';

// A repeatable skipper for both the inexpensive all-course tests and the
// browser's touch helm. It sees the chart and boat pose, never the score.
function steer(boat,p){
  const delta=Math.atan2(p.x-boat.x,boat.z-p.z)-boat.yaw;
  const turn=Math.atan2(Math.sin(delta),Math.cos(delta))*3.5-1.3*boat.yawRate;
  return Math.max(-1,Math.min(1,turn));
}

// This exit is just one test passage. The game has no prescribed route.
function dockHelm(){
  const bend=[[-162,104],[-234,133],[-302,182],[-381,243],[-458,316]].map(([u,v])=>atPoint(u,v));
  const exit=bend.concat(waypoints.slice(35,39).reverse()).map(([x,z])=>({x,z}));
  let i=0;
  return (boat,target)=>{
    if(target)return steer(boat,target);
    const near=Math.max(14,Math.min(38,boat.speed*1.3));
    while(i<exit.length-1&&Math.hypot(exit[i].x-boat.x,exit[i].z-boat.z)<near)i++;
    return steer(boat,exit[i]);
  };
}

// One possible line around the shoal. The player can take any route to B&B.
export const iceBends=[[-9197.5,-5226],[-9366.5,-5577],[-9490,-5765.5],
  [-9516,-6019],[-9503,-6201],[-9457.5,-6324.5]].map(([x,z])=>({x,z}));

export function helm(course){
  if(course.kind==='gators')return dockHelm();
  if(course.kind==='poles'){
    // Run through the middle of the line, then keep going up the river.
    const {x,z,yaw}=course.start;
    const pole=course.marks[Math.floor(course.marks.length/2)];
    const exit={x:x+1100*Math.sin(yaw),z:z-1100*Math.cos(yaw)};
    let near=false;
    return boat=>{
      if(Math.hypot(boat.x-pole.x,boat.z-pole.z)<14)near=true;
      return steer(boat,near?exit:pole);
    };
  }
  const targets=course.marks.map(p=>p.aim??p);
  if(course.finish)targets.push(course.finish);
  const search=course.kind==='recovery'||course.kind==='delivery';
  const turnIn=search?course.radius*.7:course.kind==='slalom'?32:45;
  let i=0;
  return boat=>{
    if(course.kind==='jump'&&(boat.riding||boat.airborne))return 0;
    while(i<targets.length-1){
      const p=targets[i],a=targets[i-1]??course.start;
      const dx=p.x-boat.x,dz=p.z-boat.z;
      if(Math.hypot(dx,dz)>turnIn&&(search||dx*(p.x-a.x)+dz*(p.z-a.z)>0))break;
      i++;
    }
    return steer(boat,targets[i]);
  };
}
