import {tideOffset} from './channel.js';
import {rampSection} from './shallows.js';
import {makeReflection} from './mirror.js';
import {waterMesh} from './water-mesh.js';
import * as T from 'three';
import {restAfterUpload} from './shapes.js';
import {RES} from './basin.js';
import {lighting,shoreMask,cloudLight} from './sky.js';
import {rollerMap} from './roller-map.js';
import {bowSpray} from './bow-spray.js';
import {makeWake} from './wake.js';
import {frothTexture,waveTexture,wrackTexture} from './froth.js';
import {wrackMap} from './shore/cordgrass.js';

export function makeWater(scene,sea,inputs,coast,{mobile=false,port,bed,skyline,lamp,cloudShade}) {
  const mirror=makeReflection(scene,coast,mobile,port.Target),wake=makeWake(scene,port);
  const travel=rollerMap(sea.rollers,mobile,port);
  const sites=wrackMap(sea.basin);
  // A previous renderer may have released the bank channel after upload.
  sea.bed.restore();
  const sdf=new T.DataTexture(sea.bed.data,RES,RES,T.RGFormat);
  sdf.magFilter=sdf.minFilter=T.LinearFilter;sdf.needsUpdate=true;
  restAfterUpload(sdf,()=>{sea.bed.restore();return {image:{data:sea.bed.data,width:RES,height:RES}}},()=>sea.bed.trim());
  shoreMask.value=sdf;
  scene.add(lamp,lamp.target);
  const rampAxis=new T.Vector4(),rampProfile=new T.Vector4(0,0,0,0);
  const uniforms={
    groundBed:{value:bed?.terrain??sdf},bedCenter:{value:bed?.center??new T.Vector2(1e6,1e6)},
    rampAxis:{value:rampAxis},rampProfile:{value:rampProfile},
    ...inputs.uniforms,...lighting,
    rollers:{value:travel.texture},bank:{value:sdf},wake:{value:wake.texture},
    ripple:{value:waveTexture()},films:{value:frothTexture()},wrack:{value:wrackTexture()},
    wrackSites:{value:sites.texture},wrackOrigin:{value:sites.origin},
    reflection:{value:mirror.texture},reflected:{value:mirror.projection}
  };
  if(cloudShade)uniforms.lightColor={value:lighting.lightColor.value.clone()};
  // Polished paint looks these up when its first program is built.
  if(skyline)port.reflectIn?.(scene,{...uniforms,skyline:{value:skyline}});
  const bow=bowSpray(scene,mobile,uniforms.ripple,port.sheets);
  const fluid=port.makeFluid(uniforms,inputs.impact);
  Object.assign(uniforms,fluid.uniforms);
  const node=port.material(uniforms);
  const water=waterMesh(node.mat);
  // Blend the shallows over opaque ground and fittings in the main draw.
  // Write depth before the distant sky, glass, spray and floating debris.
  Object.assign(node.mat,{blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,
    blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.OneFactor});
  water.renderOrder=.5;
  water.userData.vital=true;
  scene.add(water);
  function update(renderer,camera,frame){
    const {hull:boat,time:t,dt,active}=frame;
    if(cloudShade){
      const day=T.MathUtils.smoothstep(lighting.solar.value.y,-.006,.023);
      const moon=T.MathUtils.smoothstep(lighting.night.value,.7,1);
      // A shared field shades each ripple at its own position.
      const sun=cloudLight?day:day*(1-cloudShade.z);
      uniforms.lightColor.value.copy(lighting.lightColor.value).multiplyScalar(sun+moon);
    }
    const beam=uniforms.beam.value;
    lamp.position.set(beam.x,frame.lampHeight,beam.y);
    lamp.target.position.set(beam.z,0,beam.w);
    lamp.intensity=frame.lampStrength;
    // Docks and houses catch the long throw too.
    lamp.distance=42+140*lighting.lampReach.value;
    water.position.set(camera.position.x,0,camera.position.z);
    if(bed)rampSection(camera.position.x,camera.position.z,
      tideOffset(uniforms.seaLevel.value),rampAxis,rampProfile);
    sites.update(camera.position.x,camera.position.z);
    fluid.update(renderer,boat,dt,active);
    node.sync?.();
    travel.draw(renderer,boat);
    const seaTime=uniforms.t.value;
    const contact=wake.update(renderer,boat,t,dt,frame.currentAt,uniforms.storm.value,seaTime);
    bow.update(boat,t,dt,seaTime,contact);
    return mirror.draw(renderer,camera,water,frame,lighting.sun.value,uniforms.seaLevel.value);
  }
  function resetTrails(){bow.reset();wake.reset()}
  function resetField(){fluid.reset();mirror.reset()}
  function invalidate(){
    resetTrails();fluid.reset();
    travel.invalidate();mirror.reset();
  }
  return {lamp,update,spray:bow.mist,prepare:bow.prepare,resetTrails,resetField,invalidate,resize:mirror.resize};
}
