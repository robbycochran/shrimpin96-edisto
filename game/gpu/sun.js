// Palette and humidity response follow game/sky.js. This is a test view.
import * as T from 'three/webgpu';
import {Fn,uniform,exp,max,length,normalize,dot,
  pow,mix,smoothstep,texture,vec2,vec3,vec4,float,positionWorld,cameraPosition} from 'three/tsl';
import {viewLayers} from '../mirror.js';
import {lighting} from '../sky.js';
import {randomSeed} from '../math.js';

// A small continuous radiance map for the steel rails and glossy cowling.
// Use a fixed radiance profile for the sky hemisphere. The key and lamp
// carry the directional highlights, with energy varied by time of day.
function radiance(){
  const w=384,h=192,pixels=new Uint16Array(w*h*4),half=T.DataUtils.toHalfFloat;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const at=(j*w+i)*4;
    const a=(i+.5)*2*Math.PI/w,y=Math.sin(((j+.5)/h-.5)*Math.PI);
    const horizon=Math.exp(-Math.abs(y)*9),v=y<0?.036:.54;
    const shore=.036+.012*Math.cos(a*9)+.022*Math.cos(a*19)+.009*Math.sin(a*89);
    const occlusion=y>-.021&&y<shore?.21:1;
    const strip=y<0?.115*Math.pow(.5+.5*Math.cos(a*7+y*80),8)*horizon:0;
    const edge=v+strip+horizon*1.31;
    pixels[at]=half(occlusion*(.64*edge+.31*horizon));
    pixels[at+1]=half(occlusion*(.93*edge+.061*horizon));
    pixels[at+2]=half(occlusion*(1.26*edge-.094*horizon));
    pixels[at+3]=half(1);
  }
  const e=new T.DataTexture(pixels,w,h,T.RGBAFormat,T.HalfFloatType);
  e.mapping=T.EquirectangularReflectionMapping;
  e.magFilter=e.minFilter=T.LinearFilter;
  e.needsUpdate=true;
  return e;
}

export function skyLight(scene){
  scene.environment=radiance();
  const seed=randomSeed(2263);
  const field=new T.DataTexture(Uint8Array.from({length:65536},()=>seed()*256),256,256,T.RedFormat);
  field.wrapS=field.wrapT=T.RepeatWrapping;
  field.minFilter=field.magFilter=T.LinearFilter;field.needsUpdate=true;
  const noise=p=>texture(field,p.add(.5).div(256)).r;
  const fbm=p=>{
    let v=p,q=float(0);
    for(const amp of [.49,.25,.14,.074,.04,.022]){
      q=q.add(noise(v).mul(amp));
      v=vec2(v.x.mul(1.66).sub(v.y.mul(1.18)),v.x.mul(1.18).add(v.y.mul(1.66)));
    }
    return q;
  };
  const sun=uniform(new T.Vector3()),warm=uniform(1),night=uniform(0),time=uniform(0);
  const direct=uniform(new T.Color()),horizon=uniform(new T.Color());
  const lamp=uniform(new T.Vector3()),aim=uniform(new T.Vector3());
  function air(d){
    const y=max(d.y,0),s=max(0,dot(d,sun)),a=length(d.sub(sun));
    const light=direct;
    const blue=mix(vec3(.031,.139,.46),vec3(.037,.104,.258),warm);
    const day=mix(blue,horizon,exp(y.mul(-14)))
      .add(vec3(.006,.066,.137).mul(exp(y.mul(-4)),warm.oneMinus()))
      .add(light.mul(warm.mul(.64).add(.011),exp(a.mul(-2.8)),exp(y.mul(-4))))
      .add(light.mul(pow(s,20),warm.mul(.29).add(.063)));
    return mix(day,vec3(.002,.005,.018).add(vec3(.032,.058,.128).mul(exp(y.mul(-14)))),night);
  }
  const sky=Fn(()=>{
    const d=normalize(positionWorld.sub(cameraPosition)).toVar();
    const y=max(d.y,0),s=max(0,dot(d,sun)),a=length(d.sub(sun));
    const p=d.xz.div(y.add(.061)).mul(vec2(.98,1.71)).add(vec2(15.5,22.1)).add(vec2(time.mul(.022),0));
    const vapor=fbm(p).toVar();
    const alpha=smoothstep(.508,.82,vapor).mul(smoothstep(.004,.19,y));
    const fog=air(d);
    const clouds=mix(vec3(.35,.415,.515).add(direct.mul(pow(s,12),.5)),vec3(.006,.013,.03),night);
    const disc=direct.mul(smoothstep(.0075,.012,a).oneMinus().mul(14).add(exp(a.mul(-27)).mul(1.18)),
      mix(1,.18,night),alpha.oneMinus());
    return vec4(mix(fog,clouds,alpha).add(disc),1);
  });
  const mat=new T.NodeMaterial();
  mat.side=T.BackSide;mat.depthWrite=false;mat.fog=false;
  mat.fragmentNode=sky();
  const globe=new T.Mesh(new T.SphereGeometry(460,36,20),mat);
  globe.frustumCulled=false;globe.renderOrder=-1;scene.add(globe);
  const hemi=new T.HemisphereLight(),key=new T.DirectionalLight();
  const spot=new T.SpotLight(0xffecd1,0,54,.232,.32,1.29);
  key.castShadow=true;key.shadow.mapSize.set(1536,1536);
  Object.assign(key.shadow.camera,{near:1,far:89,left:-18,right:18,top:12,bottom:-12});
  viewLayers(key.shadow.camera,'shadow');
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.autoUpdate=false;
  key.shadow.bias=-.00014;key.shadow.normalBias=.009;
  scene.add(key,key.target,hemi,spot,spot.target);
  scene.fog=new T.FogExp2(0x80726d,.006);
  function setLight(mode,rig,t,coast){
    key.shadow.needsUpdate=true;
    const dark=mode==='night',low=mode==='dawn';
    night.value=dark?1:0;
    scene.environmentIntensity=dark?.031:low?.278:.49;
    warm.value=low?.9:dark?0:.1;
    time.value=t;
    sun.value.set(dark?-.12:low?.226:.69,dark?.192:low?.076:.41,-1).normalize();
    direct.value.setRGB(1,.916,.775).lerp(new T.Color(1,.43,.136),warm.value);
    if(dark)direct.value.setRGB(.44,.66,1);
    horizon.value.setRGB(.798,1.11,1.26).lerp(new T.Color(.68,.354,.182),warm.value);
    key.color.copy(direct.value);key.intensity=dark?.38:low?3.32:3.17;key.target.position.copy(rig.position);
    key.position.copy(sun.value).multiplyScalar(42).add(key.target.position);
    hemi.color.set(dark?0x7b9fd7:low?0xadcbf3:0xe2f0ff);
    hemi.groundColor.set(dark?0x354f76:low?0x697482:0x728792);
    hemi.intensity=dark?.51:low?1.45:1.6;
    scene.fog.color.copy(dark?new T.Color(.031,.053,.11):horizon.value);
    scene.fog.density=dark?.011:low?.0053:.0039;
    spot.intensity=dark?92:0;
    lamp.value.set(.19,1.06,-2.61).applyMatrix4(rig.matrixWorld);
    aim.value.set(.26,-.053,-1).normalize().transformDirection(rig.matrixWorld);
    spot.position.copy(lamp.value);spot.target.position.copy(lamp.value).add(aim.value);
    lighting.sun.value.copy(sun.value);lighting.warmth.value=warm.value;
    lighting.night.value=night.value;lighting.hazeColor.value.copy(scene.fog.color);
    lighting.lightColor.value.copy(direct.value);lighting.breeze.value.set(2.1,4,0,0);
    coast(dark?.036:low?.81:1);
  }
  return {setLight,time,sun,warm,night,direct,horizon,lamp,aim,air,noise,field};
}
