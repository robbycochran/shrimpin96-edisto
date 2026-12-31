import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {paintedGeometry,paletteMaterial,paletteKey,plainGeometry,copyTransformed} from './palette.js';
import {crewSheet} from './crew/crew-art.js';
import {finish,traitsOf,wornAs} from './finishes.js';
export {finish,ditherFade,distanceFade} from './finishes.js';

export const v3 = (x,y,z)=>new T.Vector3(x,y,z);
const _up=new T.Vector3(0,1,0),_p=new T.Vector3(),_q=new T.Vector3(),_d=new T.Vector3();

// Precompute unit BoxGeometry buffers once so plain boxes avoid six buildPlane
// passes and intermediate JS arrays while keeping independent typed arrays.
const unitBox=new T.BoxGeometry(1,1,1);
const BOX_POS=unitBox.attributes.position.array;
const BOX_NORM=unitBox.attributes.normal.array;
const BOX_UV=unitBox.attributes.uv.array;
const BOX_IDX=unitBox.index.array;

function fastBox(w,h,l){
  if(!(w>0&&h>0&&l>0))return new T.BoxGeometry(w,h,l);
  const pos=new Float32Array(72);
  for(let i=0;i<72;i+=3){
    pos[i]=BOX_POS[i]*w||0;
    pos[i+1]=BOX_POS[i+1]*h||0;
    pos[i+2]=BOX_POS[i+2]*l||0;
  }
  const g=new T.BufferGeometry();
  g.type='BoxGeometry';
  g.parameters={width:w,height:h,depth:l,widthSegments:1,heightSegments:1,depthSegments:1};
  g.setIndex(new T.BufferAttribute(new Uint16Array(BOX_IDX),1));
  g.setAttribute('position',new T.BufferAttribute(pos,3));
  g.setAttribute('normal',new T.BufferAttribute(new Float32Array(BOX_NORM),3));
  g.setAttribute('uv',new T.BufferAttribute(new Float32Array(BOX_UV),2));
  g.groups=[
    {start:0,count:6,materialIndex:0},{start:6,count:6,materialIndex:1},
    {start:12,count:6,materialIndex:2},{start:18,count:6,materialIndex:3},
    {start:24,count:6,materialIndex:4},{start:30,count:6,materialIndex:5}
  ];
  return g;
}

// Many distances and shoreline lots share an otherwise identical layout.
// Keep fast-moving gear and animals on Three's normal update path.
export function shoreBatch(geometry,material,capacity){
  const row=new T.InstancedMesh(geometry,material,capacity);
  row.userData.shoreBatch=true;
  return row;
}

export function mesh(parent,geo,material,x=0,y=0,z=0) {
  const item=new T.Mesh(geo,material);
  item.position.set(x,y,z);
  item.castShadow=!material.transparent;
  item.receiveShadow=true;
  parent.add(item);
  return item;
}
export function box(parent,m,x,y,z,w,h,l,r=0) {
  return mesh(parent,r?new RoundedBoxGeometry(w,h,l,2,r):fastBox(w,h,l),m,x,y,z);
}
export function rod(parent,m,a,b,r=.017,r2=r,sides=10) {
  _p.set(a[0],a[1],a[2]);_q.set(b[0],b[1],b[2]);_d.subVectors(_q,_p);
  const len=_d.length();
  const obj=mesh(parent,new T.CylinderGeometry(r2,r,len,sides),m,(_p.x+_q.x)*.5,(_p.y+_q.y)*.5,(_p.z+_q.z)*.5);
  obj.quaternion.setFromUnitVectors(_up,_d.divideScalar(len||1));
  return obj;
}
// Leave out faces nobody can see. A box lists its sides as +x, -x, +y,
// -y, +z and -z. A post ends with the cap that stands in the mud.
export function trimBox(part,...sides){
  const g=part.geometry,src=g.index.array;
  let mask=0,kept=0;
  for(let i=0;i<sides.length;i++)mask|=1<<sides[i];
  for(let i=0;i<src.length;i+=6)if(!(mask&1<<(i/6)))kept+=6;
  const keep=new Uint16Array(kept);
  let out=0;
  for(let i=0;i<src.length;i+=6){
    if(mask&1<<(i/6))continue;
    keep[out++]=src[i];keep[out++]=src[i+1];keep[out++]=src[i+2];
    keep[out++]=src[i+3];keep[out++]=src[i+4];keep[out++]=src[i+5];
  }
  g.setIndex(new T.BufferAttribute(keep,1));g.clearGroups();
  return part;
}
export function footless(part){
  const g=part.geometry,{radialSegments}=g.parameters;
  const src=g.index.array;
  g.setIndex(new T.BufferAttribute(src.slice(0,-3*radialSegments),1));g.clearGroups();
  return part;
}
export function pipe(parent,m,path,r=.018,segments=32,closed=false,sides=8) {
  const line=new T.CatmullRomCurve3(path.map(p=>v3(...p)),closed);
  return mesh(parent,new T.TubeGeometry(line,segments,r,sides,closed),m);
}
export function surface(parent,m,rows,flip=false) {
  const h=rows.length,w=rows[0].length,vCount=h*w,qCount=(h-1)*(w-1);
  const verts=new Float32Array(vCount*3),uv=new Float32Array(vCount*2);
  const faces=vCount>65535?new Uint32Array(qCount*6):new Uint16Array(qCount*6);
  const denomW=w-1,denomH=h-1;
  let vp=0,up=0,fp=0;
  for(let j=0;j<h;j++){
    const row=rows[j],vj=j/denomH,base=j*w;
    for(let i=0;i<w;i++){
      const p=row[i];
      verts[vp++]=p[0];verts[vp++]=p[1];verts[vp++]=p[2];
      uv[up++]=i/denomW;uv[up++]=vj;
      if(i&&j){
        const n=base+i;
        faces[fp++]=n-w-1;faces[fp++]=n-w;faces[fp++]=n;
        faces[fp++]=n;faces[fp++]=n-1;faces[fp++]=n-w-1;
      }
    }
  }
  if(flip){
    for(let a=0,b=faces.length-1;a<b;a++,b--){
      const t=faces[a];faces[a]=faces[b];faces[b]=t;
    }
  }
  const geo=new T.BufferGeometry();
  geo.setIndex(new T.BufferAttribute(faces,1));
  geo.setAttribute('position',new T.BufferAttribute(verts,3));
  geo.setAttribute('uv',new T.BufferAttribute(uv,2));
  geo.computeVertexNormals();
  return mesh(parent,geo,m);
}
// The same skin with a hard edge along the listed columns. Averaged normals
// would round off a strake that is only a hand wide.
export function creased(parent,m,rows,edges,flip=false){
  const cuts=[0,...edges,rows[0].length-1];
  return cuts.slice(1).map((end,i)=>surface(parent,m,rows.map(row=>row.slice(cuts[i],end+1)),flip));
}
// Rows that close on themselves share one normal where they meet.
export function seamless(skin){
  const {normal,uv}=skin.geometry.attributes,a=v3(),b=v3();
  let w=1;
  while(w<uv.count&&uv.getX(w))w++;
  for(let i=0;i<normal.count;i+=w){
    a.fromBufferAttribute(normal,i).add(b.fromBufferAttribute(normal,i+w-1)).normalize();
    normal.setXYZ(i,...a);normal.setXYZ(i+w-1,...a);
  }
  return skin;
}
function hasKeys(o){
  for(const k in o)if(Object.hasOwn(o,k))return true;
  return false;
}

function canFastMerge(parts){
  const g0=parts[0].geometry,a0=g0.attributes;
  if(!a0.position||a0.tangent)return false;
  const names=Object.keys(a0),nCount=names.length;
  for(let p=0;p<parts.length;p++){
    const g=parts[p].geometry,attrs=g.attributes;
    if(hasKeys(g.morphAttributes))return false;
    let count=0;
    for(const k in attrs)if(Object.hasOwn(attrs,k))count++;
    if(count!==nCount)return false;
    for(let k=0;k<nCount;k++){
      const name=names[k],a=attrs[name],ref=a0[name];
      if(!a||!(a.array instanceof Float32Array)||a.isInterleavedBufferAttribute||
         a.itemSize!==ref.itemSize||a.normalized!==ref.normalized)return false;
    }
  }
  return names;
}

function mergeTransformed(parts){
  const names=canFastMerge(parts);
  if(names){
    let total=0;
    for(let p=0;p<parts.length;p++)total+=parts[p].geometry.attributes.position.count;
    const out=new T.BufferGeometry();
    const a0=parts[0].geometry.attributes;
    const dstPos=new Float32Array(total*3);
    const dstNor=a0.normal?new Float32Array(total*3):null;
    const others=[];
    for(let k=0;k<names.length;k++){
      const name=names[k];
      if(name==='position'||name==='normal')continue;
      const ref=a0[name];
      others.push([name,new Float32Array(total*ref.itemSize),ref.itemSize,ref.normalized]);
    }
    let offset=0;
    for(let p=0;p<parts.length;p++){
      const {geometry:src,matrix}=parts[p];
      const attrs=src.attributes,count=attrs.position.count;
      copyTransformed(attrs.position.array,dstNor?attrs.normal.array:null,dstPos,dstNor,offset*3,count,matrix);
      for(let k=0;k<others.length;k++){
        const [name,dst,size]=others[k];
        dst.set(attrs[name].array,offset*size);
      }
      offset+=count;
    }
    out.setAttribute('position',new T.BufferAttribute(dstPos,3));
    if(dstNor)out.setAttribute('normal',new T.BufferAttribute(dstNor,3));
    for(let k=0;k<others.length;k++){
      const [name,dst,size,norm]=others[k];
      out.setAttribute(name,new T.BufferAttribute(dst,size,norm));
    }
    out.setIndex(joinedIndex(parts));
    for(let p=0;p<parts.length;p++)if(parts[p].owned)parts[p].geometry.dispose();
    return out;
  }
  const geoms=parts.map(({geometry,matrix,owned})=>{
    const g=owned?geometry:new T.BufferGeometry().copy(geometry);
    g.applyMatrix4(matrix);
    return g;
  });
  const index=joinedIndex(geoms);
  // mergeGeometries requires a uniform layout. Joining the indices
  // separately also supports mixtures of indexed and triangle lists.
  for(const part of geoms)part.setIndex(null);
  const merged=mergeGeometries(geoms).setIndex(index);
  geoms.forEach(g=>g.dispose());
  return merged;
}

const _removedEvent={type:'removed'},_childRemovedEvent={type:'childremoved',child:null};

// Bake the fixed pieces into batches, preserving independent steering pivots.
// Only opted-in details have immutable paint. Keep a separate draw for
// a finish whose contact with a neighbour requires its original order.
export function batch(group,{palette=false,keep}={}) {
  const bins=new Map();
  const children=group.children,n=children.length;
  const kept=[];
  let removed=0;
  for(let i=0;i<n;i++){
    const obj=children[i];
    if(!obj.isMesh || obj.geometry.userData.sculpt || obj.material.transparent&&!obj.material.userData.hazeRange){
      kept.push(obj);
      continue;
    }
    obj.updateMatrix();
    const src=obj.geometry;
    // Keep the source's vertex sharing and seam splits. Only an indexed
    // shape without normals needs the old flat per-face reconstruction.
    const owned=Boolean(src.index&&!src.attributes.normal);
    const geometry=owned?src.toNonIndexed():src;
    if(!bins.has(obj.material)) bins.set(obj.material,[]);
    bins.get(obj.material).push({geometry,matrix:obj.matrix,owned});
    removed++;
  }
  if(removed){
    if(kept.length===0){
      group.clear();
    }else{
      // Detach batched meshes in one linear pass instead of O(N²) front splices,
      // updating group.children before firing events to match Object3D.remove.
      const dropped=[];
      for(let i=0,k=0;i<n;i++){
        const obj=children[i];
        if(k<kept.length&&kept[k]===obj){k++;continue}
        dropped.push(obj);
      }
      children.length=kept.length;
      for(let i=0;i<kept.length;i++)children[i]=kept[i];
      for(let i=0;i<dropped.length;i++){
        const obj=dropped[i];
        obj.parent=null;
        obj.dispatchEvent(_removedEvent);
        _childRemovedEvent.child=obj;
        group.dispatchEvent(_childRemovedEvent);
        _childRemovedEvent.child=null;
      }
    }
  }
  if(palette)mergePaint(group,bins,keep);
  for(const [m,parts] of bins) {
    mesh(group,mergeTransformed(parts),m);
  }
  return group;
}
// The same color and gloss without the fine wear map. Every plain finish on
// a boat or house then shares one draw. The map's average keeps the tone.
export function unworn(m,side=m.side){
  const plain=finish(0xffffff,m.roughness,m.metalness,{side});
  plain.color.copy(m.color);
  if(m.map?.userData.mean)plain.color.multiply(new T.Color(...m.map.userData.mean));
  return plain;
}
// Do that to a finished group, before it is batched. Named finishes, lamps
// and any map not listed as wear keep their own draws.
export function plainPaint(group,wear){
  const plain=new Map();
  for(const part of group.children){
    const m=part.material;
    if(!part.isMesh||m.transparent||m.alphaTest||traitsOf(m)||m.emissive?.getHex()||m.map&&!wear.includes(m.map))continue;
    if(!plain.has(m))plain.set(m,unworn(m,T.DoubleSide));
    part.material=plain.get(m);
  }
}

// Boats of one design finish with identical fixed shapes under different
// paint. Keep a single copy of each. Call this before anything that waves,
// bends or streams new vertices is attached.
export function shareShapes(groups){
  const kept=new Map();
  const same=(a,b)=>a===b||!!a&&!!b&&a.itemSize===b.itemSize&&a.normalized===b.normalized&&
    a.array.constructor===b.array.constructor&&a.array.length===b.array.length&&a.array.every((n,i)=>n===b.array[i]);
  for(const group of groups)group.traverse(o=>{
    const g=o.geometry;
    if(!o.isMesh||o.isInstancedMesh||g.groups.length||Object.keys(g.userData).length)return;
    const names=Object.keys(g.attributes).sort(),key=[...names,g.index?.count,g.attributes.position.count].join();
    if(!kept.has(key))kept.set(key,new Set());
    const twins=kept.get(key);
    for(const twin of twins){
      if(twin===g)return;
      if(same(g.index,twin.index)&&names.every(n=>same(g.attributes[n],twin.attributes[n]))){
        o.geometry=twin;return;
      }
    }
    twins.add(g);
  });
}
// Rebase the existing indices in the same order as the concatenated
// attributes. Never weld positions across face normals, UVs or pigments.
function joinedIndex(parts){
  let hasIndex=false,count=0,vertices=0;
  for(let p=0;p<parts.length;p++){
    const entry=parts[p],g=entry.isBufferGeometry?entry:entry.geometry;
    const {index,attributes:{position}}=g;
    if(index)hasIndex=true;
    vertices+=position.count;
    count+=index?index.count:position.count;
  }
  if(!hasIndex)return null;
  if(parts.length===1){
    const entry=parts[0],g=entry.isBufferGeometry?entry:entry.geometry;
    return entry.isBufferGeometry?g.index:g.index.clone();
  }
  const ids=vertices>65535?new Uint32Array(count):new Uint16Array(count);
  let offset=0,i=0;
  for(let p=0;p<parts.length;p++){
    const entry=parts[p],g=entry.isBufferGeometry?entry:entry.geometry;
    const {index,attributes:{position}}=g;
    if(index){
      const arr=index.array,n=index.count;
      for(let j=0;j<n;j++)ids[i++]=offset+arr[j];
    }else{
      const n=position.count;
      for(let j=0;j<n;j++)ids[i++]=offset+j;
    }
    offset+=position.count;
  }
  return new T.BufferAttribute(ids,1);
}
function mergePaint(group,bins,keep){
  const shared=new Map();
  for(const [m,parts] of bins){
    if(m===keep)continue;
    const key=paletteKey(m);
    if(!key||parts.some(({geometry})=>!plainGeometry(geometry)))continue;
    if(!shared.has(key))shared.set(key,[]);
    shared.get(key).push([m,parts]);
  }
  for(const [key,sets] of shared){
    if(sets.length<2)continue;
    const all=[];
    for(let i=0;i<sets.length;i++){
      const parts=sets[i][1];
      for(let j=0;j<parts.length;j++)all.push(parts[j]);
    }
    const index=joinedIndex(all);
    mesh(group,paintedGeometry(sets).setIndex(index),paletteMaterial(key,sets[0][0],sets.some(([m])=>wornAs(m))));
    for(const [m,parts] of sets){
      bins.delete(m);
      for(let j=0;j<parts.length;j++)if(parts[j].owned)parts[j].geometry.dispose();
    }
  }
}
// Keep a single texture and all referring materials intact if a browser
// needs the original PNG. Both encodings have identical dimensions.
export function artTexture(name,anisotropy,swatch){
  if(typeof document==='undefined')return null;
  const texture=new T.Texture(),loader=new T.ImageLoader();
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=anisotropy;
  // A deferred portrait may already be on screen during its first
  // request. Keep the same map and sampler, but free its 1px allocation
  // before uploading an image of a different size.
  if(swatch){
    const pixel=document.createElement('canvas');
    pixel.width=pixel.height=1;
    const c=pixel.getContext('2d');
    c.fillStyle=swatch;c.fillRect(0,0,1,1);
    texture.image=pixel;texture.needsUpdate=true;
  }
  function apply(image){
    if(texture.image)texture.dispose();
    texture.image=image;texture.needsUpdate=true;
  }
  const path=name+'.webp',ready=crewSheet(path);
  const png=()=>loader.load(name+'.png',apply);
  if(ready)ready.then(sheet=>{
    if(sheet===undefined)return; // Both solo seats were replaced.
    if(!sheet)return png();
    texture.flipY=sheet.flipY;
    apply(sheet.image);
    if(sheet.decode)restAfterUpload(texture,async()=>({image:await sheet.decode()}));
  });
  else loader.load(path,apply,undefined,png);
  return texture;
}
export function paint(w,h,render,live=false) {
  const c=document.createElement('canvas'); c.width=w;c.height=h;
  // The canvas stays so a lost device can upload it again. It never reaches
  // the screen, so ask for ordinary memory instead of a graphics surface.
  // A live canvas copies another one many times a second. Leave that choice
  // to the browser, or each copy could wait for the GPU to read it back.
  // Later getContext calls return this same context.
  render(c.getContext('2d',live?undefined:{willReadFrequently:true}),w,h);
  const tex=new T.CanvasTexture(c);
  tex.colorSpace=T.SRGBColorSpace;
  tex.anisotropy=4;
  return tex;
}

// A large picture needs its canvas or bitmap only until the upload. Give those
// pixels back to the page then, and keep the way to make them again. A lost device
// takes the uploaded copy with it, so repaint before the next one opens.
const resting=new Map();
const empty=picture=>{
  if(picture.close)picture.close();
  else picture.width=picture.height=0;
};
const forget=({target})=>resting.delete(target);
export function restAfterUpload(texture,repaint,rest=empty){
  texture.onUpdate=()=>{
    const picture=texture.image,{width,height}=picture;
    if(!picture.getContext&&!picture.close&&!picture.data)return;
    // Shaders built later still read the size.
    texture.image={width,height};
    rest(picture);
    resting.set(texture,{repaint,rest});
  };
  texture.addEventListener('dispose',forget);
  return texture;
}
// Free the uploaded copy too, for a picture nothing will show for a while. One
// pixel stands in for it. If anything draws it after all, the picture comes back.
const away=new Map();
export function letGo(texture,color='#808080'){
  const kept=resting.get(texture);
  if(!kept)return;
  let coming;
  const pixel=document.createElement('canvas'),c=pixel.getContext('2d');
  pixel.width=pixel.height=1;
  c.fillStyle=color;c.fillRect(0,0,1,1);
  texture.dispose();
  texture.image=pixel;texture.needsUpdate=true;
  const bring=texture.onUpdate=()=>coming??=kept.repaint().then(({image})=>{
    away.delete(texture);
    texture.dispose();
    texture.image=image;texture.needsUpdate=true;
    restAfterUpload(texture,kept.repaint,kept.rest);
  }).catch(()=>{coming=undefined});
  away.set(texture,bring);
}
export const bringBack=texture=>away.get(texture)?.();
let repainting;
export function repaintRested(){
  return repainting??=(async()=>{
    for(const [texture,{repaint}] of resting){
      const {image}=await repaint();
      if(resting.delete(texture))texture.image=image;
    }
  })().finally(()=>{repainting=undefined});
}

// The same area-weighted vertex normals as BufferGeometry.computeVertexNormals,
// in the same order and precision, over flat arrays. This avoids temporary vectors on
// each update of the four posed forearms.
export function smoothNormals(p,q,tris){
  q.fill(0);
  for(let i=0;i<tris.length;i+=3){
    const a=3*tris[i],b=3*tris[i+1],c=3*tris[i+2];
    const cx=p[c]-p[b],cy=p[c+1]-p[b+1],cz=p[c+2]-p[b+2];
    const ax=p[a]-p[b],ay=p[a+1]-p[b+1],az=p[a+2]-p[b+2];
    const x=cy*az-cz*ay,y=cz*ax-cx*az,z=cx*ay-cy*ax;
    q[a]+=x;q[a+1]+=y;q[a+2]+=z;
    q[b]+=x;q[b+1]+=y;q[b+2]+=z;
    q[c]+=x;q[c+1]+=y;q[c+2]+=z;
  }
  for(let i=0;i<q.length;i+=3){
    const x=q[i],y=q[i+1],z=q[i+2],s=1/(Math.sqrt(x*x+y*y+z*z)||1);
    q[i]=x*s;q[i+1]=y*s;q[i+2]=z*s;
  }
}

// Fitted hulls are merged once and never move a vertex again. Weld the
// corners that agree in every attribute, then store what is left in smaller
// numbers. Seams, creases and paint edges keep their own vertices, because
// a corner is only shared when its normal, pigment, finish and UV match too.
const weldStep=1e5; // Positions meet within a hundredth of a millimetre.
const signed=32767,whole=65535;
function fitsKept(src,kept,size,low){
  const n=kept.length;
  for(let i=0;i<n;i++){
    const base=kept[i]*size;
    for(let j=0;j<size;j++){
      const v=src[base+j];
      if(!(v>=low&&v<=1))return false;
    }
  }
  return true;
}

// Sixteen bits keep a polished rail as smooth as floats. Eight would step
// the reflections. The fourth component only pads WebGPU's row to 8 bytes.
function shortNormals(src,kept){
  const n=kept.length,out=new Int16Array(n*4);
  for(let i=0,dst=0;i<n;i++,dst+=4){
    const base=kept[i]*3;
    out[dst]=Math.round(src[base]*signed);
    out[dst+1]=Math.round(src[base+1]*signed);
    out[dst+2]=Math.round(src[base+2]*signed);
  }
  return new T.BufferAttribute(out,4,true);
}
function shortPairs(src,kept){
  const n=kept.length,out=new Uint16Array(n*2);
  for(let i=0,dst=0;i<n;i++,dst+=2){
    const base=kept[i]*2;
    out[dst]=Math.round(src[base]*whole);
    out[dst+1]=Math.round(src[base+1]*whole);
  }
  return new T.BufferAttribute(out,2,true);
}

// Map every vertex to the first one that matches it. Open addressing over
// integer rows avoids a string for each of 100,000 corners.
function matches(geometry){
  const {count}=geometry.attributes.position,rows=Object.entries(geometry.attributes);
  const nAttr=rows.length,arrs=new Array(nAttr),sizes=new Int32Array(nAttr),scales=new Float64Array(nAttr);
  let width=0;
  for(let a=0;a<nAttr;a++){
    const [name,attr]=rows[a];
    arrs[a]=attr.array;
    sizes[a]=attr.itemSize;
    scales[a]=name==='position'?weldStep:name==='normal'?signed/4:whole;
    width+=attr.itemSize;
  }
  // Store quantized rows sequentially for unique vertices only; the slot at
  // `unique * width` acts as the L1-hot scratch row for each candidate vertex.
  const keys=new Int32Array(count*width);
  const slots=new Int32Array(2**Math.ceil(Math.log2(count*2+1))).fill(-1),mask=slots.length-1;
  const to=new Uint32Array(count),kept=new Uint32Array(count);
  let unique=0;
  for(let i=0;i<count;i++){
    const row=unique*width;
    let col=row,hash=2166136261;
    for(let a=0;a<nAttr;a++){
      const arr=arrs[a],sz=sizes[a],sc=scales[a],base=i*sz;
      for(let j=0;j<sz;j++){
        const v=Math.floor(arr[base+j]*sc+.5)|0;
        keys[col++]=v;
        hash=Math.imul(hash^v,16777619);
      }
    }
    let slot=(hash^hash>>>15)&mask;
    for(;;slot=slot+1&mask){
      const id=slots[slot];
      if(id<0){slots[slot]=to[i]=unique;kept[unique++]=i;break}
      const twin=id*width;
      let j=0;
      while(j<width&&keys[twin+j]===keys[row+j])j++;
      if(j===width){to[i]=id;break}
    }
  }
  return {to,kept:kept.subarray(0,unique)};
}

export function compact(source){
  const {attributes}=source;
  // Shells near the boat rewrite their index as it moves.
  if(source.index?.usage===T.DynamicDrawUsage)return source;
  if(hasKeys(source.morphAttributes)||source.groups.length)return source;
  for(const k in attributes){
    const a=attributes[k];
    if(!(a.array instanceof Float32Array)||a.isInterleavedBufferAttribute)return source;
  }
  const {to,kept}=matches(source),{index}=source,count=index?.count??to.length;
  const ids=kept.length>65535?new Uint32Array(count):new Uint16Array(count);
  let used=0;
  // A triangle that welds to a line had no area to draw.
  if(index){
    const srcIdx=index.array;
    for(let i=0;i<count;i+=3){
      const a=to[srcIdx[i]],b=to[srcIdx[i+1]],c=to[srcIdx[i+2]];
      if(a===b||b===c||c===a)continue;
      ids[used++]=a;ids[used++]=b;ids[used++]=c;
    }
  }else{
    for(let i=0;i<count;i+=3){
      const a=to[i],b=to[i+1],c=to[i+2];
      if(a===b||b===c||c===a)continue;
      ids[used++]=a;ids[used++]=b;ids[used++]=c;
    }
  }
  const g=new T.BufferGeometry();
  g.name=source.name;g.userData=source.userData;
  const n=kept.length;
  for(const name in attributes){
    const a=attributes[name],src=a.array,size=a.itemSize;
    if(name==='normal'&&size===3&&fitsKept(src,kept,3,-1.0001)){
      g.setAttribute(name,shortNormals(src,kept));
    }else if(size===2&&fitsKept(src,kept,2,0)){
      g.setAttribute(name,shortPairs(src,kept));
    }else{
      const array=new Float32Array(n*size);
      if(size===3){
        for(let i=0,dst=0;i<n;i++,dst+=3){
          const base=kept[i]*3;
          array[dst]=src[base];array[dst+1]=src[base+1];array[dst+2]=src[base+2];
        }
      }else if(size===2){
        for(let i=0,dst=0;i<n;i++,dst+=2){
          const base=kept[i]*2;
          array[dst]=src[base];array[dst+1]=src[base+1];
        }
      }else if(size===1){
        for(let i=0;i<n;i++)array[i]=src[kept[i]];
      }else{
        for(let i=0;i<n;i++)for(let j=0;j<size;j++)array[i*size+j]=src[kept[i]*size+j];
      }
      g.setAttribute(name,new T.BufferAttribute(array,size));
    }
  }
  g.setIndex(new T.BufferAttribute(used===count?ids:ids.slice(0,used),1));
  source.dispose();
  return g;
}

export function compactParts(group){
  const packed=new Map();
  group.traverse(o=>{
    if(!o.isMesh||o.isInstancedMesh)return;
    const {geometry}=o;
    if(!packed.has(geometry))packed.set(geometry,compact(geometry));
    o.geometry=packed.get(geometry);
  });
  return group;
}
