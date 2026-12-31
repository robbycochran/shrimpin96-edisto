import * as T from 'three';
import {clamp} from './math.js';
import {landmarks} from './channel.js';
import {beacon,roost,boneyard,crossing,morgan,wrecks} from './sites.js';

// Hold at each end of the rocker. Ease in log space so the apparent
// rate of magnification stays similar at both ends of the zoom.
export function powerZoom(seconds){
  // Half a second close, two seconds wide, 2.25 seconds each way.
  const t=seconds%7;
  const progress=clamp((Math.min(t,7-t)-.25)/2.25);
  return Math.pow(.42,progress*progress*(3-2*progress));
}

// Use the modeled sight, not its chart jump (which is out on the water).
// Supply the same focus point and dimensions as the wildlife models.
export function cameraSites(){
  const sites=[];
  function add({x,z,label,radius},span,height,y){
    const subject=new T.Object3D();
    subject.name=label;
    subject.position.set(x,0,z);
    subject.userData={focus:[0,y,0],span,height,radius,landmark:true};
    sites.push(subject);
  }
  add(beacon,14,43,22);
  add(crossing,100,26,13);
  add(roost,42,12,4);
  add(boneyard,35,11,4);
  add({...morgan,label:'Morgan Island'},40,15,5);
  for(const w of wrecks){
    if(w.kind!=='submerged')add({...w,radius:131},w.length,w.kind==='mast'?6:4,1.5);
  }
  for(const [index,label] of [[0,'Live Oak Landing'],[1,'Pressley’s'],[4,'B&B Seafood']]){
    const [x,z]=landmarks[index];
    add({x,z,label,radius:165},39,13,4);
  }
  return sites;
}
