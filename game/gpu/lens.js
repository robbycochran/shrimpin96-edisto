// The camera itself: a film curve, an iris that settles as the bow swings
// toward the sun, and the glare that bright light leaves in a lens. It works on
// the finished picture, so every object in the scene gets the same treatment.
import {CustomToneMapping,HalfFloatType,LinearFilter,NoBlending,AdditiveBlending,QuadMesh,RenderTarget,Vector3} from 'three/webgpu';
import {Fn,If,acesFilmicToneMapping,dot,exp,float,max,min,mix,pow,screenUV,smoothstep,step,texture,uniform,vec2,vec3,vec4} from 'three/tsl';
import {lighting,cloudLight} from '../sky.js';
import {withTargets} from '../passes.js';
import {nodePass} from './material.js';
import {night as dark} from './field.js';

const luma=vec3(.2126,.7152,.0722);
// 1 looks straight into a low sun.
const into=uniform(0);

// Uchimura's curve: a toe, a straight middle and a shoulder. Half of it runs on
// brightness alone, which keeps a sunset orange instead of bleaching it yellow.
const [slope,foot,span,toe]=[1.14,.22,.34,1.62];
const rise=(1-foot)*span/slope,bend=foot+rise,knee=foot+slope*rise,ease=slope/(1-knee);
const curve=x=>{
  const low=pow(x.div(foot),toe).mul(foot),mid=x.sub(foot).mul(slope).add(foot);
  const high=float(1).sub(exp(x.sub(bend).mul(-ease)).mul(1-knee));
  return mix(mix(low,mid,smoothstep(0,foot,x)),high,step(bend,x));
};
// Film loses what little light a dark bank has, and players steer by it. As
// night falls, hand over to the curve and exposure the game has without this.
const usual=uniform(1);
const film=Fn(([color,exposure])=>{
  const c=max(color.mul(exposure),1e-5).toVar();
  const y=dot(c,luma).toVar();
  const each=curve(c),whole=c.mul(curve(y).div(y));
  // Past white a hue has to give, or the sun turns into a flat orange coin.
  const kept=mix(each,min(whole,1),smoothstep(.5,1.6,y).oneMinus().mul(.5)).toVar();
  const gray=dot(kept,luma);
  const out=mix(vec3(gray),kept,1.04).clamp().toVar();
  If(dark.greaterThan(0),()=>{out.assign(mix(out,acesFilmicToneMapping(color,usual),dark))});
  return out;
});

export function develop(renderer){
  renderer.library.toneMappingNodes.has(CustomToneMapping)||renderer.library.addToneMapping(film,CustomToneMapping);
  renderer.toneMapping=CustomToneMapping;
  usual.value=renderer.toneMappingExposure;
}

// Each step halves the picture. Coming back up, every size adds its share.
const steps=5;
export function glare(source){
  const levels=Array.from({length:steps},()=>new RenderTarget(1,1,{type:HalfFloatType,depthBuffer:false,
    minFilter:LinearFilter,magFilter:LinearFilter}));
  const plain={blending:NoBlending,depthTest:false,depthWrite:false,toneMapped:false};
  const quads=[];
  // Four taps between pixels cover sixteen. On the first step a weight by
  // brightness stops one wave top from flashing the whole lens.
  const from=(map,st)=>(map.isNode?map.sample(st):texture(map,st)).level(0).rgb;
  const down=(map,first)=>{
    const texel=uniform(vec2(1));
    const m=nodePass({...plain,name:first?'Glare source':'Glare spread'});
    m.fragmentNode=Fn(()=>{
      const sum=vec4(0).toVar();
      for(const [x,y] of [[-1,-1],[1,-1],[-1,1],[1,1]]){
        const c=max(from(map,screenUV.add(texel.mul(vec2(x,y)))),0);
        if(first){
          const bright=dot(c,luma),spill=c.mul(smoothstep(.85,2.6,bright));
          sum.addAssign(vec4(min(spill,24),1).mul(float(1).div(bright.mul(.35).add(1))));
        }else sum.addAssign(vec4(c,1));
      }
      return vec4(sum.rgb.div(sum.a),1);
    })();
    const quad=new QuadMesh(m);quads.push(quad);
    return {quad,texel};
  };
  const up=map=>{
    const texel=uniform(vec2(1));
    const m=nodePass({...plain,name:'Glare gather',blending:AdditiveBlending,transparent:true});
    m.fragmentNode=Fn(()=>{
      const sum=vec3(0).toVar();
      for(const [x,y] of [[-1,-1],[1,-1],[-1,1],[1,1]])sum.addAssign(from(map,screenUV.add(texel.mul(vec2(x,y)))));
      return vec4(sum.mul(.25),1);
    })();
    const quad=new QuadMesh(m);quads.push(quad);
    return {quad,texel};
  };
  const shrink=levels.map((_,i)=>down(i?levels[i-1].texture:source,!i));
  const grow=levels.slice(1).map(l=>up(l.texture));
  function draw(renderer){
    const auto=renderer.autoClear;
    renderer.autoClear=false;
    try{
      levels.forEach((l,i)=>{renderer.setRenderTarget(l);shrink[i].quad.render(renderer)});
      for(let i=steps-2;i>=0;i--){renderer.setRenderTarget(levels[i]);grow[i].quad.render(renderer)}
    }finally{renderer.autoClear=auto}
  }
  return {
    resize(w,h){
      let last=[w,h];
      levels.forEach((l,i)=>{
        const size=[Math.max(2,w>>i+2),Math.max(2,h>>i+2)];
        shrink[i].texel.value.set(1/last[0],1/last[1]);
        if(i)grow[i-1].texel.value.set(1/size[0],1/size[1]);
        l.setSize(...size);last=size;
      });
    },
    render(renderer){withTargets(renderer,draw)},
    add:(c,st)=>c.add(texture(levels[0].texture,st).level(0).rgb.mul(mix(.05,.075,into))),
    dispose(){for(const l of levels)l.dispose();for(const q of quads)q.material.dispose()}
  };
}

// A camera pointed at the sun stops down, which is what turns the far bank and
// the boat into silhouettes at sunset. It opens up again over about a second.
const ahead=new Vector3();
let iris=1,begun=false;
export function meter(renderer,camera,dt){
  camera.getWorldDirection(ahead);
  const {sun,night,cloudCover,warmth}=lighting,s=sun.value;
  const across=Math.max(1e-4,Math.hypot(ahead.x,ahead.z)*Math.hypot(s.x,s.z));
  const facing=Math.max(0,(ahead.x*s.x+ahead.z*s.z)/across)**4;
  const low=1-Math.min(1,Math.max(0,(s.y-.12)/.45));
  const direct=cloudLight?.visible(camera.position)??(1-cloudCover.value);
  const want=facing*low*(1-night.value)*direct;
  const pace=1-Math.exp(-dt*1.9);
  into.value+=(want-into.value)*(begun?pace:1);begun=true;
  iris=1.0-into.value*(.2+.16*warmth.value);
  renderer.toneMappingExposure=1.06*iris;
}
