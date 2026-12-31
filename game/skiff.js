import {surface} from './shapes.js';
import {cockpit} from './workboat.js';
import {clamp} from './math.js';
import {motion} from './swell.js';

// The owner and Marine Patrol ride the same water at rest and on plane.
export function placeSkiff(hull,ship,t,gap,depthAt,water){
  motion(ship,t,gap(ship.x,ship.z),0,water,null,null,depthAt);
  const plane=clamp(ship.speed/16);
  hull.position.set(ship.x,ship.swell+.022*Math.sin(t*1.63)+.128*plane,ship.z);
  hull.userData.pace=ship.speed;
  hull.rotation.set(ship.surge+.091*plane,-ship.yaw,ship.bank+.029*Math.sin(1.33*t),'YXZ');
}

export const shape=[[-3.27,.248,.916],[-3.203,.456,.896],[-3.08,.694,.861],[-2.72,.983,.807],[-2.44,1.035,.779],[-2.1,1.077,.758],
  [-1.21,1.137,.719],[-.1,1.14,.703],[1.51,1.126,.69],[2.59,1.102,.681],[2.88,1.048,.679]];
// Derive the front, stern and side skins from the very same stations.
// Rake the stem all the way to the keel so a wave exposes no flat panel.
export const at=([z,w,h],s,drop=0)=>[s*w*(1-.093*drop),h-drop,z+.38*drop*Math.max(0,-z-2.1)];
const profile=(p,s)=>{
  const [z,w,h]=p,rake=Math.max(0,-z-2.1);
  return [[0,-.363,z+.83*rake],[s*w*.643,-.216,z+.564*rake],
    at(p,s,h+.11),at(p,s,.478),at(p,s,.09),at(p,s)];
};

export function skiffSections(){
  const outer=[],liner=[],sole=[],bow=[];
  for(const s of [-1,1]){
    outer.push(shape.map(p=>profile(p,s)));
    const top=shape.map(p=>at(p,s));
    // Inset the sole at its own height. A vertical return from the rail
    // cuts across the sloping exterior when viewed from ahead.
    const inside=(p,h)=>{
      const [x,y,z]=at(p,s,p[2]-h);
      return [x-.114*s,y,z+.118*Math.max(0,-p[0]-2.1)];
    };
    const cap=shape.map(p=>inside(p,p[2]-.007));
    const floor=shape.map(p=>inside(p,.293));
    sole.push([floor,floor.map(([,y,z])=>[0,y,z])]);
    liner.push([top,cap],[cap,floor]);
    bow.push([top[0],cap[0],floor[0]]);
  }
  for(const p of [shape[0],shape.at(-1)])outer.push([profile(p,-1),profile(p,1)]);
  const step=shape.slice(1,6).concat([[-1.14,1.137,.72]]).map(([z,w])=>{
    const a=w-.154,f=z+Math.max(0,-z-2)*.35;
    return [[-a,.29,f],[-a,.47,f],[a,.47,f],[a,.29,f]];
  });
  const edge=step.at(-1);
  liner.push(bow,...sole,step,[[edge[0],edge[1]],[edge[3],edge[2]]]);
  return {outer,liner,sole};
}

// Use the same station table for the cap, non-skid and paint. Following
// the flare matters at the bow and at a shallow angle along the stern.
export function skiffSkin(g,outerPaint,inner,seat){
  const {outer,liner,sole}=skiffSections();
  for(const rows of outer)surface(g,outerPaint,rows);
  cockpit(g,sole,seat);
  for(const rows of liner)if(!sole.includes(rows))surface(g,inner,rows);
}
export function hullPrint(g,m,s,start,end,drop,height){
  function atZ(z){
    const i=shape.findIndex(r=>r[0]>=z);
    if(i===0)return shape[0];
    if(i===-1)return shape.at(-1);
    const p=shape[i-1],b=shape[i],t=(z-p[0])/(b[0]-p[0]);
    return [z,p[1]+(b[1]-p[1])*t,p[2]+(b[2]-p[2])*t];
  }
  const span=[atZ(start),...shape.filter(([z])=>z>start&&z<end),atZ(end)];
  const line=d=>span.map(p=>{
    const [x,y,z]=at(p,s,d);
    return [x+.004*s,y,z];
  });
  const geom=surface(g,m,[line(drop+height),line(drop)],s>0).geometry;
  const uv=geom.attributes.uv;
  for(let i=0;i<uv.count;i++){
    const t=(span[i%span.length][0]-start)/(end-start);
    uv.setX(i,s>0?1-t:t);
  }
}
