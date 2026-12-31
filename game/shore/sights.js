import * as T from 'three';
import {batch,box,rod,mesh,finish,paint,distanceFade} from '../shapes.js';
import {surfaceAt} from '../swell.js';
import {contactsAt} from '../water-contacts.js';
import {colony} from '../wildlife/pelicans.js';
import {whimbrels} from '../wildlife/whimbrels.js';
import {ageSamples,dawhoo} from './crossing.js';
import {wireSample} from './dawhoo-landing.js';
import {crossing,bridgePoint,beacon,reef,roost} from '../sites.js';
import {lighting} from '../sky.js';
import {clamp} from '../math.js';

// Cache one version of each landmark after the first visit. Drawing stops
// when the last vertex has faded, with a little room for a chase camera.
export function sights(scene,basin,{showWhimbrels=true}={}){
  const contacts=contactsAt(scene);
  const sights=[
    {at:crossing,reach:2410,make:dawhoo},
    {at:beacon,reach:1540,make:huntingLight},
    {at:reef,reach:722,make:reefBuoy},
    {at:roost,reach:870,make:colony}
  ];
  scene.add(wireSample(),ageSamples());
  if(showWhimbrels)sights.push({at:{...roost,radius:750},reach:1300,make:whimbrels});
  // Expose the moving subjects only while the models are in range.
  function update(boat,time,tide,storm,depthAt,flow){
    for(const item of sights){
      const {at,reach}=item;
      const distance=(boat.x-at.x)**2+(boat.z-at.z)**2;
      const near=distance<reach*reach;
      item.inFrame=distance<at.radius**2;
      if(near)item.model??=item.make(scene,basin);
      if(!item.model)continue;
      if(!near&&item.model.g.visible)item.model.leave?.();
      item.model.g.visible=near;
      if(near)item.model.update(time,tide,lighting.night.value,storm,depthAt,boat,flow);
      if(near&&at===reef)contacts?.add(at.x,at.z,.78);
    }
  }
  update.visit=fn=>{
    for(const item of sights)if(item.inFrame&&item.model?.subject)fn(item.model.subject);
  };
  return update;
}

export function bridgeShadow(boat,sun){
  if(Math.abs(boat.z-crossing.z)>1200||Math.abs(boat.x-crossing.x)>780)return 1;
  const d=22/Math.max(.049,sun.y),t=boat.z-crossing.z+sun.z*d;
  if(Math.abs(t)>830)return 1;
  const edge=Math.abs(boat.x+sun.x*d-bridgePoint(t).x);
  return .18+.82*clamp((edge-6.5)*.33);
}

function huntingLight(scene){
  const g=new T.Group();g.name='Hunting Island Light';
  const white=finish(0xe9e3d6,.8),black=finish(0x242528,.62,.18),trim=finish(0x424140,.74,.09);
  const light=finish(0x8badb0,.36,.58);
  const shaft=(m,b,t,w,d=w,n=32)=>rod(g,m,[0,b,0],[0,t,0],w,d,n);
  const radius=y=>4.92-.088*y;
  shaft(white,-1.6,.5,5.94);
  // Horizontal courses of the dismantlable iron taper, a black daymark,
  // two galleries and a dormant lantern. The light is out of service.
  for(let j=0;j<13;j++){
    const bottom=j*2.54,top=bottom+2.54,m=j<9?white:black;
    shaft(m,bottom,top,radius(bottom),radius(top));
    shaft(m,top-.112,top+.041,radius(top)+.067);
    if(j%2===1){
      const u=Math.sin(j*2.62),v=Math.cos(j*2.62);
      for(const s of [-1,1]){
        const w=radius(bottom+1.3),a=Math.atan2(u*s,v*s);
        box(g,j<9?trim:light,s*u*w,bottom+1.3,s*v*w,.67,1.44,.23).rotation.y=a;
      }
    }
  }
  shaft(black,33,34,2.05,3.22);shaft(black,34,34.43,3.32);
  shaft(black,34.39,36,1.76);shaft(black,36,36.33,2.37);
  shaft(light,36.28,38.93,1.71,1.71,12);
  for(let j=0;j<12;j++){
    const a=j*Math.PI/6,x=1.72*Math.sin(a),z=1.72*Math.cos(a);
    rod(g,black,[x,36.2,z],[x,39,z],.102,.098,6);
  }
  shaft(black,38.87,39.16,2.09);
  shaft(black,39.14,40.63,2.06,.185);
  shaft(black,40.5,41.76,.09,.046,10);
  mesh(g,new T.SphereGeometry(.23,10,8),black,0,40.87,0);
  for(const [y,r] of [[34.37,3.22],[36.3,2.31]]){
    for(let i=0;i<24;i++){
      const a=Math.PI*i/12,x=Math.sin(a)*r,z=Math.cos(a)*r;
      rod(g,black,[x,y,z],[x,y+1.12,z],.054,.046,5);
    }
    for(const d of [.49,1.12])mesh(g,new T.TorusGeometry(r,.069,6,32),black,0,y+d,0).rotation.x=Math.PI/2;
  }
  g.position.set(beacon.x,0,beacon.z);
  scene.add(distanceFade(batch(g,{palette:true})));
  return {g,update(time,tide){g.position.y=tide+2}};
}

function reefBuoy(scene,basin){
  const g=new T.Group();g.name='Edisto Forty';
  const paintwork=finish(0xe6a526,.67,.19),edge=finish(0x3c4236,.76,.17),white=finish(0xf5e5bd,.75);
  const sign=paint(256,192,(ctx,w,h)=>{
    ctx.fillStyle='#ffbd26';ctx.fillRect(0,0,w,h);
    ctx.fillStyle='#29251c';ctx.textAlign='center';
    ctx.font='bold 52px Arial';ctx.fillText('EDISTO',w*.5,57);
    ctx.font='bold 124px Arial';ctx.fillText('40',w*.5,170);
  });
  const name=finish(0xffffff,.71,0,{map:sign});
  const cone=(m,y,b,r,u=r)=>rod(g,m,[0,y,0],[0,b,0],r,u,24);
  cone(edge,-1.18,.12,.42,.81);cone(paintwork,.11,.48,.81,.77);
  cone(edge,.37,.43,.8);cone(paintwork,.48,.66,.77,.58);
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2,u=Math.sin(a),v=Math.cos(a);
    rod(g,paintwork,[u*.56,.61,v*.56],[u*.29,2.38,v*.29],.039,.034,8);
    rod(g,paintwork,[u*.49,.99,v*.49],[v*.37,1.95,-u*.37],.016,.014,6);
    const label=mesh(g,new T.PlaneGeometry(.66,.492),name,u*.436,1.58,v*.436);
    label.rotation.y=a;label.rotateX(-.15);
  }
  cone(paintwork,2.34,2.47,.39);cone(white,2.47,2.66,.129);
  cone(paintwork,2.66,2.76,.139,.073);
  g.position.set(reef.x,0,reef.z);
  g.name=reef.label;
  Object.assign(g.userData,{focus:[0,1.3,0],span:2,height:3,landmark:true});
  scene.add(distanceFade(batch(g,{palette:true}),440,647));
  const d=basin.distance(reef.x,reef.z);
  return {g,subject:g,update(time,tide,night,storm,depthAt){
    const wave=(x,z)=>surfaceAt(reef.x+x,reef.z+z,time,d,storm,depthAt);
    g.position.y=wave(0,0);
    g.rotation.set(.3*(wave(0,-1)-wave(0,1)),.36*Math.sin(.35*time),.32*(wave(1,0)-wave(-1,0)));
  }};
}
