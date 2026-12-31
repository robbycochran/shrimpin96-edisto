import * as T from 'three';
import {surfaceAt} from '../swell.js';
import {randomSeed,clamp} from '../math.js';
import {finish,mesh,rod,surface,batch,paint,distanceFade} from '../shapes.js';

// Make a reef of fluted, hollow acorn shells. Only the handful of buoys
// inside the near field draw the extra geometry. The crust in the albedo is
// still visible further out when individual shells are subpixel.
function colony(roll){
  const verts=[],colors=[],indices=[],tau=Math.PI*2;
  const shell=new T.Color();
  for(let k=0;k<12;k++){
    const a=k*tau/12,level=roll()*.098-.009;
    for(let j=0;j<9;j++){
      const theta=a+(roll()-.5)*.52,h=level+(roll()-.5)*.095;
      const y=(h-.085)/.276,rad=.218*Math.sqrt(1-y*y);
      const c=Math.cos(theta),s=Math.sin(theta),r=.006+.014*roll()**2;
      const ox=c*rad,oz=s*rad,tip=roll()*.37-.185;
      const base=verts.length/3;
      shell.setHex([0xc8bba5,0xa58b67,0xe1d7c0,0x968a6a][j%4]);
      for(let l=0;l<4;l++)for(let i=0;i<8;i++){
        const u=tau*i/8,ring=[1,.64,.39,.26][l]*r*(.86+.24*roll());
        const lift=[-.29,.65,.79,.27][l]*r*(.82+.31*roll());
        const side=Math.cos(u)*ring+tip*lift,v=Math.sin(u)*ring;
        verts.push(ox+c*(lift-.76*y*v)-s*side,h+v+lift*.76*y,oz+s*(lift-.76*y*v)+c*side);
        const light=[.5,1,1.32,.08][l]*(i%2?.78:1);
        colors.push(shell.r*light,shell.g*light,shell.b*light);
        if(l){
          const m=base+8*l,n=m+i,p=m+(i+1)%8;
          indices.push(n-8,p-8,n,p-8,p,n);
        }
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  return geo;
}

export function potFloats(scene,basin,near,waterContact){
  const template=new T.Group(),roll=randomSeed(401);
  // Paint the waterline on the sphere so algae wraps the stripe and
  // shell beds. Anchor shell stains low even on a tilted, bobbing float.
  const foam=paint(512,384,(c,w,h)=>{
    const salt=randomSeed(920);
    const img=c.createImageData(w,h);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const u=i/w*Math.PI*2,v=j/h;
      const mottled=.51*Math.sin(8*u+v*55)+.37*Math.cos(15*u-v*31)+.19*Math.sin(7*u+v*6)+.21*Math.sin(31*u+v*84);
      const spot=salt(),brine=clamp((v-.408+.031*mottled+.073*(spot-.44))*10);
      const stripe=v>.375+.002*mottled&&v<.465+.002*mottled;
      const sun=1.06-.39*brine+.053*mottled+salt()*.12;
      const crust=brine*clamp(.66+mottled*.37+spot*.53);
      const color=stripe?[222,206,170]:[210,89,40];
      const p=4*(i+j*w);
      img.data[p]=sun*(color[0]*(1-crust)+57*crust);
      img.data[p+1]=sun*(color[1]*(1-crust)+65*crust);
      img.data[p+2]=sun*(color[2]*(1-crust)+37*crust);
      img.data[p+3]=255;
    }
    c.putImageData(img,0,0);
    for(let i=0;i<9400;i++){
      const y=h*salt(),x=w*salt(),weed=y/h>.41+.08*salt();
      c.fillStyle=weed?(salt()<.58?'#252415b3':'#857e4a96'):salt()<.53?'#351e133f':'#f4e4b577';
      c.beginPath();
      c.ellipse(x,y,.28+salt()**3*2.2,.35+salt()**3*(weed?9:3.2),-.36+salt()*.61,0,Math.PI*2);c.fill();
    }
    for(let i=0;i<136;i++){
      const x=salt()*w,y=h*(.371+salt()*.29),r=.46+salt()*3.4;
      c.strokeStyle='#bcb39080';c.lineWidth=.5+salt()*1.8;
      c.beginPath();c.arc(x,y,r,0,Math.PI*1.8);c.stroke();
    }
  });
  const orange=finish(0xf17442,.9);
  const stripe=finish(0xd9c99c,.82);
  const skin=finish(0xfdf7ed,.76,0,{map:foam,bumpMap:foam,bumpScale:.006});
  const line=finish(0x362c21,.82);
  mesh(template,new T.SphereGeometry(.218,26,18),skin,0,.085,0).scale.y=1.26;
  rod(template,line,[0,-.65,0],[0,.93,0],.022,.012,7);
  rod(template,stripe,[0,.883,0],[0,.954,0],.022);
  // Lobed at the free edge so even the smallest pennants have thickness.
  surface(template,orange,[[[0,.682,0],[.16,.702,-.052],[.36,.717,.04]],
    [[0,.9,0],[.16,.883,-.051],[.36,.787,.04]]]);
  batch(template,{palette:true});distanceFade(template,110,165);
  const meshes=template.children.map(m=>{
    const instances=new T.InstancedMesh(m.geometry,m.material,64);
    instances.frustumCulled=false;instances.name='Pot floats';instances.userData.urgent=1;instances.count=0;
    scene.add(instances);return instances;
  });
  const shells=new T.InstancedMesh(colony(roll),finish(0xffffff,.94,0,{vertexColors:true,side:T.DoubleSide}),12);
  shells.frustumCulled=false;shells.name='Barnacle colonies';shells.count=0;
  // Range checks are relative to the boat, shading is relative to the
  // eye. Leave room for the chase camera aft of the vessel.
  distanceFade(shells,14,24);
  scene.add(shells);
  // Every piece follows the same float. Share one transform and tint
  // stream, including when the menu opens before any floats are nearby.
  // A late first setColorAt would change the shader layout on departure.
  const shade=new T.Color(),floats=meshes[0];
  floats.setColorAt(0,shade);
  for(const part of meshes){
    part.instanceMatrix=floats.instanceMatrix;
    part.instanceColor=floats.instanceColor;
  }
  const water={};
  function draw(b,t,sea,depthAt,currentAt,course){
    let n=0,k=0;
    // Reuse the existing instances. Practice floats never enter the
    // hazard list used by the prop, rescue boat or route planner.
    const extra=course?.length??0;
    for(let i=0;i<extra+near.length;i++){
      const p=i<extra?course[i]:near[i-extra];
      const range=Math.hypot(p.x-b.x,p.z-b.z);
      if(p.cut||range>170||n>=64)continue;
      const phase=t*1.63+p.phase;
      // The pot stays fixed. Let the tethered float lean downstream
      // within the slack in its line and the snag detection radius.
      const flow=currentAt?.(p.x,p.z,water);
      const slack=flow?Math.min(.4,.42/Math.max(.01,Math.hypot(flow.u,flow.v))):0;
      const x=p.x+(flow?.u||0)*slack,z=p.z+(flow?.v||0)*slack;
      const y=surfaceAt(x,z,t,(b.bed?.gap??basin.distance)(x,z),sea,depthAt);
      template.position.set(x,y+.037*Math.sin(phase),z);
      template.rotation.set(.157*Math.sin(phase)+.09,p.phase+.19*Math.sin(2*phase),.19*Math.cos(phase));
      // Make practice pennants visible at phone size. Working pots share
      // the same template and keep their original size and weathering.
      template.scale.setScalar(i<extra?1.6:1);
      waterContact?.(x,z,.21*template.scale.x,1,p);
      template.updateMatrix();
      if(i<extra)shade.setRGB(1,1,1);
      else shade.setRGB(.65+.35*Math.sin(p.phase)**2,.65+.28*Math.cos(p.phase)**2,.62+.25*Math.sin(p.phase*2)**2);
      floats.setMatrixAt(n,template.matrix);floats.setColorAt(n,shade);
      if(range<50&&k<12)shells.setMatrixAt(k++,template.matrix);
      n++;
    }
    shells.count=k;shells.visible=k>0;if(k)shells.instanceMatrix.needsUpdate=true;
    if(n)floats.instanceColor.needsUpdate=floats.instanceMatrix.needsUpdate=true;
    for(const m of meshes){m.count=n;m.visible=n>0}
  }
  function prepare(stage,first=stage){
    // The first pass close to a float needs a separate two-sided layout.
    // Prepare it with the flag, even when no colony is visible yet.
    first(shells);
    for(const part of meshes)first(part);
  }
  return {draw,prepare};
}
