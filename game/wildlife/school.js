import * as T from 'three';
import {randomSeed} from '../math.js';
import {leap,shoal} from './mullet.js';
import {catchFish} from '../fishing/fish-model.js';

// Keep a single lens target as a school moves through the surface.
// One fish and one spray mesh serve every leap. Small impacts go into
// the existing water simulation, leaving the net and bobber independent.
export function makeSchool(scene,basin,playJump){
  let animal,drops,anchor;
  const random=randomSeed(8419),impact=new T.Vector4();
  const salt=Array.from({length:41},()=>{
    const theta=random()*Math.PI*2,s=.21+random()*1.17;
    return [s*Math.cos(theta),1.02+random()*1.66,s*Math.sin(theta),random()*.011+.004];
  });
  // Preserve the seeded sequence after the 41 spray particles.
  const run=shoal(basin,random,playJump);
  const dummy=new T.Object3D();
  function init(){
    anchor=new T.Group();
    anchor.name='Striped mullet';
    anchor.userData={focus:[0,.32,0],span:3.62,height:1.54,exposed:false};
    scene.add(anchor);
    animal=catchFish('mullet',true);scene.add(animal.fish);
    drops=new T.InstancedMesh(new T.OctahedronGeometry(1),
      new T.MeshBasicMaterial({color:0xedfaff,opacity:.66,transparent:true,depthWrite:false}),salt.length);
    drops.frustumCulled=false;
    scene.add(drops);
  }
  function reset(time){
    run.reset(time);hide();
  }
  // The first jump usually comes while the truck backs down. Its two large
  // shaders froze an iPhone 13 mini for two seconds when they were built then.
  function prepare(stage){
    if(!anchor)init();
    hide();
    for(const o of [...animal.fish.children,drops]){
      o.userData.turn=-2.5;
      stage(o);
    }
  }
  function hide(){
    impact.z=0;
    if(anchor)anchor.visible=drops.visible=animal.fish.visible=false;
  }
  function impactAt(x,z,t,level,force){
    if(t<0||t>.7)return;
    impact.set(x,z,t<.11?force*(1-t/.11):0,t);
    const y=level(x,z);
    if(t>.53)return;
    let i=0;
    for(const [vx,vy,vz,r] of salt){
      const h=t*(vy*force-4.905*t);
      if(h<0)continue;
      dummy.position.set(x+vx*t,y+.016+h,z+vz*t);
      dummy.scale.set(r,r*(1+Math.abs(vy-9.81*t)*.53),r);
      dummy.updateMatrix();
      drops.setMatrixAt(i++,dummy.matrix);
    }
    drops.count=i;drops.visible=i>0;
    if(i)drops.instanceMatrix.needsUpdate=true;
  }
  function display(){
    const {site,age,flight:a,level}=run.sample;
    if(!site){hide();return}
    if(!anchor)init();
    const {x,z,ax,az,dir}=site;
    anchor.position.set(x,level(x,z),z);
    anchor.visible=true;
    anchor.userData.exposed=drops.visible=animal.fish.visible=false;
    impact.z=0;
    if(!a)return;
    const dt=age-a.t,half=.5*a.span*a.speed;
    const bx=x-az*a.cross, bz=z+ax*a.cross;
    const x0=bx+ax*(a.offset-half),z0=bz+az*(a.offset-half);
    const x1=bx+ax*(a.offset+half),z1=bz+az*(a.offset+half);
    if(dt>=a.span)impactAt(x1,z1,dt-a.span,level,1);
    else impactAt(x0,z0,dt,level,.68);
    if(dt>a.span+.085)return;
    const jump=leap(a,age,level(x0,z0),level(x1,z1));
    const fish=animal.fish;
    fish.scale.setScalar(a.length);
    fish.position.set(bx+ax*jump.side,jump.y,bz+az*jump.side);
    fish.rotation.set(jump.pitch,-dir-Math.sign(a.speed)*Math.PI/2,jump.roll,'YXZ');
    animal.pose(dt*23,.2+.18*Math.cos(11*dt));
    anchor.userData.exposed=jump.height>-.016;
  }
  return {reset,prepare,advance:run.advance,display,impact,bite:run.bite,
    visit(fn){if(anchor?.visible)fn(anchor)}
  };
}
