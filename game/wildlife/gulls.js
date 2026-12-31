import * as T from 'three';
import {randomSeed} from '../math.js';

// One dynamic mesh per trawler. Body, inner and outer wing have separate
// positions so the wrist can lag the downstroke, even when banking.
export function followTrawler(scene,seed){
  const rand=randomSeed(seed),birds=Array.from({length:28},()=>({
    offset:rand()*6.28,span:.63+rand()*.35,r:4+rand()*11,
    height:2+rand()*9,speed:.38+rand()*.49,tail:12+rand()*25
  }));
  const indices=[],colors=[],positions=[];
  const geometry=new T.BufferGeometry();
  const white=new T.Color(0xfff9e6),grey=new T.Color(0xb1bac3),black=new T.Color(0x232125);
  birds.forEach(()=>{
    const n=positions.length/3;
    function point(c){positions.push(0,0,0);colors.push(...c.toArray())}
    point(white);point(white);point(white);point(white);point(white);
    indices.push(n,n+1,n+2,n,n+2,n+3,n+2,n+4,n+3);
    for(let side=0;side<2;side++){
      const k=n+5+side*7;
      for(const c of [white,white,grey,grey,grey,black,black])point(c);
      indices.push(k,k+1,k+2,k+1,k+2,k+3,k+2,k+3,k+4,k+3,k+4,k+5,k+4,k+5,k+6);
    }
  });
  const pos=new T.Float32BufferAttribute(positions,3);
  geometry.setAttribute('position',pos);geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));geometry.setIndex(indices);
  const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const flock=new T.Mesh(geometry,material);flock.frustumCulled=false;
  scene.add(flock);
  let i,x,y,z,u,v,bank,dive,span;
  function vertex(dx,dy,dz){
    const h=dy+bank*dx+dz*dive*.37;
    pos.setXYZ(i++,x+(dx*v+dz*u)*span,y+h*span,z+(-dx*u+dz*v)*span);
  }
  return (boat,time,night)=>{
    flock.visible=boat.g.visible;
    if(!flock.visible)return;
    material.color.setScalar(night?.038:.89);
    flock.position.set(boat.x,0,boat.z);flock.rotation.y=-boat.yaw;
    i=0;
    for(const b of birds){
      const a=time*b.speed+b.offset,s=Math.sin(a),c=Math.cos(a);
      dive=Math.max(0,Math.cos(.86*a+b.offset))**11;
      x=b.r*c;z=b.tail+9*s;span=b.span;
      y=(b.height+1.6*Math.sin(a*1.53))*(1-.9*dive)+.69;
      const yaw=Math.atan2(b.r*s,boat.velocity/b.speed-9*c);
      u=Math.sin(yaw);v=Math.cos(yaw);
      bank=.28+.32*Math.cos(a*.68)-dive*.31;
      const flap=Math.sin(a*2.1)>-.08?Math.sin(17*time+b.offset)*.39:.05;
      vertex(0,.03,-.43);vertex(-.107,0,.05);vertex(0,.115,0);vertex(.107,0,.05);vertex(0,0,.41);
      for(let sign=-1;sign<=1;sign+=2){
        vertex(0,0,-.115);vertex(0,0,.17);vertex(.42*sign,.19+flap*.44,-.16);
        vertex(.46*sign,.18+flap*.44,.157);vertex(.72*sign,.11+flap,-.032);
        vertex(.77*sign,.11+flap,.225);vertex(.99*sign,flap*.93,.35);
      }
    }
    pos.needsUpdate=true;
  };
}
