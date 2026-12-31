import * as T from 'three';
import {hazed} from './air.js';
import {look} from './governor.js';

// Small descriptors carry the same live uniform objects to an alternate
// material builder. Never put uniforms or textures in serializable userData.
// gpu/surfaces.js consumes paint, deck, glass, cloth, print and skin.
// gpu/lots.js handles parking, slab, apron and riprap. In gpu/details.js
// look for granite, verge, steel, corrosion, workboat, flock, beat and band.
// gpu/age.js reads age, in Fidelity only.
// gpu/reflections.js reads finish, steel, lacquer and visitor, in Fidelity only.
// gpu/catch.js handles fish, frost and castMesh. gpu/flesh.js handles flesh.
// The descriptor is a bridge for converted effects. New materials can
// supply a shared NodeMaterial directly without a legacy descriptor.
const traits=new WeakMap();
export function describe(mat,settings){
  traits.set(mat,Object.assign(traits.get(mat)??{},settings));
  return mat;
}
export function traitsOf(mat){
  return traits.get(mat);
}

// What a structure is made of, for gpu/age.js. A plain mark, so parts that share
// a merged draw still do. Forks for the distance fade inherit it. Performance
// never marks anything.
const aging=look('age'),worked=Symbol('worn');
export const kinds=['','timber','pile','board','concrete','tin','rusty','siding','trim','roof','skin','clapboard'];
export function worn(material,kind){
  if(aging)material[worked]=kinds.indexOf(kind);
  return material;
}
export const wornAs=material=>material[worked]??0;
// Boats borrow paint from the docks. Give them the same colors unmarked.
export function unmarked(kit){
  if(!aging)return kit;
  return Object.fromEntries(Object.entries(kit).map(([name,m])=>{
    if(!m?.isMaterial||!wornAs(m))return [name,m];
    const copy=hazed(m.clone());
    if(traits.has(m))describe(copy,traits.get(m));
    return [name,copy];
  }));
}
// Tide marks sit at one height on the shore. Anything afloat carries its own
// line, and a yard on high ground says how far above the shore's datum it is.
export function ageFrom(group,base=Infinity){
  if(aging)group.traverse(part=>{part.userData.ageBase=base});
  return group;
}

// WebGPU can retain the first sampler for an image slot. An unlettered
// hull or newly caught fish needs the same filtering as the eventual art.
export const artSampler=Object.freeze({
  magFilter:T.LinearFilter,minFilter:T.LinearMipmapLinearFilter,
  generateMipmaps:true,anisotropy:4,colorSpace:T.SRGBColorSpace
});

// Shared finishes are made once. Use the air accessor even when another
// builder (glass, wet fabric, a prop) will install a shader hook later.
export const finish = (color,roughness=.6,metalness=0,more={}) =>
  hazed(new T.MeshStandardMaterial({color,roughness,metalness,...more}));

// Streamed props that switch off at a range dissolve before they go, so
// nothing pops in or out. Each shared material gets a lightweight fork per
// range: the fork reads every property from its source through the
// prototype chain, so lighting and paint changes still reach it, while the
// source keeps drawing unfaded everywhere else. The fade is an ordered
// screen-door dissolve in the opaque pass, with no sorting or blending cost.
const forks=new WeakMap(),hazeForks=new WeakMap();
let forkId=1e7;
function forkMaterial(cache,source,tag,init){
  let byRange=cache.get(source);
  if(!byRange)cache.set(source,byRange=new Map());
  let fork=byRange.get(tag);
  if(!fork){
    fork=Object.create(source);
    // Materials define id as read-only, so the fork needs its own property.
    Object.defineProperty(fork,'id',{value:forkId++});
    Object.assign(fork,{uuid:T.MathUtils.generateUUID(),_listeners:{}});
    init(fork);
    byRange.set(tag,fork);
  }
  return fork;
}
// A batch spread along a shoreline has no single origin to fade around.
export function ditherFade(group,near,far,perVertex=false){
  const tag=near+'-'+far+(perVertex?'-vertex':'');
  group.traverse(part=>{
    if(!part.isMesh||Array.isArray(part.material))return;
    const source=part.material;
    if(source.isRawShaderMaterial||source.userData.hazeRange)return;
    part.material=forkMaterial(forks,source,tag,fork=>{
      describe(fork,{...traitsOf(source),[perVertex?'vertexBand':'band']:new T.Vector2(near,far)});
    });
  });
  return group;
}

// Sights stream in beyond the regular shore tiles. Fade in camera space
// inside the far clip, including long spans whose origin is behind us.
// A depth-writing, single pass keeps the cost the same in the mirror.
// Fork per range like ditherFade so shared/palette materials stay opaque
// and each landmark keeps its own haze interval.
export function distanceFade(group,near=890,far=1450){
  const tag=near+'-'+far;
  group.traverse(part=>{
    if(!part.isMesh||Array.isArray(part.material))return;
    const source=part.material;
    if(source.userData.hazeRange)return;
    part.material=forkMaterial(hazeForks,source,tag,fork=>{
      fork.userData={...source.userData,hazeRange:[near,far]};
      fork.transparent=true;fork.forceSinglePass=true;
      if(traits.has(source))describe(fork,{...traitsOf(source)});
    });
  });
  return group;
}
