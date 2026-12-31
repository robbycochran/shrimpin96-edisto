import {UNIT} from '../channel.js';
import {morgan} from '../sites.js';

export const sites=[
  [morgan.x,morgan.z,'monkey',2.88,1.14],
  [morgan.x-1.78,morgan.z+.07,'monkey',-2.65,1],
  [morgan.x-1.22,morgan.z+.42,'monkey',-2.98,.68],
  [morgan.x+3.2,morgan.z+.04,'monkey',2.02,.92],
  [-780*UNIT,486*UNIT,'buck',1.89,1.04],[-780*UNIT+3.2,486*UNIT-.5,'doe',-1.81,.96],
  [-168*UNIT,463,'doe',1.87,.94],[-168*UNIT-4.2,467,'buck',2.4,1],
  [2678,-253.5,'egret',-2.6,1],[2524.7,793.6,'egret',1.05,.98],
  [-7824.3,-3633.6,'egret',.89,.98],[-9433.6,-6439.1,'egret',-1.5,1],
  [-9428.4,-5868.6,'egret',1.23,1]
];

// Small grazed openings between thickets, also used when growing reeds.
// Filter once per bank tile, well outside the inner grass-card loop.
const glades=[
  [morgan.x,morgan.z+1.4,5.7,4.3],
  [-780*UNIT+1.6,486*UNIT+2,5.8,5.6],
  [-168*UNIT-1,475,6.1,17.6],
  ...sites.filter(a=>a[2]==='egret').map(([x,z])=>[x,z,3.15,2.85])
];
export function clearing(x,z,tile){
  const plots=glades.filter(([a,b,w,h])=>a+w+5>x&&a-w-5<x+tile&&b+h+5>z&&b-h-5<z+tile);
  if(!plots.length)return null;
  return (px,pz,pad=0)=>plots.some(([a,b,w,h])=>((px-a)/(w+pad))**2+((pz-b)/(h+pad))**2<=1);
}
