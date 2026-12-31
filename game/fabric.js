import * as T from 'three';
import {describe} from './finishes.js';
import {lighting} from './sky.js';

const airflow={value:new T.Vector3()};
export function windOverDeck(time,boat,air=airflow){
  const v=lighting.breeze.value,s=Math.sin(boat.yaw||0),c=Math.cos(boat.yaw||0);
  const across=v.x*c+v.y*s,aft=boat.speed+v.y*c-v.x*s;
  const speed=Math.min(1,Math.hypot(across,aft)/17);
  air.value.set(time,speed*speed*(3-2*speed),(boat.steer||0)+across*.09);
}

// Deform only the free ends. The crown, roots and sewn collar stay
// pinned. Phase travels aft while the wind load rises with boat speed.
export function windCloth(mat,kind,air=airflow){
  describe(mat,{cloth:kind,wind:air});
  mat.userData.cloth=kind;
  return mat;
}
