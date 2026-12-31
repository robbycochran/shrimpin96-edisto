// One four-corner billboard per particle, on both graphics backends.
// Width is in physical pixels. Preserve the generator's attribute arrays,
// pixel limits, visibility, order and additive / normal blending.
import * as T from 'three/webgpu';
import {Fn,attribute,cameraProjectionMatrix,cos,dot,exp,float,floor,fract,instanceIndex,length,
  max,mix,modelViewMatrix,positionGeometry,screenSize,select,sin,smoothstep,step,texture,uv,
  varyingProperty,vec2,vec3,vec4} from 'three/tsl';
import {fall} from './shore.js';
import {link} from './air.js';
import {nodePass} from './material.js';

function quads(count,streams,blending=T.NormalBlending){
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  g.setIndex([0,1,2,0,2,3]);g.instanceCount=count;
  for(const [key,a] of Object.entries(streams))g.setAttribute(key,a);
  const m=nodePass({transparent:true,depthWrite:false,blending});
  const mesh=new T.Mesh(g,m);mesh.frustumCulled=false;
  return mesh;
}
function corner(eye,px,visible){
  const clip=cameraProjectionMatrix.mul(eye);
  const shift=positionGeometry.xy.mul(px,clip.w).div(screenSize);
  return select(visible,vec4(clip.xy.add(shift),clip.zw),vec4(2,2,2,1));
}
const point=positionGeometry.xy.mul(vec2(.5,-.5));
const eyeAt=p=>modelViewMatrix.mul(vec4(p,1));
const data=(name='center')=>attribute(name,'vec3');

// A draw propagates through the packed leaf unevenly. Keep the surface
// cracks sharp while a coarser mip lights the ash next to a hot pocket.
function coal(options,uniforms){
  const m=new T.MeshStandardNodeMaterial({...options,color:0xffead5,roughness:.937});
  const t=link(uniforms.time),wind=link(uniforms.wind),st=uv();
  const gaps=texture(options.emissiveMap),heat=gaps.r;
  const spread=texture(options.emissiveMap,st).level(3).r;
  const a=st.x.mul(6.283185);
  const pocket=vec2(cos(a),sin(a)).mul(3.74).add(st.y.mul(8.45));
  const uneven=Fn(()=>noise(pocket.add(t.mul(.637))))();
  const delay=uneven.mul(.51).sub(st.y.mul(.21));
  const drag=sin(t.sub(delay).mul(1.31)).mul(.5).add(.5).pow(8);
  const flicker=sin(t.mul(16.41).add(a.mul(3),st.y.mul(21))).mul(.136).add(.864);
  const strength=drag.mul(3.99).add(.052,wind.mul(.13)).mul(flicker,uneven.mul(1.13).add(.5));
  const radiance=heat.mul(strength);
  const hot=vec3(1,gaps.g.mul(.247).add(.054),gaps.b.mul(.043).add(.002));
  m.emissiveNode=hot.mul(radiance).add(vec3(.213,.026,.002).mul(spread,strength));
  return m;
}

function cigar(count,uniforms){
  const mesh=quads(count,{}),m=mesh.material;
  const t=link(uniforms.time),wind=link(uniforms.wind);
  const flow=varyingProperty('vec3');
  m.vertexNode=Fn(()=>{
    const p=fract(float(instanceIndex).div(count).add(t.mul(.526))).toVar();
    // Vortex pairs lift hot air off the coal. They stay narrow at the
    // source, fold back into the plume, then stretch out in the slipstream.
    const curl=p.mul(28.7).sub(t.mul(3.81)).toVar();
    const draw=sin(t.sub(p.mul(1.91)).mul(1.31)).mul(.5).add(.5).pow(6);
    const roll=sin(curl.mul(.616).add(sin(t.mul(2.74)))).toVar();
    const swell=sin(curl.mul(1.63).add(cos(t.mul(1.46)))).toVar();
    const shear=wind.mul(-.736).add(1);
    const rising=p.mul(wind.mul(-.192).add(.323)).add(p.mul(swell,.011,shear));
    const drift=p.mul(wind.mul(.677).add(.051,roll.mul(.063)));
    const twist=sin(curl).mul(.056).add(swell.mul(.019),roll.mul(.063));
    const peel=p.mul(smoothstep(.024,.175,p),shear,twist);
    const eye=eyeAt(vec3(peel.sub(p.mul(.043)),rising,drift));
    const a=p.oneMinus().pow(1.72).mul(.119,smoothstep(0,.048,p),draw.mul(.862).add(.896));
    flow.assign(vec3(p,curl,a));
    const width=p.mul(.098).add(.0117).mul(roll.mul(.098).add(.979));
    const size=screenSize.y.mul(.5,cameraProjectionMatrix[1][1],width).div(max(.02,eye.z.negate()));
    return corner(eye,size.clamp(1,284),eye.z.lessThan(0));
  })();
  m.fragmentNode=Fn(()=>{
    const q=point.mul(vec2(3.8,2.3)).add(vec2(sin(flow.y),flow.y.mul(.48)));
    const billow=noise(q).sub(.5).toVar();
    const curl=sin(point.y.mul(4.8).add(flow.y)).mul(.056).add(billow.mul(.273));
    const axis=point.x.add(curl).mul(1.67);
    const radius=length(vec2(axis,point.y));
    const eddy=sin(flow.y.mul(.633).add(point.y.mul(4.38),billow.mul(6.6))).mul(.174);
    const fine=fall(.006,.123,length(vec2(axis.add(eddy),point.y.mul(.39))));
    const thread=fall(.022,.364,radius).mul(.55).add(fine.mul(.814));
    const veil=fall(.073,.473,length(point)).mul(.225).add(thread);
    const density=fall(.367,.497,length(point)).mul(veil,flow.z,billow.mul(1.42).add(.896));
    const smoke=mix(vec3(.948,.892,.821),vec3(.657,.794,.986),smoothstep(0,.3,flow.x));
    return vec4(smoke,density);
  })();
  return mesh;
}

function embers(positions,seeds,age){
  const center=new T.InstancedBufferAttribute(new Float32Array(positions),3);
  const seed=new T.InstancedBufferAttribute(new Float32Array(seeds),1);
  const mesh=quads(seed.count,{center,seed},T.AdditiveBlending),m=mesh.material;
  const time=link(age),fade=varyingProperty('float');
  m.vertexNode=Fn(()=>{
    const pick=attribute('seed','float');
    const t=max(0,time.sub(pick.mul(.31)));
    const p=data().mul(exp(t.mul(-1.36)).oneMinus(),.92).add(vec3(0,t.mul(t,-4.9).add(1.02),0));
    const eye=eyeAt(p);
    fade.assign(step(.001,t).mul(smoothstep(.06,.43,p.y),fall(.38,1.6,t)));
    const size=pick.mul(34).add(28).div(max(.1,eye.z.negate())).clamp(1,18);
    return corner(eye,size,eye.z.lessThan(0));
  })();
  m.fragmentNode=vec4(1,.49,.14,fade.mul(fall(.03,.49,length(point.mul(vec2(1.39,.92))))));
  return mesh;
}

function signal(center,colors,size,soft,fire){
  const mesh=quads(center.count,{center,signal:colors},fire?T.AdditiveBlending:T.NormalBlending);
  const m=mesh.material,ink=attribute('signal','vec4');
  m.vertexNode=Fn(()=>{
    const eye=eyeAt(data());
    const radius=screenSize.y.mul(size*.5).div(max(.01,eye.z.negate())).clamp(1,256);
    return corner(eye,radius,ink.a.greaterThan(0));
  })();
  const mask=texture(soft,point.add(.5)).a;
  m.fragmentNode=vec4(ink.rgb,ink.a.mul(mask));
  return mesh;
}

function lattice(p){
  const q=fract(p.xyx.mul(vec3(.1031,.103,.0973))).toVar();
  q.addAssign(dot(q,q.yzx.add(33.33)));
  return fract(q.x.add(q.y).mul(q.z));
}
function noise(p){
  const i=floor(p),t=fract(p);
  const f=t.mul(t,float(3).sub(t.mul(2)));
  return mix(mix(lattice(i),lattice(i.add(vec2(1,0))),f.x),
    mix(lattice(i.add(vec2(0,1))),lattice(i.add(1)),f.x),f.y);
}
// A clear rim and a little sky in each drop, a much softer edge on the
// exhaled mist. Keep one stream and one draw for all three dolphins.
function breath(center,droplet,night){
  const mesh=quads(center.count,{center,droplet}),m=mesh.material;
  const sheet=varyingProperty('vec3'),dark=link(night);
  m.vertexNode=Fn(()=>{
    const eye=eyeAt(data()),sample=data('droplet');
    const size=screenSize.y.mul(.5,cameraProjectionMatrix[1][1],sample.x).div(max(.01,eye.z.negate()));
    sheet.assign(vec3(sample.yz,size.saturate()));
    return corner(eye,size.clamp(1,207),eye.z.lessThan(0));
  })();
  m.fragmentNode=Fn(()=>{
    const radius=length(point);
    const haze=step(.5,sheet.y);
    const mist=noise(point.mul(4.62).add(sheet.y)).mul(.79).add(.51);
    const lip=smoothstep(.14,.31,radius);
    const alpha=mix(lip.mul(.51).add(.41).mul(fall(.34,.489,radius)),fall(.023,.494,radius).mul(mist),haze);
    const light=dark.mul(-.88).add(1);
    const gleam=fall(0,.22,length(point.add(vec2(-.11,.18))));
    const sky=vec3(.709,.854,.973).add(gleam.mul(haze.oneMinus(),.96),haze.mul(.216));
    return vec4(sky.mul(light),alpha.mul(sheet.x,sheet.z));
  })();
  return mesh;
}

function exhaust(center,life,soot,phase,height){
  const mesh=quads(center.count,{center,life,soot,phase}),m=mesh.material;
  const plume=varyingProperty('vec3'),h=link(height);
  m.vertexNode=Fn(()=>{
    const f=attribute('life','float'),ink=attribute('soot','float'),seed=attribute('phase','float');
    const eye=eyeAt(data()),depth=eye.z.negate();
    const width=ink.mul(.32).add(.21,f.oneMinus().mul(ink.mul(4.26).add(1.27)),sin(seed).mul(.105));
    const size=h.mul(.5,cameraProjectionMatrix[1][1],width).div(max(.01,depth)).clamp(1,246);
    plume.assign(vec3(f.mul(smoothstep(.65,3.7,depth)),ink,seed));
    return corner(eye,size,f.greaterThan(0).and(depth.greaterThan(.65)));
  })();
  m.fragmentNode=Fn(()=>{
    const f=plume.x,ink=plume.y;
    const q=point.mul(4).add(plume.z,vec2(.37,1).mul(f));
    const n=noise(q).mul(.62).add(noise(q.mul(2.2)).mul(.27),noise(q.mul(4.6)).mul(.11));
    const a=fall(.035,.49,length(point).add(float(.5).sub(n).mul(.31)));
    // The earlier particle wrote display values. In linear HDR a direct
    // .04 lifts black exhaust to grey once the camera exposes it.
    const black=vec3(.035,.04,.049).add(n.oneMinus().mul(.19,f.mul(-.72).add(.95))).mul(.20);
    const rgb=mix(vec3(.69,.75,.79),black,smoothstep(0,.34,ink));
    return vec4(rgb,a.mul(f,f,ink.mul(.88).add(.14),fall(.49,.5,length(point))));
  })();
  return mesh;
}
export const particles={Attribute:T.InstancedBufferAttribute,cigar,embers,exhaust,signal,breath,coal};
