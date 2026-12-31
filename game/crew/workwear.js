import {describe} from '../finishes.js';
import {souvenir} from './souvenirs.js';
import {windCloth} from '../fabric.js';
import * as T from 'three';
import {artTexture,finish,paint,mesh,surface,batch,v3,smoothNormals} from '../shapes.js';
import {randomSeed} from '../math.js';

const rng=randomSeed(1996);
const canvas=typeof document!=='undefined';
const pattern=canvas?paint(512,512,c=>{
  c.fillStyle='#615b42';c.fillRect(0,0,512,512);
  // Broken oak-leaf shapes, repeated across each seam.
  const palette=['#272921','#404532','#857858','#595b42','#343c30','#887965'];
  for(let i=0;i<96;i++){
    const x=rng()*512,y=rng()*512,a=rng()*6.28;
    c.fillStyle=palette[i%6];
    const lobes=Array.from({length:14},(_,j)=>[(j-7)*7,rng()*32-16,8+rng()*23,5+rng()*12,rng()*2]);
    for(const dx of [-512,0,512])for(const dy of [-512,0,512]){
      c.save();c.translate(x+dx,y+dy);c.rotate(a);
      for(const [u,v,w,h,b] of lobes){c.beginPath();c.ellipse(u,v,w,h,b,0,Math.PI*2);c.fill()}
      c.restore();
    }
  }
  for(let i=0;i<50000;i++){
    c.fillStyle=i%2?'#00000021':'#ffffff14';c.fillRect(rng()*512,rng()*512,1,2);
  }
}):null;
export const camo=finish(pattern?0xffffff:0x625c42,.97,0,{map:pattern,side:T.DoubleSide});
const denim=finish(0x3e5159,.97,0,{side:T.DoubleSide});
const shirtPrint=artTexture('crew/crew-prints',8);

// Key the original flat aqua/coral backgrounds into cotton in the fragment
// shader. The ink is faded on the chest and denser across the back.
export function cotton(caster,air){
  const fabric=finish(caster?0xb68068:0x71868a,.95,0,{map:shirtPrint,side:T.DoubleSide});
  fabric.name=caster?'Angler shirt':'Skipper shirt';
  const print={value:caster?1:0};
  const local={value:shirtPrint};
  describe(fabric,{print,local,raglan:pattern,yoke:caster?.624:.56});
  fabric.setPrint=index=>{
    print.value=index;
    local.value=index>2?souvenir(index):shirtPrint;
  };
  return windCloth(fabric,'jersey',air);
}

// Model folded sleeves and tapered forearm muscles along the moving bones.
// All rings run upwards from wrist to shoulder in normalized bone space.
function loft(parent,mat,rings,cloth){
  const rows=rings.map(([y,rx,rz,x=0,z=0])=>Array.from({length:29},(_,i)=>{
    const a=i*Math.PI/14;
    const fold=cloth?.004*Math.sin(a*9+y*4)+.002*Math.sin(a*15-y*6):0;
    return [x+Math.sin(a)*(rx+fold),y+(cloth?.016*Math.sin(a*4):0),z+Math.cos(a)*(rz+fold)];
  }));
  return surface(parent,mat,rows);
}
export function sleeve(parent){
  const g=new T.Group();parent.add(g);
  // The sleeve cap tucks into the yoke, with fabric gathering at the cuff.
  loft(g,windCloth(camo.clone(),'sleeve'),[
    [-.123,.065,.073],[-.132,.08,.085],[-.088,.081,.086],[-.05,.079,.082],
    [.077,.079,.084],[.137,.085,.09],[.32,.087,.095],[.456,.084,.094],
    [.549,.079,.087],[.629,.067,.073],[.68,.046,.054],[.721,.005,.005]
  ],true);
  return batch(g);
}
// A continuous skin from under the sleeve to the wrist. Closely spaced
// cross sections roll around the elbow instead of intersecting two tubes.
const section=Array.from({length:16},(_,i)=>[Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)*1.085]);
export function armSkin(parent,skin,name=''){
  const n=section.length;
  const radii=[.062,.061,.058,.053,.051,.05,.052,.054,.053,.049,.044,.039,.034,.033,.032];
  const centers=radii.map(()=>v3()),normal=v3(),tangent=v3(),binormal=v3(),offset=v3(),start=v3(),end=v3();
  const geo=new T.BufferGeometry(),indices=[];
  // One pose feeds shadows, the reflection and the main view. Advance
  // both attribute versions together once the new pose is complete.
  const pos=new T.BufferAttribute(new Float32Array(radii.length*n*3),3);
  for(let j=1;j<radii.length;j++)for(let i=0;i<n;i++){
    const a=(j-1)*n+i,b=(j-1)*n+(i+1)%n;
    indices.push(a,b,a+n,b,b+n,a+n);
  }
  const norm=new T.BufferAttribute(new Float32Array(radii.length*n*3),3);
  geo.setIndex(indices);geo.setAttribute('position',pos);geo.setAttribute('normal',norm);
  const tris=Uint16Array.from(indices);
  // Static meshes can be shared across skippers. Only these two forearm
  // buffers per replica change shape when a helm target moves.
  const copy=name&&parent.getObjectByName(name);
  const arm=copy||mesh(parent,geo,skin);
  if(copy)arm.geometry=geo;
  arm.name=name;arm.frustumCulled=false;
  let posed=false,ax=0,ay=0,az=0,bx=0,by=0,bz=0,cx=0,cy=0,cz=0,qx=0,qy=0,qz=0,qw=0,wasSeated=false,hadQuat=false,lastBuild=0;
  return (a,b,c,orientation)=>{
    const rawSeated=!!arm.userData.seated,seated=!!(rawSeated&&orientation),build=arm.userData.build||0;
    const ox=seated?orientation.x:0,oy=seated?orientation.y:0,oz=seated?orientation.z:0,ow=seated?orientation.w:0;
    if(posed&&ax===a.x&&ay===a.y&&az===a.z&&bx===b.x&&by===b.y&&bz===b.z&&cx===c.x&&cy===c.y&&cz===c.z&&
      wasSeated===rawSeated&&hadQuat===seated&&lastBuild===build&&ox===qx&&oy===qy&&oz===qz&&ow===qw)return;
    posed=true;ax=a.x;ay=a.y;az=a.z;bx=b.x;by=b.y;bz=b.z;cx=c.x;cy=c.y;cz=c.z;
    wasSeated=rawSeated;hadQuat=seated;lastBuild=build;qx=ox;qy=oy;qz=oz;qw=ow;
    centers[0].lerpVectors(a,b,.42);
    centers[1].lerpVectors(a,b,.61);
    start.lerpVectors(a,b,.72);end.lerpVectors(b,c,.24);
    for(let i=0;i<6;i++){
      const f=i/5;
      centers[i+2].copy(start).multiplyScalar((1-f)**2).addScaledVector(b,2*f*(1-f)).addScaledVector(end,f*f);
    }
    for(let j=8;j<15;j++)centers[j].lerpVectors(b,c,.24+(j-7)*.105);
    if(seated){
      // Roll the last section into the heel of the moving hand. The
      // elbow can turn without cutting a flat end across the palm.
      centers[13].lerpVectors(b,c,.955);
      centers[14].set(0,0,-.019).applyQuaternion(orientation).add(c);
    }
    normal.set(1,0,0);
    for(let j=0;j<15;j++){
      tangent.subVectors(centers[Math.min(j+1,14)],centers[Math.max(j-1,0)]).normalize();
      if(Math.abs(normal.dot(tangent))>.98)normal.set(0,1,0);
      binormal.crossVectors(tangent,normal).normalize();normal.crossVectors(binormal,tangent);
      // Carry the seated forearm into the palm. Leave the smaller
      // line grip clear where the fingers cross during a throw.
      const taper=arm.userData.seated?Math.min(1,.46+(14-j)/12):Math.min(1,(14-j)/6);
      const tuck=arm.userData.seated&&j===14?.71:1;
      // The rolled tee compresses the top of the upper arm.
      const sleeveFit=arm.userData.seated?Math.min(1,.61+j*.105):1;
      const r=radii[j]*(1+build*taper*sleeveFit)*tuck;
      for(let i=0;i<n;i++){
        const xy=section[i];
        offset.copy(centers[j]).addScaledVector(normal,r*xy[0]).addScaledVector(binormal,r*xy[1]);
        pos.setXYZ(j*n+i,offset.x,offset.y,offset.z);
      }
    }
    smoothNormals(pos.array,norm.array,tris);
    pos.needsUpdate=norm.needsUpdate=true;
  };
}

export function sunTan(color){
  const mat=describe(finish(color,.84),{skin:'body'});
  return mat;
}

export function pants(caster){
  return caster?denim:finish(0x82745d,.94);
}
