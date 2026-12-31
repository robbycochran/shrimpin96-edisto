import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {waterMesh} from '../game/water-mesh.js';
import {waterRadius} from '../game/swell.js';

const side=232,full=side*side*6;
const mesh=waterMesh(new T.MeshBasicMaterial());
const {index,attributes:{position}}=mesh.geometry;

function visible(camera){
  camera.updateMatrixWorld();
  mesh.updateMatrixWorld();
  mesh.onBeforeRender(null,null,camera,mesh.geometry);
  const {start,count}=mesh.geometry.drawRange;
  assert.ok(start>=0&&start<full&&count>0&&count<=full&&start+count<=index.count);
  return {start,count};
}

test('water reorders whole cells and preserves every surface triangle and sample',()=>{
  const source=new T.PlaneGeometry(2,2,side,side).rotateX(-Math.PI/2);
  assert.deepEqual(Object.keys(mesh.geometry.attributes),['position']);
  const seen=new Set();
  for(let i=0;i<full;i+=6){
    const top=index.getX(i);
    const offset=6*(top-Math.floor(top/(side+1)));
    seen.add(top);
    for(let j=0;j<6;j++)assert.equal(index.getX(i+j),source.index.getX(offset+j));
  }
  assert.equal(seen.size,side*side);
  const flat=source.attributes.position;
  assert.equal(position.count,flat.count);
  for(let i=0;i<flat.count;i++){
    assert.equal(position.getX(i),Math.fround(waterRadius(flat.getX(i))));
    assert.equal(position.getZ(i),Math.fround(waterRadius(flat.getZ(i))));
  }
  assert.ok(index.array instanceof Uint16Array);
  assert.equal(index.count,full*1.5);
  assert.deepEqual(index.array.subarray(full),index.array.subarray(0,full/2));
});

// Locate a ray in the actual warped grid, independently of the sector math.
function cell(distance){
  let a=0,b=side;
  while(a+1<b){
    const mid=(a+b)>>1;
    if(position.getX(mid)<=distance)a=mid;
    else b=mid;
  }
  return a;
}

test('every sampled camera ray keeps its water at near, wake and horizon distances',()=>{
  const camera=new T.PerspectiveCamera(47,1,.05,5000);
  camera.position.y=4;
  const ray=new T.Vector3();
  const lookup=new Int32Array(position.count);
  for(let i=0;i<full;i+=6)lookup[index.getX(i)]=i;
  for(let i=0;i<600;i++){
    camera.aspect=[.46,1,2.17][i%3];
    camera.fov=[35,51,76,104][i%4];
    camera.filmOffset=i%7===0?5:0;
    camera.updateProjectionMatrix();
    camera.rotation.set(1.54*Math.sin(i*.31),i*Math.PI/16,.86*Math.sin(i*.49),'YXZ');
    const {start,count}=visible(camera);
    for(let x=-1;x<=1;x+=.5)for(let y=-1;y<=1;y+=.5){
      ray.set(x,y,.5).unproject(camera).sub(camera.position);
      ray.y=0;
      ray.normalize();
      for(const d of [.003,.32,6,32,93,410,1520]){
        const offset=lookup[cell(ray.z*d)*(side+1)+cell(ray.x*d)];
        if((offset-start+full)%full>=count)assert.fail('missing water for view '+i+' at '+[x,y,d]);
      }
    }
  }
});

test('chase culls behind the eye and overhead or secondary cameras restore the whole grid',()=>{
  const camera=new T.PerspectiveCamera(44,.52,.07,1400);
  camera.position.y=3.8;
  camera.rotation.x=-.24;
  assert.ok(visible(camera).count<full*.3);
  camera.rotation.x=-1.38;
  assert.equal(visible(camera).count,full);
  camera.rotation.x=-.24;
  camera.position.x=3;
  assert.equal(visible(camera).count,full);
  assert.equal(visible(new T.OrthographicCamera()).count,full);
  camera.position.x=0;
  assert.ok(visible(camera).count<full*.3);
});
