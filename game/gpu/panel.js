import {LinearSRGBColorSpace,NoToneMapping,SRGBColorSpace,TSL,WebGPURenderer} from 'three/webgpu';
import {abandonLinks,dropShaders} from './device.js';
import {gatherPrograms as gather} from './gather.js';

// Unlike the world, the helm reuses its canvas and GL context. Let Three's
// outstanding polls run once with the links abandoned. Then give the next
// renderer the driver's original query, free of both old wrappers.
const draining=new WeakMap();
export function gatherPrograms(renderer){
  const {backend,domElement:canvas}=renderer;
  if(!backend.parallel)return gather(renderer);
  const {gl}=backend,query=gl.getProgramParameter;
  abandonLinks(backend,canvas);
  const batch=gather(renderer);
  canvas.addEventListener('webglcontextlost',()=>{
    // Latch the loss even if the next group hasn't started yet.
    if(!batch.lost)return;
    draining.set(canvas,new Promise(resolve=>requestAnimationFrame(resolve)).then(()=>{
      gl.getProgramParameter=query;
      draining.delete(canvas);
    }));
  },{once:true});
  return batch;
}

// Shade the molded ABS and cloudy lenses in the helm's existing fragment
// pass. The wipe runs across neighboring windows in instrument space. Salt
// collects against the individual seams and leaves the gear legend clear.
function pilotPlastic(node){
  const {abs,attribute,dot,floor,fract,length,materialColor,max,mix,positionGeometry,sin,smoothstep,vec2,vec3}=TSL;
  const surface=attribute('pilotSurface','vec3');
  const edge=abs(surface.xy.mul(2).sub(1));
  const seam=smoothstep(.72,.99,max(edge.x,edge.y));
  const lens=smoothstep(0,.5,surface.z),letter=smoothstep(.6,1,surface.z);
  const p=positionGeometry.xy;
  const grain=fract(fract(dot(floor(p.mul(1.4)),vec2(.06711,.00583))).mul(52.982));
  // A soft diagonal thumb wipe across the top, broken up by dried spray.
  const dy=p.y.sub(79);
  const wipe=length(vec2(p.x.sub(6).add(dy.mul(.55)).mul(.046),dy.mul(.082)));
  const patches=sin(p.x.mul(.27).add(sin(p.y.mul(.54)))).mul(.24).add(.53,sin(p.y.mul(.13).sub(p.x.mul(.39))).mul(.17));
  const smudge=smoothstep(.08,1.16,wipe).oneMinus().mul(.7).add(patches.mul(.32));
  const salt=seam.mul(grain.mul(.45).add(.09),patches).add(smoothstep(.966,1,grain).mul(.22));
  const film=salt.mul(.22).add(smudge.mul(.032)).mul(letter.mul(-.76).add(1));
  node.colorNode=mix(materialColor.rgb,vec3(.53,.62,.63),film);
  node.specularNode=vec3(.020,.026,.028).mul(lens.add(.65),smudge.add(.6),salt.mul(-.6).add(1));
  node.shininessNode=mix(9,32,smudge).mul(lens.mul(.45).add(.72));
}

// Keep the center of the backlit text clear. Only the perimeter and
// nearby chrome catch the soft green or red spill.
function pilotHalo(node,kind){
  const {abs,length,materialOpacity,max,smoothstep,uv,vec2}=TSL;
  const p=abs(uv().sub(.5));
  const d=kind==='wheel'?length(p.mul(48)):
    length(max(p.mul(vec2(98,76)).sub(vec2(18,8)),vec2(0)));
  const inside=kind==='wheel'?1:smoothstep(0,3.5,d);
  const fade=smoothstep(1,kind==='wheel'?24:30,d).oneMinus();
  node.opacityNode=materialOpacity.mul(inside,fade,kind==='wheel'?fade:fade.mul(.42).add(.58));
}

// This strip has no HDR effects. Encode each fitting as it draws
// to avoid an extra multisampled half-float buffer and full-strip pass.
export function paintHelm(renderer,frame){
  const finishes=new Map();
  const color=TSL.renderOutput(TSL.output,NoToneMapping,SRGBColorSpace);
  frame.traverse(mesh=>{
    if(!mesh.isMesh||mesh.material.isNodeMaterial)return;
    const source=mesh.material;
    let node=finishes.get(source);
    if(!node){
      node=renderer.library.fromMaterial(source);
      if(source.userData.pilotPlastic)pilotPlastic(node);
      if(source.userData.pilotGlow)pilotHalo(node,source.userData.pilotGlow);
      node.outputNode=color;
      finishes.set(source,node);
    }
    mesh.material=node;
  });
}

// The optional instrument strip must survive a change of world device.
// Use the shared GL backend on a separate low-power, transparent canvas
// so opening the helm never requests a second WebGPU adapter.
export async function openHelm(canvas){
  if(draining.has(canvas))await draining.get(canvas);
  // Three multiplies the canvas's own size by the pixel ratio. A canvas
  // that is reopened after a loss already has its full size.
  canvas.width=canvas.height=1;
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
  if(!context)return null;
  const renderer=new WebGPURenderer({canvas,context,forceWebGL:true,alpha:true,antialias:true});
  // gatherPrograms defers stage creation. This canvas needs the same
  // link-time compile and release as the world, even after a restore.
  dropShaders(renderer.backend);
  await renderer.init();
  renderer.outputColorSpace=LinearSRGBColorSpace;
  renderer.setClearColor(0,0);
  renderer.setPixelRatio(Math.min(2,Math.max(1.5,window.devicePixelRatio||1)));
  return renderer;
}
