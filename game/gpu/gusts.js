// Uneven gusts for Fidelity. The plain pulse is one stripe repeated every
// 10.8 m, which shows as soon as you look along a bank. Here two layers of
// smooth noise drift with the same wind, so puffs come in different sizes,
// merge, thin out and leave lulls. The grass, the distant cards and the water
// all read this one field, so a puff bends the tips where it roughens the creek.
import {dot,floor,fract,mix,smoothstep,vec2,vec3} from 'three/tsl';
import {cloudDrift} from './air.js';

// Metres along and across the front. The mean and the direction stay close
// to the plain pulse. field.js adds the longer reach and the paler tips.
export const puffs={broad:[17,41],fine:[6.5,15],share:.22,rise:[.42,.71]};

function hash(p){
  const q=fract(p.xyx.mul(vec3(.1031,.103,.0973)));
  const s=q.add(dot(q,q.yzx.add(33.33)));
  return fract(s.x.add(s.y).mul(s.z));
}
function noise(p){
  const cell=floor(p).toVar(),f=p.sub(cell),u=f.mul(f,f.mul(-2).add(3)).toVar();
  return mix(mix(hash(cell),hash(cell.add(vec2(1,0))),u.x),
    mix(hash(cell.add(vec2(0,1))),hash(cell.add(vec2(1,1))),u.x),u.y);
}
export function gusts(p){
  const at=(speed,[along,across])=>{
    const q=p.sub(cloudDrift.xy.mul(speed));
    return vec2(dot(q,vec2(.477,.879)).div(along),dot(q,vec2(-.879,.477)).div(across));
  };
  // The finer puffs run a little faster, so no shape crosses the marsh intact.
  const sum=mix(noise(at(3.8,puffs.broad)),noise(at(4.7,puffs.fine).add(57)),puffs.share);
  return smoothstep(...puffs.rise,sum);
}
