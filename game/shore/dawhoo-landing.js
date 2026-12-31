import * as T from 'three';
import {box,footless,rod,surface} from '../shapes.js';
import {UNIT,worldLine} from '../channel.js';
import {MAIN_DETAIL} from '../mirror.js';
import {guardPiles,landingFloat,lot,powerPlatforms} from './dawhoo-shore.js';

// Draws the landing in dawhoo-shore.js. That file stays free of drawing code,
// because the map loader reads it before the title.
const ramp=worldLine([[179.3,-2317.6],[177.2,-2320.9]]);
// Feet of the wooden poles on land, north to south. The platforms stand between.
const poles=worldLine([[159.2,-2396],[158.4,-2379],[156.8,-2358],[167.6,-2296],[170.4,-2278]]);

// Which way the slabs and the boards run: a direction, where to start
// counting from and how far apart they are, in metres.
const laid=([[a,b],[u,v]],pitch)=>{
  const n=Math.hypot(u-a,v-b),x=(u-a)/n,z=(v-b)/n;
  return [x,z,a*x+b*z,pitch];
};
export const rampLay=laid(ramp,1.5),floatLay=laid(landingFloat,.16);

const level=1.62;
function pave(g,{asphalt,ramp:slab}){
  const rows=lot.map(([[a,b],[c,d]])=>[[a*UNIT-1.4,.1,b*UNIT],[a*UNIT,level,b*UNIT],[c*UNIT,level,d*UNIT],[c*UNIT+1.4,.1,d*UNIT]]);
  surface(g,asphalt,rows);
  const [[x,z],[u,v]]=ramp,n=Math.hypot(u-x,v-z),dx=(u-x)/n,dz=(v-z)/n;
  const across=(a,d,y)=>[x+dx*d-dz*a,y,z+dz*d+dx*a];
  surface(g,slab,[-3,0,n].map(d=>{
    const y=d<0?level+.02:d?-1.5:level-.1;
    return [across(-8.4,d,y-1),across(-8.4,d,y),across(8.4,d,y),across(8.4,d,y-1)];
  }));
}

// Six straight pieces of a sagging wire, as pairs of ends.
function wire(points,a,b,sag){
  const at=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t-sag*4*t*(1-t),a[2]+(b[2]-a[2])*t];
  for(let i=0;i<6;i++)points.push(...at(i/6),...at((i+1)/6));
}

const wireInk=new T.LineBasicMaterial({color:0x39424a,transparent:true,depthWrite:false});
function wireLines(points){
  const lines=new T.LineSegments(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(points,3)),wireInk);
  lines.name='Power line';lines.layers.set(MAIN_DETAIL);
  // The bridge can show in the film before its wires do.
  lines.userData.apart=true;
  return lines;
}
// The bridge is only built once a boat comes near. Keep one hidden wire in the
// scene from the start, so its shader is ready before the player arrives.
export function wireSample(){
  const lines=wireLines([0,0,0,0,0,0]);
  lines.visible=false;lines.userData.soon=true;
  return lines;
}

function powerLine(g,{piles,stone,water}){
  const feet=[...poles.slice(0,3),...powerPlatforms,...poles.slice(3)];
  const tops=feet.map(([x,z])=>{
    const wet=powerPlatforms.some(p=>p[0]===x),top=wet?27:15;
    if(wet){
      for(const a of [-1.7,1.7])for(const b of [-1.7,1.7]){
        footless(rod(g,piles,[x+a,-2.4,z+b],[x+a,3.1,z+b],.24,.22,7));
        water?.add(x+a,z+b,.23);
      }
      box(g,stone,x,3.3,z,4.6,.42,4.6);
    }
    footless(rod(g,piles,[x,wet?3.4:-.4,z],[x,top,z],wet?.34:.2,.17,7));
    box(g,piles,x,top-1.1,z,3.4,.2,.2);
    return [x,top,z];
  });
  for(const [x,z] of guardPiles){
    footless(rod(g,piles,[x,-2.4,z],[x,2.6,z],.3,.27,7));
    water?.add(x,z,.28);
  }
  const points=[];
  for(let i=1;i<tops.length;i++)for(const s of [-1.5,0,1.5]){
    const at=([x,y,z])=>[x+s,y-(s?.95:0),z];
    wire(points,at(tops[i-1]),at(tops[i]),2.2);
  }
  // A line is always a full pixel wide, so it never breaks into dashes the way
  // a thin rod does. Leave it out of the reflection and the shadows.
  return wireLines(points);
}
const [[ax,az],[bx,bz]]=powerPlatforms;
// How dark the wires are for a boat at x, z. They are gone at 650 m.
export function wireFade(x,z){
  return .8*Math.max(0,Math.min(1,(650-Math.hypot(x-(ax+bx)/2,z-(az+bz)/2))/450));
}

// Everything that stands on the land joins the bridge's own draws. The float
// comes back alone, because it stays level with the water, and so do the wires.
export function dawhooLanding(g,m){
  pave(g,m);
  const wires=powerLine(g,m);
  const [[a,b],[u,v]]=landingFloat,n=Math.hypot(u-a,v-b),dx=(u-a)/n,dz=(v-b)/n,turn=Math.atan2(dx,dz);
  for(const d of [1,n*.5,n-1]){
    const x=a+dx*d+1.25*dz,z=b+dz*d-1.25*dx;
    footless(rod(g,m.piles,[x,-2.4,z],[x,2.9,z],.19,.17,7));
    m.water?.add(x,z,.18);
  }
  m.water?.add((a+u)/2,(b+v)/2,1.05,n*.5-1.05,-turn,2.5);
  const float=new T.Group();
  box(float,m.dock,(a+u)/2,.36,(b+v)/2,2.1,.5,n).rotation.y=turn;
  // A gangway from the float up to the head of the ramp.
  const [x,z]=ramp[0],l=Math.hypot(x-u,z-v);
  const walk=box(float,m.dock,(x+u)/2,1.02,(z+v)/2,1.4,.14,l+1.5);
  walk.rotation.order='YXZ';walk.rotation.set(-Math.atan2(1.05,l),Math.atan2(x-u,z-v),0);
  return {float,wires};
}
