import {UNIT} from '../channel.js';

// Approximate Edisto Marina in a local frame. u runs along the boardwalk
// towards the restaurant, v is positive toward the channel (local -Z).
const x0=170.4*UNIT,z0=88.85*UNIT;
export const quayAngle=Math.atan2(85,164);
const c=Math.cos(quayAngle),s=Math.sin(quayAngle);
export function atMarina(u,v){return [x0+c*u+s*v,z0+s*u-c*v]}
export function marinaUV(x,z){
  x-=x0;z-=z0;
  return [x*c+z*s,x*s-z*c];
}
export function nearSlips(x,z){
  if(Math.abs(x-x0)>270||Math.abs(z-z0)>203)return false;
  const [u,v]=marinaUV(x,z);
  return u> -18&&u<199&&v> -90&&v<61;
}
export const fingers=[[3,39],[40,41],[78,39],[124,42],[165,36]];
export const walkways=[[0,2,181,2,2.45],[179,2,179,-27,2.78],[178,10.3,200,10.3,2.61],[179,2,179,10.3,2.32]];
// The working shrimp docks just east of Pressley's, traced from the 2003
// aerial. The wharf by the bank, two short piers with trawlers alongside and
// the outer pier with three fingers all share the marina's frame.
export const shrimpDocks=[[236,11.4,270,11.4,2.2],[264,11.4,264,-13,2.3],[238,-5,264,-5,2.4],
  [274.8,4.2,290.5,4.2,2.2],[283.4,4.2,283.4,-16,2.2],[298,5,309,5,2.2],[302.4,5,302.4,-14,2.2],
  [343,28,343,-15,2.3],[324,27.4,343,27.4,2.2],[326,18.2,343,18.2,1.8],[327,5,343,5,1.8]];
// Trawlers lie along the current. The last figure is the overall length.
export const trawlers=[{u:252,v:2.8,heading:1,len:16.4},{u:283,v:9.6,heading:-1,len:15.2},{u:306,v:11.6,heading:1,len:19}];
export const shrimpSheds=[[259.5,-21,9,13,3.1],[285,-24,10,11,3.4],[314,-33,17,26,4.4],[336.5,-6,8,8,2.7]];
export const berths=[];
for(const [i,[u,length]] of fingers.entries()){
  walkways.push([u,2,u,length,1.95]);
  const n=Math.floor((length-5)/7.5);
  for(let j=0;j<n;j++){
    const v=length-j*7.5;
    // Alternate the finger direction to leave the approach clear.
    const side=i===4?-1:i%2?1:-1;
    walkways.push([u,v,u+side*11.8,v,1.16]);
    if((i*3+j*7)%5!==0){
      berths.push({u:u+side*6.45,v:v-3.6,side,style:(i*7+j*3)%5});
    }
  }
}
// Two open skiffs lie against the outer face of the public wharf.
berths.push({u:183.1,v:14.08,side:1,style:1,outside:true},
  {u:194.4,v:14.08,side:-1,style:1,outside:true});
// The restaurant occupies the seaward end of the public wharf.
export const restaurant={u:191,v:-12};
export const wings=[[142,34,76,0],[120,73,71,-1.128]];
const hulls=berths.map(({u,v})=>[u-5,v,u+5,v,3.3]);
const shrimpers=trawlers.map(({u,v,len})=>[u-len/2,v,u+len/2,v,len*.32]);
const bounds=[...walkways,...shrimpDocks,...hulls,...shrimpers,[restaurant.u,restaurant.v-10,restaurant.u,restaurant.v+20,20]].map(([a,b,x,z,w])=>[(a+x)/2,(b+z)/2,
  Math.max(w,Math.abs(a-x))*.5+.2,Math.max(w,Math.abs(b-z))*.5+.2]);
// Flatten the marina clearance boxes into one Float64Array so slipClearance
// computes exact distances without per-call marinaUV arrays or iterators.
const boundCount=bounds.length*4;
const boundBoxes=new Float64Array(boundCount);
for(let bi=0;bi<bounds.length;bi++){
  const box=bounds[bi],off=bi*4;
  boundBoxes[off]=box[0];boundBoxes[off+1]=box[1];
  boundBoxes[off+2]=box[2];boundBoxes[off+3]=box[3];
}
export function slipClearance(x,z){
  if(Math.abs(x-x0-60)>330||Math.abs(z-z0-60)>220)return Infinity;
  const rx=x-x0,rz=z-z0;
  const u=rx*c+rz*s,v=rx*s-rz*c;
  if(Number.isNaN(u)||Number.isNaN(v))return NaN;
  let d=Infinity;
  for(let i=0;i<boundCount;i+=4){
    const east=Math.abs(u-boundBoxes[i])-boundBoxes[i+2];
    if(east>0){
      const e2=east*east;
      if(e2>=d)continue;
      const north=Math.abs(v-boundBoxes[i+1])-boundBoxes[i+3];
      const sq=north>0?e2+north*north:e2;
      if(sq<d)d=sq;
    }else{
      const north=Math.abs(v-boundBoxes[i+1])-boundBoxes[i+3];
      if(north<=0)return 0;
      const sq=north*north;
      if(sq<d)d=sq;
    }
  }
  return Math.sqrt(d);
}
