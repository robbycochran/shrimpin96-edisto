// World and rod already have different cameras. Soften the world during
// preparation, then the nearby tackle as the cork travels away. No camera
// movement, picking changes or change to the flight of the line.
import {CustomBlending,HalfFloatType,LinearSRGBColorSpace,OneFactor,OneMinusSrcAlphaFactor,
  QuadMesh,RenderTarget,Vector3,Vector4} from 'three/webgpu';
import {Fn,If,length,mix,screenUV,smoothstep,texture,uniform,vec2,vec4} from 'three/tsl';
import {drawInto} from '../passes.js';
import {nodePass} from './material.js';

export function focusPull({phase,elapsed}){
  if(phase==='ready'||phase==='windup')return 0;
  if(phase==='wait')return 1;
  if(phase!=='flight')return null;
  const t=Math.min(1,elapsed/.4);
  return t*t*(3-2*t);
}

function disk(step,read){
  const total=vec4(0).toVar();
  for(let i=0;i<12;i++){
    const a=i*2.399963,r=Math.sqrt((i+.5)/12);
    total.addAssign(read(step.mul(vec2(Math.cos(a)*r,Math.sin(a)*r))));
  }
  return total.div(12);
}

export function castLens(){
  const world=uniform(0),rod=uniform(0),pixel=uniform(vec2(1));
  const hoop=uniform(new Vector4()),cork=uniform(new Vector4()),spot=new Vector3();
  let target,quad;
  function protect(camera,mesh,slot,w,h){
    spot.copy(mesh.position).applyMatrix4(camera.matrixWorldInverse);
    const size=mesh.scale.x/Math.max(.01,-spot.z);
    spot.applyMatrix4(camera.projectionMatrix);
    const m=camera.projectionMatrix.elements;
    slot.value.set(.5+.5*spot.x,.5-.5*spot.y,1/(size*w*m[0]),1/(size*h*m[5]));
  }
  function reset(){
    world.value=rod.value=0;
    target?.dispose();quad?.material.dispose();
    target=quad=null;
  }
  return {
    reset,
    compose(game,camera,{ring,float}){
      const pull=focusPull(game);
      world.value=pull===null?0:(1-pull)*3.6;
      rod.value=(pull??0)*3.7;
      if(!world.value)return;
      // Keep the target and hanging cork readable, including on a narrow phone.
      if(ring.visible)protect(camera,ring,hoop,.36,.12);
      else hoop.value.set(-1,-1,20,20);
      protect(camera,float,cork,.09,.17);
    },
    world:picture=>({
      resize(w,h){pixel.value.set(1/w,1/h)},
      filter(c,st){
        const out=c.toVar();
        If(world.greaterThan(.05),()=>{
          const away=p=>smoothstep(1,1.55,length(st.sub(p.xy).mul(p.zw)));
          const amount=away(hoop).mul(away(cork));
          const blurred=disk(pixel.mul(world),off=>picture.sample(st.add(off)).level(0));
          out.assign(mix(c,blurred.rgb,amount));
        });
        return out;
      }
    }),
    draw(renderer,{view,eye}){
      if(rod.value<.25)return false;
      // Premultiplied edges keep the water visible through the guides. The
      // half-size color and depth buffers live only during a rod session.
      if(!target){
        target=new RenderTarget(1,1,{type:HalfFloatType,colorSpace:LinearSRGBColorSpace});
        const mat=nodePass({transparent:true,depthWrite:false,depthTest:false,blending:CustomBlending,
          blendSrc:OneFactor,blendDst:OneMinusSrcAlphaFactor});
        const image=texture(target.texture);
        mat.fragmentNode=Fn(()=>disk(pixel.mul(rod),off=>image.sample(screenUV.add(off)).level(0)))();
        quad=new QuadMesh(mat);
      }
      const {width,height}=renderer.getRenderTarget()??renderer.domElement;
      target.setSize(Math.ceil(width/2),Math.ceil(height/2));
      const clear=renderer.autoClear;
      try{
        renderer.autoClear=true;
        drawInto(renderer,target,view,eye,true);
        renderer.autoClear=false;
        quad.render(renderer);
      }finally{renderer.autoClear=clear}
      return true;
    }
  };
}
