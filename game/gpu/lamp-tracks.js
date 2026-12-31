// Dock lamps on dark water, for Fidelity. The planar mirror shows a lamp as a
// dot, because it is no more than a pixel or two there. On real water every
// wave face at the right slope shows the lamp again, so its light stretches
// into a broken track toward the eye. Up to four lamps share one set of vector
// math, with no texture read, no light in the scene and no second reflection.
import {Vector3,Vector4} from 'three';
import {If,dot,exp,max,min,uniform,vec3,vec4} from 'three/tsl';
import {lighting} from '../sky.js';
import {waterfrontShade} from '../shore/quays.js';

const slots=4,reach=190,join=4.6; // metres
const xs=new Vector4(),ys=new Vector4(),zs=new Vector4(),power=new Vector4();
const at=new Vector3();
let coast,groups,walls,held=[],elapsed=0;

// Lamps on one string or one sign make a single track.
export function clusters(rows){
  const found=[];
  for(const [x,y,z,size] of rows){
    const weight=size*size;
    let group=found.find(g=>Math.hypot(g.x-x,g.z-z)<join);
    if(!group)found.push(group={x,y,z,weight:0});
    const total=group.weight+weight,share=weight/total;
    group.x+=(x-group.x)*share;group.y+=(y-group.y)*share;group.z+=(z-group.z)*share;
    group.weight=total;
  }
  return found;
}
function findLamps(){
  groups=[];
  coast.traverse(owner=>{
    const rows=owner.userData.lampCenters;
    if(rows)for(const {x,y,z,weight} of clusters(rows))groups.push({owner,spot:new Vector3(x,y,z),at:new Vector3(),weight,level:0});
  });
}

// Follow the light from the lamp down to the water and up to the eye. Folded
// flat, that is one straight line. A hull or a shed across it hides the lamp.
// Piers are left out, because a lamp stands on one and shines over it.
export function blocked(lamp,eye,boxes){
  const dx=eye.x-lamp.x,dz=eye.z-lamp.z;
  for(const [x,z,c,s,w,l,h] of boxes){
    const px=lamp.x-x,pz=lamp.z-z;
    let from=0,to=1;
    for(const [p,d,half] of [[px*c+pz*s,dx*c+dz*s,w],[pz*c-px*s,dz*c-dx*s,l]]){
      if(Math.abs(d)<1e-6){if(Math.abs(p)>half)to=-1;continue}
      const a=(-half-p)/d,b=(half-p)/d;
      from=Math.max(from,Math.min(a,b));to=Math.min(to,Math.max(a,b));
    }
    if(from>=to)continue;
    const height=t=>lamp.y-(lamp.y+eye.y)*t,a=height(from),b=height(to);
    if(a*b<=0||Math.min(Math.abs(a),Math.abs(b))<h)return true;
  }
  return false;
}

// Choose by distance alone, so turning the boat never trades one lamp for
// another. A lamp fades out before its slot goes to the next.
export function choose(all,eye,dt,hidden){
  const near=[];
  for(const g of all){
    g.away=Math.hypot(g.at.x-eye.x,g.at.z-eye.z);
    if(g.away<reach)near.push(g);
  }
  // A lamp that has a slot keeps it against one that is only a little closer.
  const rank=g=>g.away-(held.includes(g)?12:0);
  const wanted=near.sort((a,b)=>rank(a)-rank(b)).slice(0,slots);
  for(let i=0;i<slots;i++){
    let g=held[i];
    if(!g||g.level<=0&&!wanted.includes(g)){
      g=held[i]=wanted.find(row=>!held.includes(row));
      if(g)g.level=0;
    }
    if(!g)continue;
    const goal=wanted.includes(g)&&!hidden(g)?1:0,step=dt*2.5;
    g.level+=Math.max(-step,Math.min(step,goal-g.level));
  }
  return held;
}

function refresh(eye){
  const night=lighting.night.value;
  power.set(0,0,0,0);
  if(!coast||night<=.01){elapsed=0;return}
  if(!groups)findLamps();
  if(!walls){
    walls=[];
    waterfrontShade({lots:[]})((...box)=>{if(box[6]>2.5)walls.push(box)});
  }
  for(const g of groups)g.at.copy(g.spot).applyMatrix4(g.owner.matrixWorld);
  const dt=Math.min(elapsed,.1);elapsed=0;
  choose(groups,eye,dt,g=>blocked(g.at,eye,walls)).forEach((g,i)=>{
    if(!g)return;
    xs.setComponent(i,g.at.x);ys.setComponent(i,Math.max(.3,g.at.y));zs.setComponent(i,g.at.z);
    const edge=Math.min(1,Math.max(0,(reach-g.away)/60));
    power.setComponent(i,g.weight*g.level*edge*night);
  });
}

// The first of these to update in a render works out all four.
let render=-1;
const slot=value=>uniform(value).onRenderUpdate(({renderId,camera})=>{
  if(render!==renderId){render=renderId;refresh(at.setFromMatrixPosition(camera.matrixWorld))}
  return value;
});
const lampX=slot(xs),lampY=slot(ys),lampZ=slot(zs),lampPower=slot(power);
const gold=vec3(1,.62,.27);

// A facet shows the lamp when it leans halfway between lamp and eye. Compare
// that slope with the slope the wind and wakes give this pixel. Far off, one
// pixel holds many facets, so the match widens and dims.
export function tracks(wp,eye,dist,{deriv},color){
  If(dot(lampPower,vec4(1)).greaterThan(.001),()=>{
    const x=lampX.sub(wp.x).toVar(),z=lampZ.sub(wp.z).toVar(),y=lampY.sub(wp.y).toVar();
    const square=x.mul(x).add(y.mul(y),z.mul(z)).toVar(),near=square.inverseSqrt().toVar();
    const hx=x.mul(near).add(eye.x).toVar(),hy=max(.02,y.mul(near).add(eye.y)).toVar(),hz=z.mul(near).add(eye.z).toVar();
    const sx=hx.div(hy).add(deriv.x),sz=hz.div(hy).add(deriv.y);
    const width=dist.mul(.0005).add(.034).toVar(),spread=width.mul(width,2);
    // On a match the angle of incidence follows from hy, so the grazing
    // reflection fits in the same exponent.
    const match=exp(sx.mul(sx).add(sz.mul(sz)).div(spread).add(hy.mul(hy.mul(.6).add(2.5))).negate());
    const lit=match.mul(lampPower).div(square.add(30).mul(max(.06,eye.y)).mul(spread));
    // Past a certain strength the lens clips. Keep small waves from sparkling.
    const sum=dot(lit,vec4(.04)).toVar();
    color.addAssign(gold.mul(min(sum,1.6)));
  });
}

export function watchLamps(scenery){coast=scenery;groups=null;held=[]}
export const passTime=dt=>{elapsed+=dt};
