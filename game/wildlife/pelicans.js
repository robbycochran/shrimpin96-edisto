import {describe} from '../finishes.js';
import * as T from 'three';
import {bankAt} from '../bank.js';
import {randomSeed} from '../math.js';
import {distanceFade} from '../shapes.js';
import {roost} from '../sites.js';

// The colony is two draws. The same vertex motion runs in the water
// reflection. Only the flight paths need to be integrated on the CPU.
function pelican(standing){
  const pos=[],colors=[],indices=[];
  function v(x,y,z,tint){
    pos.push(x,y,z);colors.push(...new T.Color(tint).toArray());
    return pos.length/3-1;
  }
  function strip(...a){
    for(let j=2;j<a.length;j++)indices.push(a[j-2],a[j-1],a[j]);
  }
  const back=0x71685b,dark=0x352f2b,gray=0xa59c92,tip=0x201f20,cap=0xffe3a1;
  const head=standing?.54:.17;
  const top=v(0,.19,0,gray),belly=v(0,-.19,.06,dark),tail=v(0,-.04,.68,tip);
  const neck=v(0,head-.09,-.31,0xe5e1d2),crown=v(0,head+.165,-.29,cap);
  const bill=v(0,head-(standing?.34:.108),-.95,0xd2aa80);
  for(const s of [-1,1]){
    const side=v(s*.182,.012,0,back),cheek=v(s*.104,head,-.4,0xe4d6b8);
    strip(belly,side,tail,top,side,cheek,belly,neck,cheek,bill,crown);
    strip(top,cheek,crown);
    if(standing){
      strip(v(s*.089,-.31,.043,tip),belly,v(s*.111,-.12,.1,dark),side);
      strip(cheek,side,v(s*.198,.064,.22,gray),tail);
      continue;
    }
    const wrist=v(s*.81,.149,-.15,gray),joint=v(s*.88,.11,.31,dark);
    strip(v(0,.12,-.236,back),top,wrist,side,joint,tail);
    const last=v(s*1.12,.033,.33,tip);
    strip(wrist,joint,v(s*1.09,.06,-.06,dark),last);
    for(let j=0;j<4;j++){
      strip(wrist,last,v(s*(1.38-.062*j),.027,.117*j-.08,tip));
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setIndex(indices);
  return geo;
}

// Takeoffs move whole blocks of 125 instances into the airborne draw.
// Keep the wing phase within a block when earlier groups land. The 32
// pelicans keep their original indices. Match game/gpu/details.js.
export function flightMaterial(clock){
  const air=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  describe(air,{flock:clock});
  return air;
}

export function colony(scene,basin){
  const g=new T.Group(),rand=randomSeed(2676),clock={value:0};
  g.name='Brown pelicans on Deveaux Bank';
  g.position.set(roost.x,0,roost.z);
  const rest=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}),air=flightMaterial(clock);
  const airborne=new T.InstancedMesh(pelican(false),air,32);
  const beach=new T.InstancedMesh(pelican(true),rest,86);
  const temp=new T.Object3D();
  for(let i=0;i<beach.count;i++){
    const x=(rand()-.5)*106,z=3-14*rand()-1.8*Math.sin(x*.23);
    const height=bankAt(basin,x+roost.x,z+roost.z).y;
    const scale=.72+.46*rand();
    temp.position.set(x,height+scale*.24,z);temp.scale.setScalar(scale);
    temp.rotation.set(0,1.241*Math.sin(.241*x)+rand()*3,0);
    temp.updateMatrix();beach.setMatrixAt(i,temp.matrix);
  }
  // Track one low flyer with the rest of its formation in the shot.
  const lead=new T.Object3D();
  lead.name='Brown pelican';
  lead.userData={focus:[0,0,0],height:3,span:8};
  const flights=Array.from({length:airborne.count},(_,i)=>({
    // Two strings just above the waves. The rest circle above the spit.
    low:i<12,phase:i<12?Math.floor(i/6)*Math.PI+i*.105:rand()*6.28,
    h:i<12?1.66+rand()*.72:3.9+rand()*12,
    a:i<12?55+1.3*(i%6):24+rand()*33,
    b:i<12?24+1.11*(i%6):14+rand()*22,
    speed:i<12?.189:.144+.114*rand(),scale:.76+.29*rand()
  }));
  airborne.frustumCulled=false;
  g.add(airborne,beach);scene.add(distanceFade(g,485,738));
  return {g,subject:lead,update(time,tide,night,storm){
    clock.value=time;beach.position.y=tide;
    const daylight=(1-.966*night)*(1-.47*storm);
    air.color.setScalar(.89*daylight);rest.color.setScalar(.73*daylight);
    for(let i=0;i<flights.length;i++){
      const f=flights[i],angle=f.phase+time*f.speed,s=Math.sin(angle),c=Math.cos(angle);
      const x=f.a*c,z=f.b*s+(f.low?40:5);
      const lift=f.low?Math.max(0,-s)*3.7+storm*1.9:2.42*Math.sin(1.9*angle+f.phase);
      temp.position.set(x,f.h+lift+.34*Math.sin(angle*5),z);
      temp.rotation.set(.07*Math.cos(angle*2),Math.atan2(f.a*s,-f.b*c),-.16+.165*Math.sin(angle*1.74),'YXZ');
      temp.scale.setScalar(f.scale);temp.updateMatrix();
      airborne.setMatrixAt(i,temp.matrix);
      if(i===0)lead.position.copy(temp.position).add(g.position);
    }
    airborne.instanceMatrix.needsUpdate=true;
  }};
}
