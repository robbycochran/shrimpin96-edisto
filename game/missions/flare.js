import * as T from 'three';
import {clamp,randomSeed} from '../math.js';
import {finish,paint,rod,box,batch} from '../shapes.js';

export function flarePistol(hand){
  const gun=new T.Group();gun.name='Signal pistol';hand.add(gun);
  const blaze=finish(0xff5311,.52,0,{emissive:0x652000});
  const dark=finish(0x201a1a,.37,.46);
  box(gun,dark,0,.019,-.025,.034,.143,.046,.014);
  box(gun,blaze,0,.084,-.03,.057,.065,.104,.013);
  rod(gun,blaze,[0,.088,-.051],[0,.214,-.123],.031,.025,10);
  rod(gun,dark,[0,.21,-.12],[0,.221,-.126],.026,.026);
  batch(gun);
  const tip=new T.Object3D();tip.name='Flare tip';
  tip.position.set(0,.221,-.126);gun.add(tip);
  gun.visible=false;
  return gun;
}

// Both renderers use the same world-space spray and signal attributes.
export function signalPoints(g,port,count,size,soft,fire){
  const Attribute=port?.Attribute??T.BufferAttribute;
  const geo=new T.BufferGeometry();
  const pos=new Attribute(new Float32Array(3*count),3);
  const col=new Attribute(new Float32Array(4*count),4);
  geo.setAttribute('position',pos);geo.setAttribute('color',col);
  const dots=port?.signal(pos,col,size,soft,fire)??new T.Points(geo,new T.PointsMaterial({
    size,map:soft,vertexColors:true,depthWrite:false,transparent:true,
    toneMapped:false,blending:fire?T.AdditiveBlending:T.NormalBlending
  }));
  dots.frustumCulled=false;g.add(dots);
  return {pos,col,dots};
}

export function makeFlare(scene,signal,port){
  const origin=new T.Vector3(),point=new T.Vector3(),roll=randomSeed(139);
  const g=new T.Group();g.name='Distress flare';scene.add(g);g.visible=false;
  const soft=paint(128,128,c=>{
    const halo=c.createRadialGradient(64,64,0,64,64,64);
    for(const [t,a] of [[0,1],[.13,.87],[.4,.37],[.7,.096],[1,0]])halo.addColorStop(t,'rgba(255,255,255,'+a+')');
    c.fillStyle=halo;c.fillRect(0,0,128,128);
  });
  const glow=(tint,size)=>{
    const sprite=new T.Sprite(new T.SpriteMaterial({
      color:tint,map:soft,transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending
    }));
    sprite.scale.setScalar(size);g.add(sprite);return sprite;
  };
  const halo=glow(0xff1300,5),heart=glow(0xffdd8b,1.26),flash=glow(0xff4512,3.2);
  function particles(count,size,fire){
    const {pos,col}=signalPoints(g,port,count,size,soft,fire);
    const seeds=Array.from({length:count},()=>[roll()*2-1,roll(),roll()*2-1,roll()]);
    return (age,life)=>{
      for(let i=0;i<count;i++){
        const [x,y,z,offset]=seeds[i],delay=fire?(age*.94+offset)%1.12:offset*5.6;
        const when=fire?age-delay:delay,elapsed=age-when;
        if(when<0||when>5.55||elapsed<0){col.setXYZW(i,0,0,0,0);continue}
        arc(when);
        const k=clamp(elapsed/(fire?1.12:3.36));
        if(fire){
          const spread=.36+Math.min(1,when*.71);
          pos.setXYZ(i,point.x+x*spread*k,point.y+y*k*1.6-k*k*4,point.z+z*spread*k);
          col.setXYZW(i,2,.13+.68*y*k,.04,(1-k)*life);
        }else{
          pos.setXYZ(i,point.x+k*(x+2.3),point.y+k*(.1+y),point.z+z*k*.93);
          col.setXYZW(i,1,.38+.57*k,.27+.64*k,(.145+.071*y)*(1-k));
        }
      }
      pos.needsUpdate=col.needsUpdate=true;
    };
  }
  const smoke=particles(208,1.56,false),sparks=particles(239,.161,true);
  let dx,dz;
  function arc(t){
    const u=Math.min(1,t/1.73),d=9.5*u+t*.85;
    const h=10.8*(2*u-u*u)-Math.max(0,t-1.73)*1.12;
    point.set(origin.x+dx*d,origin.y+h,origin.z+dz*d);
  }
  function stop(){g.visible=false;signal.w=0}
  return {stop,fire(tip,yaw,side,distance=0){
    if(tip.isVector3)origin.copy(tip);
    else tip.getWorldPosition(origin);
    // Keep the light visible above the far bank without enlarging a hull.
    const scale=Math.max(1,distance/105);
    halo.scale.setScalar(5*scale);heart.scale.setScalar(1.26*scale);
    dx=Math.sin(yaw+.32*side);dz=-Math.cos(yaw+.32*side);
    g.visible=true;
  },update(t){
    if(!g.visible)return;
    if(t>8.95||t<0)return stop();
    const life=clamp((5.55-t)*2.2),power=life*(.875+.122*Math.sin(t*43));
    smoke(t,life);sparks(t,life);
    arc(t);
    signal.set(point.x,point.y,point.z,power);
    halo.position.copy(point);heart.position.copy(point);
    halo.material.opacity=power;heart.material.opacity=life;
    flash.position.copy(origin);flash.material.opacity=clamp(1-t*3.6);
  }};
}
