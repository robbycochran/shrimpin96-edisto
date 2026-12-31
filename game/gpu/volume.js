// Isolated Edisto lighting test. March to the scene depth through a
// shallow layer of brackish air. The two rows of pilings are a small
// analytical shadow proxy for this shot, never authoritative game data.
import * as T from 'three';
import {Fn,Loop,float,vec2,vec3,vec4,uniform,uv,exp,abs,min,max,mix,clamp,smoothstep,
  normalize,pow,fract,floor,length,dot,texture,getViewPosition} from 'three/tsl';
import {ao} from 'three/addons/tsl/display/GTAONode.js';

function screen(fragment,name){
  const mat=new T.NodeMaterial();
  mat.fog=false;mat.depthWrite=false;mat.depthTest=false;
  mat.fragmentNode=fragment;mat.name=name;
  return new T.QuadMesh(mat);
}

export function layers(camera,sky){
  const front=new T.RenderTarget(1,1,{type:T.HalfFloatType,depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)});
  const mist=new T.RenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
  mist.texture.minFilter=mist.texture.magFilter=T.NearestFilter;
  const {sun,night,noise,direct,aim,lamp,time}=sky;
  const view=uniform(new T.Matrix4()),world=uniform(new T.Matrix4()),size=uniform(new T.Vector2());
  const at=(v)=>getViewPosition(v,texture(front.depthTexture,v).r,view);
  const color=texture(front.texture,uv());
  const pass=screen(vec4(color.rgb,1),'Creek');
  const limit=p=>min(length(p),42);

  // Project a light ray onto each row. Fold x by the post spacing and
  // soften the boundaries to integrate the angular size of the sun.
  function inShade(p,z){
    const delta=float(z).sub(p.z).div(sun.z);
    const hit=p.add(sun.mul(delta));
    const width=clamp(delta.mul(.006).add(.042),.04,.22);
    const side=hit.x.sub(2.6);
    const bounded=smoothstep(-.4,.15,side).mul(smoothstep(19.4,19.93,side).oneMinus(),smoothstep(-.06,.15,delta));
    const post=abs(fract(side.div(2.45).add(.5)).sub(.5)).mul(2.45);
    const shade=smoothstep(width.negate(),width,post.sub(.15)).oneMinus()
      .mul(smoothstep(2.46,2.82,hit.y).oneMinus());
    const deck=smoothstep(width.negate(),width,abs(hit.y.sub(1.174)).sub(.204)).oneMinus();
    const rail=smoothstep(width.negate(),width,abs(hit.y.sub(2.14)).sub(.046)).oneMinus().mul(.63);
    return max(shade,max(deck,rail)).mul(bounded);
  }
  const gather=Fn(()=>{
    const v=uv(),pos=at(v).toVar(),endpoint=limit(pos).toVar();
    const stride=endpoint.div(20);
    const dir=normalize(world.mul(vec4(pos,0)).xyz).toVar();
    const eye=world.mul(vec4(0,0,0,1)).xyz;
    const rand=fract(fract(dot(floor(v.mul(size)),vec2(.06711056,.00583715))).mul(52.982));
    const forward=pow(max(dot(sun,dir),0),17).mul(1.86).add(.205);
    const flash=vec3(.91,.72,.48);
    const ambient=mix(vec3(.24,.269,.349),vec3(.012,.023,.047),night);
    const light=vec3(0).toVar();
    const transmittance=float(1).toVar();
    Loop(20,({i})=>{
      const distance=stride.mul(float(i).add(rand));
      const p=eye.add(dir.mul(distance)).toVar();
      const altitude=max(p.y,0);
      const field=p.xz.mul(.27).add(vec2(time.mul(.083),time.mul(.021)));
      const damp=noise(field).mul(.635).add(noise(field.mul(2.32)).mul(.365)).toVar();
      const layer=exp(max(0,altitude.sub(.36)).mul(-1.43)).add(.018);
      const cloud=mix(.12,1.93,smoothstep(.21,.74,damp));
      const air=layer.mul(cloud,stride,.034,mix(.35,1,smoothstep(4,15,distance)));
      const visibility=exp(air.negate()).toVar();
      const blocked=max(inShade(p,-9.6),inShade(p,-11.4));
      const glow=direct.mul(forward,blocked.oneMinus(),night.oneMinus());
      const d=p.sub(lamp),cone=smoothstep(.967,.991,dot(normalize(d),aim));
      const lightFalloff=pow(length(d).mul(.283).add(.58),-2);
      const lit=ambient.add(glow).add(flash.mul(night,cone,lightFalloff,9.3));
      light.addAssign(lit.mul(transmittance,visibility.oneMinus()));
      transmittance.mulAssign(visibility);
    });
    return vec4(light,endpoint);
  });
  const volume=screen(gather(),'Sea fret');
  // Four taps in the half-size target. Drop neighbours that fall off
  // the boat into deep background, especially around the T-top frame.
  const resolve=Fn(()=>{
    const v=uv();
    const depth=limit(at(v)).toVar();
    const pixel=v.mul(size).sub(.5);
    const base=floor(pixel),rem=fract(pixel);
    const sum=vec3(0).toVar(),weights=float(.001).toVar();
    for(const dx of [0,1])for(const dy of [0,1]){
      const f=texture(mist.texture,base.add(vec2(dx+.5,dy+.5)).div(size)).toVar();
      const w=(dx?rem.x:rem.x.oneMinus()).mul(dy?rem.y:rem.y.oneMinus());
      const weight=w.mul(exp(abs(depth.sub(f.a)).div(depth.mul(.071).add(.17)).negate()));
      sum.addAssign(f.rgb.mul(weight));weights.addAssign(weight);
    }
    const scatter=sum.div(weights);
    const veil=clamp(dot(scatter,vec3(.321,.487,.191)).mul(.8),0,.37);
    return vec4(color.rgb.mul(veil.oneMinus()).add(scatter),1);
  });
  const blend=screen(resolve(),'Resolve depth edges');
  const contact=ao(texture(front.depthTexture),null,camera);
  contact.resolutionScale=.64;
  contact.samples.value=8;contact.radius.value=.31;contact.thickness.value=.32;contact.scale.value=1.35;
  const factor=contact.getTextureNode().r.mul(.72).add(.28);
  const occlude=screen(vec4(color.rgb.mul(factor),1),'Seat contact');
  function resize(w,h){
    front.setSize(w,h);
    size.value.set(Math.ceil(w/2),Math.ceil(h/2));
    mist.setSize(size.value.x,size.value.y);
  }
  function paint(renderer,scene,effect){
    renderer.setRenderTarget(front);
    renderer.render(scene,camera);
    view.value.copy(camera.projectionMatrixInverse);
    world.value.copy(camera.matrixWorld);
    if(effect==='air'){
      renderer.setRenderTarget(mist);
      volume.render(renderer);
    }
    renderer.setRenderTarget(null);
    (effect==='air'?blend:effect==='ao'?occlude:pass).render(renderer);
  }
  return {resize,paint};
}
