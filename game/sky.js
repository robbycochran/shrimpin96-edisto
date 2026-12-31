import * as T from 'three';
import {viewLayers} from './mirror.js';
import {randomSeed} from './math.js';
import {shadeAt} from './marsh-weather.js';
import {sunshine,air} from './air.js';
export {sunshine};

// Artistic lighting studies, independent of the simulation clock. Azimuth is
// relative to the channel. The evening cloud bank is its own weather study.
const skies=[
  // name, azimuth, elevation, warmth, clouds, key colour, key, sky fill, haze
  ['Sunrise',2.265,.076,1,.32,0xffab5c,4.15,.78,0xe3ad8a],
  ['Early morning',2.202,.107,.39,.16,0xffcf8c,4.12,1.08,0xc9d9e3],
  ['Clear day',2.67,.372,0,.075,0xffecd2,3.75,1.32,0xc3deed],
  ['Evening',-2.242,.098,.79,1,0xffbd70,3.15,.76,0xe7bd9b],
  ['Night',.21,.135,.08,.25,0x99caff,.25,.178,0x18324b]
];
// Fidelity's storm shadow follows the weather from here. See squall-shade.js.
let squall;
export const squallLight=follow=>{squall=follow};
// Its rain can start at a sheet's edge. See rain-sheet.js.
let falling;
export const rainWith=find=>{falling=find};
// Only the moving sky provides a cloud field. Leave the other skies
// independent of its imports, texture and shader code.
export let cloudLight;
export const shoreMask={value:null};
export const lighting={
  // The bow lamp on banks and far water: its place, its level direction, and how
  // much of its long throw is on. It drops to none while it works a bait pole.
  headlight:{value:new T.Vector4(0,0,0,-1)},lampReach:{value:0},
  // Optical depths per metre, layer height and bow intensity.
  marshAir:{value:new T.Vector4()},cloudDrift:{value:new T.Vector3()},
  breeze:{value:new T.Vector4()},marshWind:{value:new T.Vector4()},
  marshSeason:{value:.8},
  // Creek color and density around a submerged lens. Zero in open air.
  murk:{value:new T.Vector4(0,0,0,0)},
  fuel:{value:new T.Vector4(0,0,0,0)},
  // The true sun, also below the horizon, and the clouds painted on the dome.
  solar:{value:new T.Vector3()},clouds:{value:0},
  ...air,frontStrength:{value:0},frontBand:{value:new T.Vector4()},flash:{value:0},gusts:{value:0},
  wetDeck:{value:0},seaState:{value:new T.Vector3()},
  // How the water mirrors the sky from steep to grazing. Falloff and gain for
  // smooth water, then for chop. See waterSheen.
  sheen:{value:new T.Vector4(7.25,.88,6.25,.61)},
  // Strength of the sun or moon on the boat, past trees and clouds.
  direct:{value:0},
  // One while Fidelity's deck strips are fitted.
  deckStrips:{value:0},
  boltPos:{value:new T.Vector3()},vortex:{value:new T.Vector4()},
  shadows:{value:null},canopyOrigin:{value:new T.Vector2()}
};

// By day the lit silt outshines the sky beside the boat, so the water there
// reads olive. Under a low sun the silt is dark and the sky is most of the
// light there is. Let the water mirror more of it then, and through the night.
const highSun=new T.Vector4(7.25,.88,6.25,.61),lowSun=new T.Vector4(4.5,.933,4.1,.674);
export function waterSheen(elevation,out=new T.Vector4()){
  return out.lerpVectors(lowSun,highSun,T.MathUtils.smoothstep(elevation,8,26));
}

function cloudNoise() {
  const rand=randomSeed(2263);
  const pixels=Uint8Array.from({length:256*256},()=>rand()*256);
  const noise=new T.DataTexture(pixels,256,256,T.RedFormat);
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.minFilter=noise.magFilter=T.LinearFilter; noise.needsUpdate=true;
  return noise;
}

// Bake the HDR environment once per light change, including cloud scattering.
// The same sky is reflected by the water, stainless tubing and gel coat.
export function lightScene(renderer,scene,sky) {
  const Target=sky.CubeRenderTarget;
  const size=sky.resolution??(matchMedia('(pointer:coarse)').matches?320:640);
  const options=sky.prepare?
    {type:T.HalfFloatType,generateMipmaps:false,minFilter:T.LinearFilter,depthBuffer:false}:
    {type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter};
  const cube=new Target(size,options);
  const eye=new T.CubeCamera(.1,10,cube), backdrop=new T.Scene();
  backdrop.userData.kept=true;
  const {clouds,solar}=lighting,moon={value:new T.Vector3()};
  const moving=sky.prepare?.(renderer,eye,backdrop,new Target(size,options));
  cloudLight=moving?.light;
  const uniforms={...lighting,moon,tex:{value:moving?null:cloudNoise()}};
  const mat=sky.material(uniforms);
  const {gather}=sky;
  backdrop.add(new T.Mesh(new T.BoxGeometry(2,2,2),mat));
  const lights=sky.nightLights?.(uniforms,cube.texture);
  if(lights)scene.add(lights.mesh);
  scene.background=cube.texture;
  scene.environment=moving?.environment??cube.texture;
  scene.fog=new T.FogExp2(0xd6e2df,.00268);
  const fill=new T.HemisphereLight(0xc2dcff,0x6388a6);
  const bounce=new T.DirectionalLight(0xbddaff);
  bounce.position.set(5,2.4,7);
  const daylight=bounce.color.clone(),outside=bounce.position.clone();
  const softbox=new T.Color(0xffe6bf),keyPosition=new T.Vector3(),up=new T.Vector3(0,1,0);
  scene.add(fill,bounce);
  const sun=new T.DirectionalLight();
  sun.castShadow=true;
  cloudLight?.attach(sun);
  // Both eyes use the same shadow camera. In r187 the node renderer
  // tracks updates by eye, so request one fresh map per scene update.
  // The first pass to need it (mirror or main) consumes the request.
  sun.shadow.autoUpdate=false;
  Object.assign(sun.shadow.camera,{left:-8,right:8,top:8,bottom:-8,near:4,far:38});
  // Three's node renderer otherwise borrows the first eye's layers.
  // At rest the water can reuse its previous frame, making that eye
  // alternate. Always shade the deck with one moving cap per person.
  viewLayers(sun.shadow.camera,'shadow');
  sun.shadow.camera.updateProjectionMatrix();
  const full=matchMedia("(pointer:coarse)").matches?512:1024;
  sun.shadow.mapSize.setScalar(full);sun.shadow.bias=-.00032;
  // Clear two blurred texels on a deck under a low winter sun. They are
  // 16 mm wide here and 31 mm on a phone. Less leaves bands on flat gelcoat.
  sun.shadow.normalBias=full<1024?.06:.034;
  sun.shadow.radius=2;
  // Resize the existing depth target at the next shadow pass. The sun and
  // actor silhouettes keep their current projection in every tier.
  function shadowScale(factor){
    if(sun.shadow.mapSize.width===full*factor)return;
    sun.shadow.mapSize.setScalar(full*factor);
    sun.shadow.radius=2*factor;
    viewLayers(sun.shadow.camera,factor<1?'reflection':'shadow');
    sun.shadow.needsUpdate=true;
  }
  const deck=new T.PointLight(0xffeccd,0,7,2);
  deck.name='Deck lamp';
  // The bow lamp belongs to the water, but make it here. Three orders lights by
  // an id that counts every object, against ids that count shader nodes. After
  // the docks, a few more props can swap that order and split a shader in two.
  const lamp=new T.SpotLight(0xfff4cb,0,42,.28,.7,1.42);
  scene.add(sun,sun.target,deck);
  const hazeDay=new T.Color(),keyDay=new T.Color(),hazeWet=new T.Color();
  const skyBlue=new T.Color(0xacc8e9),overcast=new T.Color(0x698097),distant=new T.Color(0x96abba);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let index=0,power=0,ambient=0,density=0;
  function select(state,ms){
    index=state.index;
    const [name,,,warm,cover,color,keyPower,skyFill,hazeColor]=skies[index];
    const dark=state.elevation< -4;
    const light=moving?.daylightAt(state.elevation);
    const {w,key,intensity,fill:ambientLight,haze,night:twilight}=light??{
      w:warm,key:color,intensity:keyPower,fill:skyFill,haze:hazeColor,
      night:1-T.MathUtils.smoothstep(state.elevation,-6,1)
    };
    solar.value.fromArray(state.sun);moon.value.fromArray(state.moon);
    lightDirection(state,sunshine);
    clouds.value=moving?.15:cover;
    lighting.warmth.value=w;
    waterSheen(state.elevation,lighting.sheen.value);
    lighting.night.value=twilight;
    lights?.update();
    lighting.hazeColor.value.set(haze);
    if(!moving)lighting.hazeColor.value.lerp(new T.Color(skies[4][8]),twilight);
    lighting.lightColor.value.set(key);
    hazeDay.copy(lighting.hazeColor.value);keyDay.set(key);
    scene.fog.color.copy(lighting.hazeColor.value);
    density=scene.fog.density=moving?T.MathUtils.lerp(.00031+w*.00008,.0035,twilight):dark?.0035:.00077+w*.00031;
    // Fidelity can weigh the sun against the open sky.
    const {direct=1,open=1}=sky.balance?.(w,twilight)??{};
    keyDay.multiplyScalar(direct);lighting.lightColor.value.multiplyScalar(direct);
    const moonPower=.04+.29*state.lit*Math.max(0,moon.value.y);
    if(moving){
      // Fade the sun out before switching the shadow caster to the moon.
      const lunar=T.MathUtils.smoothstep(-state.elevation,4,9);
      keyDay.multiplyScalar(.17+.83*Math.max(T.MathUtils.smoothstep(state.elevation,-1,3),lunar));
      power=dark?moonPower*lunar:intensity;
    }else power=dark?moonPower:intensity*(1-.98*twilight);
    sun.color.set(key);sun.intensity=power;
    ambient=fill.intensity=ambientLight*(moving||dark?1:1-.81*twilight)*open;
    bounce.intensity=fill.intensity*.22;
    scene.environmentIntensity=moving?.34-.1*twilight:dark?.24:.34;
    gather?.(ms);
    if(!moving)eye.update(renderer,backdrop);
    return name;
  }
  // The hull and lid keep the real sun out of the cooler. Up close it comes
  // over the side instead, as strong as the hour allows, and its
  // shadow map covers just the stern, so shrimp cast shadows on each other.
  const plain=new T.Color(0xfff1dc);
  function overTheSide({at,toward}){
    const {camera,bias,normalBias}=sun.shadow;
    const {left,right,top,bottom,near,far}=camera;
    const was={left,right,top,bottom,near,far},energy=sun.intensity;
    const from=sun.position.clone(),target=sun.target.position.clone(),tone=sun.color.clone();
    const aim=(frustum,flat,tilted)=>{
      Object.assign(camera,frustum);camera.updateProjectionMatrix();
      sun.shadow.bias=flat;sun.shadow.normalBias=tilted;
    };
    sun.target.position.copy(at);
    sun.position.copy(at).addScaledVector(toward,1.6);
    sun.intensity=.82*power*(1-.94*lighting.cloudCover.value)+.8*lighting.flash.value;
    // A deep orange dawn would make raw shrimp look cooked.
    sun.color.lerp(plain,.8*(1-lighting.night.value)*(1-lighting.cloudCover.value));
    aim({left:-1.15,right:1.15,top:1.15,bottom:-1.15,near:.1,far:3.4},-.0006,.005);
    return ()=>{
      sun.position.copy(from);sun.target.position.copy(target);sun.intensity=energy;sun.color.copy(tone);
      aim(was,bias,normalBias);
      sun.shadow.needsUpdate=true;
    };
  }
  const savedEye=new T.Vector3();
  function lightCatch(eye,draw,from=null){
    // The dome lamp doubles as a fill for reading the catch. Hold the
    // original cockpit light for the return to the helm, even on context loss.
    savedEye.copy(deck.position);
    const energy=deck.intensity,restore=from&&overTheSide(from);
    try{
      // Inspecting the haul suspends the world update. The falling catch
      // and moving basket still need a fresh shadow on the ice.
      sun.shadow.needsUpdate=true;
      deck.position.copy(eye);
      deck.intensity=4.35+lighting.night.value*1.18;
      // With the sun on it, shade should look like shade. At night and under
      // cloud the lamp has to do the work alone.
      if(from)deck.intensity*=1.35-.8*Math.min(1,sun.intensity/2.5);
      draw();
    }finally{
      deck.position.copy(savedEye);
      deck.intensity=energy;
      restore?.();
    }
  }
  return {lamp,moving,get index(){return index},select,lightCatch,shadowScale,update(boat,visibility,weather,towing=false,previewEye=null,pourLight=0,hull=null){
    sun.shadow.needsUpdate=true;
    const cloud=towing?0:weather.cover,rain=towing?0:falling?.(weather,boat)??weather.rain;
    weather.falling=rain;
    const flash=towing||reduced.matches?0:weather.flash;
    const night=lighting.night.value,bolt=weather.bolt,v=weather.vortex;
    lighting.cloudCover.value=cloud;lighting.rain.value=rain;lighting.flash.value=flash;
    lighting.wetDeck.value=towing?0:weather.wet;
    lighting.gusts.value=towing?0:weather.gust;
    if(bolt)lighting.boltPos.value.set(bolt.x,89,bolt.z);
    if(v&&!towing)lighting.vortex.value.set(v.x,v.z,v.power,v.radius);else lighting.vortex.value.z=0;
    hazeWet.copy(distant).lerp(overcast,rain).multiplyScalar((1-.853*night)*.88+flash*.46);
    lighting.hazeColor.value.copy(hazeDay).lerp(hazeWet,cloud);
    lighting.lightColor.value.copy(keyDay).lerp(skyBlue,cloud).multiplyScalar(1-.76*cloud+flash*.64);
    scene.fog.color.copy(lighting.hazeColor.value);
    const column=lighting.marshAir.value;
    lighting.propScatter.value=rain+(column.x+.49*column.y)/.00191;
    scene.fog.density=density+.00148*cloud+.00139*rain+.52*column.x+.45*column.y;
    // In the lee of the woods, the dawn sky and the creek still light
    // the shaded faces of the hull. The direct orange key stays occluded.
    const parked=towing&&previewEye;
    const soft=lighting.warmth.value*(1-visibility)*(1-cloud)*(1-night);
    scene.environmentIntensity=(.34-.1*night+.146*soft)*(1-.63*cloud);
    fill.intensity=ambient*(1-.22*cloud)+cloud*(1-night)*.41+night*.142+flash*1.6+.24*soft+(parked?.36:0);
    sun.color.copy(keyDay).lerp(skyBlue,cloud);
    sun.target.position.set(boat.x,parked?boat.swell:towing?1.52:0,boat.z);
    bounce.intensity=fill.intensity*(towing?.74:.22);
    bounce.position.copy(outside);bounce.color.copy(daylight);
    sun.position.copy(sun.target.position).addScaledVector(sunshine,21);
    const storm=squall?.(weather,boat,solar.value,towing||reduced.matches)??0;
    const shade=moving?moving.shadeHere(boat.x,boat.z):shadeAt(lighting.cloudDrift.value,boat.x,boat.z);
    const shadow=1-(1-shade)*(1-storm);
    sun.intensity=power*(.13+.87*(parked?Math.max(.69,visibility):visibility))*(1-.94*cloud)*(1-shadow);
    lighting.direct.value=sun.intensity;
    sun.intensity+=.8*flash;
    if(storm){scene.environmentIntensity*=1-.34*storm;fill.intensity*=1-.2*storm}
    // Borrow the deck light for a soft, local inspection light at night.
    // The fixed number of lights avoids compiling another set of shaders.
    if(previewEye&&(parked||night>0)){
      deck.position.set(previewEye.x-boat.x,0,previewEye.z-boat.z).setLength(4.65).add(sun.target.position);
      deck.position.y=2.28+(boat.swell||0);
      deck.intensity=27*night+(parked?7:0);
    }else{
      // Hang it from the boat, a few centimeters below the T-top. Held level
      // while the hull pitches, it would poke through and light the canvas.
      if(hull)hull.localToWorld(deck.position.set(0,2.29,-.82));
      else deck.position.set(boat.x+.82*Math.sin(boat.yaw),2.315+(boat.swell||0),boat.z-.82*Math.cos(boat.yaw));
      // Leave a little for faces, rails and the console top. On the trailer
      // this same lamp lights the ramp.
      const strips=lighting.deckStrips.value*T.MathUtils.smoothstep(night,.02,.4);
      deck.intensity=(towing?6:6-4.9*strips)*night;
    }
    if(pourLight){
      // Ease up with the lid, then keep the same soft light through
      // both render passes. A temporary lamp can flicker on deferred draws.
      sun.intensity*=1-pourLight;
      deck.intensity*=1-pourLight;
      fill.intensity=T.MathUtils.lerp(fill.intensity,1.73-.62*night,pourLight);
      bounce.color.lerp(softbox,pourLight);
      keyPosition.set(.42,2.55,2.25).applyAxisAngle(up,-boat.yaw);
      bounce.position.lerp(keyPosition,pourLight);
      bounce.intensity=T.MathUtils.lerp(bounce.intensity,2.7-.68*night,pourLight);
    }
  }};
}

export function lightDirection(state,out=new T.Vector3()){
  out.fromArray(state.elevation< -4?state.moon:state.sun);
  out.y=Math.max(.025,out.y);
  return out.normalize();
}

// A second CPU field can be filled ahead of a title cut. Keep the same
// GPU texture and uniforms until the boat actually reaches that bank.
export function canopyMap(n=1024){
  let live=canopyField(n),spare;
  const fixed=new T.Vector3();
  const tex=new T.DataTexture(live.projected,n,n,T.RedFormat);
  tex.minFilter=tex.magFilter=T.LinearFilter;
  lighting.shadows.value=tex;
  return {
    get tree(){return live.tree},
    get rooftop(){return live.rooftop},
    height:(x,z)=>live.height(x,z),
    stage(x,z){
      spare??=canopyField(n);
      spare.center(x,z);
      return spare;
    },
    release(){spare=null},
    center(x,z,prepared){
      if(prepared&&prepared===spare&&spare.origin.x===x&&spare.origin.y===z){
        spare=live;live=prepared;
        tex.image.data=live.projected;
        tex.needsUpdate=true;
      }else live.center(x,z);
      lighting.canopyOrigin.value.copy(live.origin);
    },
    update(x,z){
      // A continuously moving sun need not rebuild the entire map each frame.
      if(fixed.distanceToSquared(sunshine)>.000009)fixed.copy(sunshine);
      if(live.project(fixed,n))tex.needsUpdate=true;
      return live.shade(x,z);
    }
  };
}

// Stamp canopy heights while trees are planted. A single pass down each
// sun-aligned column projects their shadows onto the entire tidal basin.
// Only the small shadow texture changes when the sun moves.
function canopyField(n){
  const cell=2048/n,line=new Float32Array(n*2);
  const trees=new Float32Array(n*n),projected=new Uint8Array(n*n);
  const prior=new T.Vector3(),origin=new T.Vector2();
  let row=0;
  function center(x,z){
    origin.set(x,z);trees.fill(0);prior.set(0,0,0);row=0;
  }
  function tree(x,z,w,h){
    const cx=(x-origin.x)/cell+n/2-.5,cz=(z-origin.y)/cell+n/2-.5;
    const r=Math.min(Math.abs(w)*.33,h*.58)/cell;
    for(let i=Math.ceil(cx-r);i<=cx+r;i++)for(let j=Math.ceil(cz-r);j<=cz+r;j++){
      const f=1-((i-cx)**2+(j-cz)**2)/(r*r);
      if(f<=0||i<0||j<0||i>=n||j>=n)continue;
      const id=i+n*j;
      trees[id]=Math.max(trees[id],h*(.42+.58*Math.sqrt(f)));
    }
  }
  function rooftop(x,z,c,s,w,d,h){
    const dx=x-origin.x,dz=z-origin.y;
    const a=w*Math.abs(c)+d*Math.abs(s),b=d*Math.abs(c)+w*Math.abs(s);
    if(Math.abs(dx)>1024+a||Math.abs(dz)>1024+b)return;
    const left=Math.max(0,Math.ceil((dx-a+1024)/cell-.5)),right=Math.min(n-1,Math.floor((dx+a+1024)/cell-.5));
    const near=Math.max(0,Math.ceil((dz-b+1024)/cell-.5)),far=Math.min(n-1,Math.floor((dz+b+1024)/cell-.5));
    for(let j=near;j<=far;j++)for(let i=left;i<=right;i++){
      const u=(i+.5)*cell-1024-dx,v=(j+.5)*cell-1024-dz;
      if(Math.abs(c*u+s*v)>w||Math.abs(c*v-s*u)>d)continue;
      const k=i+j*n;
      trees[k]=Math.max(trees[k],h);
    }
  }
  function project(light,rows){
    if(!prior.equals(light)){
      prior.copy(light);line.fill(0);row=0;
    }
    if(row===n)return false;
    // Sweep along the dominant axis, including due east and west.
    const east=Math.abs(light.x)>Math.abs(light.z);
    const major=east?light.x:light.z,minor=east?light.z:light.x;
    const step=major?minor/major:0,drop=major?cell*light.y/Math.abs(major):24;
    const stop=Math.min(row+rows,n);
    for(;row<stop;row++){
      const j=major>0?n-1-row:row;
      const offset=Math.round(n*.5-(j-n*.5)*step);
      for(let i=0;i<n;i++){
        const id=east?j+i*n:i+j*n,k=i+offset;
        line[k]=Math.max(trees[id],line[k]-drop);
        projected[id]=Math.min(255,line[k]*255/24);
      }
    }
    return true;
  }
  function shade(x,z){
    const a=(x-origin.x)/cell+n/2-.5,b=(z-origin.y)/cell+n/2-.5,i=Math.floor(a),j=Math.floor(b),k=i+n*j;
    const u=a-i,v=b-j;
    const h=(projected[k]*(1-u)+projected[k+1]*u)*(1-v)+(projected[k+n]*(1-u)+projected[k+n+1]*u)*v;
    return 1-T.MathUtils.smoothstep(h*24/255,.6,4.7);
  }
  // Height in metres before the sun sweep. Zero outside the planted square.
  function height(x,z){
    const a=(x-origin.x)/cell+n/2-.5,b=(z-origin.y)/cell+n/2-.5,i=Math.floor(a),j=Math.floor(b),k=i+n*j;
    if(i<0||j<0||i>=n-1||j>=n-1)return 0;
    const u=a-i,v=b-j;
    return (trees[k]*(1-u)+trees[k+1]*u)*(1-v)+(trees[k+n]*(1-u)+trees[k+n+1]*u)*v;
  }
  return {tree,rooftop,center,origin,project,projected,shade,height};
}
