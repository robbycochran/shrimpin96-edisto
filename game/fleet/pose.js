// Shared by the Netlify admission handler and the lightweight boat
// decoder. Keep this boundary independent of Three and the browser.
export const speedLimit=108;
export function validPose(pose){
  if(!Array.isArray(pose)||pose.length!==11)return false;
  const [x,z,yaw,speed,name,shirt,cotton,hull,rig,active,total]=pose;
  return [x,z,yaw,speed].every(Number.isFinite)&&Math.abs(x)<=18720&&Math.abs(z)<=18720&&
    Math.abs(yaw)<=3.15&&Math.abs(speed)<=speedLimit&&
    [name,shirt,cotton,hull].every(v=>typeof v==='string'&&v.length<=32)&&
    (typeof rig==='boolean'||(Array.isArray(rig)&&rig.length<=7&&typeof rig[0]==='boolean'))&&
    typeof active==='boolean'&&Number.isInteger(total)&&total>=0&&total<=72;
}
