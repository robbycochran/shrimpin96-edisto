// Optional local crew. Keep the original joint groups, handles and planted
// feet so both the helm and the cast drive the same wardrobe and head.
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {bindTake} from './crew-take.js';
import {bowFrame,carriedMass,castStance,placeGrip} from '../fishing/cast-stance.js';
import {fitStance} from '../fishing/cast-legs.js';
import {castCamera} from '../fishing/cast-camera.js';
import {gatherWeb,weightedCord} from '../fishing/cast-folds.js';
import {hazed} from '../air.js';
import {describe,traitsOf} from '../finishes.js';
import {paletteCopy} from '../palette.js';
import {bringBack,letGo,restAfterUpload} from '../shapes.js';
import {windCloth} from '../fabric.js';
import {lighting} from '../sky.js';
import {smoothNormals} from '../shapes.js';
import {uploadRange} from '../placement.js';
import {MAIN_DETAIL,REFLECTED_DETAIL,DECK_DETAIL,SHADOW_DETAIL} from '../mirror.js';
import {crewNames,crewChoice} from './skipper.js';
import {crewDecoder} from './crew-decoder.js';

export {crewNames};
const {clamp,smoothstep}=T.MathUtils;
const wear={Jersey:'jersey',Rope:'jersey',Locks:'locks',Strands:'locks',Fringe:'locks',Cap:'cap'};
const shades=['Frames','Glass','Rivets'];
const crewLabels={biscuit:'Biscuit Bell · Second Helping',slick:'Slick · Net Flixx',earl:'Earl · ’96'};
const blinks={biscuit:[1.34,4.83,8.03],slick:[1.49,4.12,6.37],earl:[.89,3.63,4.02,7.33]};

// Keep a given time reproducible when scrubbing the take or returning
// from a menu. The second driver is offset if one outfit fills both seats.
export function closure(id,time,driving=false){
  const t=(time+(driving?.73:0))%10;
  for(const start of blinks[id]){
    const d=t-start;
    if(d>=0&&d<.215)return smoothstep(d,0,.073)*(1-smoothstep(d,.098,.215));
  }
  return 0;
}
// The two closed-mouth portraits open from neutral. Earl starts in
// mid-grin. Expose one opening value for the clips and the bone viewer.
export function poseJaw(mesh,amount){
  if(!mesh?.morphTargetInfluences||!Number.isFinite(amount))return;
  const w=clamp(amount,0,1);
  const {Rest,Jaw}=mesh.morphTargetDictionary;
  if(Jaw!==undefined)mesh.morphTargetInfluences[Jaw]=w;
  if(Rest!==undefined)mesh.morphTargetInfluences[Rest]=1-w;
}

// Small authored movements when there is no measured performance.
// Evaluate directly from the clock so scrubbing never accumulates drift.
export function opening(id,time,driving=false){
  const t=time%10;
  if(id==='earl'){
    const neutral=driving?smoothstep(t,.49,.78)*(1-smoothstep(t,4.31,4.66)):
      smoothstep(t,1.88,3.59)*(1-smoothstep(t,8.3,9.68));
    return 1-neutral;
  }
  const breath=(start,stop)=>smoothstep(t,start,start+.27)*(1-smoothstep(t,stop-.35,stop));
  const biscuit=id==='biscuit';
  if(driving)return biscuit?.52*breath(1.3,2.7)+.31*breath(6,7.3):.16*breath(2.7,3.8)+.23*breath(7.1,8.2);
  const load=breath(4.4,5.6),cast=breath(7.46,9.35);
  return biscuit?.29*load+.65*cast:.12*load+.32*cast;
}
const atlas={
  sleeve:[8,852,580,552],arm:[604,852,436,552],pants:[1056,852,979,552],
  shoe:[971,1428,491,347],palm:[1477,1428,557,347]
};
function finish(material,name,cloth){
  hazed(material);
  const skin=['Cheeks','Lids','Neck','arm','palm'].includes(name);
  describe(material,{crewSurface:name,clothBounce:skin||!!cloth});
  if(cloth)windCloth(material,cloth);
  for(const map of [material.map,material.normalMap])if(map)map.anisotropy=4;
  restPictures(material);
  if(name==='Strands'||name==='Fringe'){
    material.forceSinglePass=true;
    material.depthWrite=false;
  }
  return material;
}

// The decoded pictures are much larger than their files, about 24 MB for two
// crew. Keep each file, so a replacement graphics device can decode it again,
// and let the picture go once it has been uploaded.
const decoders=new WeakMap();
function keepFile({manager,options}){
  return {isImageBitmapLoader:true,async load(url,done,progress,fail){
    try{
      const response=await fetch(manager.resolveURL(url),{signal:manager.abortController.signal});
      const file=await response.blob();
      const decode=()=>createImageBitmap(file,{...options,colorSpaceConversion:'none'});
      const image=await decode();
      decoders.set(image,decode);
      done(image);
    }catch(error){fail?.(error)}
  }};
}
function restPictures(material){
  for(const map of [material.map,material.normalMap]){
    const decode=map&&decoders.get(map.image);
    if(!decode)continue;
    decoders.delete(map.image);
    restAfterUpload(map,async()=>({image:await decode()}));
  }
}

// Scope cancellation to this boat's optional assets. The studio loads
// full-resolution outfits separately. Both portraits use the very same
// hair texture. Share its request, decoded image and GPU texture locally.
export function crewLoader(signal){
  signal?.throwIfAborted();
  const manager=new T.LoadingManager();
  signal?.addEventListener('abort',()=>manager.abortController.abort(),{once:true});
  if(typeof createImageBitmap==='function'){
    const hair=keepFile(new T.ImageBitmapLoader(manager).setOptions({premultiplyAlpha:'none'}));
    let shared;
    manager.addHandler(/^wisp\.webp$/,{
      load(url,done,progress,fail){
        shared??=new Promise((resolve,reject)=>{hair.load(url,resolve,undefined,reject)}).then(image=>{
          const texture=new T.Texture(image);
          texture.needsUpdate=true;
          return texture;
        });
        shared.then(done,fail);
      }
    });
  }
  // Raw development files and older browsers still need the resize.
  // Pre-sized mobile/ atlases bypass this handler.
  if(typeof createImageBitmap==='function'&&globalThis.matchMedia?.('(pointer:coarse)').matches){
    manager.addHandler(/^(earl|slick|biscuit)(-shirt)?\.webp$/,keepFile(new T.ImageBitmapLoader(manager).setOptions({
      premultiplyAlpha:'none',resizeWidth:1024,resizeHeight:896,resizeQuality:'high'
    })));
  }
  return new GLTFLoader(manager).register(parser=>{
    // Older browsers get ordinary images here. They manage those themselves.
    if(parser.textureLoader.isImageBitmapLoader)parser.textureLoader=keepFile(parser.textureLoader);
    return {name:'crew pictures'};
  });
}

const wardrobe=new URL('../castaways/',import.meta.url).href;
async function unpack(file,signal){
  const response=await fetch(wardrobe+file,{signal});
  if(!response.ok)throw Error('Crew model unavailable');
  const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
  const bytes=await new Response(stream).arrayBuffer();
  signal?.throwIfAborted();
  return bytes;
}

// Fetch all selected parts while the worker starts. GLTFLoader begins
// texture requests during parsing. If a model or the worker is missing,
// skip those requests entirely and leave the original boat in place.
async function phoneModels(names,decoder,signal){
  const files=new Map(),parts=names.flatMap(name=>[name,name+'-shirt']);
  await Promise.all([decoder.ready,...parts.map(async part=>{
    files.set(part,await unpack(part+'-mobile.glb.bin',signal));
  })]);
  return files;
}

async function loadModel(loader,part,mobile){
  const signal=loader.manager?.abortController.signal;
  signal?.throwIfAborted();
  if(mobile)return loader.parseAsync(mobile.get(part),wardrobe);
  if(typeof DecompressionStream==='function'&&globalThis.document?.querySelector('meta[name="crew-models"][content="gzip"]')){
    try{
      return await loader.parseAsync(await unpack(part+'.glb.bin',signal),wardrobe);
    }catch{/* Static solo also carries ordinary GLBs. */}
  }
  signal?.throwIfAborted();
  return loader.loadAsync(wardrobe+part+'.glb');
}

// The mobile baker rounds unit tangents to multiples of 1/1024. Store
// them in half the space only if every decoded component survives exactly.
// Both detail levels must keep sharing the same attribute.
function packTangents(file){
  if(typeof globalThis.Float16Array!=='function')return;
  const packed=new Map();
  for(const scene of file.scenes)scene.traverse(part=>{
    const attr=part.geometry?.attributes.tangent;
    if(!attr||attr.itemSize!==4||attr.isInterleavedBufferAttribute||!(attr.array instanceof Float32Array))return;
    if(!packed.has(attr)){
      const half=new globalThis.Float16Array(attr.array);
      for(let i=0;i<half.length;i++)if(!Object.is(half[i],attr.array[i]))return;
      packed.set(attr,new T.BufferAttribute(half,4));
    }
    part.geometry.setAttribute('tangent',packed.get(attr));
  });
}

export async function loadOutfit(id,loader=new GLTFLoader(),mobile){
  if(!crewNames.includes(id))throw Error('Unknown crew member');
  const load=suffix=>loadModel(loader,id+suffix,mobile);
  const [portrait,clothes]=await Promise.all([load(''),load('-shirt')]);
  loader.manager?.abortController.signal.throwIfAborted();
  const head=portrait.scene,body=clothes.scene;
  // GLTFLoader can resolve even when a texture failed to decode. Keep
  // the stock boat if the two essential color maps are missing.
  const face=head.getObjectByName('Cheeks')?.material,shirt=body.getObjectByName('Jersey')?.material;
  if(!face?.map||!shirt?.map)throw Error('Crew color map unavailable');
  if(mobile&&(!face.normalMap||!shirt.normalMap||!head.getObjectByName('Strands')?.material.map))
    throw Error('Crew detail map unavailable');
  if(!shades.every(name=>head.getObjectByName(name)?.isMesh))throw Error('Crew eyewear unavailable');
  // Both scenes share the same vertex and morph accessors. Keep just the
  // alternate triangle lists, with no extra actors in the live scene.
  const distant=new Map();
  for(const file of [portrait,clothes]){
    if(mobile)packTangents(file);
    file.scenes?.[1]?.traverse(part=>{
      if(!part.isMesh)return;
      const full=file.scene.getObjectByName(part.name.slice(0,-3));
      if(full)distant.set(full.geometry,part.geometry);
    });
  }
  for(const [root,name] of [[head,'Portrait'],[body,'Work shirt']]){
    root.name=name;
    root.traverse(part=>{
      if(!part.isMesh)return;
      const fabric=wear[part.name];
      // A backwards cap has its bill at the nape. Leave its front strap
      // fixed. Only the forward-facing brim receives the deck gust.
      finish(part.material,part.name,fabric==='cap'&&id==='slick'?null:fabric);
      // Keep the fine chain in the main view. Its links are smaller
      // than a shadow texel and the shirt already covers the same area.
      if(root===head||part.name==='Rope')part.layers.set(MAIN_DETAIL);
      if(part.name==='Lids')part.visible=false;
      // The ramp shows the crew from behind, so it opens without these.
      if(['Cheeks','Lids','Whiskers'].includes(part.name))part.userData.later=true;
      part.castShadow=!part.material.transparent;
      part.receiveShadow=true;
    });
  }
  const {map,normalMap}=body.getObjectByName('Jersey').material;
  const materials={};
  for(const name of Object.keys(atlas)){
    const roughness={sleeve:.92,arm:.81,pants:.96,shoe:.52,palm:.8}[name];
    const m=new T.MeshStandardMaterial({map,normalMap,side:T.DoubleSide,roughness,vertexColors:true});
    if(name==='arm')m.color.setRGB(1.012,1.088,1.01);
    if(name==='palm')m.color.setRGB(1.134,1.235,1.108);
    m.name=id+' '+name;
    materials[name]=finish(m,name,name==='sleeve'?'cuff':null);
  }
  // Baked hand surfaces travel in the shirt file. Take them out before
  // cloning the torso for either role. Retain the live grip transforms.
  const grips={};
  for(const port of ['Wheel','Throttle']){
    const mesh=body.getObjectByName(port==='Wheel'?'WheelGrip':'LeverGrip');
    grips[port]=mesh.geometry;
    mesh.removeFromParent();
  }
  return {id,head,body,materials,grips,distant};
}

// Work in the undeformed mesh. The arm animator rewrites position and
// normal every frame. Leave those very attributes in place.
function mapPart(mesh,outfit,chart,lookup){
  const g=mesh.geometry,p=g.attributes.position;
  const uv=g.getAttribute('uv')||new T.BufferAttribute(new Float32Array(p.count*2),2);
  const col=g.getAttribute('color')||new T.BufferAttribute(new Float32Array(p.count*3),3);
  for(let i=0;i<p.count;i++){
    const [s,t,ao=1,zone=chart]=lookup(p.getX(i),p.getY(i),p.getZ(i),i);
    const [x,y,w,h]=atlas[zone];
    uv.setXY(i,(x+.5+clamp(s,0,1)*(w-1))/2048,(y+.5+clamp(t,0,1)*(h-1))/1792);
    col.setXYZ(i,ao,ao,ao);
  }
  uv.needsUpdate=col.needsUpdate=true;
  g.setAttribute('uv',uv);g.setAttribute('color',col);
  mesh.material=outfit.materials[chart];
}
function cut(id){
  if(id==='earl')return {build:.474,sleeve:1.261,jaw:-.024};
  if(id==='biscuit')return {build:.083,sleeve:1.08,jaw:-.012};
  return {build:0,sleeve:1,jaw:-.006};
}
// Keep the original five loops, with a narrower section for weathered cord.
function dressLine(group){
  const coil=group.getObjectByName('Coil');
  const v=new T.Vector3(),n=new T.Vector3();
  for(const part of coil.children){
    const g=part.geometry=part.geometry.clone();
    const {position:p,normal}=g.attributes;
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).addScaledVector(n.fromBufferAttribute(normal,i),-.0013);
      p.setXYZ(i,v.x,v.y,v.z);
    }
    part.material=hazed(part.material.clone());
    part.material.color.set(0x356957);
  }
}

// The wheel, lever and instruments can share one batch material. Keep
// its layout and give only this driver's rim independent contact points.
function rimShade(driver){
  const wheel=driver.parent?.getObjectByName('Steering wheel');
  if(!wheel)return null;
  const grips=['Wheel hand','Throttle hand'].map(name=>driver.getObjectByName(name));
  const centers=grips.map(()=>new T.Vector3());
  for(const part of wheel.children){
    if(!part.geometry?.attributes.surface)continue;
    // The plotter light is fitted before the local skipper takes the wheel.
    const spill=traitsOf(part.material)?.spill;
    part.material=describe(paletteCopy(part.material),{crewSurface:'Rim',centers,spill});
  }
  const inverse=new T.Matrix4();
  return ()=>{
    inverse.multiplyMatrices(wheel.parent.matrix,wheel.matrix).invert();
    for(let i=0;i<2;i++)centers[i].copy(grips[i].position).applyMatrix4(inverse);
  };
}

// Two soft shadows on the cloth follow the actual bend of each arm.
// Keep the points with the mesh. Both crew can wear the same material.
function armContact(hands,torso,sides){
  const arms=sides.map(name=>hands.getObjectByName(name+' forearm').geometry.attributes.position);
  const knots=Array.from({length:6},()=>new T.Vector4());
  const inverse=new T.Matrix4(),a=new T.Vector3(),b=new T.Vector3();
  const rings=[0,4,12];
  return {
    bind(shirt){describe(shirt.getObjectByName('Jersey'),{knots})},
    pose(shirt){
      // The shirt and forearm vertices have a common parent when casting.
      shirt.updateMatrix();
      if(hands===torso)inverse.copy(shirt.matrix).invert();
      else inverse.multiplyMatrices(torso.matrix,shirt.matrix).invert();
      for(let side=0;side<arms.length;side++){
        const p=arms[side];
        for(let i=0;i<rings.length;i++){
          const j=16*rings[i];
          a.fromBufferAttribute(p,j);b.fromBufferAttribute(p,j+8);
          const radius=.5*a.distanceTo(b);
          a.lerp(b,.5).applyMatrix4(inverse);
          knots[side*3+i].set(a.x,a.y,a.z,radius);
        }
      }
    }
  };
}

// Map the closed line grip before unrolling any fingers. The
// narrow channels between neighboring fingers stay with each joint.
function handPaint(hand,first){
  const normal=hand.geometry.attributes.normal;
  return (x,y,z,i)=>{
    let shade=.94+.1*smoothstep(y,-.032,.04);
    if(i<first||i>=first+360)return [.5+x*5.4+z*1.7,.5-y*6.2,shade];
    const finger=Math.floor((i-first)/90),row=Math.floor(((i-first)%90)/10);
    const across=normal.getY(i);
    const between=across<0?finger<3:finger>0;
    const crease=between?smoothstep(Math.abs(across),.41,1):0;
    const joint=row===1||row===3||row===5;
    shade*=(joint?1.13:.94)*(1-crease*.32);
    return [.14+finger*.236+across*.098,.022+.951*row/8,shade];
  };
}

function sleeves(root,port,outfit,shape){
  const upper=root.getObjectByName(port+' sleeve').children[0];
  upper.scale.x=upper.scale.z=shape.sleeve;
  mapPart(upper,outfit,'sleeve',(x,y,z,i)=>[(i%29)/28,(.721-y)/.85,.89+.1*smoothstep(y,-.1,.4)]);
  const arm=root.getObjectByName(port+' forearm');
  arm.userData.build=shape.build;
  arm.userData.seated=port==='Throttle'||port==='Wheel';
  mapPart(arm,outfit,'arm',(x,y,z,i)=>[.5+.49*Math.cos(i*Math.PI/8),Math.floor(i/16)/14,.55+.45*smoothstep(i/16,1,7)]);
  const grip=root.getObjectByName(port+' hand')||root.getObjectByName(port+' grip').getObjectByName('Line fingers');
  if(arm.userData.seated)grip.userData.socket=(port==='Wheel'?.065:.084)*(1+.14*shape.build);
  for(const hand of grip.children)if(hand.isMesh){
    if(arm.userData.seated){
      hand.geometry=outfit.grips[port];
      hand.material=outfit.materials.palm;
    }else mapPart(hand,outfit,'palm',handPaint(hand,grip.userData.firstFinger));
  }
}

// Blend the last rings of the sleeve into the shoulder seam. The cuff
// follows the elbow, while the upper seam stays with the shirt through
// the cast. Work in torso space so a seated lean has the same fit.
function sewShoulder(root,torso,label,side){
  const arm=root.getObjectByName(label+' sleeve'),mesh=arm.children[0];
  const g=mesh.geometry,p=g.attributes.position,normal=g.attributes.normal;
  const rest=p.clone();
  const relative=new T.Quaternion(),twist=new T.Quaternion();
  const up=new T.Vector3(),inward=new T.Vector3(-side,.26,0).normalize();
  const join=new T.Matrix4(),seam=new T.Vector3(),tip=new T.Vector3(),start=new T.Vector3();
  const rows=[0,.103,.402,.71,.924,1],cap=[.126,.363,.591,.776,.94,1],phase=[];
  for(let k=0;k<29;k++)phase.push(new T.Vector3(Math.sin(k*Math.PI/14),0,Math.cos(k*Math.PI/14)));
  const driving=root!==torso;
  const y=driving?.56/.624:1;
  function reset(){
    p.copyArray(rest.array);
    p.needsUpdate=true;
  }
  function pose(){
    if(arm.scale.y<.04)return;
    mesh.updateMatrix();arm.updateMatrix();
    join.multiplyMatrices(arm.matrix,mesh.matrix).invert();
    relative.copy(arm.quaternion);
    if(driving){
      torso.updateMatrix();
      join.multiply(torso.matrix);
      relative.copy(torso.quaternion).invert().multiply(arm.quaternion);
    }
    up.set(0,1,0).applyQuaternion(relative);
    twist.setFromUnitVectors(up,inward).multiply(relative);
    const size=1+(mesh.scale.x-1)*.29;
    // Keep the sleeve cap draped on the shoulder as the forearm
    // reaches forward. The back of the arm moves inside the cloth.
    const weight=driving?Math.min(1,(mesh.scale.x-1)/.261):0;
    const roll=side<0?.12:.006;
    for(let k=0;k<29;k++){
      seam.copy(phase[k]).applyQuaternion(twist);
      for(let j=0;j<6;j++){
        const i=(j+6)*29+k;
        const r=size*(j===5?.65:1);
        const blend=side<0?T.MathUtils.lerp(rows[j],cap[j],weight):rows[j];
        tip.set(.137*side+seam.x*r*.093,((driving?.46:.483)+seam.y*r*.103)*y,seam.z*r*.094).applyMatrix4(join);
        tip.lerpVectors(start.fromBufferAttribute(rest,i),tip,blend);
        tip.y-=weight*roll*(1-blend);
        p.setXYZ(i,tip.x,tip.y,tip.z);
      }
    }
    smoothNormals(p.array,normal.array,g.index.array);
    // The UV seam has two vertices per position. Match their normals
    // so the seam does not show up in the shoulder's moving highlight.
    for(let i=0;i<p.count;i+=29){
      start.fromBufferAttribute(normal,i).add(tip.fromBufferAttribute(normal,i+28)).normalize();
      normal.setXYZ(i,start.x,start.y,start.z);
      normal.setXYZ(i+28,start.x,start.y,start.z);
    }
    // The six cuff rings below the seam stay in their original positions.
    // Shading also depends on adjacent rings, so keep the complete normals.
    uploadRange(p,6*29,6*29);
    normal.needsUpdate=true;
  }
  return {pose,reset};
}

// The seated meshes can also be shared by visiting boats. Take one
// private copy and return to the same rest vertices on every fitting.
function resizeSeated(actor){
  const legs=actor.getObjectByName('Seated legs'),body=actor.getObjectByName('Torso');
  const geometry=legs.geometry=legs.geometry.clone();
  const p=geometry.attributes.position,base=p.array.slice();
  const band=actor.getObjectByName('Wrist band');
  band.material=describe(hazed(new T.MeshStandardMaterial({color:0x232427,roughness:.49})),{crewSurface:'Band'});
  const near=actor.getObjectByName('Throttle sleeve').children[0];
  const far=actor.getObjectByName('Wheel sleeve').children[0];
  function thigh(i,b){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(y<=.798||z>1.051)return;
    const s=x<-.082?-1:1;
    const r=s<0?.662:.631;
    const t=clamp((1.016-z)/(1.016-r),0,1);
    const mid=T.MathUtils.lerp(-.082+s*.105,-.119+s*.291,t);
    const weight=b*smoothstep(y,.798,1.154)*(1-smoothstep(z,.87,1.051));
    const cuff=b*smoothstep(y,.798,.951)*(1-smoothstep(y,.953,1.154));
    const knee=weight*(1-smoothstep(y,1.155,1.295));
    const seat=b*smoothstep(y,1.015,1.204)*smoothstep(z,.53,.793)*(1-smoothstep(z,.885,1.06));
    // Squash the top of the jeans beneath the hem. Taper out before
    // the knee so the cuff, shin and boot keep their original fit.
    const lap=b*smoothstep(z,.68,.84)*(1-smoothstep(z,.94,1.04));
    const tuck=(s<0?-.027:-.035)*weight-s*.035*lap;
    const top=smoothstep(y,1.184,1.349)*lap;
    p.setXYZ(i,x+tuck+(x-mid)*(.305*weight+.174*cuff),y-.015*weight+.017*seat-.067*top,
      z+(s<0?.003:-.057)*weight+(z-r)*.154*knee-.049*cuff);
  }
  return amount=>{
    body.userData.brace=amount;
    p.array.set(base);
    if(amount>0)for(let i=0;i<p.count;i++)thigh(i,amount);
    p.needsUpdate=true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    band.scale.x=band.scale.z=1+.25*amount;
    near.position.y=-.067*amount;
    far.position.y=-.145*amount;
  };
}

function trousers(actor,outfit,driving){
  const short=outfit.id==='biscuit';
  if(driving){
    const legs=actor.getObjectByName('Seated legs');
    // The seated rig batches its canvas and shoes into one painted mesh.
    // Sample each island from the same sheet, preserving the contact patch.
    mapPart(legs,outfit,'pants',(x,y,z)=>{
      const shoe=y<.795;
      const hip=Math.hypot(x+.082,z-1.003);
      const lap=outfit.id==='earl'?.44*smoothstep(y,1.165,1.291)*(1-smoothstep(hip,.24,.424)):0;
      const ao=(1-lap)*(1-.4*clamp((.38-hip)*4.5,0,1))*(.69+.31*smoothstep(y,.61,.68));
      // Unroll around the knee. A flat projection kept sampling one
      // stripe of cloth from the shin to the middle of the thigh.
      const side=x<-.082?-1:1;
      const bend=smoothstep(y,1.061,1.252);
      const across=x-(-.119+side*.291);
      const thigh=(1.14-z)*.607+(1.241-y)*.232;
      const calf=.424+(1.147-y)*1.046+(.572-z)*.32;
      const v=shoe?.836+(.795-y)*.93:clamp(T.MathUtils.lerp(calf,thigh,bend),.013,.814);
      const u=.5+across*1.84-side*smoothstep(z,.638,1.033)*.224+.083*Math.cos(13*z);
      return [u,v,ao];
    });
    return;
  }
  const standing=actor.getObjectByName('Standing'),legs=standing.getObjectByName('Working knees');
  const boots=standing.children.find(o=>o.isMesh&&o!==legs&&o.name!=='Boot contact');
  mapPart(legs,outfit,'pants',(x,y,z,i)=>{
    const ao=1-.26*smoothstep(y,.718,.85)-.21*(1-smoothstep(Math.abs(x),.03,.16));
    const u=i<510?(i%17)/16:clamp(.5+z*2+x*.47,0,1);
    const t=short&&y<.47?.45+(.47-y)*1.09:short?(.846-y)*1.196:(.846-y)*1.105;
    return [u,Math.min(.807,t),ao];
  });
  mapPart(boots,outfit,'shoe',(x,y,z)=>[.62-(z-Math.sign(x)*.112)*1.88,1-y/.174,.32+.68*smoothstep(y,.019,.035)]);
}

// A shadow pass can capture geometry before its hook. Give each live
// joint a fixed low-index mesh instead. The shirt and neck also form
// the silhouette on the water. Grips stay out of that pass entirely.
function silhouette(mesh,low){
  if(mesh.layers.isEnabled(MAIN_DETAIL))return; // The original head already has a silhouette.
  const torso=mesh.name==='Jersey'||mesh.name==='Neck';
  mesh.layers.set(DECK_DETAIL);
  mesh.castShadow=false;
  let copy=mesh.getObjectByName('Crew silhouette');
  if(!copy){
    copy=new T.Mesh(low,mesh.material);
    copy.name='Crew silhouette';
    copy.layers.set(torso?REFLECTED_DETAIL:SHADOW_DETAIL);
    copy.castShadow=true;
    copy.receiveShadow=torso;
    mesh.add(copy);
  }else{
    copy.geometry=low;
    copy.material=mesh.material;
  }
}

// Reuse a joint hierarchy for multiple fittings. Keep the concertina
// knees, wrist band and fingers holding the can on their original joints.
export function bindCrew(actor,live=false){
  const driving=actor.name==='Driver';
  const torso=actor.getObjectByName(driving?'Torso':'Angler torso');
  const head=torso.getObjectByName(driving?'Head':'Angler head');
  const cigar=head.getObjectByName('Cigar');
  const lamp=head.getObjectByName('Cap lamp'),mount=head.getObjectByName('Lamp mount');
  const hands=driving?actor:torso;
  const sides=driving?['Wheel','Throttle']:['Port','Starboard'];
  const base=head.position.clone();
  if(!driving)dressLine(actor);
  const seated=driving?resizeSeated(actor):null;
  const shade=driving?rimShade(actor):null;
  const contact=armContact(hands,torso,sides);
  const perform=live&&!driving?bindTake(actor,head):null;
  if(perform){
    const feet=fitStance(actor),balance=castStance(),cue=actor.userData.castCue;
    cue.balance=balance;
    cue.rest=feet.reset;
    let sea,aim,size;
    cue.brace=(b,mark,radius)=>{
      sea=b;aim=mark;size=radius;
      const cast=cue.phase==='net';
      if(!cast&&cue.phase!=='soak')return;
      const t=cast?cue.elapsed:0;
      const q=cast?1:clamp(cue.elapsed/Math.max(1,cue.wait),0,1);
      cue.blend=smoothstep(q,0,.16)*(1-smoothstep(t,1.28,1.78));
      if(!cue.blend)return;
      balance.solve(actor.userData.outfit,cue.side,bowFrame(q,t),b,carriedMass(radius),mark,cue.ready);
      feet.place(balance,cue.blend);
    };
    cue.grip=j=>placeGrip(balance,j,cue.blend);
    cue.cord=weightedCord;
    cue.world=feet.world;
    cue.gather=gatherWeb;
    // The pose at an exact moment of the throw. A slow frame can then swing
    // and let go of the same web as a fast one. Call now() to leave the crew
    // in their own pose.
    const pose=(t,ready)=>balance.solve(actor.userData.outfit,cue.side,bowFrame(1,t),sea,carriedMass(size),aim,ready);
    cue.at=t=>pose(t,cue.readyAt?.(t));
    cue.now=()=>pose(cue.elapsed,cue.ready);
    cue.recall=(t,out,rows,cols,world)=>{
      cue.at(t);gatherWeb(balance,out,rows,cols,world);cue.now();
    };
  }
  const seams=sides.map((name,i)=>sewShoulder(hands,torso,name,i?1:-1));
  function hideOriginal(){
    // Keep low-detail heads in the water and sun passes.
    for(const child of head.children)if(child!==cigar)child.traverse(o=>{
      if(o.layers.mask!==(1<<REFLECTED_DETAIL)&&(o.isMesh||o.isPoints))o.visible=false;
    });
    for(const child of torso.children)if(child.isMesh&&!child.name.endsWith(' forearm'))child.visible=false;
  }
  const focus=new T.Vector3(),levels=[];
  let portrait,shirt,lids,jaw,rope,rivets,glassesOn,cappedOn,far=false,lightHair=false,showProps=true;
  function detail(camera,height){
    // Project a 30 cm head onto the current drawing buffer. A margin on
    // both sides of the transition stops waves from toggling it each frame.
    let pixels=Infinity;
    if(camera&&height){
      focus.setFromMatrixPosition(head.matrixWorld);
      pixels=height*.15*camera.projectionMatrix.elements[5]/focus.distanceTo(camera.position);
    }
    // The hair cards can use their smaller index buffers while the face,
    // mustache, cap, shirt and grip still need their close-up contours.
    const next=pixels<(far?118:96),hair=pixels<(lightHair?156:128);
    // The glowing tip and cap lamp still read at normal phone zoom.
    showProps=pixels>=(showProps?52:64);
    if(next===far&&hair===lightHair)return;
    far=next;lightHair=hair;
    for(const [mesh,near,low,locks] of levels)mesh.geometry=(locks?hair:far)?low:near;
    if(rope)rope.visible=!next;
    rivets.visible=!next&&glassesOn;
  }
  function animate(t,amount,camera,height,covered=false){
    if(!portrait||!actor.visible)return;
    detail(camera,height);
    for(const seam of seams)seam.pose();
    shade?.();
    contact.pose(shirt);
    const id=actor.userData.outfit;
    const take=perform?.(id);
    const aperture=Number.isFinite(amount)?amount:take?.jaw??opening(id,t,driving);
    if(jaw)poseJaw(jaw,aperture);
    if(cigar){
      cigar.visible=live&&id==='earl'&&showProps;
      // Earl's lower lip drops 9 mm from the closed pose to his grin.
      if(cigar.visible)cigar.position.y=.075-.009*clamp(aperture,0,1);
    }
    if(lamp&&mount)lamp.visible=mount.visible=live&&cappedOn&&id!=='biscuit'&&showProps&&lighting.night.value>.12;
    if(!lids?.morphTargetInfluences?.length)return;
    const blink=far?0:closure(id,t,driving)*(1-(take?.watch||0));
    // Draw them behind a loading cover too, or their shader links at the first
    // blink and stops the page.
    lids.visible=covered||blink>.01;
    lids.morphTargetInfluences[0]=blink;
  }
  function eyewear(visible){
    if(glassesOn===visible)return;
    glassesOn=visible;
    for(const name of shades)portrait.getObjectByName(name).visible=visible&&(!far||name!=='Rivets');
  }
  function headwear(on){
    if(cappedOn===on)return;
    cappedOn=on;
    const cap=portrait.getObjectByName('Cap');
    if(cap)cap.visible=on;
    const fringe=portrait.getObjectByName('Fringe');
    if(fringe)fringe.visible=!on;
  }
  function fit(outfit,glasses=false,capped=true){
    const shape=cut(outfit.id);
    if(portrait){head.remove(portrait);torso.remove(shirt)}
    else hideOriginal();
    portrait=outfit.head.clone();shirt=outfit.body.clone();
    head.add(portrait);torso.add(shirt);
    far=lightHair=false;showProps=true;levels.length=0;
    glassesOn=cappedOn=undefined;
    rope=shirt.getObjectByName('Rope');
    rivets=portrait.getObjectByName('Rivets');
    lids=portrait.getObjectByName('Lids');
    jaw=portrait.getObjectByName('Cheeks');
    head.position.copy(base);head.position.y+=shape.jaw;
    if(cigar){
      cigar.visible=live&&outfit.id==='earl';
      cigar.scale.setScalar(.76);
      cigar.position.set(-.016,.075,-.103);
    }
    if(lamp&&mount){
      // Clip beneath Earl's bill or on the front strap of Slick's
      // backwards cap. Biscuit has no cap to carry a lamp.
      const front=outfit.id==='earl';
      mount.position.set(0,front?.184:.188,front?-.172:-.092);
      lamp.position.copy(mount.position);lamp.position.z-=.011;
      lamp.visible=mount.visible=false;
    }
    if(driving){
      // The cotton gathers above a seated lap. Keep the collar at the
      // same joint while the lower edge rides up over the thighs.
      shirt.position.y=.102*shape.build/.474;
      shirt.scale.y=(.56-shirt.position.y)/.624;
    }
    contact.bind(shirt);
    eyewear(glasses);
    headwear(capped);
    for(const seam of seams)seam.reset();
    if(seated)seated(shape.build/.474);
    for(const side of sides)sleeves(hands,side,outfit,shape);
    trousers(actor,outfit,driving);
    const {distant}=outfit;
    actor.traverse(part=>{
      const low=distant.get(part.geometry);
      if(!low)return;
      levels.push([part,part.geometry,low,wear[part.name]==='locks']);
      if(live||!part.castShadow)return;
      // The separate studio uses the node renderer and swaps grips
      // mid-take. Preserve whichever hand is currently on the wheel.
      let saved;
      part.onBeforeShadow=()=>{
        saved=part.geometry;
        part.geometry=distant.get(saved)||saved;
      };
      part.onAfterShadow=()=>{part.geometry=saved};
    });
    if(live)for(const [mesh,,low] of levels)silhouette(mesh,low);
    actor.userData.outfit=outfit.id;
  }
  return {fit,eyewear,headwear,animate};
}

// The fleet borrows the original boat when a player first arrives or
// reaches for a net. Capture only the affected groups before fitting.
// Heads, legs and hands get replacement meshes. Sleeve seams deform
// in place, and each visiting arm gets its own skin in armSkin().
function visitingParts(boat,selected){
  const parts=new Map();
  for(const [actor] of selected){
    const source=boat.getObjectByName(actor);
    const stock=source.clone();
    stock.traverse(part=>{
      if(part.isMesh&&part.parent?.name.endsWith(' sleeve'))part.geometry=part.geometry.clone();
    });
    parts.set(source,stock);
    if(actor==='Driver'){
      const dash=boat.getObjectByName('Helm panel');
      if(dash)parts.set(dash,dash.clone());
    }
  }
  return parts;
}

// Only the isolated benchmark can request the full files on a phone.
// Normal play chooses once from the release and browser capabilities.
export function crewFiles(requested,env=globalThis){
  const pointer=env.matchMedia?.('(pointer:coarse)');
  if(requested==='full'||!pointer||typeof env.Worker!=='function'||typeof env.DecompressionStream!=='function'||
    !env.document?.querySelector('meta[name="crew-mobile"][content="balanced"]'))return 'full';
  return pointer.matches?'balanced':'desktop';
}

export const clothesAtlas=url=>url.replace(/\/mobile\/(\w+-shirt(?:-n)?\.webp)$/,'/$1');

async function outfits(unique,loader,variant){
  const decoder=variant!=='full'?crewDecoder(loader.manager.abortController.signal):null;
  // The helm camera is close enough on a large screen to show the weave
  // of the clothes. Heads look the same from the small atlas.
  if(variant==='desktop')loader.manager.setURLModifier(clothesAtlas);
  let fits;
  try{
    const files=decoder?await phoneModels(unique,decoder,loader.manager.abortController.signal):null;
    if(files)loader.setMeshoptDecoder(decoder);
    fits=await Promise.all(unique.map(id=>loadOutfit(id,loader,files)));
  }catch(error){
    loader.manager?.abortController.abort();
    throw error;
  }finally{decoder?.dispose()}
  // The preview studio has its own fill. Under the game's canopy use
  // a little more light reflected from the deck during the day.
  for(const outfit of fits){
    const deckFill=material=>describe(material,{deckFill:true});
    for(const root of [outfit.head,outfit.body])root.traverse(o=>{if(o.isMesh)deckFill(o.material)});
    for(const material of Object.values(outfit.materials))deckFill(material);
  }
  return fits;
}

export async function loadCrew(options,loader=crewLoader(),variant=crewFiles()){
  const roles=[['Driver',crewChoice(options,'skipper')],['Angler',crewChoice(options,'angler')]];
  const view=options.get('crewView');
  const role=view==='drive'?1:view==='cast'?2:0;
  const entry=role&&options.has('solo')&&!options.has('tide')&&!options.has('nightwatch')&&
    crewNames.includes(roles[role-1][1])?role:0;
  const selected=roles.filter(([,name])=>name);
  const unique=[...new Set(selected.map(([,name])=>name))];
  const fits=await outfits(unique,loader,variant);
  return (boat,fleet=false)=>{
    const visitors=fleet?visitingParts(boat,selected):undefined;
    const glasses=options.get('shades')==='1',capped=options.get('cap')!=='0';
    const active=selected.map(([actor,id])=>{
      const rig=bindCrew(boat.getObjectByName(actor),true);
      rig.fit(fits[unique.indexOf(id)],glasses,capped);
      return rig;
    });
    // Biscuit borrows Slick's joints for the storm. Keep the third outfit
    // out of startup and never override a player-selected crew.
    let guest,waiting,aboard=false;
    const pictures=()=>[guest?.head,guest?.body].flatMap(root=>{
      const maps=[];
      root?.traverse(o=>{if(o.isMesh)maps.push([o.material.map],[o.material.normalMap,'#8080ff'])});
      return maps.filter(([map])=>map);
    });
    const cameo=options.has('paper')&&!options.has('angler')&&!options.has('skipper')?{
      prepare(){
        if(waiting)return;
        const compact=typeof Worker==='function'&&typeof DecompressionStream==='function'&&
          document.querySelector('meta[name="crew-mobile"][content="balanced"]');
        waiting=outfits(['biscuit'],crewLoader(),compact?'balanced':'full')
          .then(([outfit])=>{guest=outfit}).catch(()=>{}); // Slick can ride in if the transfer fails.
      },
      show(on){
        if(!guest||on===aboard)return;
        active[1].fit(on?guest:fits[1],glasses,capped);
        aboard=on;
      },
      // Only the film's storm shows Biscuit. Free his pictures, about 13 MB of
      // graphics memory, until another film.
      rest(){
        if(aboard)return;
        for(const [map,color] of pictures())letGo(map,color);
      },
      wake(){
        for(const [map] of pictures())bringBack(map);
      }
    }:null;
    return {
      visitors,entry,cameo,frameCast:roles[1][1]?castCamera():null,
      titleShades:roles[0][1]==='earl'&&!options.has('shades')?on=>active[0].eyewear(on):null,
      update(time,camera,height,covered){for(const rig of active)rig.animate(time,undefined,camera,height,covered)},
      label(index){
        const name=roles[index-1]?.[1];
        return crewNames.includes(name)?crewLabels[name]:undefined;
      }
    };
  };
}
