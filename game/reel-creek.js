import {Group,InstancedMesh,MeshBasicMaterial,Object3D,RingGeometry,SphereGeometry} from 'three';
import {shrimpMeshes} from './fishing/shrimp-mesh.js';
import {rigTail} from './fishing/shrimp-geometry.js';
import {jumpStretch,shrimpJump,takeoff} from './fishing/shrimp-motion.js';
import {surfaceAt} from './swell.js';
import {clamp} from './math.js';

export const crossingTime=7.19;

// One response travels through the school. The two nearest shrimp get
// the articulated rig in turn. Smaller animals share one instanced catch.
const school=[
  // Surface time, speed of playback, lift, distance toward lens, along creek, yaw, size.
  // A size of .1 is 14 cm, rostrum to telson. The largest here is 18 cm.
  [.38,.255,1.27,.01,-.094,1.37,.122],
  [1.24,.38,1.43,-.23,.147,-1.82,.103],
  [1.93,.35,1.25,-.08,-.032,-1.22,.108],
  [2.39,.41,1.44,-.29,-.192,1.41,.122],
  [3.08,.35,1.33,-.15,.021,1.16,.105],
  [4.02,.255,1.38,.024,.096,-1.73,.13],
  [4.65,.39,1.24,-.31,.142,1.72,.114],
  [5.23,.35,1.51,-.53,.267,1.43,.124],
  [5.56,.37,1.34,-.36,-.32,-1.52,.114]
].map(([start,rate,lift,x,along,yaw,size])=>{
  const {landing}=shrimpJump(0,lift);
  return {start,rate,lift,x,along,yaw,size,landing,hit:start+(landing-takeoff)/rate,
    dx:Math.cos(yaw),dz:-Math.sin(yaw),reach:shrimpJump(landing,lift).distance};
});

export function creekSplash(age,elapsed,play){
  // Use the same two contacts as the spray. Two shrimp can touch in
  // one slow frame, but a seek should never replay the skipped school.
  if(!(elapsed>0&&elapsed<.25))return;
  const before=age-elapsed;
  for(const {start,hit} of school){
    if(before<start&&age>=start)play('shrimpOut');
    if(before<hit&&age>=hit)play('shrimpIn');
  }
}

function smooth(x){
  const t=clamp(x);
  return t*t*(3-2*t);
}

export function creekDetail(scene){
  const pool=new Group(),body=new Object3D(),fleck=new Object3D();
  pool.name='Creek shrimp';
  pool.visible=false;
  scene.add(pool);
  const close=shrimpMeshes(pool,1),bend=rigTail(close);
  const far=shrimpMeshes(pool,school.length,'net');
  for(const part of [...close,...far])part.castShadow=part.receiveShadow=false;
  function spray(shape,n,opacity){
    const mesh=new InstancedMesh(shape,new MeshBasicMaterial({
      color:0xffefd2,transparent:true,opacity,depthWrite:false
    }),n);
    mesh.frustumCulled=false;
    pool.add(mesh);
    return mesh;
  }
  const rings=spray(new RingGeometry(.962,1,48),school.length*2,.32);
  const drops=spray(new SphereGeometry(1,5,3),school.length*24,.85);
  function stamp(mesh){
    fleck.updateMatrix();
    mesh.setMatrixAt(mesh.count++,fleck.matrix);
  }
  function splash(a,t,travel){
    if(t<0||t>.34)return;
    const x=a.x+a.dx*travel,z=-a.along+a.dz*travel;
    const radius=.012+.35*t;
    fleck.position.set(x,.006-.007*smooth((t-.17)/.17),z);
    fleck.rotation.x=-Math.PI/2;
    fleck.scale.set(radius*.86,radius,1);
    stamp(rings);
    fleck.rotation.x=0;
    for(let i=0;i<12;i++){
      const speed=(.32+(i*1.37%1)*.81)*(travel?1:.78);
      const height=t*(speed-4.905*t);
      if(height<=0)continue;
      const d=.012+(.14+.44*(i*.61%1))*t,angle=i*2.4+a.yaw;
      const r=.0009+.0018*(i*.71%1);
      fleck.position.set(x+d*Math.cos(angle),height+.005,z+d*Math.sin(angle));
      fleck.scale.set(r,r*(1+Math.abs(speed-9.81*t)),r);
      stamp(drops);
    }
  }
  return {
    hide(){pool.visible=false},
    drift(p,yaw,age){
      pool.position.copy(p);
      pool.rotation.y=-yaw;
      let near=0,distant=0;
      rings.count=drops.count=0;
      for(const a of school){
        const t=(age-a.start)*a.rate+takeoff;
        if(t<.11||t>a.landing+.34)continue;
        splash(a,t-takeoff,0);
        splash(a,t-a.landing,a.reach);
        if(t>a.landing+.09)continue;
        const {height,distance,curl,fan,recoil}=shrimpJump(t,a.lift);
        const submerged=.069*(1-smooth((t-.11)/.06)+smooth((t-a.landing)/.09));
        body.position.set(a.x+a.dx*distance,height+.008-submerged,-a.along+a.dz*distance);
        const long=1+jumpStretch(t,a.landing),slim=a.size/Math.sqrt(long);
        body.scale.set(a.size*long,slim,slim);
        body.rotation.set(.52*curl-.16*recoil,a.yaw,.24*curl+.54*(1-2*clamp((t-takeoff)/(a.landing-takeoff))),'YXZ');
        body.updateMatrix();
        const hero=a.x>=0; // Only the two foreground jumps cross this plane.
        if(hero)bend(t,fan,t-a.landing);
        const index=hero?near++:distant++;
        for(const part of hero?close:far)part.setMatrixAt(index,body.matrix);
      }
      for(const part of close)part.count=near;
      for(const part of far)part.count=distant;
      pool.visible=!!(near||distant||rings.count);
      for(const mesh of pool.children)if(mesh.count)mesh.instanceMatrix.needsUpdate=true;
    }
  };
}

// Hold at the surface for five seconds, then follow the skiff as it
// crosses the same patch of creek. Age includes the song's .12s pickup.
export function creekShot({eye,aim,focus,spot,boat,detail,waterGap,depthAt,sea,time,age,aspect}){
  const current=.18*(age-4.13),bank=6.35+.08*Math.sin(age*1.48);
  const p=spot(current,bank);
  const y=surfaceAt(p.x,p.z,time,waterGap(p.x,p.z),sea,depthAt);
  focus.set(p.x,y,p.z);
  detail?.drift(focus,boat.yaw,age);
  const rise=smooth((age-5.12)/2.08),pull=rise*rise;
  const pass=smooth((age-6.57)/1.18);
  const follow=(age-crossingTime)*pass*boat.speed;
  const x=current-.044+.035*Math.sin(age*1.7)+follow*.38;
  const lens=spot(x,bank+.68+pull*6.57);
  eye.set(lens.x,y+.128+pull*1.54,lens.z);
  const target=spot(current+.41*pull+follow,bank*(1-pull));
  const macro=Math.max(.205,.316/aspect),wide=Math.max(.326,.428/aspect);
  aim.set(target.x,y+.052+pull*1.24,target.z);
  return eye.distanceTo(aim)*(macro+(wide-macro)*rise);
}
