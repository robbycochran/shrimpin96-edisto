import {MathUtils} from 'three';

// The wide bodycam is the default at the helm in landscape. An upright phone
// keeps the usual view.
// The scene is drawn wider than usual with a straight lens. The last step on the
// picture bends it, so the middle keeps about its usual size while the edges
// take in more of the boat and the water.
const key='shrimpin96.bodycam',strength=.42;
// Zero in every other view.
export const bodycam={on:false,bend:0};

export function readBodycam(host=window){
  const link=new URLSearchParams(host.location?.search).get('bodycam');
  if(link==='on'||link==='off')return link==='on';
  try{return host.localStorage.getItem(key)!=='off'}catch{return true}
}
export function saveBodycam(on,host=window){
  try{host.localStorage.setItem(key,on?'on':'off')}catch{/* Keep the current session. */}
}

export const landscape=aspect=>aspect>1;
// A squarer window needs a taller lens to see as much to either side. The lens
// opens as the boat picks up speed.
export const chestLens=(narrow,speed=0)=>84+16*Math.min(1,narrow)+10*MathUtils.smoothstep(speed,.12,.9);
export function clipOn(){bodycam.bend=strength}

// Where a projected point lands once the picture is bent. Corners stay put, so
// distances run from 0 in the middle to 1 there. The shader maps the other way,
// from the screen back to the straight picture.
export function bendPoint(point,aspect,bend=bodycam.bend){
  if(!bend)return point;
  const far=Math.hypot(point.x*aspect,point.y)/Math.hypot(aspect,1)*(1+bend);
  if(!far)return point;
  let r=Math.min(far,1);
  for(let i=0;i<6;i++)r-=(r+bend*r**3-far)/(1+3*bend*r*r);
  const scale=r*(1+bend)/far;
  point.x*=scale;point.y*=scale;
  return point;
}
