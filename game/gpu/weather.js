import {nodePass} from './material.js';
import {DoubleSide,AdditiveBlending} from 'three/webgpu';
import {Fn,abs,attribute,cameraPosition,cameraProjectionMatrix,cameraViewMatrix,cross,dot,exp,
  length,mix,mod,normalize,positionGeometry,select,sin,smoothstep,varyingProperty,vec2,vec3,vec4} from 'three/tsl';
import {link,sheeted} from './air.js';
import {fall} from './shore.js';
import {turn} from './ripples.js';
import {integrate,clouds} from './clouds.js';
import {spout} from './spout.js';

const project=p=>cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p,1)));
const sheet=()=>nodePass({transparent:true,depthWrite:false,side:DoubleSide,forceSinglePass:true});

function rain(slots,pose,motion){
  const mat=sheet(),p=positionGeometry.xy;
  const boat=link(pose),drive=link(motion);
  const tick=link(slots.tick),gusts=link(slots.gusts),breeze=link(slots.breeze),rain=link(slots.rain);
  const night=link(slots.night),flash=link(slots.flash);
  const amount=varyingProperty('float');
  // A sheet of rain packs the same drops closer and lets each fall further
  // while the shutter is open.
  const heavy=sheeted(),near=heavy?.76:1,by=(node,k)=>heavy?node.mul(k):node;
  mat.vertexNode=Fn(()=>{
    const seed=attribute('seed','vec4');
    const span=vec3(25*near,14*near,25*near);
    const slip=breeze.xy.mul(.38).add(seed.xy.mul(.66));
    const velocity=vec3(slip.x,seed.w.mul(-3.61).sub(8.4),slip.y);
    const drop=breeze.zw.mul(4.4).add(seed.xy.mul(.66,tick),vec2(.9,1.4).mul(sin(tick.mul(1.47))));
    const fall=vec3(drop.x,velocity.y.mul(tick),drop.y);
    const offset=mod(seed.xyz.mul(span).add(fall,span.mul(.5)).sub(cameraPosition),span).sub(span.mul(.5));
    const wp=cameraPosition.add(offset),rel=wp.xz.sub(boat.xy);
    const local=vec2(dot(rel,boat.zw),dot(rel,turn(boat.zw)));
    const dry=drive.y.greaterThan(.5).and(wp.y.lessThan(drive.x.add(2.68)),
      abs(local.x).lessThan(1.01),abs(local.y.sub(.36)).lessThan(1.39));
    const dv=velocity.sub(vec3(boat.w,0,boat.z.negate()).mul(drive.z))
      .add(vec3(breeze.x,0,breeze.y).mul(.12,gusts));
    const across=normalize(cross(dv,offset)),dist=length(offset);
    const world=wp.sub(dv.mul(p.y,by(seed.w.mul(.01).add(.006),2))).add(across.mul(p.x,dist.mul(.00096).add(.0012)));
    const intensity=smoothstep(.77,2.51,dist).mul(smoothstep(8.2*near,12.5*near,dist).oneMinus(),
      seed.z.mul(.56).add(.44),by(rain.mul(.267).add(.156),1.35));
    const shown=dry.not().and(intensity.greaterThan(0));
    amount.assign(select(shown,intensity,0));
    // Collapse invisible canopy/far-corner drops so they generate zero transparent overdraw.
    return select(shown,project(world),vec4(2,2,2,1));
  })();
  mat.fragmentNode=vec4(vec3(.64,.775,.885).mul(night.mul(-.87).add(1,flash)),
    amount.mul(abs(p.x).oneMinus(),p.y.mul(p.y).oneMinus()));
  return mat;
}

function bolt(slots){
  const mat=sheet(),p=positionGeometry.xy;
  mat.blending=AdditiveBlending;mat.toneMapped=false;
  const flash=link(slots.flash);
  const uv=varyingProperty('vec3');
  mat.vertexNode=Fn(()=>{
    const a=attribute('startPoint','vec4'),b=attribute('endPoint','vec3');
    const pivot=mix(a.xyz,b,p.y);
    const side=normalize(cross(b.sub(a.xyz),pivot.sub(cameraPosition)));
    const world=pivot.add(side.mul(p.x,3.3,a.w));
    uv.assign(vec3(p.x,a.w,world.y));
    return select(flash.greaterThan(0),project(world),vec4(2,2,2,1));
  })();
  const y=smoothstep(0,16,uv.z).mul(fall(78,149,uv.z));
  const alpha=exp(abs(uv.x).mul(-4)).mul(.29).add(exp(uv.x.mul(uv.x,-109)).mul(1.13));
  mat.fragmentNode=vec4(.76,.87,1,flash.mul(y,uv.y,alpha));
  return mat;
}

export const weather={integrate,clouds,rain,bolt,spout};
