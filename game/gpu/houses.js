// Cottages share materials, but eight silhouettes and two ranges cannot
// share one instance transform. Pack a small table of visible placements.
// A style can appear once, twice or four times in each section of
// a row. Combine the first two sections on smaller shapes. No padding
// triangles and no per-frame copying of the vertex data.
import * as T from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {Fn,attribute,ivec2,instanceIndex,length,mat4,modelViewMatrix,normalLocal,positionLocal,reference,
  textureLoad,transformNormal,uint,uniform,varyingProperty,vec3,vec4} from 'three/tsl';
import {dissolve} from './details.js';
import {fall} from './shore.js';
import {hazed} from '../air.js';
import {ditherFade,kinds,worn,wornAs} from '../finishes.js';

const widths=[1,2,4],capacity=7;
const placements=new WeakMap();
export const lotPlacement=geometry=>placements.get(geometry)?.position;
export const lotMask=geometry=>placements.get(geometry)?.mask;

// One row can hold whole cottages, another their porch details or pier roofs.
// Leave 42 m for the next list refresh, plus camera offset and building depth.
// Keep the shorter bands proportional so the closest trim still fills in.
function fadeBand(row){
  const far=row.lots[0].range-84;
  return [Math.max(far-120,far*.65),far];
}

// Slots 0, 1..2, 3..6 hold one, two and four placements respectively.
// A separate range for each width lets us leave the index buffers alone
// when one house leaves and a different one takes its place.
export function houseTable(lots,heights){
  const data=new Float32Array(lots.length*capacity*16);
  const frames=new T.DataTexture(data,4,lots.length*capacity,T.RGBAFormat,T.FloatType);
  frames.needsUpdate=true;
  const bands=!heights&&lots.every(row=>row.lots?.length)?lots.map(fadeBand):null;
  const coverage=bands?varyingProperty('float'):null;
  const position=Fn(()=>{
    const width=reference('geometry.instanceCount','uint');
    const slot=attribute('lot','uint');
    const row=slot.add(width.sub(1),instanceIndex);
    const column=n=>textureLoad(frames,ivec2(n,row));
    const frame=mat4(column(0),column(1),column(2),column(3));
    normalLocal.assign(transformNormal(normalLocal,frame));
    const placed=frame.mul(vec4(positionLocal,1)).xyz;
    if(!heights){
      if(coverage){
        const view=modelViewMatrix.mul(vec4(placed,1)).xyz;
        coverage.assign(fall(frame[0].w,frame[1].w,length(view)));
      }
      return placed;
    }
    // One vertical offset per boat style, shared across all its finishes.
    // Keep the static transform texture untouched between visibility changes.
    return placed.add(vec3(0,heights.element(slot.div(uint(capacity))),0));
  })();
  const versions=lots.map(()=>-1);
  const counts=lots.map(()=>0);
  function update(){
    let changed=false;
    for(let i=0;i<lots.length;i++){
      // waterfrontRow keeps the visible prefix identical across finishes.
      const {count,instanceMatrix:m}=lots[i].items[0];
      if(!count||count>capacity||(counts[i]===count&&versions[i]===m.version))continue;
      counts[i]=count;
      versions[i]=m.version;
      let start=0;
      for(const n of widths)if(count&n){
        const offset=(i*capacity+n-1)*16;
        data.set(m.array.subarray(start,start+n*16),offset);
        // Only xyz is used for positions and normals. Carry both distances
        // in the spare bottom row of the GPU copy, leaving CPU matrices alone.
        if(bands)for(let j=0;j<n;j++){
          data[offset+j*16+3]=bands[i][0];
          data[offset+j*16+7]=bands[i][1];
        }
        start+=n*16;
      }
      changed=true;
    }
    if(changed)frames.needsUpdate=true;
  }
  return {update,position,frames,mask:coverage?dissolve(coverage):null};
}

// Only families with identical texture and surface
// properties share a white material. Preserve tints in linear light.
function lotPaint({walls,roofs,hulls}){
  const paint=new Map();
  for(const family of [walls,roofs,hulls]){
    if(!family?.length)continue;
    const material=worn(hazed(family[0].clone()),kinds[wornAs(family[0])]);
    material.color.set(0xffffff);
    material.vertexColors=true;
    for(const m of family)paint.set(m,material);
  }
  return paint;
}

export function groupLots(scene,sets,finishes){
  const rows=kind=>sets.filter(s=>s.kind===kind&&s.items.length);
  // The long ramps, floating piers and packed houses enter view together.
  // Leave close details, piles and moored boats in the ordinary queue.
  for(const {kind,items} of sets){
    if(kind==='ramp'||kind==='pier')for(const row of items)row.userData.waterfront=true;
  }
  const paint=lotPaint(finishes);
  const cottages=rows('house'),houses=groupRows(scene,cottages,paint);
  // Unpacked finishes and styles exceeding seven visible copies.
  for(const row of cottages)if(row.lots?.length){
    const [near,far]=fadeBand(row);
    for(const item of row.items)ditherFade(item,near,far,true);
  }
  const boats=rows('skiff');
  const rise=uniform(new T.Vector4());
  // A future fifth boat type still works with ordinary instancing.
  const skiffs=groupRows(scene,boats.slice(0,4),paint,rise);
  return function refresh(changed=true){
    for(let i=0;i<boats.length&&i<4;i++)rise.value.setComponent(i,boats[i].items[0].position.y);
    if(changed){houses?.();skiffs?.()}
  };
}

function groupRows(scene,lots,paint,heights){
  if(!lots.length)return;
  const bins=new Map();
  for(let i=0;i<lots.length;i++){
    for(const row of lots[i].items){
      const {geometry:g,material:m}=row;
      if(!g.index||m.transparent||row.instanceColor)continue;
      const material=paint.get(m)??m;
      const key=material.id+'|'+Object.keys(g.attributes).join(',');
      if(!bins.has(key))bins.set(key,[]);
      bins.get(key).push({row,material,slot:i*capacity,n:0});
    }
  }
  const groups=[],{update,position,mask}=houseTable(lots,heights);
  const table={position,mask};
  for(const rows of bins.values()){
    if(rows.length>1)groups.push(groupStyles(scene,rows,table,!!heights));
  }
  return function refresh(){
    update();
    for(const apply of groups)apply();
  };
}

function groupStyles(scene,rows,table,afloat){
  const source=mergeGeometries(rows.map(c=>c.row.geometry));
  const size=source.attributes.position.count;
  // Uint32 supplies an integer attribute on both WebGPU and WebGL2.
  const slots=new Uint32Array(size);
  const material=rows[0].material;
  const colors=rows[0].row.material===material?null:new Float32Array(size*3);
  const {array}=source.index;
  let vertex=0,first=0;
  for(const item of rows){
    const {geometry,material:paint}=item.row;
    const end=vertex+geometry.attributes.position.count;
    item.start=first;
    first+=geometry.index.count;
    item.end=first;
    slots.fill(item.slot,vertex,end);
    if(colors)for(let i=vertex;i<end;i++)paint.color.toArray(colors,i*3);
    vertex=end;
  }
  source.setAttribute('lot',new T.BufferAttribute(slots,1));
  if(colors)source.setAttribute('color',new T.BufferAttribute(colors,3));
  // Pack one copy for each of the seven slots in a single indexed draw.
  // Each copy addresses the same placement that its old instance did.
  // A larger shape packs the 1 and 2 sections alone, and the largest stays
  // instanced, so none of them needs 32-bit indices to save a submission.
  const copies=[capacity,3,1].find(n=>size*n<=65535||n===1);
  const packed=copies>1?mergeGeometries(Array(copies).fill(source)):source;
  if(copies>1){
    const lot=packed.attributes.lot.array;
    for(let i=size;i<lot.length;i++)lot[i]+=Math.floor(i/size);
  }
  const views=(copies===1?widths:copies===3?[1,4]:[1]).map(n=>{
    const own=n===1?copies:1;
    const g=new T.InstancedBufferGeometry();
    g.instanceCount=n;
    for(const [name,a] of Object.entries(packed.attributes))g.setAttribute(name,a);
    // A changed lot count publishes the affected prefix below. DynamicDrawUsage
    // would upload all indices again in each eye, even with the same counts.
    g.setIndex(new T.BufferAttribute(new array.constructor(own*array.length),1));
    g.setDrawRange(0,0);
    placements.set(g,table);
    const part=new T.Mesh(g,material);
    part.name=afloat?'Moored boats':'Creek houses';
    part.userData[afloat?'soon':'waterfront']=true;
    part.receiveShadow=true;
    // The coast culler already tested each lot against both views.
    part.frustumCulled=false;
    part.matrixAutoUpdate=false;
    part.visible=false;
    scene.add(part);
    // Preserve raster order. All singles draw first, then the first
    // instance of every pair, then the second, then each of the fours.
    const spans=own>1?[1,2,2,4,4,4,4].slice(0,own):[n];
    const blocks=spans.flatMap((bit,i)=>rows.map(c=>{
      const offset=i*array.length;
      const ids=packed.index.array.subarray(offset+c.start,offset+c.end);
      return {bit,c,ids};
    }));
    return {part,mask:own>1?own:n,blocks};
  });
  return function refresh(){
    // Keep the original skiff rows if splitting a single style across
    // more than one width would cost extra draws.
    let mask=0,active=0;
    if(afloat)for(const {row} of rows){
      if(!row.count||row.count>capacity)continue;
      mask|=row.count;
      active++;
    }
    const combine=!afloat||views.reduce((n,v)=>n+((mask&v.mask)?1:0),0)<=active;
    let changed=0;
    for(const c of rows){
      // When a style exceeds seven copies, draw its normal instanced
      // row in full. The table size never limits the visible coastline.
      const count=c.row.count;
      const n=combine&&count<=capacity?count:0;
      c.row.visible=count>n;
      changed|=c.n^n;
      c.n=n;
    }
    const tide=afloat?0:rows[0].row.position.y;
    for(const {part:mesh,mask:bits,blocks} of views){
      if(mesh.position.y!==tide){
        mesh.position.y=tide;
        mesh.updateMatrix();
      }
      const g=mesh.geometry;
      if(!(changed&bits))continue;
      let used=0;
      for(const {c,ids,bit} of blocks)if(c.n&bit){
        g.index.array.set(ids,used);
        used+=ids.length;
      }
      mesh.visible=used>0;
      g.setDrawRange(0,used);
      if(!used)continue;
      g.index.clearUpdateRanges();
      g.index.addUpdateRange(0,used);
      g.index.needsUpdate=true;
    }
  };
}
