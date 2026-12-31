// Shade where things meet: under a gunwale, between the pilings, at the foot of
// a tree line. Read back from the depth of the finished picture at half size,
// so it covers every object and needs no new material. The same pass walks a
// short way toward the sun for the shadows the boat's own map can't hold.
import {HalfFloatType,LinearFilter,Matrix4,NoBlending,QuadMesh,RenderTarget,Vector3,Vector4} from 'three/webgpu';
import {Fn,If,Loop,abs,clamp,cos,cross,dot,exp,float,floor,fract,getViewPosition,max,min,mix,normalize,
  screenUV,select,sin,smoothstep,texture,uniform,vec2,vec3,vec4} from 'three/tsl';
import {lighting,cloudLight} from '../sky.js';
import {withTargets} from '../passes.js';
import {link} from './air.js';
import {nodePass} from './material.js';

const taps=9,strides=8,far=260;
export function trace(e,sun,east,south){
  const lean=1/Math.max(.025,sun.y),x=sun.x*lean,z=sun.z*lean;
  east.set(e[0]-x*e[1],e[4]-x*e[5],e[8]-x*e[9],e[12]-x*e[13]);
  south.set(e[2]-z*e[1],e[6]-z*e[5],e[10]-z*e[9],e[14]-z*e[13]);
}
export function contact(depth,flats){
  const make=()=>new RenderTarget(1,1,{type:HalfFloatType,depthBuffer:false,minFilter:LinearFilter,magFilter:LinearFilter});
  const raw=make(),soft=make();
  // The place where a view point's sunbeam meets the water, as two rows.
  const east=uniform(new Vector4()),south=uniform(new Vector4());
  const inv=uniform(new Matrix4()),proj=uniform(new Matrix4()),size=uniform(vec2(1)),toSun=uniform(new Vector3()),lit=uniform(0),haze=uniform(0);
  const at=v=>getViewPosition(v,texture(depth,v).level(0).r,inv);
  const plain={blending:NoBlending,depthTest:false,depthWrite:false,toneMapped:false};
  const find=nodePass({...plain,name:'Contact shade'});
  find.fragmentNode=Fn(()=>{
    const st=screenUV,px=vec2(1).div(size),z=texture(depth,st).level(0).r;
    const out=vec2(1).toVar();
    const p=at(st).toVar(),away=p.z.negate();
    If(z.lessThan(.99999).and(away.lessThan(far)),()=>{
      // The nearer neighbor on each side belongs to the same surface.
      const nearer=(a,b)=>select(abs(a.z.sub(p.z)).lessThan(abs(b.z.sub(p.z))),a.sub(p),p.sub(b));
      const dx=nearer(at(st.add(vec2(px.x,0))),at(st.sub(vec2(px.x,0))));
      const dy=nearer(at(st.sub(vec2(0,px.y))),at(st.add(vec2(0,px.y))));
      const n=normalize(cross(dx,dy)).toVar();
      const grain=fract(fract(dot(floor(st.mul(size)),vec2(.06711056,.00583715))).mul(52.982)).toVar();
      // Half a metre on deck, wider in the trees, so a far bank has form too.
      const reach=away.mul(.034).add(.32).toVar();
      const wide=clamp(reach.mul(proj.element(1).y).div(away).mul(.5),px.y.mul(3),.11).toVar();
      const shut=float(0).toVar();
      Loop(taps,({i})=>{
        const k=float(i).add(grain).div(taps),turn=float(i).mul(2.3999).add(grain.mul(6.2832));
        const off=vec2(cos(turn).mul(size.y.div(size.x)),sin(turn)).mul(k,wide);
        const v=at(st.add(off)).sub(p).toVar(),d=dot(v,v);
        const near=max(0,float(1).sub(d.div(reach.mul(reach)))).toVar();
        shut.addAssign(max(0,dot(v,n).sub(away.mul(.0022).add(.012))).div(d.add(.0004).sqrt()).mul(near));
      });
      out.x.assign(max(.3,float(1).sub(shut.mul(3.1/taps))));
      const step=toSun.mul(away.mul(.028).add(.22).div(strides)).toVar();
      const facing=dot(n,toSun);
      // Look the cloud up only for a face that can see the sun.
      If(lit.greaterThan(.02).and(facing.greaterThan(.02)),()=>{
        const at4=vec4(p,1);
        const beam=cloudLight?lit.mul(cloudLight.sample(vec2(dot(east,at4),dot(south,at4))).oneMinus()).toVar():lit;
        If(beam.greaterThan(.02),()=>{
          const q=p.add(n.mul(away.mul(.0018).add(.006))).add(step.mul(grain)).toVar(),hit=float(0).toVar();
          Loop(strides,()=>{
            q.addAssign(step);
            const c=proj.mul(vec4(q,1)),uv=c.xy.div(c.w).mul(vec2(.5,-.5)).add(.5);
            const gap=at(uv).z.sub(q.z);
            If(gap.greaterThan(away.mul(.001).add(.004)).and(gap.lessThan(away.mul(.02).add(.16))),()=>{hit.assign(1)});
          });
          out.y.assign(hit.mul(beam).oneMinus());
        });
      });
      // Tree pictures stand flat, one behind the other, and carry their own
      // hollows. Shade between them would draw dark arcs around each crown.
      out.assign(mix(out,vec2(1),flats?smoothstep(18,55,away):smoothstep(far*.45,far,away)));
    });
    // Distance rides along, so the later steps know one surface from another.
    return vec4(out,select(z.lessThan(.99999),min(away,2000),2000),1);
  })();
  // Four by four, to match the grain, and only across the same surface.
  const calm=nodePass({...plain,name:'Contact blur'});
  calm.fragmentNode=Fn(()=>{
    const st=screenUV,px=vec2(1).div(size),z=texture(raw.texture,st).level(0).b.toVar();
    const sum=vec3(0).toVar(),open=float(0).toVar();
    for(const x of [-1.5,-.5,.5,1.5])for(const y of [-1.5,-.5,.5,1.5]){
      const s=texture(raw.texture,st.add(px.mul(vec2(x,y)))).level(0);
      const w=exp(abs(s.b.sub(z)).mul(-9).div(z.mul(.12).add(.35)));
      sum.addAssign(vec3(s.rg,1).mul(w));
      open.addAssign(select(s.b.greaterThan(far),1/16,0));
    }
    // A leaf thinner than a pixel is mostly sky. Shade there would show as
    // black flecks around every crown.
    // The same goes for one leaf in front of trees much farther back: with
    // nothing beside it to agree with, it takes no shade.
    const kept=sum.xy.add(.01).div(sum.z.add(.01));
    return vec4(mix(kept,vec2(1),clamp(open.mul(3.2),0,1)),z,1);
  })();
  const first=new QuadMesh(find),second=new QuadMesh(calm);
  const strength=link({get value(){return 1-lighting.night.value*.35}});
  function draw(renderer){
    renderer.setRenderTarget(raw);first.render(renderer);
    renderer.setRenderTarget(soft);second.render(renderer);
  }
  return {
    resize(w,h){
      const x=Math.ceil(w/2),y=Math.ceil(h/2);
      size.value.set(x,y);raw.setSize(x,y);soft.setSize(x,y);
    },
    render(renderer,camera,density=0){
      haze.value=density*3.5;
      if(cloudLight)trace(camera.matrixWorld.elements,lighting.sun.value,east.value,south.value);
      inv.value.copy(camera.projectionMatrixInverse);proj.value.copy(camera.projectionMatrix);
      toSun.value.copy(lighting.sun.value).transformDirection(camera.matrixWorldInverse);
      lit.value=(1-lighting.night.value)*(1-lighting.cloudCover.value);
      withTargets(renderer,draw);
    },
    // Shade takes skylight, not sunlight, so bright paint keeps most of its
    // light. What is left goes a little blue-green, as it does on the water.
    shade(c,st){
      // The half-size shade must not leak past an outline onto the sky.
      const z=at(st).z.negate().toVar(),sum=vec3(0).toVar(),px=vec2(.5).div(size);
      for(const [x,y] of [[-1,-1],[1,-1],[-1,1],[1,1]]){
        const t=texture(soft.texture,st.add(px.mul(vec2(x,y)))).level(0);
        sum.addAssign(vec3(t.rg,1).mul(exp(abs(t.b.sub(min(z,2000))).mul(-12).div(z.mul(.1).add(.3))).add(1e-4)));
      }
      const s=select(z.greaterThan(far),vec2(1),sum.xy.div(sum.z)).toVar();
      const y=dot(c,vec3(.2126,.7152,.0722));
      // Rain and haze lie in front of the shade, and lift it with distance.
      const clear=exp(z.mul(haze).negate());
      const ao=mix(s.x,1,smoothstep(.4,2,y).mul(.45)),open=mix(1,ao,clear.mul(strength));
      const sun=mix(vec3(.42,.48,.56),vec3(1),mix(1,s.y,clear));
      return c.mul(open,sun);
    },
    dispose(){raw.dispose();soft.dispose();find.dispose();calm.dispose()}
  };
}
