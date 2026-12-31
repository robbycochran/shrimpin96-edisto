import * as T from 'three';
import {bankAt} from '../bank.js';
import {clamp,mix,randomSeed} from '../math.js';
import {sites} from './habitat.js';
import {animal} from './fauna.js';

// Match the diagonal split in the actual terrain. On a steep bank the
// underlying continuous shoreline can differ from a rendered foot by 25 cm.
export function ground(basin,x,z){
  const a=Math.floor(x/4)*4,b=Math.floor(z/4)*4,u=(x-a)/4,v=(z-b)/4;
  const y=(i,j)=>bankAt(basin,a+i*4,b+j*4).y;
  return mix(y(0,0),y(1,1),Math.min(u,v))+
    (u>v?(u-v)*(y(1,0)-y(0,0)):(v-u)*(y(0,1)-y(0,0)));
}


// Soft, compact contact shadow on the very same bank plane as the feet.
function footprint(){
  const n=32,data=new Uint8Array(n*n*4);
  for(let i=0;i<n*n;i++){
    const v=clamp(1-((i%n-15.5)/16)**2-((Math.floor(i/n)-15.5)/16)**2);
    data.set([255,255,255,Math.round(255*v*v)],4*i);
  }
  const map=new T.DataTexture(data,n,n);map.magFilter=T.LinearFilter;map.needsUpdate=true;
  return new T.MeshBasicMaterial({color:0x180f06,transparent:true,depthWrite:false,opacity:.49,map,
    polygonOffset:true,polygonOffsetUnits:-2,polygonOffsetFactor:-1});
}
// Fine clumps grow around the animals' feet. Billboards can cut straight
// through the subject at the focal lengths used by the wildlife camera.
function undergrowth(basin,a,material){
  const {x,z,kind}=a,rng=randomSeed(4177+a.i*2391),moss=kind==='monkey';
  const coords=[],tints=[],faces=[],c=new T.Color(),geo=new T.BufferGeometry();
  const add=(px,y,pz,v)=>{
    coords.push(px,y,pz);tints.push(c.r*v,c.g*v,c.b*v);
  };
  const radius=moss?1.27:kind==='egret'?1.7:2.7;
  for(let i=0;i<61;i++){
    const t=rng()*6.283,r=(.14+.86*rng())*radius;
    const u=r*Math.cos(t),v=r*Math.sin(t);
    if(u*u+(v*1.3)**2<.074||Math.abs(u)<.69&&Math.abs(v)<.33&&!moss)continue;
    const y=ground(basin,x+u,z+v)-a.y-.025;
    const vigor=(moss?.65:1)*(.14+rng()*.23)*(.41+.68*r/radius);
    c.setHex([0x927d4c,0x857943,0x6a632c,0x8e8942,0xa39667][i%5]);
    for(let j=0;j<12;j++){
      const angle=rng()*6.28,d=Math.cos(angle),e=Math.sin(angle);
      const bend=(.09+rng()*.59)*vigor,h=vigor*(.51+.62*rng());
      const s=coords.length/3,w=.004+rng()*.006;
      const px=u+.025*d,pz=v+.025*e;
      add(px-e*w,y,pz+d*w,.12);add(px+e*w,y,pz-d*w,.16);
      add(px-e*w*.46+bend*d*.32,y+h*.64,pz+d*w*.46+bend*e*.32,.67);
      add(px+e*w*.46+bend*d*.32,y+h*.64,pz-d*w*.46+bend*e*.32,.68);
      add(px+bend*d,y+h,pz+bend*e,.9+.36*rng());
      faces.push(s,s+1,s+2,s+1,s+3,s+2,s+2,s+3,s+4);
    }
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(tints,3));
  geo.setIndex(faces);geo.computeVertexNormals();
  return new T.Mesh(geo,material);
}

export function islandLife(scene,basin){
  const range=175;
  const flock=sites.map(([x,z,kind,yaw,scale],i)=>({x,z,kind,yaw,scale,i}));
  const shadow=footprint(),grass=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  function setup(a){
    const {x,z,yaw,scale,kind}=a;
    const actor=animal(kind),o=actor.group;
    a.actor=actor;a.y=ground(basin,x,z)-.01;
    o.userData.bank=true;
    // Keep reeds independent of character scale, yaw and breathing.
    a.fringe=undergrowth(basin,a,grass);
    a.fringe.visible=false;scene.add(a.fringe);
    o.rotation.y=yaw;o.scale.setScalar(scale);
    const span=kind==='monkey'?.68:kind==='egret'?.43:1.88;
    const footprint=new T.Mesh(new T.PlaneGeometry(span*.67,span*1.18),shadow);
    footprint.rotation.x=-Math.PI*.5;
    const dx=ground(basin,x+.1,z)-ground(basin,x-.1,z);
    const dz=ground(basin,x,z+.1)-ground(basin,x,z-.1);
    const slope=new T.Vector3(-dx,.2,-dz).normalize();
    footprint.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),slope);
    a.mark=footprint;
    a.pending=[];
    o.traverse(m=>{if(m.geometry?.userData.sculpt)a.pending.push(m.geometry)});
    o.visible=footprint.visible=false;
    scene.add(o,footprint);
  }
  return {
    // A single hidden draw is too late for the worker to finish the deer.
    // Start the nearby shapes early, leaving visibility to the actual shot.
    prepare({x,z}){
      for(const a of flock)if(!a.actor&&Math.hypot(a.x-x,a.z-z)<=range)setup(a);
    },
    reset(){for(const a of flock)if(a.actor)a.actor.group.visible=a.mark.visible=a.fringe.visible=false},
    visit(fn){for(const a of flock)if(a.actor?.group.visible)fn(a.actor.group)},
    update(boat,t,level){
      let loaded=false;
      for(const a of flock){
        const dx=a.x-boat.x,dz=a.z-boat.z,d=Math.sqrt(dx*dx+dz*dz);
        if(!a.actor){
          if(d>range||loaded)continue;
          setup(a);loaded=true;
        }
        const {group,animate}=a.actor;
        a.fringe.visible=d<=145;
        if(a.fringe.visible)a.fringe.position.set(a.x,level+a.y,a.z);
        if(d>135||a.pending.some(geo=>!geo.index)){
          group.visible=a.mark.visible=false;continue;
        }
        group.visible=a.mark.visible=true;
        const y=level+a.y;
        group.position.set(a.x,y,a.z);
        a.mark.position.set(a.x,y+.019,a.z);
        const wary=clamp((29+Math.abs(boat.speed)*1.45-d)/26);
        animate(t+1.13*a.i,wary);
        group.scale.y=a.scale*(1+.007*Math.sin(2.26*t+a.i));
      }
    }
  };
}
