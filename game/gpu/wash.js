import * as T from 'three/webgpu';
import {Fn,If,uniform,attribute,positionGeometry,modelViewMatrix,cameraViewMatrix,cameraProjectionMatrix,
  varyingProperty,screenSize,texture,abs,cos,dot,exp,float,fract,length,max,mix,normalize,select,sign,sin,
  smoothstep,step,vec2,vec3,vec4} from 'three/tsl';
import {rollerField} from '../rollers.js';
import {lighting} from '../sky.js';
import {MAIN_DETAIL} from '../mirror.js';
import {link} from './air.js';
import {fall} from './shore.js';

// Fidelity lets a low sun shine through the spray. Set before it is built.
let shine;
export let stern;
export const rollingWith=next=>{stern=next};
export const shineWith=next=>{shine=next};

const bell=x=>exp(x.mul(x).negate());
function ribbon(extent){
  const material=new T.NodeMaterial();
  material.side=T.DoubleSide;
  material.depthWrite=material.depthTest=material.toneMapped=material.fog=false;
  // Three samples a render texture from its top row. Store north at
  // the top on both backends so world XZ uses the same UV convention.
  material.vertexNode=vec4(positionGeometry.xz.mul(vec2(2/extent,-2/extent)),0,1);
  const flow=attribute('flow','vec4');
  const plain=()=>vec4(flow.xyz.mul(flow.w),flow.w);
  // The water picks its wake each time it is built. Pick here in the same way,
  // so both go back to the plain one after a lost device.
  material.fragmentNode=stern?Fn(()=>stern?stern.deposit(flow):plain())():plain();
  return {material,rolling:!!stern,compact:!!stern?.compact,cam:new T.OrthographicCamera(-1,1,1,-1,0,1)};
}

// GPU points are one pixel wide. Reuse each particle's position and
// lifetime as instance attributes and expand the four corners in clip
// space so the same metre-to-pixel calibration works on a phone.
function spray(points,life){
  const geo=new T.InstancedBufferGeometry();
  const vertices=new T.InstancedBufferAttribute(points,3);
  const lives=new T.InstancedBufferAttribute(life,1);
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  geo.setAttribute('center',vertices);geo.setAttribute('life',lives);
  geo.instanceCount=life.length;
  const mat=new T.NodeMaterial();
  mat.transparent=true;mat.depthWrite=false;mat.fog=false;
  const height=uniform(600),fade=attribute('life','float'),glow=shine&&varyingProperty('float');
  const coord=positionGeometry.xy;
  mat.vertexNode=Fn(()=>{
    const eye=modelViewMatrix.mul(vec4(attribute('center','vec3'),1));
    const clip=cameraProjectionMatrix.mul(eye);
    if(shine)glow.assign(shine.toward(attribute('center','vec3')));
    const px=stern?stern.pixels(fade,screenSize.y.mul(cameraProjectionMatrix.element(1).y),clip.w):fade.oneMinus().mul(.068).add(.021).mul(height).div(max(.01,clip.w)).clamp(1,25);
    const size=px.mul(clip.w).div(screenSize);
    return select(fade.greaterThan(0),vec4(clip.xy.add(coord.mul(size)),clip.zw),vec4(2,2,2,1));
  })();
  const a=fall(.26,1,length(coord)).mul(fade,.67);
  const light=mix(1,.15,link(lighting.night));
  // Alpha blending happens before display tone mapping. Excess energy
  // here made the closest droplets glow against a dark storm at sea.
  const drop=(stern?.drop??vec3(.39,.48,.52)).mul(light);
  mat.fragmentNode=vec4(shine?shine.through(drop,glow,.5):drop,a);
  const cloud=new T.Mesh(geo,mat);cloud.name='Prop spray';
  cloud.layers.set(MAIN_DETAIL);
  return {cloud,vertices,lives,height};
}
// Each past hull position emits a pair of propagating wave packets.
// Store height, X and Z derivative, then breaking energy.
function roller(){
  const mat=new T.NodeMaterial();
  Object.assign(mat,{depthWrite:false,depthTest:false,transparent:true,side:T.DoubleSide,forceSinglePass:true,
    toneMapped:false,fog:false,blending:T.CustomBlending,blendEquation:T.AddEquation,blendSrc:T.OneFactor,blendDst:T.OneFactor});
  const p=positionGeometry.xy,pose=attribute('pose','vec4'),size=attribute('sizeAmp','vec2');
  const along=vec2(pose.z,pose.w.negate());
  const point=pose.xy.add(along.mul(p.x,rollerField.step),pose.wz.mul(p.y,size.x));
  mat.vertexNode=vec4(point.mul(vec2(2,-2).div(rollerField.span)),0,1);
  const weight=size.y.mul(smoothstep(0,1,abs(p.x).oneMinus()));
  const d=vec3(0,1.64,3.16).add(p.y),peaks=bell(d).mul(vec3(1,-.335,.137));
  const slope=pose.wz.div(size.x).mul(dot(d,peaks),-2);
  mat.fragmentNode=vec4(dot(peaks,vec3(1)),slope,peaks.x).mul(weight);
  return {mat,cam:new T.OrthographicCamera(-1,1,1,-1,0,1)};
}
export function rollerAt(map,d){
  const uv=d.div(rollerField.span),out=vec4(0).toVar();
  If(max(abs(uv.x),abs(uv.y)).lessThanEqual(.498),()=>{
    const r=map.sample(uv.add(.5).clamp(0,1)).level(0);
    out.assign(vec4(r.x.clamp(-.62,1.15),r.yzw));
  });
  return out;
}
export const trailPort={Target:T.RenderTarget,ribbon,spray,roller};

export function sheets(clock,noise,scene,lamps){
  const mat=new T.NodeMaterial();
  mat.transparent=true;mat.depthWrite=false;mat.fog=false;
  const aboard=lamps&&varyingProperty('vec3');
  const birth=attribute('birth','vec4'),velocity=attribute('velocity','vec4'),climb=attribute('climb','float');
  const seed=velocity.w,sheet=step(.788,seed);
  const now=link(clock),wind=link(lighting.breeze);
  const night=link(lighting.night),flash=link(lighting.flash);
  const color=link(lighting.lightColor),haze=link(lighting.hazeColor);
  const fade=varyingProperty('float'),above=varyingProperty('float'),glow=shine&&varyingProperty('float');
  const coord=positionGeometry.xy;
  mat.vertexNode=Fn(()=>{
    const t=now.sub(birth.w);
    const drag=vec3(wind.x.mul(.16),-5.84,wind.y.mul(.16));
    const x=birth.xyz.add(velocity.xyz.mul(t),drag.mul(t,t));
    const v=velocity.xyz.sub(vec3(0,t.mul(11.68),0));
    const eye=cameraViewMatrix.mul(vec4(x,1));
    const axis=normalize(cameraViewMatrix.mul(vec4(v,0)).xy.add(.001));
    const w=mix(seed.mul(.017).add(.005),t.mul(fract(seed.mul(100)).mul(.25).add(.61)).add(.087),sheet);
    const span=w.add(mix(length(v).mul(.0017).add(.014),t.mul(.62).add(.24),sheet));
    const corner=axis.mul(coord.x,span).add(vec2(axis.y.negate(),axis.x).mul(coord.y,w));
    const h=x.y.sub(birth.y);
    // Height of this corner over the water its drop is crossing.
    const lift=dot(corner,cameraViewMatrix.mul(vec4(0,1,0,0)).xy);
    above.assign(select(climb.greaterThan(-50),h.add(lift).sub(climb.mul(t)),1));
    if(shine)glow.assign(shine.toward(x));
    if(lamps)aboard.assign(lamps.point(x,corner));
    fade.assign(smoothstep(0,.049,t).mul(fall(.26,1.37,t),smoothstep(.33,1.16,eye.z.negate()),smoothstep(mix(-.46,-.16,sheet),mix(.13,.34,sheet),h)));
    const show=t.greaterThanEqual(0).and(t.lessThanEqual(1.41),h.greaterThanEqual(-.62));
    return select(show,cameraProjectionMatrix.mul(vec4(eye.xy.add(corner),eye.zw)),vec4(2,2,2,1));
  })();
  const map=texture(noise.value);
  const offset=vec2(56,95).mul(seed);
  const mist=map.sample(coord.mul(vec2(.134,.091)).add(offset));
  const dust=map.sample(coord.mul(.39).add(offset.yx,mist.rg.mul(.043)));
  const cloud=mist.b.mul(.54).add(dust.b.mul(.31),dust.a.mul(.15));
  const fleck=smoothstep(.64,.96,mist.a.add(dust.r.mul(.12)));
  const veil=smoothstep(.215,.88,cloud).mul(.46,dust.a.mul(.58).add(.65)).add(.021,fleck.mul(.56));
  const alpha=fall(.01,1,dot(coord,coord)).mul(fade,smoothstep(0,.45,above),mix(.81,veil,sheet));
  const water=mix(vec3(.57,.73,.81),vec3(.91,1.12,1.22),seed);
  const lit=vec3(night.mul(-.42).add(.48,flash.mul(.57))).add(color.mul(.59),haze.mul(.24));
  const body=water.mul(lamps?lamps.sky(lit,night,flash,sheet):lit);
  const sunlit=shine?shine.through(body,glow,veil.mul(sheet)):body;
  const litDrops=lamps?sunlit.add(lamps.color(aboard,night,veil,sheet)):sunlit;
  mat.fragmentNode=vec4(litDrops,alpha);
  return mat;
}

// Read premultiplied data. Dividing after interpolation keeps empty
// neighbours from becoming a bright stripe at the edge of the ribbon.
function sample(strip,delta){
  const value=strip.sample(delta.div(112).add(.5).clamp(0,1)).level(0);
  const flow=value.xyz.div(max(.0001,value.w));
  return {x:flow.x,len:flow.y,age:flow.z,speed:value.w};
}
export function ridgeHeight(strip,delta,shore,t){
  if(stern)return stern.height(strip,delta,shore);
  const out=float(0).toVar();
  If(dot(delta,delta).lessThan(2704).and(shore.greaterThan(0)),()=>{
    const {x,len,age,speed}=sample(strip,delta);
    const weight=speed.mul(smoothstep(.6,4,len),fall(0,8.5,age),fall(31,52,length(delta)),smoothstep(0,2,shore));
    If(weight.greaterThan(0),()=>{
      const u=abs(x).sub(.73,len.mul(.272)).div(len.mul(.023).add(.46));
      const ridge=bell(u).mul(.126).sub(bell(u.add(1.51).mul(Math.sqrt(.72))).mul(.075));
      const r=x.div(len.mul(.17).add(.67));
      const rollers=sin(len.mul(2.7).add(x.mul(x,.34),t.mul(3.1))).mul(.06,bell(r),exp(len.mul(-.045)));
      out.assign(weight.mul(ridge.add(rollers)));
    });
  });
  return out;
}

export function wash(strip,delta,right,t,plow,motor,jitter,fine,wide){
  if(stern)return stern.read(strip,delta,right,jitter,fine,wide);
  const slope=vec2(0).toVar(),prop=float(0).toVar(),line=float(0).toVar();
  If(dot(delta,delta).lessThan(3025),()=>{
    const {x,len,age,speed}=sample(strip,delta);
    const strength=speed.mul(fall(0,8.5,age),fall(42,55,length(delta)));
    If(strength.greaterThan(0),()=>{
      const lateral=abs(x),aft=vec2(right.y.negate(),right.x);
      const kelvin=lateral.sub(.73,len.mul(.272)).add(jitter.mul(len.mul(.013).add(.091)));
      const outer=smoothstep(.5,3,len).mul(strength);
      const offset=kelvin.div(len.mul(.026).add(.38));
      const crest=bell(offset).add(bell(offset.add(3.6).mul(1.15)).mul(.38)).mul(outer);
      const ridge=sin(kelvin.mul(5).sub(len.mul(.046))).mul(bell(offset.mul(.27)),outer);
      const center=bell(lateral.add(jitter.mul(.43)).div(len.mul(.104).add(.46)))
        .mul(smoothstep(2.68,4.1,len),strength,wide.mul(.5).add(.82),
          abs(motor.x).mul(.77).add(.23),motor.z.oneMinus());
      const behind=max(0,len.sub(3));
      const fan=abs(lateral.sub(len.mul(.32),.36,jitter.mul(.23)));
      const trail=smoothstep(2,6,len).mul(strength,exp(behind.mul(-.031)));
      const roller=sin(fan.mul(4.24).sub(t.mul(.34)).add(len.mul(.22))).mul(exp(fan.mul(-.61)));
      const across=cos(len.mul(2.7).add(lateral.mul(lateral,.34),t.mul(3.1)))
        .mul(bell(lateral.div(len.mul(.17).add(.8))));
      slope.assign(right.mul(sign(x),ridge.mul(.29).add(trail.mul(.26,roller))).add(aft.mul(trail,.17,across)));
      const streak=bell(lateral.sub(behind.mul(.095)).add(jitter.mul(.68)).div(behind.mul(.045).add(.28)));
      prop.assign(center.mul(.69).add(trail.mul(streak,fine.mul(.82).add(.48))));
      line.assign(crest.mul(.79).add(trail.mul(.41,max(0,roller))).mul(plow.mul(.62).add(1)));
    });
  });
  return {slope,prop,line};
}
