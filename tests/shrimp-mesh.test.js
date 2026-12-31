import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3,Euler,Group,InstancedInterleavedBuffer,Quaternion,Vector3,SRGBColorSpace,NoColorSpace} from 'three';
import {shrimpMeshes} from '../game/fishing/shrimp-mesh.js';
import {castNet} from '../game/fishing/cast-net.js';
import {surfaces,drawView} from '../game/gpu/surfaces.js';
import {limber} from '../game/fishing/shrimp-motion.js';

const triangles=parts=>parts.reduce((sum,part)=>sum+part.geometry.index.count/3,0);

test('the local pouch spends fewer triangles and shares the cooler finish, never its transforms',()=>{
  const scene=new Group();
  castNet(scene,new Group(),true);
  const net=scene.children.filter(o=>o.name==='In the net');
  const catchParts=shrimpMeshes(new Group(),164);
  const other=shrimpMeshes(new Group(),1);
  assert.equal(net.length,3);
  assert.equal(catchParts.length,3);
  assert.ok(triangles(net)<1000);
  assert.ok(triangles(catchParts)>triangles(net)&&triangles(catchParts)<=2352);
  const convert=surfaces();
  for(const [i,{geometry,material,instanceMatrix}] of catchParts.entries()){
    assert.equal(instanceMatrix.count,164);
    assert.equal(net[i].instanceMatrix.count,36);
    assert.notEqual(instanceMatrix,net[i].instanceMatrix);
    assert.notEqual(instanceMatrix,other[i].instanceMatrix);
    assert.equal(geometry,other[i].geometry);
    assert.notEqual(geometry,net[i].geometry);
    assert.equal(material,net[i].material);
    assert.ok(material.depthWrite&&!material.transparent);
    const node=convert(material,geometry);
    assert.ok(node.isNodeMaterial&&(node.vertexColors||node.colorNode));
    assert.equal(node.map,material.map);
    assert.equal(node.normalMap,material.normalMap);
  }
  const shell=catchParts[0].material;
  assert.equal(shell.map.colorSpace,SRGBColorSpace);
  assert.equal(shell.normalMap.colorSpace,NoColorSpace);
  assert.equal(catchParts[1].material.map.colorSpace,SRGBColorSpace);
  // Shell and legs pass light. The eyes stay solid.
  const lit=catchParts.map(({material,geometry})=>convert(material,geometry));
  assert.ok(lit[0].fleshNode&&lit[1].fleshNode&&!lit[2].fleshNode);
  assert.notEqual(lit[0].customProgramCacheKey(),lit[1].customProgramCacheKey());
});

for(const level of ['catch','net'])test('white shrimp fits the solved spine and has intact surfaces in the '+level,()=>{
  const [shell,limbs,eyes]=shrimpMeshes(new Group(),1,level);
  // Head toward -X, fan toward +X. Antennae must stay within the cooler envelope.
  const bounds=new Box3();
  for(const {geometry:g} of [shell,limbs,eyes]){
    bounds.union(g.boundingBox);
    const {normal,position,uv,color}=g.attributes;
    for(const attr of [normal,position,uv,color]){
      assert.equal(attr.count,position.count);
      assert.ok(attr.array.every(Number.isFinite));
    }
    const indices=g.index.array;
    const a=new Vector3(),u=new Vector3(),v=new Vector3();
    for(let i=0;i<indices.length;i+=3){
      a.fromBufferAttribute(position,indices[i]);
      u.fromBufferAttribute(position,indices[i+1]).sub(a);
      v.fromBufferAttribute(position,indices[i+2]).sub(a);
      // A cap or longitude seam must never bridge distant plates.
      assert.ok(Math.max(u.length(),v.length(),u.distanceTo(v))<.29);
      assert.ok(u.cross(v).lengthSq()>1e-20);
    }
  }
  assert.ok(eyes.geometry.boundingBox.max.x<-.4);
  assert.ok(bounds.min.x<-.68&&bounds.max.x>.52);
  assert.ok(new Box3(new Vector3(-.75,-.33,-.24),new Vector3(.59,.2,.24)).containsBox(bounds));
});

for(const level of ['catch','net'])test('appendage rings follow each bend without twisting across the center in the '+level,()=>{
  const [,limbs]=shrimpMeshes(new Group(),1,level);
  const {position,uv}=limbs.geometry.attributes;
  let previous,spans=0;
  // Each strip starts at v=0. Closed rows repeat the first vertex at the
  // seam. Exclude that copy from the center and skip the open fan blades.
  for(let start=0,end;start<position.count;start=end){
    const v=uv.getY(start);
    end=start+1;
    while(end<position.count&&uv.getY(end)===v)end++;
    const row=Array.from({length:end-start},(_,i)=>new Vector3().fromBufferAttribute(position,start+i));
    if(row.length<4||row[0].distanceTo(row.pop())>1e-7)continue;
    const center=row.reduce((sum,p)=>sum.add(p),new Vector3()).divideScalar(row.length);
    const radii=row.map(p=>p.sub(center));
    if(v>0){
      assert.equal(radii.length,previous.length);
      for(const [i,r] of radii.entries()){
        assert.ok(r.dot(previous[i])>0,'flipped appendage at vertex '+(start+i));
      }
      spans++;
    }
    previous=radii;
  }
  assert.ok(spans>=(level==='catch'?120:55),'expected to sample all the limb and antenna tubes');
});

test('the rostrum runs straight out of the back and past the eyes in the catch',()=>{
  const [shell,limbs,eyes]=shrimpMeshes(new Group(),1).map(m=>m.geometry.attributes.position);
  // The highest point of the midline in each slice, from where the ridge emerges.
  const top=(x,...parts)=>Math.max(...parts.flatMap(p=>Array.from({length:p.count},(_,i)=>i)
    .filter(i=>Math.abs(p.getX(i)-x)<.03&&Math.abs(p.getZ(i))<.012).map(i=>p.getY(i))));
  const line=[-.36,-.42,-.48,-.54,-.6].map(x=>top(x,shell,limbs));
  for(let i=1;i<line.length;i++)assert.ok(line[i]<line[i-1]&&line[i-1]-line[i]<.025,'step in the ridge '+i);
  const tip=Math.min(...Array.from({length:limbs.count},(_,i)=>i).filter(i=>limbs.getY(i)>.05).map(i=>limbs.getX(i)));
  let front=0,high=-1;
  for(let i=0;i<eyes.count;i++){front=Math.min(front,eyes.getX(i));high=Math.max(high,eyes.getY(i))}
  assert.ok(tip<front-.1&&high<top(-.46,limbs));
});

test('a limber pile bends one shared body in the draw, its shadow and nowhere else',()=>{
  const convert=surfaces(),flex=new InstancedInterleavedBuffer(new Float32Array(8*4),8);
  const [stiff]=shrimpMeshes(new Group(),4),[soft]=shrimpMeshes(new Group(),4);
  soft.userData.flex=flex;
  assert.equal(drawView(stiff,stiff.material),stiff);
  const view=drawView(soft,soft.material);
  assert.equal(view.geometry.getAttribute('position'),soft.geometry.getAttribute('position'));
  assert.equal(view.geometry.getAttribute('flex1').data,flex);
  // WebGPU guarantees eight vertex buffers.
  const buffers=new Set(Object.values(view.geometry.attributes).map(a=>a.data??a));
  assert.ok(buffers.size<=8,buffers.size+' vertex buffers');
  const bent=convert(soft.material,view.geometry),plain=convert(stiff.material,stiff.geometry);
  assert.ok(bent.positionNode&&!plain.positionNode);
  assert.notEqual(bent,plain);
});

test('no two neighbors lie alike and drag follows the world whichever way a shrimp faces',()=>{
  const out=new Float32Array(16),q=new Quaternion();
  limber(out,0,q,.2,{});limber(out,1,q,.7,{});
  assert.ok(Math.abs(out[0]-out[8])>.5);
  const drag=new Vector3(.1,-.2,.05);
  q.setFromEuler(new Euler(1.2,.7,-.4));
  limber(out,0,q,.2,drag);
  const back=new Vector3(out[4],out[5],out[6]).applyQuaternion(q);
  // It also sags a little under its own weight.
  assert.ok(back.distanceTo(drag.setY(-.25))<1e-6);
});
