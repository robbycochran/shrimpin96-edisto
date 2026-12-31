import {nodePass} from './material.js';
// Integrate only inside the box surrounding the funnel. Narrow the
// interval around the bent centre before sampling erosion and spray.
import {BackSide} from 'three/webgpu';
import {Fn,If,Loop,Break,Continue,Discard,abs,cameraPosition,clamp,cos,dot,exp,float,
  fract,length,max,min,mix,normalize,positionWorld,pow,screenCoordinate,sin,smoothstep,
  texture3D,vec2,vec3,vec4} from 'three/tsl';
import {link} from './air.js';
import {fall} from './shore.js';
import {turn} from './ripples.js';
import {setting} from '../governor.js';

export function spout(slots,origin,size,mobile){
  const mat=nodePass({transparent:true,side:BackSide,depthWrite:false});
  const base=link(origin),height=link(size),tick=link(slots.tick),vortex=link(slots.vortex);
  const flash=link(slots.flash),sun=link(slots.sun),night=link(slots.night),haze=link(slots.hazeColor);
  const n=mobile?setting('spoutSamples'):34,field=texture3D(slots.volume.value);
  const sample=p=>field.sample(p).level(0);
  const center=h=>vec2(.134,-.088).add(vec2(sin(h.mul(8).add(tick.mul(.74))).mul(.05),
    cos(h.mul(7).add(tick.mul(.55))).mul(.046))).mul(h);
  mat.fragmentNode=Fn(()=>{
    const a=cameraPosition.sub(base).div(height),d=normalize(positionWorld.sub(cameraPosition));
    const lo=vec3(-.71,-.05,-.71).sub(a).div(d),hi=vec3(.71,1.27,.71).sub(a).div(d);
    const enter=min(hi,lo),leave=max(hi,lo);
    const begin=max(0,max(enter.x,max(enter.y,enter.z))).toVar();
    const end=min(leave.x,min(leave.y,leave.z)).toVar();
    Discard(begin.greaterThanEqual(end));
    const h=clamp(a.y.add(d.y.mul(end.add(begin),.5)),0,1).toVar();
    const span=h.mul(h,.51).add(.161,fall(.09,.33,h).mul(.21));
    const mid=dot(center(h).sub(a.xz),d.xz).div(max(.001,dot(d.xz,d.xz)));
    const edge=span.div(max(.001,length(d.xz)));
    If(abs(d.y).lessThan(.87),()=>{
      begin.assign(max(begin,mid.sub(edge)));
      end.assign(min(end,mid.add(edge)));
    });
    Discard(begin.greaterThanEqual(end));
    const ds=end.sub(begin).div(n);
    const phase=fract(fract(dot(screenCoordinate.xy,vec2(.06711,.00583))).mul(52.982));
    const rgb=vec3(0).toVar(),trans=float(1).toVar();
    const dir=normalize(sun.xz.add(.001)),mist=vortex.w.div(height);
    Loop(n,({i})=>{
      const p=a.add(d.mul(begin.add(float(i).add(.27,phase.mul(.46)).mul(ds))));
      const y=p.y,uv=p.xz.sub(center(y)),r=length(uv);
      const heel=fall(0,.198,y),rad=heel.mul(.017).add(.036,y.mul(.017),pow(max(0,y),5).mul(.18));
      If(r.greaterThan(rad.mul(1.95).add(.042)).and(y.greaterThan(.26)),()=>{Continue()});
      const ring=abs(r.sub(mist.mul(y.mul(-.32/.147).add(1.05))));
      const angle=y.mul(3).sub(tick.mul(heel.mul(.83).add(1.16,cos(r.mul(13)).mul(.14))));
      const twist=uv.mul(cos(angle)).add(turn(uv).mul(sin(angle)));
      const q=vec3(twist.mul(1.23),y.mul(.623).sub(tick.mul(.075)));
      const cells=sample(q);
      const ridge=sample(q.mul(vec3(3.5,3.5,1.17)).add(tick.mul(.023))).r;
      const detail=cells.r.sub(.5).mul(.68).add(ridge.sub(.5).mul(.56),cells.g.sub(.5).mul(.12));
      const sdf=r.sub(rad.mul(detail.mul(1.73).add(1)));
      const fade=fall(.73,1.26,y).mul(smoothstep(-.014,.071,y));
      const core=fall(-.018,smoothstep(.8,1.22,y).mul(.1).add(.015),sdf).mul(fade);
      const skirt=fall(0,rad.mul(.52).add(.049),sdf).mul(fade);
      const gas=core.mul(20).add(skirt.mul(5)).mul(detail.mul(1.35).add(.86));
      const eddy=sample(vec3(twist.mul(3.7),y.mul(1.67).sub(tick.mul(.32)))).g;
      const foam=fall(.006,mist.mul(.46).add(.026),ring.sub(detail.mul(.14)))
        .mul(fall(.007,.146,y.sub(detail.mul(.27))));
      const spray=foam.add(heel.mul(.44,fall(.01,mist.mul(detail.add(1.74)),r),cells.g))
        .mul(eddy.mul(eddy,1.52).add(.32),smoothstep(-.049,.004,y));
      const water=spray.mul(14),mass=max(0,gas.add(water));
      const opacity=exp(mass.mul(ds,vortex.z).negate()).oneMinus();
      const light=clamp(dot(uv.div(max(.005,r)),dir).mul(.43).add(.52,detail.mul(1.03)),0,1);
      const fog=mix(vec3(.008,.016,.027),vec3(.164,.202,.229),light.mul(light));
      const surf=mix(vec3(.067,.111,.139),vec3(.45,.54,.57),light);
      const tint=mix(fog,surf,water.div(max(.001,mass))).mul(mix(1,.102,night).add(flash.mul(1.16)));
      rgb.addAssign(tint.mul(trans,opacity));
      trans.mulAssign(opacity.oneMinus());
      If(trans.lessThan(.017),()=>{Break()});
    });
    const alpha=trans.oneMinus();
    Discard(alpha.lessThan(.005));
    const distance=length(cameraPosition.sub(base));
    const color=mix(rgb.div(max(.001,alpha)),haze,smoothstep(115,670,distance).mul(.46));
    return vec4(color,alpha.mul(fall(570,910,distance)));
  })();
  return mat;
}
