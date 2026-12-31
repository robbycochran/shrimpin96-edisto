// Beyond the last strip of reeds, the only cards left to blend are trees.
// Share their vertices. Each eye keeps its own sorted indices so an
// oblique reflection can reject a patch that's visible from the helm.
import {BufferAttribute,BufferGeometry,Frustum,Matrix4,Mesh,Sphere,Vector4} from 'three';
import {mergeAttributes} from 'three/addons/utils/BufferGeometryUtils.js';
import {farewell,fixedPlacement} from '../placement.js';
import {DECK_DETAIL,MAIN_DETAIL,REFLECTED_DETAIL} from '../mirror.js';

const screen=new Matrix4(),frustum=new Frustum(),bounds=new Sphere(),clip=new Vector4();
const compare=(a,b)=>a.patch.renderOrder-b.patch.renderOrder||a.z-b.z||a.patch.id-b.patch.id;

function stand(rows,material){
  let count=0,vertices=0;
  const sphere=new Sphere(),attributes={};
  for(const row of rows){
    const g=row.patch.geometry;
    sphere.union(g.boundingSphere);
    row.start=vertices;
    vertices+=g.attributes.position.count;
    count+=g.index.count;
  }
  const Index=vertices>65535?Uint32Array:Uint16Array;
  for(const name of Object.keys(rows[0].patch.geometry.attributes)){
    attributes[name]=mergeAttributes(rows.map(r=>r.patch.geometry.attributes[name]));
  }
  return [MAIN_DETAIL,REFLECTED_DETAIL].map(layer=>{
    const g=new BufferGeometry();
    for(const [name,a] of Object.entries(attributes))g.setAttribute(name,a);
    const ix=new BufferAttribute(new Index(count),1);
    g.setIndex(ix);
    g.boundingSphere=sphere;
    const mesh=fixedPlacement(new Mesh(g,material));
    mesh.name='Distant crowns';mesh.userData.urgent=2;mesh.userData.opening=true;
    mesh.layers.set(layer);
    if(layer===MAIN_DETAIL)mesh.layers.enable(DECK_DETAIL);
    // Between the horizon (1) and the first local tree or reed (>1.67).
    mesh.renderOrder=1.5;
    const visible=[],last=[],versions=[];
    mesh.selectShore=function(camera){
      screen.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(screen,camera.coordinateSystem,camera.reversedDepth);
      visible.length=0;
      for(const r of rows){
        if(!r.patch.userData.distant)continue;
        bounds.copy(r.patch.geometry.boundingSphere).applyMatrix4(this.matrixWorld);
        if(!frustum.intersectsSphere(bounds))continue;
        // Sort this tile's card order only once it enters a visible frustum.
        r.patch.selectShore?.(camera);
        // Same tie-breaker as Three's opaque queue when two tiles are
        // equidistant from the boat. The order inside a tile is untouched.
        r.z=clip.copy(bounds.center).applyMatrix4(screen).z;
        visible.push(r);
      }
      if(!visible.length)return false;
      visible.sort(compare);
      let changed=visible.length!==last.length;
      for(let i=0;i<visible.length;i++){
        const r=visible[i],version=r.patch.geometry.index.version;
        if(last[i]!==r||versions[i]!==version)changed=true;
        last[i]=r;
        versions[i]=version;
      }
      last.length=visible.length;
      if(!changed)return true;
      let used=0;
      for(const r of visible){
        const src=r.patch.geometry.index;
        // Cache vertex-offset indices per tile version so camera turns copy
        // unchanged tiles with a single TypedArray.set instead of per-index math.
        if(r.version!==src.version){
          const raw=src.array,dst=r.ids??=new Index(raw.length);
          for(let j=0;j<raw.length;j++)dst[j]=r.start+raw[j];
          r.version=src.version;
        }
        ix.array.set(r.ids,used);
        used+=r.ids.length;
      }
      g.setDrawRange(0,used);
      ix.clearUpdateRanges();ix.addUpdateRange(0,used);ix.needsUpdate=true;
      return true;
    };
    return mesh;
  });
}

export function canopies(scene,material){
  const leave=farewell();
  let views=[],members=[];
  return function sync(chunks){
    const rows=[];
    for(const {group} of chunks.values()){
      for(const patch of group.children)if(patch.material===material)rows.push({patch});
    }
    if(rows.length===members.length&&rows.every((r,i)=>r.patch===members[i].patch))return;
    if(views.length){
      scene.remove(...views);
      leave(views);
    }
    members=rows;
    views=rows.length?stand(rows,material):[];
    if(views.length)scene.add(...views);
  };
}
