import {CustomToneMapping,NoToneMapping,LinearSRGBColorSpace,Vector2} from 'three/webgpu';
import {Fn,If,acesFilmicToneMapping,dot,max,min,mix,smoothstep,uniform,vec3,vec4} from 'three/tsl';
import {lighting} from '../sky.js';
import {readQuality} from '../governor.js';

// Without Fidelity's mist and glare, low sun leaves the bank cold and
// dark. Let a little warm light reach the shadows as the sun drops.
export function daylightGain(gain,{warmth,cloudCover,night}){
  return gain.set(warmth.value*(1-cloudCover.value),Math.max(cloudCover.value,night.value));
}

// Approximate the daylight curve in lens.js in the existing output pass.
// Fit one rational curve to the toe, straight middle and shoulder. The
// fourth channel carries brightness so warm clouds keep their colour.
const daylight=Fn(([color,exposure])=>{
  const gain=new Vector2();
  const light=uniform(gain).onRenderUpdate(()=>daylightGain(gain,lighting));
  const warm=light.x,plain=light.y,out=vec3(0).toVar();
  If(plain.lessThan(1),()=>{
    const cast=vec3(.14,.05,-.05).mul(warm).add(1.06);
    const lift=vec3(.009,.005,.002).mul(warm);
    const c=max(color.mul(cast).add(lift),0).toVar();
    const x=vec4(c,dot(c,vec3(.2126,.7152,.0722))).toVar();
    const roll=x.mul(x.mul(1.337).add(.0073)).div(x.mul(x.add(.463)).add(.149)).clamp().toVar();
    const whole=min(1,c.mul(roll.w.div(max(x.w,1e-5))));
    out.assign(mix(roll.rgb,whole,smoothstep(.5,1.6,x.w).oneMinus().mul(.5)));
  });
  // Keep the old curve in storms and at night. Blend as the light fades.
  If(plain.greaterThan(0),()=>{
    out.assign(mix(out,acesFilmicToneMapping(color,exposure),plain));
  });
  return out;
});

export function daylightCurve(host){
  const query=new URLSearchParams(host.location.search);
  if(query.get('dayfilm')!=='on'||readQuality(host)!=='auto')return;
  return renderer=>{
    renderer.library.addToneMapping(daylight,CustomToneMapping);
    renderer.toneMapping=CustomToneMapping;
  };
}

// These overlays are already in displayed RGB. Composite over the presented
// camera without applying the sky exposure and transfer function twice.
export function drawDisplay(renderer,scene,camera){
  displaySpace(renderer,()=>renderer.render(scene,camera));
}

// compileAsync collects the target synchronously. Restore the world
// settings before yielding so a later frame can use its normal exposure.
export function displaySpace(renderer,draw){
  const tone=renderer.toneMapping,space=renderer.outputColorSpace;
  renderer.toneMapping=NoToneMapping;
  renderer.outputColorSpace=LinearSRGBColorSpace;
  try{return draw()}
  finally{renderer.toneMapping=tone;renderer.outputColorSpace=space}
}
