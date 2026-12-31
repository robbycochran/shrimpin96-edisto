// The same moving hull, fittings and crew in all comparison views.
import * as T from 'three';
import {follow} from './ride.js';
import {particles} from './particles.js';
import {prepareDeck,surfaces} from './surfaces.js';
import {windOverDeck} from '../fabric.js';
import {buildMontauk} from '../montauk.js';
import {makeFishing} from '../fishing/cast.js';
import {travelChest} from '../stern.js';
import {profile} from '../crew/skipper.js';
import {MAIN_DETAIL} from '../mirror.js';

export function camera(aspect){
  const eye=new T.PerspectiveCamera(44,aspect,.08,620);
  eye.layers.enable(MAIN_DETAIL);
  return eye;
}
export function skiff(scene,loadout='single'){
  const convert=surfaces();
  const rig=buildMontauk(particles),{model}=rig,hidden=new T.Group();
  prepareDeck(model,convert);
  model.add(travelChest());
  const hot=loadout==='four';
  rig.dress(profile({name:'Earl',shirt:hot?'Whaley’s':'B&B Seafood',hull:hot?'Seafoam':'Ice',decal:hot?'balls':'club'}));
  const fishing=makeFishing(hidden,model);
  const chart=document.createElement('canvas');chart.width=chart.height=64;
  const trip={phase:'idle',active:false,own:[],total:0,ride:'aft',plantedAt:-999};
  const pose={top:34,speed:0,roll:0,pitch:0,yaw:0,steer:0,throttle:0,x:0,z:0,flareAge:Infinity};
  scene.add(model);
  function equip(hp){
    rig.outfit(hp,'Navy',loadout==='open');
    model.traverse(o=>{
      if(o.isPoints||o.isLine){o.layers.set(17);o.visible=false;return}
      if(!o.isMesh)return;
      if(!o.geometry.attributes.normal)o.geometry.computeVertexNormals();
      o.material=convert(o.material,o.geometry);
      o.castShadow=!o.material.transparent;o.receiveShadow=true;
    });
  }
  equip(hot?1600:150);
  const point=new T.Vector3(),target=new T.Vector3();
  function frame(camera,t,angle,distance,seat){
    pose.steer=.19*Math.sin(.55*t);
    pose.roll=.016*Math.sin(t*1.67);
    pose.pitch=.009*Math.sin(t*1.05+.3);
    pose.yaw=.028*Math.sin(.33*t);
    windOverDeck(t,pose);
    const h=.027*Math.sin(1.4*t);
    model.position.set(0,h,0);
    model.rotation.set(pose.pitch,-pose.yaw,pose.roll,'YXZ');
    rig.steer(.035,pose.steer*.63,.013);
    rig.instruments(pose,t,chart,seat!=='helm',-.06);fishing.update(trip,t,1/30,pose);
    if(seat==='helm'){
      point.set(.06,1.817,.65);
      target.set(Math.sin(angle)*10,1.1,-10*Math.cos(angle));

    }else{
      point.set(Math.sin(angle)*distance,seat==='rail'?1.11:1.16+distance*.179,Math.cos(angle)*distance);
      target.set(0,1.36,0);
    }
    camera.position.copy(point);camera.lookAt(target);camera.updateMatrixWorld();
    model.updateMatrixWorld();
  }
  function drive(cam,state,dt){
    const {boat:b,time}=state;
    model.position.set(b.x,b.heave+b.swell,b.z);
    model.rotation.set(b.pitch+b.surge+.137*b.settleY,-b.yaw,b.roll+b.bank+b.settleY*.09,'YXZ');
    model.updateMatrixWorld();
    rig.steer((.41-b.trim)*.29,b.steer*.446,Math.max(-87,Math.min(171,b.speed*8+b.throttle*17))*dt);
    windOverDeck(time,b);
    rig.instruments(b,time,chart,state.helm!==1,0);
    fishing.update(trip,time,dt,b,time);
    follow(cam,state,model,dt);
  }
  return {model,frame,drive};
}
