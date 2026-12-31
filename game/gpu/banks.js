// Share one packed vertex stream between the main and reflected shoreline.
// Each camera keeps its own index prefix because the mirror's oblique
// clip plane can reject islands visible through the windshield.
import {BufferAttribute,BufferGeometry,Frustum,Matrix4,Mesh,Sphere} from 'three';
import {buffer,farewell,fixedPlacement,handBack} from '../placement.js';
import {MAIN_DETAIL,REFLECTED_DETAIL,DECK_DETAIL} from '../mirror.js';

const screen=new Matrix4(),frustum=new Frustum(),bounds=new Sphere();
const span=4; // 16 tiles per page, one bit per tile in the camera mask.

function pack(members,material){
  let vertices=0,size=0;
  const sphere=new Sphere();
  const rows=members.map(tile=>{
    const {ground}=tile;
    if(!ground.boundingSphere)ground.computeBoundingSphere();
    sphere.union(ground.boundingSphere);
    const ids=ground.index.array;
    const row={tile,sphere:ground.boundingSphere,first:size,vertices,ids};
    size+=ids.length;
    vertices+=ground.attributes.position.count;
    return row;
  });
  // 16 grids of 33 × 33 fit in 16 bits. A beach can also include
  // fallen oak limbs, so choose the width after counting every vertex.
  const Index=vertices>65535?Uint32Array:Uint16Array;
  const index=buffer(Index,size);
  for(const r of rows){
    for(let j=0;j<r.ids.length;j++)index[r.first+j]=r.vertices+r.ids[j];
    r.ids=index.subarray(r.first,r.first+r.ids.length);
  }
  const attributes={};
  for(const key of Object.keys(members[0].ground.attributes)){
    const {itemSize}=members[0].ground.attributes[key],all=buffer(Float32Array,vertices*itemSize);
    for(const r of rows)all.set(r.tile.ground.attributes[key].array,r.vertices*itemSize);
    attributes[key]=new BufferAttribute(all,itemSize);
  }
  const views=[MAIN_DETAIL,REFLECTED_DETAIL].map(layer=>{
    const g=new BufferGeometry();
    for(const key of Object.keys(attributes))g.setAttribute(key,attributes[key]);
    // DynamicDrawUsage would force an upload on every draw in r187.
    // Only the visible prefix changes when a tile enters or leaves.
    const ix=new BufferAttribute(buffer(Index,size),1);
    g.setIndex(ix);
    g.boundingSphere=sphere;
    const mesh=fixedPlacement(new Mesh(g,material));
    mesh.name='Shore tiles';mesh.userData.vital=true;
    mesh.layers.set(layer);
    // The cooler's short lens can still see the nearest bank. It runs
    // instead of the chase camera and can use the same index buffer.
    if(layer===MAIN_DETAIL)mesh.layers.enable(DECK_DETAIL);
    let previous=0;
    mesh.selectShore=function(camera){
      screen.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(screen,camera.coordinateSystem,camera.reversedDepth);
      let mask=0;
      for(let i=0;i<rows.length;i++){
        if(!rows[i].tile.nearShore)continue;
        bounds.copy(rows[i].sphere).applyMatrix4(this.matrixWorld);
        if(frustum.intersectsSphere(bounds))mask|=1<<i;
      }
      if(!mask)return false;
      if(mask===previous)return true;
      previous=mask;
      let used=0;
      for(let i=0;i<rows.length;i++)if(mask&(1<<i)){
        ix.array.set(rows[i].ids,used);
        used+=rows[i].ids.length;
      }
      g.setDrawRange(0,used);
      ix.clearUpdateRanges();ix.addUpdateRange(0,used);ix.needsUpdate=true;
      return true;
    };
    return mesh;
  });
  const buffers=[index,...Object.values(attributes).map(a=>a.array),...views.map(v=>v.geometry.index.array)];
  return {members,views,buffers};
}

// Repack only the cells along the outside of the moving tile ring.
// A turn or tide change can update indices without repacking vertices.
export function groundBatches(scene,material){
  const pages=new Map(),leave=farewell();
  function sync(chunks){
    const groups=new Map();
    for(const chunk of chunks.values()){
      if(!chunk.ground)continue;
      const id=Math.floor(chunk.ix/span)*512+Math.floor(chunk.iz/span);
      if(!groups.has(id))groups.set(id,[]);
      groups.get(id).push(chunk);
    }
    const gone=[];
    for(const [id,p] of pages){
      const next=groups.get(id);
      if(next?.length===p.members.length&&next.every((c,i)=>p.members[i]===c))continue;
      scene.remove(...p.views);
      gone.push(...p.views);
      p.buffers.forEach(handBack);
      pages.delete(id);
    }
    if(gone.length)leave(gone);
    for(const [id,members] of groups){
      if(pages.has(id))continue;
      const bucket=pack(members,material);
      pages.set(id,bucket);
      scene.add(...bucket.views);
    }
  }
  return sync;
}
