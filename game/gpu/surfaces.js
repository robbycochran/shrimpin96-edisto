// Material layer shared by the comparison rig and every visiting deck.
// Copy references to the live paint and uniform slots so repainting a boat
// doesn't require a new program. Retain the geometry and instance batches.
import {stockroom} from '../boats.js';
import * as T from 'three/webgpu';
import {abs,attribute,dot,float,texture,dFdx,dFdy,length,max,mix,smoothstep,positionView,positionViewDirection,normalView,normalWorld,
  diffuseColor,materialRoughness,vec3,Fn,mat4,materialColor,normalLocal,positionLocal,transformNormal,vec4} from 'three/tsl';
import {DECK_DETAIL} from '../mirror.js';
import {lighting} from '../sky.js';
import {isHazed} from '../air.js';
import {traitsOf} from '../finishes.js';
import {lens} from '../whaler-fittings.js';
import {clearAir,marineAir,link} from './air.js';
import {castMesh,fishSkin} from './catch.js';
import {crushed,frost,shadeOnIce} from './ice.js';
import {cloth,skin} from './cloth.js';
import {portrait} from './portrait.js';
import {apron,pointSlipway,parking,riprap,slipway} from './lots.js';
import {coastalDetails,visibility} from './details.js';
import {lotMask,lotPlacement} from './houses.js';
import {finish,deckLight,trailerFinish} from './finishes.js';
import {alike,sharePaint} from './alike.js';
import {flesh} from './flesh.js';
import {placeLimber} from './limber.js';
import {InstancedBufferGeometry,InstancedInterleavedBuffer,InterleavedBufferAttribute,Mesh} from 'three/webgpu';

// Use geometry attributes so Three can build this graph once per layout.
// An InstancedMesh node closes over one object's transform buffer and
// therefore requires a fresh node build even for otherwise identical rows.
export const placeRow=Fn(()=>{
  const frame=mat4(attribute('axis0','vec4'),attribute('axis1','vec4'),
    attribute('axis2','vec4'),attribute('axis3','vec4'));
  normalLocal.assign(transformNormal(normalLocal,frame));
  return frame.mul(vec4(positionLocal,1)).xyz;
})();

// Instance color and vertex color are separate multipliers in Three.
// Preserve the source's vertexColors flag and its optional alpha channel.
const tint=vec4(attribute('rowTone','vec3'),1);
const rowPaint=materialColor.mul(tint);
export function tintRow(material){
  material.colorNode=material.colorNode?vec4(material.colorNode).mul(tint):rowPaint;
}

// The source owns transforms, tide, culling and disposal. The render-only
// view shares its vertex arrays and the same live instance matrix storage.
const rows=new WeakMap();
export function sceneryView(object){
  let entry=rows.get(object);
  if(!entry){
    const src=object.geometry;
    const g=new InstancedBufferGeometry();
    for(const [name,a] of Object.entries(src.attributes))g.setAttribute(name,a);
    g.setIndex(src.index);
    g.drawRange=src.drawRange;
    const stream=new InstancedInterleavedBuffer(object.instanceMatrix.array,16);
    for(let i=0;i<4;i++)g.setAttribute('axis'+i,new InterleavedBufferAttribute(stream,4,i*4));
    const {flex}=object.userData;
    if(flex)for(let i=0;i<2;i++)g.setAttribute('flex'+i,new InterleavedBufferAttribute(flex,4,i*4));
    const view=new Mesh(g,object.material);
    view.matrixWorldAutoUpdate=false;
    view.matrixWorld=object.matrixWorld;
    view.name=object.name;
    view.userData=object.userData;
    // It has no parent of its own. See partOf in gather.js.
    view.source=object;
    entry={view,stream};
    rows.set(object,entry);
    function release(){
      object.removeEventListener('dispose',release);
      rows.delete(object);
      g.dispose();
    }
    object.addEventListener('dispose',release);
  }
  const {view,stream}=entry;
  // setColorAt can allocate the color stream after the first draw.
  const tone=view.geometry.getAttribute('rowTone');
  if(object.instanceColor){
    if(tone!==object.instanceColor)view.geometry.setAttribute('rowTone',object.instanceColor);
  }else if(tone)view.geometry.deleteAttribute('rowTone');
  view.geometry.instanceCount=object.count;
  view.receiveShadow=object.receiveShadow;
  if(entry.version!==object.instanceMatrix.version){
    entry.version=object.instanceMatrix.version;
    stream.needsUpdate=true;
  }
  return view;
}

// These nodes read the current geometry. Reusing both accessors lets
// boats and docks with the same layout share one compiled program.
const packed=attribute('surface','vec2');
const roughness=packed.x,metalness=packed.y;
const night=link(lighting.night);
function bounce(mat,roof,deckFill=false){
  const light=roof?deckLight():null;
  mat.setupLightingModel=function(){
    const model=new T.PhysicalLightingModel();
    const fill=model.indirect.bind(model);
    model.indirect=builder=>{
      fill(builder);
      const indirect=builder.context.reflectedLight.indirectDiffuse;
      if(light)indirect.mulAssign(light);
      else{
        const day=deckFill?vec3(.388,.341,.278):vec3(.109,.103,.09);
        const color=mix(day,vec3(.082,.068,.054),night);
        indirect.addAssign(diffuseColor.rgb.mul(normalWorld.y.mul(-.22).add(.78),color));
      }
    };
    return model;
  };
}

const local=['localhost','127.0.0.1','[::1]'].includes(globalThis.location?.hostname);
// Fidelity's looks finish a material here. See fidelity.js.
let dress;
export const dressWith=fn=>{dress=fn};
export function surfaces(warn=local?console.warn:null){
  const known=new WeakMap(),byLayout=new WeakMap();
  const inspected=warn?new WeakSet():null;
  const sea=clearAir(),marine=marineAir();
  const withUV=1,withPalette=2,withRow=4,withTone=8,withFlex=16;
  function convert(source,geo){
    if(source.isNodeMaterial)return source;
    if(inspected&&!inspected.has(source)){
      inspected.add(source);
      if(source.onBeforeCompile!==T.Material.prototype.onBeforeCompile&&!traitsOf(source)&&!source.userData.hazeRange&&!geo.getAttribute('surface')){
        warn('Missing shared material descriptor for '+(source.name||source.type)+' (onBeforeCompile)');
      }
    }
    const net=traitsOf(source)?.castMesh;
    if(!net&&!source.isMeshStandardMaterial&&!source.isMeshBasicMaterial)return source;
    const placement=geo.isInstancedBufferGeometry&&lotPlacement(geo);
    const variant=(geo.getAttribute('uv')?withUV:0)|(geo.getAttribute('surface')?withPalette:0)|
      (geo.getAttribute('axis0')?withRow|(geo.getAttribute('rowTone')?withTone:0)|(geo.getAttribute('flex0')?withFlex:0):0);
    // Each shore owns an independent table of visible placements.
    if(placement&&!byLayout.has(placement))byLayout.set(placement,new WeakMap());
    const cache=placement?byLayout.get(placement):known;
    let variants=cache.get(source);
    if(!variants){
      variants=[];
      cache.set(source,variants);
      // Tile eviction and boat changes continue to dispose the source.
      const release=()=>{
        source.removeEventListener('dispose',release);
        cache.delete(source);
        for(const entry of variants)entry?.material.dispose();
      };
      source.addEventListener('dispose',release);
    }
    const current=variants[variant];
    if(current&&current.version===source.version){
      const m=current.material;
      m.opacity=source.opacity;
      if(source.isMeshStandardMaterial)m.emissiveIntensity=source.emissiveIntensity;
      return m;
    }
    current?.material.dispose();
    if(net){
      const material=castMesh(net);
      variants[variant]={material,version:source.version};
      return material;
    }
    const lit=!!source.isMeshStandardMaterial;
    const m=source.isMeshPhysicalMaterial?new T.MeshPhysicalNodeMaterial():lit?new T.MeshStandardNodeMaterial():new T.MeshBasicNodeMaterial();
    // Material.copy would clone textures and lose uniforms changed by the UI.
    for(const key of ['color','map','side','name','vertexColors','opacity','transparent','alphaTest','alphaMap',
      'depthWrite','depthTest','polygonOffset','polygonOffsetFactor','polygonOffsetUnits','forceSinglePass',
      'roughness','metalness','clearcoat','clearcoatRoughness','envMapIntensity','emissive','emissiveIntensity','blending','toneMapped','visible',
      'bumpMap','bumpScale','normalMap','normalScale','roughnessMap','metalnessMap','emissiveMap',
      'depthFunc','alphaToCoverage','premultipliedAlpha','shadowSide','colorWrite']){
      if(key in source&&key in m)m[key]=source[key];
    }
    if(!(variant&withUV)){
      m.map=m.alphaMap=null;
      if(lit)m.bumpMap=m.normalMap=m.emissiveMap=m.roughnessMap=m.metalnessMap=null;
    }
    variants[variant]={material:m,version:source.version};
    const info=traitsOf(source);
    visibility(m,info,source.userData.hazeRange);
    if(info)coastalDetails(m,info);
    m.fog=source.fog;
    if(source.fog&&lit&&(info?.finish||isHazed(source))){
      m.fog=false;
      m.outputNode=info?.finish?marine:sea;
    }
    if(placement){
      m.positionNode=placement;
      const mask=lotMask(geo);
      if(mask)m.maskNode=mask;
    }
    if(variant&withRow)m.positionNode=variant&withFlex?placeLimber:placeRow;
    if(!lit){
      if(variant&withTone)tintRow(m);
      return m;
    }
    if(variant&withPalette){
      m.roughnessNode=roughness;
      m.metalnessNode=metalness;
    }
    if(info?.fish)fishSkin(m,info.fish);
    if(info?.flesh)flesh(m,info.flesh,variant&withFlex,info.inside,info.bed&&shadeOnIce(m,info.bed),info.flesh==='fish'?info.fish.flatFish:null);
    if(info?.frost)frost(m,info.frost);
    if(info?.crushed)crushed(m,info.crushed);
    if(info?.slab)slipway(m,info.slab);
    if(info?.ramp)pointSlipway(m,info.ramp);
    if(info?.riprap)riprap(m,info.riprap);
    if(info?.parking)parking(m,info.parking);
    if(info?.apron)apron(m,info.apron);
    if(info?.finish)finish(m,info);
    if(info?.trailer)trailerFinish(m,info.trailer);
    if(info?.cloth)cloth(m,source,info);
    if(info?.crewSurface)portrait(m,info.crewSurface,info.centers);
    if(info?.skin)skin(m,info.skin==='face');
    if(source.userData.deck&&info?.covered)bounce(m,true);
    else if(info?.clothBounce||info?.print||info?.skin==='face')bounce(m,null,info.deckFill);
    if(info?.glass){
      const span=max(length(dFdx(positionView)),length(dFdy(positionView)));
      m.roughnessNode=mix(materialRoughness,.49,smoothstep(.12,1.1,span));
    }
    if(source.name===lens.name)lightLens(m);
    if(variant&withTone)tintRow(m);
    dress?.(m,info,source,!!(variant&withUV),!placement);
    if(source.name!==lens.name)sharePaint(m,roughness,metalness);
    alike(m,source.name!==lens.name&&!info?.fish);
    return m;
  }
  return convert;
}

// The colored band of a running light is the lamp. Its pigment glows after
// dark, hottest where it faces the eye. No extra draw, on any boat.
const facing=abs(dot(normalView,positionViewDirection));
function lightLens(m){
  m.emissiveNode=attribute('color','vec3').mul(facing.mul(.9).add(.75),night);
}

// Three shares a depth material across shadow casters. Changing its alpha
// test from zero to a threshold and back invalidates the material version
// for the entire pass. The perforated shrimp basket needs both cutouts.
// Attach the same threshold to its color and shadow nodes before cloning
// visitor decks or drawing the first shadow. Leave complex masks alone.
export function prepareDeck(model,convert=surfaces()){
  // Every hull hangs up the same basket. Give them all one material.
  const cut=new Map();
  function prepare(o){
    const m=o.material;
    if(cut.has(m)){o.material=cut.get(m);return}
    if(!o.castShadow||!m?.isMeshStandardMaterial||m.isNodeMaterial||!m.map||
       m.alphaTest<=0||m.alphaMap||m.opacity!==1||m.transparent||m.alphaToCoverage)return;
    const paint=convert(m,o.geometry);
    if(!paint.map||paint.maskNode||paint.colorNode)return;
    paint.alphaTestNode=float(m.alphaTest);
    paint.maskShadowNode=texture(paint.map).a.greaterThan(paint.alphaTestNode);
    paint.alphaTest=0;
    cut.set(m,paint);
    o.material=paint;
  }
  model.traverse(prepare);
  stockroom.get(model)?.settle(part=>part.traverse(prepare));
}

// Most of each fitting is below the rail or behind its occupant in the
// oblique mirror. Keep the silhouette, lettering, windshield and moving
// tackle on the water. Assign once before the fleet clones the parts.
export function prepareReflection(model){
  function fitting(o){
    if(o.isMesh&&o.layers.mask===1)o.layers.set(DECK_DETAIL);
  }
  for(const name of ['Helm panel','Deck gear','Wheel hand','Throttle hand',
                     'Port grip','Starboard grip','Wrist band']){
    // Each hull has a set of deck gear.
    for(const part of model.getObjectsByProperty('name',name))part.traverse(fitting);
  }
  // Fit out a hull that is built later the same way.
  stockroom.get(model)?.settle((part,{name})=>{
    if(name==='Helm panel')part.traverse(fitting);
    for(const gear of part.getObjectsByProperty('name','Deck gear'))gear.traverse(fitting);
  });
}

// Both drawing and background compilation must see the same instance
// attributes. compileAsync doesn't call the render-object hook below.
export function drawView(object,source){
  if(object.isInstancedMesh&&(object.userData?.shoreBatch||object.userData?.flex)&&!source.isNodeMaterial&&
     (source.isMeshStandardMaterial||source.isMeshBasicMaterial))return sceneryView(object);
  return object;
}

// Keep one gameplay scene. Shader passes and Three's own shadow and
// post-processing materials are already nodes. Regular mesh materials
// get a cached graph for each layout they actually appear on.
export function paintScene(renderer){
  const materialFor=surfaces();
  renderer.setRenderObjectFunction((object,scene,camera,geometry,source,group,lights,clipping,pass)=>{
    // A worker can still be preparing a sculpt. Skip empty batches
    // before Three allocates attributes, matrices or a pipeline.
    if(geometry.drawRange.count===0)return;
    // WebGPU can set up a detached launch sample with no vertices.
    if((object.count===0||geometry.instanceCount===0)&&!object.userData?.menuSample)return;
    if(object.selectShore&&!object.selectShore(camera))return;
    const view=drawView(object,source);
    if(view!==object)geometry=view.geometry;
    renderer.renderObject(view,scene,camera,geometry,materialFor(source,geometry),group,lights,clipping,pass);
  });
  return materialFor;
}
