// Both the scene and the mission judge use these water-level positions.
function ovalPath(p,angle,across,ahead,offset){
  const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw);
  const u=across*Math.sin(angle),v=offset+ahead*Math.cos(angle);
  const dx=across*Math.cos(angle),dz=-ahead*Math.sin(angle);
  return {x:p.x+u*cs+v*sn,z:p.z+u*sn-v*cs,yaw:p.yaw+Math.atan2(dx,dz)};
}
export const swimReach=9.6;
export const gatorAt=(p,t,offset=13)=>ovalPath(p,.106*t,swimReach,4.8,offset);
export function raptorAt(p,t){
  const a=.267*t;
  const point=ovalPath(p,a,42,-25,41);
  point.y=4.2+9.5*(1-Math.cos(a))+.86*Math.sin(a*3);
  return point;
}
