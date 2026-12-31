import {BackSide,Data3DTexture} from 'three/webgpu';
import {Fn,If,Loop,Break,Continue,Discard,abs,cameraPosition,depth,dot,exp,float,fract,length,
  max,min,mix,normalize,positionWorld,screenCoordinate,screenSize,sin,smoothstep,texture3D,
  vec2,vec3,vec4} from 'three/tsl';
import {nodePass} from './material.js';
import {clipDepth} from './targets.js';
import {link} from './air.js';
import {fall} from './shore.js';
import {setting} from '../governor.js';

// Never alias the transport field and the detail texture during shader
// construction, even while the compute pipeline is still loading.
const empty=new Data3DTexture(new Uint8Array(4),1,1,1);
empty.needsUpdate=true;

function fuel(p,clock,span,detail,gas){
  const age=clock.x,blast=clock.y;
  const v=p.sub(vec3(.24,1.92,.09).mul(age));
  const sample=uv=>detail.sample(uv).level(0).rgb;
  const a=sample(v.mul(.047)),b=sample(v.mul(.132).add(a.sub(.5).mul(.055)));
  const turbulence=dot(a.sub(.5),vec3(.78,.69,.67)).add(b.x.sub(.5).mul(.58));
  const c=sample(v.mul(.31).sub(b.mul(.11)));
  const eddy=a.sub(.5).add(b.yzx.sub(.5).mul(.59),c.zxy.sub(.5).mul(.23));
  const billow=b.y.sub(b.z).mul(.66).add(c.x.sub(.53).mul(.36),turbulence.mul(.58));
  const fire=smoothstep(1.31,4.37,age).mul(blast).oneMinus();
  const q=p.xz.sub(vec2(.127,.052).mul(p.y));
  const curl=sin(p.y.mul(3.14).sub(age.mul(3.1))).mul(.16);
  const radial=length(q.add(eddy.xz.mul(blast.mul(.69).add(.39)),curl));
  const smoke=fall(.03,blast.mul(.42).add(.93),radial.sub(p.y.mul(.056)))
    .mul(fall(1.6,blast.mul(6).add(6.43),p.y),smoothstep(2.3,7.22,age).mul(blast).oneMinus());
  const flame=turbulence.mul(.46).add(1.42).sub(p.y.mul(.79),radial.mul(1.69)).clamp().mul(fire);
  const arrival=smoothstep(-.52,.33,age.mul(4.45).sub(p.y).add(.79));
  const lobe=vec3(q.x,p.y.sub(age.mul(1.83).add(1)),q.y);
  const radius=exp(age.mul(-5.95)).oneMinus().mul(2.31).add(.53);
  const envelope=length(lobe.add(eddy.mul(1.27))).add(turbulence.mul(.6));
  const cap=blast.mul(fall(radius.mul(.34),radius.mul(1.14),envelope),fall(.91,4.8,age));
  const heat=cap.mul(fall(.13,1.65,age),turbulence.mul(.43).add(1.39));
  const state=vec3(max(cap,smoke.mul(arrival,.61)),max(heat,flame),cap.mul(.34)).toVar();
  If(clock.z.greaterThan(0),()=>{
    const uv=p.add(eddy.mul(mix(.22,.67,blast))).div(span).add(vec3(.5,0,.5));
    const field=gas.sample(uv).level(0).rgb;
    state.assign(mix(state,field.add(state.mul(vec3(.18,.14,0))),clock.z));
  });
  const weight=turbulence.mul(.56).add(.87).clamp(.31,1.42);
  const tongues=smoothstep(.03,.53,state.g.add(billow.mul(.28)));
  const soot=state.r.mul(weight,billow.mul(.48).add(1.27));
  const flamelet=state.g.mul(max(.05,billow.mul(.84).add(1.09)),tongues.mul(.69).add(.31));
  const relative=abs(p.div(span));
  const fade=fall(.68,.97,max(relative.x,relative.z).mul(2))
    .mul(smoothstep(.01,.34,p.y),fall(.8,1,p.y.div(span.y)));
  return vec3(vec2(soot,flamelet).mul(fade),state.b);
}

// Intersect the ray with the moving tank volume. Integrate front to back
// and depth-test against the first visible smoke, including in the mirror.
export function fire(slots,mobile){
  const mat=nodePass({transparent:true,depthWrite:false,side:BackSide});
  const span=link(slots.span),clock=link(slots.clock),foot=link(slots.foot);
  const night=link(slots.night),projected=link(slots.projected);
  const detail=texture3D(slots.detail.value);
  const gas=texture3D(empty);
  const steps=mobile?setting('fireSamples'):43;
  mat.fragmentNode=Fn(()=>{
    const dir=normalize(positionWorld.sub(cameraPosition)),eye=cameraPosition.sub(foot);
    const corner=span.mul(vec3(-.5,0,-.5));
    const near=corner.sub(eye).div(dir),far=corner.add(span).sub(eye).div(dir);
    const lo=min(near,far),hi=max(near,far);
    const begin=max(max(0,lo.x),max(lo.y,lo.z)),end=min(min(hi.x,hi.y),hi.z);
    Discard(end.lessThanEqual(begin));
    const stride=end.sub(begin).div(steps);
    const pixel=vec2(screenCoordinate.x,screenSize.y.sub(screenCoordinate.y));
    const jitter=fract(fract(dot(pixel,vec2(.06711,.00583))).mul(52.982));
    const first=end.toVar(),light=vec3(0).toVar(),through=float(1).toVar();
    Loop(steps,({i})=>{
      const t=float(i).add(jitter).mul(stride).add(begin);
      const p=eye.add(dir.mul(t));
      const r=length(p.xz.sub(vec2(.13,.04).mul(p.y)));
      If(r.greaterThan(mix(3.6,7.81,clock.y)),()=>{Continue()});
      const plume=fuel(p,clock,span,detail,gas);
      const heat=plume.g.clamp(0,1.4),opacity=max(plume.r.mul(2.03),heat.mul(2.8));
      If(opacity.lessThan(.014),()=>{Continue()});
      const absorbed=exp(opacity.mul(stride).negate()).oneMinus();
      const hot=heat.mul(heat,heat);
      const soot=mix(vec3(.14,.138,.135),vec3(.009,.007,.006),plume.b.mul(2).add(plume.r.mul(.72)).clamp())
        .mul(mix(1,.119,night));
      const torch=vec3(5.54,heat.mul(1.44),heat.mul(heat,.17)).mul(hot)
        .add(vec3(1.8,1.11,.53).mul(smoothstep(.83,1.34,heat)));
      light.addAssign(soot.add(torch).mul(through,absorbed));
      through.mulAssign(absorbed.oneMinus());
      If(through.lessThan(.94),()=>{first.assign(min(first,t))});
      If(through.lessThan(.022),()=>{Break()});
    });
    Discard(through.greaterThan(.988));
    const hit=projected.mul(vec4(cameraPosition.add(dir.mul(first)),1));
    depth.assign(clipDepth(hit)).toStack();
    return vec4(light.div(max(.001,through.oneMinus())),through.oneMinus().mul(clock.w));
  })();
  return {material:mat,field(input){gas.value=input??empty}};
}
