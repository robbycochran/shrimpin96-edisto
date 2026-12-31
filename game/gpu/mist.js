import {DataTexture,HalfFloatType,LinearFilter,Matrix4,NoBlending,QuadMesh,RedFormat,RenderTarget,
  RepeatWrapping,Vector3} from 'three/webgpu';
import {Fn,If,Loop,abs,dot,exp,float,floor,fract,getViewPosition,length,max,min,mix,normalize,pow,
  screenUV,smoothstep,texture,uniform,vec2,vec3,vec4} from 'three/tsl';
import {lighting} from '../sky.js';
import {randomSeed} from '../math.js';
import {withTargets} from '../passes.js';
import {link} from './air.js';
import {patrolLight} from './field.js';
import {nodePass} from './material.js';

export function mistSize(w,h){
  const scale=Math.min(.5,Math.sqrt(290000/(w*h)));
  return [Math.ceil(w*scale),Math.ceil(h*scale)];
}

// Optical depth per metre at the water, from the low sun and from the night.
// High daylight has neither. Keep it in step with the density in the shader.
export const thickness=(warm,cloud,dark)=>warm*(1-cloud)*(1-dark)*.033+dark*.019;

// The same depth that hid the water behind a piling ends the integration.
// Keep the drift in world space so it doesn't turn with the camera.
export function creekMist(depth,watch){
  const target=new RenderTarget(1,1,{type:HalfFloatType,depthBuffer:false});
  const rand=randomSeed(7356);
  const noise=new DataTexture(Uint8Array.from({length:256*256},()=>rand()*256),256,256,RedFormat);
  noise.minFilter=noise.magFilter=LinearFilter;
  noise.wrapS=noise.wrapT=RepeatWrapping;noise.needsUpdate=true;
  const inv=uniform(new Matrix4()),world=uniform(new Matrix4()),size=uniform(vec2(1,1));
  const source=uniform(new Vector3()),axis=uniform(new Vector3()),power=uniform(0),rays=uniform(1),seen=uniform(1);
  const time=link(lighting.seaState).x,dark=link(lighting.night),sun=link(lighting.sun);
  const color=link(lighting.lightColor),warm=link(lighting.warmth),cloud=link(lighting.cloudCover);
  const origin=link(lighting.canopyOrigin),shade=texture(lighting.shadows.value),field=texture(noise);
  const at=v=>getViewPosition(v,texture(depth,v).level(0).r,inv);
  const limit=p=>min(length(p),72);
  const plain={blending:NoBlending,depthTest:false,depthWrite:false,toneMapped:false};
  const drift=time.mul(vec2(.24,.07)),reach=view=>min(length(view),190);
  // A patrol's beams are smooth in the air. Draw them at a third of the size.
  const beams=patrolLight&&new RenderTarget(1,1,{type:HalfFloatType,depthBuffer:false});
  let swept;
  if(beams){
    const air=nodePass({name:'Patrol beams',...plain});
    air.fragmentNode=Fn(()=>{
      const view=at(screenUV).toVar();
      return patrolLight.air(world.mul(vec4(0,0,0,1)).xyz,normalize(world.mul(vec4(view,0)).xyz).toVar(),reach(view),field,drift);
    })();
    swept=new QuadMesh(air);
  }
  const fog=nodePass({name:'Creek mist',...plain});
  fog.fragmentNode=Fn(()=>{
    const st=screenUV,view=at(st).toVar(),end=limit(view).toVar();
    const step=end.div(14),direction=normalize(world.mul(vec4(view,0)).xyz).toVar();
    const eye=world.mul(vec4(0,0,0,1)).xyz;
    const jitter=fract(fract(dot(floor(st.mul(size)),vec2(.06711056,.00583715))).mul(52.982));
    const lowSun=warm.mul(cloud.oneMinus(),dark.oneMinus());
    const forward=pow(max(0,dot(direction,sun)),16).mul(1.25,rays);
    const air=mix(vec3(.17,.205,.26).add(color.mul(.23)),vec3(.03,.063,.12),dark);
    const scatter=vec3(0).toVar(),trans=float(1).toVar();
    Loop(14,({i})=>{
      const t=float(i).add(jitter).mul(step);
      const p=eye.add(direction.mul(t)).toVar();
      const pos=p.xz.add(drift);
      const patch=field.sample(pos.mul(vec2(.14,.32).div(256))).level(0).r.mul(.7)
        .add(field.sample(pos.mul(vec2(.41,.75).div(256))).level(0).r.mul(.3)).toVar();
      const height=max(0,p.y.sub(.22).sub(patch.mul(.51)));
      const amount=smoothstep(.28,.77,patch).mul(1.18).add(.16);
      const density=exp(height.mul(-1.34)).mul(amount,smoothstep(2.8,11,t),
        lowSun.mul(.033).add(dark.mul(.019)),step);
      // Projected tree heights already track the selected sun and the tide.
      const roof=shade.sample(p.xz.sub(origin).div(2048).add(.5)).level(0).r.mul(24);
      const lit=smoothstep(p.y,p.y.add(3.7),roof).oneMinus();
      const shafts=color.mul(forward,lit,lowSun);
      const d=p.sub(source);
      const cone=smoothstep(.961,.992,dot(normalize(d),axis));
      const beam=cone.mul(power).div(dot(d,d).mul(.034).add(1.25));
      const tint=air.add(shafts).add(vec3(1,.86,.59).mul(beam,6.6));
      const visibility=exp(density.negate()).toVar();
      scatter.addAssign(tint.mul(visibility.oneMinus(),trans));
      trans.mulAssign(visibility);
    });
    if(beams)patrolLight.fog(eye,direction,reach(view),texture(beams.texture,st).level(0).toVar(),field,drift,scatter);
    return vec4(scatter,end);
  })();
  const quad=new QuadMesh(fog);
  let drawn=false;
  function draw(renderer){renderer.setRenderTarget(target);quad.render(renderer)}
  function sweep(renderer){renderer.setRenderTarget(beams);swept.render(renderer)}
  return {
    resize(w,h){
      const [x,y]=mistSize(w,h);
      size.value.set(x,y);target.setSize(x,y);
      beams?.setSize(Math.ceil(x/3),Math.ceil(y/3));
    },
    render(renderer,camera){
      // Clear air adds nothing, so leave the march out until dusk or until a
      // patrol's lamps cross it. Draw it once at the start all the same, or
      // either would wait for its shader.
      const {warmth,cloudCover,night}=lighting;
      seen.value=thickness(warmth.value,cloudCover.value,night.value)>0||patrolLight?.lit?1:0;
      if(drawn&&!seen.value)return;
      inv.value.copy(camera.projectionMatrixInverse);world.value.copy(camera.matrixWorld);
      const {lamp,settings}=watch;
      rays.value=settings.air==='rays'?1:0;
      source.value.copy(lamp.position);
      axis.value.copy(lamp.target.position).sub(lamp.position).normalize();
      power.value=rays.value*lamp.intensity/115/(1+4*lighting.lampReach.value);
      if(beams&&(!drawn||patrolLight?.lit))withTargets(renderer,sweep);
      drawn=true;
      withTargets(renderer,draw);
    },
    combine(c,st){
      const out=c.toVar();
      If(seen.greaterThan(0),()=>{
        // The haze is coarser than the scene. Away from an outline one smooth
        // sample will do. Across one it mixes two surfaces, so gather only the
        // texels at this pixel's own depth. That also keeps the glass clear.
        const end=limit(at(st)).toVar(),mist=texture(target.texture,st).level(0).toVar();
        const near=a=>smoothstep(0,1,abs(end.sub(a)).div(end.mul(.16).add(.4))).oneMinus();
        const haze=mist.rgb.mul(near(mist.a)).toVar();
        If(end.greaterThan(2.8).and(near(mist.a).lessThan(.97)),()=>{
          const spot=st.mul(size).sub(.5).toVar(),base=floor(spot).toVar(),part=spot.sub(base).toVar();
          const sum=vec3(0).toVar(),total=float(0).toVar();
          const take=(x,y,share)=>{
            const tap=texture(target.texture,base.add(vec2(x+.5,y+.5)).div(size)).level(0).toVar();
            const weight=near(tap.a).mul(share).toVar();
            sum.addAssign(tap.rgb.mul(weight));total.addAssign(weight);
          };
          const {x,y}=part;
          take(0,0,x.oneMinus().mul(y.oneMinus()));take(1,0,x.mul(y.oneMinus()));
          take(0,1,x.oneMinus().mul(y));take(1,1,x.mul(y));
          // A gap narrower than a texel can miss all four. Look one further out.
          If(total.lessThan(.02),()=>{
            take(-1,0,.02);take(2,1,.02);take(1,-1,.02);take(0,2,.02);
          });
          haze.assign(sum.div(max(total,.001)));
        });
        const scatter=haze.mul(smoothstep(2.8,6,end));
        const veil=min(.42,dot(scatter,vec3(.29,.56,.15)).mul(mix(1,5.5,dark)));
        out.assign(c.mul(veil.oneMinus()).add(scatter));
      });
      return out;
    },
    dispose(){
      target.dispose();noise.dispose();quad.material.dispose();
      beams?.dispose();swept?.material.dispose();
    }
  };
}
