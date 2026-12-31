import * as T from 'three';
import {bankWidth,end} from './ride.js';
import {treesAtlas} from '../shore/woodland.js';
import {reedsAtlas} from '../shore/marsh.js';
import {randomSeed} from '../math.js';
import {paint} from '../shapes.js';

function sheaf(scene,map,rows){
  const p=[],uv=[],c=[],idx=[];
  const mat=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true,map,alphaTest:rows===2?.39:.38});
  function quad(a,b,d,e,i,ca,cb=ca){
    const start=p.length/3;
    p.push(...a,...b,...d,...e);
    c.push(...ca,...ca,...cb,...cb);
    const u=i%4*.25,v=(rows-1-Math.floor(i/4))/rows;
    const brd=.002;
    uv.push(u+brd,v+brd,u+.25-brd,v+brd,u+.25-brd,v+1/rows-brd,u+brd,v+1/rows-brd);
    idx.push(start,start+1,start+2,start,start+2,start+3);
  }
  function card(x,y,z,w,h,i,tint,angle=0){
    const a=Math.cos(angle)*w*.5,b=Math.sin(angle)*w*.5;
    quad([x-a,y,z-b],[x+a,y,z+b],[x+a,y+h,z+b],[x-a,y+h,z-b],i,
      tint.map(v=>v*(rows===2?.28:.59)),tint);
  }
  function pack(){
    const g=new T.BufferGeometry();
    for(const [n,values,len] of [['position',p,3],['uv',uv,2],['color',c,3]])g.setAttribute(n,new T.Float32BufferAttribute(values,len));
    g.setIndex(idx);g.computeVertexNormals();
    const o=new T.Mesh(g,mat);
    scene.add(o);
    return o;
  }
  return {quad,card,pack};
}

export function creek(scene){
  const r=randomSeed(75012);
  const trees=sheaf(scene,treesAtlas(),2),grass=sheaf(scene,reedsAtlas(),3),bank=sheaf(scene,null,1);
  for(const s of [-1,1]){
    const edge=z=>s*bankWidth(z,s);
    for(let z=-end;z<end;z++){
      const x=edge(z),x1=edge(z+1);
      bank.quad([x-s*.26,-.42,z],[x1-s*.26,-.42,z+1],[x1+s*1.4,.52,z+1],[x+s*1.4,.52,z],0,[.03,.02,.012],[.11,.071,.042]);
      bank.quad([x+s*1.4,.52,z],[x1+s*1.4,.52,z+1],[x1+s*70,.64,z+1],[x+s*70,.64,z],0,[.19,.118,.038]);
      const gulf=.55+.3*Math.sin(z*.4)+.1*Math.sin(z*1.3);
      for(let j=0;j<5;j++){
        const f=r(),t=Math.pow(r(),1.32)*7+.15,q=.67+r()*.35+.2*gulf;
        grass.card(edge(z+f)+s*t,Math.min(.52,t*.32)-.09,z+f,1.55+r()*2.6,(.57+.93*r()+.31*gulf),Math.floor(r()*8),[1.19*q,.73*q,.19*q],-s*Math.sign(z)*.41+(r()-.5)*2);
      }
      // Behind the taller creek-edge grass the marsh flattens out.
      // Keep a line of distant maritime forest rather than exposed ground.
      for(let j=0;j<2;j++){
        const low=.5+.22*Math.cos(z*.041)+r()*.28;
        grass.card(x+s*(9+r()*21),.54,z+r(),4+r()*3,.49+r()*.39,Math.floor(r()*8),[low*1.11,low*.84,low*.36],r()*2.6);
      }
      if(s===1&&z<=19&&z>=-103){
        if(z%2===0){
          const h=5.3+r()*5;
          trees.card(x+s*(39+r()*16),.29,z+r(),h*1.42,h,Math.floor(r()*7),[.78,.81,.85],(r()-.5)*1.32);
        }
      }else{
        for(let a=0;a<2;a++){
          const h=(4+11*r())*(.93+Math.sin(z*.11)*.19);
          trees.card(x+s*(6+r()*18),.38,z+r(),h*(.62+r()*.62),h,r()<.06?7:Math.floor(r()*7),[.79,.81,.84],(r()-.5)*1.7);
        }
      }
    }
  }
  for(const side of [-1,1])for(let i=-72;i<72;i++){
    const h=8+r()*9;
    const x=i*3.9,z=side*(181+23*r()+14*Math.cos(i*.1));
    trees.card(x,-.41,z,h,h,r()*7|0,[.69,.73,.8]);
    bank.quad([x-3,-.7,z],[x+3,-.7,z],[x+3,2,z],[x-3,2,z],0,[.052,.057,.035]);
  }
  const wood=paint(256,512,g=>{
    g.fillStyle='#a49581';g.fillRect(0,0,256,512);
    for(let i=0;i<3850;i++){
      const x=r()*256,y=r()*582;
      g.fillStyle=r()<.35?'#493e3298':'#e8dbb83e';
      g.fillRect(x,y,.22+r()*2,-r()*120);
    }
    g.fillStyle='#302e29a1';g.fillRect(0,384,256,128);
    for(let i=0;i<2350;i++){
      const x=r()*256,y=r()*133+379;
      g.fillStyle=r()<.43?'#332b21a6':'#e7dabb6c';
      g.fillRect(x,y,r()*6,r()*5);
    }
  });
  const piles=new T.MeshStandardMaterial({map:wood,roughness:.89});
  const beam=new T.MeshStandardMaterial({color:'#837364',roughness:.93});
  const post=new T.CylinderGeometry(.135,.153,2.99,12);
  const timber=new T.BoxGeometry(1,1,1);
  const pieces=new Map();
  function instance(geo,mat,x,y,z,w=1,h=1,d=1,lean=0){
    const item=new T.Object3D();
    item.position.set(x,y,z);item.rotation.z=lean;item.scale.set(w,h,d);
    item.updateMatrix();
    if(!pieces.has(geo))pieces.set(geo,{mat,parts:[]});
    pieces.get(geo).parts.push(item.matrix);
  }
  for(let i=0;i<9;i++){
    for(const z of [-11.4,-9.6]){
      const x=2.6+i*2.45;
      instance(post,piles,x,1.07+r()*.28,z,1,1,1,(r()-.5)*.081);
    }
    instance(timber,beam,2.6+i*2.45,1.13,-10.5,.165,.22,2.16);
  }
  for(let i=0;i<130;i++){
    instance(timber,beam,2.42+i*.169,1.29+(r()-.5)*.016,-10.5,.161,.13,1.6);
  }
  for(const z of [-9.94,-11.06]){
    instance(timber,beam,13.2,1.044,z,21.7,.26,.146);
    instance(timber,beam,13.27,2.14,z,21.35,.085,.124);
  }
  for(const [geo,{mat,parts}] of pieces){
    const mesh=new T.InstancedMesh(geo,mat,parts.length);
    parts.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.castShadow=true;mesh.receiveShadow=true;
    scene.add(mesh);
  }
  const woods=trees.pack(),grassland=grass.pack(),soil=bank.pack();
  return function setLight(brightness){
    const color=new T.Color(.028,.046,.104).lerp(new T.Color(1,.937,.892),brightness);
    woods.material.color.copy(color);
    grassland.material.color.copy(color);
    soil.material.color.copy(color);
  };
}
