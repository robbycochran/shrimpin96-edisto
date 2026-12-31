import {DepthTexture,HalfFloatType,LinearSRGBColorSpace,RenderTarget,QuadMesh,NoBlending,RenderPipeline} from 'three/webgpu';
import {Fn,If,abs,dot,max,min,mix,positionGeometry,screenUV,smoothstep,sqrt,texture,toneMappingExposure,uniform,vec2,vec3,vec4} from 'three/tsl';
import {nodePass} from './material.js';
import {needsWarmDraw} from './targets.js';
import {gatherPrograms} from './gather.js';
import {drawInto,withTargets} from '../passes.js';
import {bodycam} from '../bodycam.js';

// Fidelity can finish the picture with a camera of its own. See finish.js.
let finisher;
export const finishWith=make=>{finisher=make};

// Sample the scene before the final color transform. A soft shoulder
// for the contrast test keeps sun glints from dominating. Blend the edge
// in linear light and apply the same exposure once, before HUD overlays.
// No swapchain copy, readback or backend-dependent framebuffer format.
function resolve(source,pixel,mist,smooth,lens,extra){
  const mat=nodePass({blending:NoBlending,depthTest:false,depthWrite:false,toneMapped:false});
  mat.vertexNode=vec4(positionGeometry.xy,0,1);
  const finish=(c,uv)=>{
    if(extra)return vec4(extra.add(extra.light(c,uv),uv),1);
    return vec4(mist?mist.combine(c,uv):c,1);
  };
  mat.fragmentNode=Fn(()=>{
    let uv=screenUV;
    if(lens){
      // The bend of the bodycam, read from the screen back to the picture.
      const p=screenUV.sub(.5).mul(2),q=p.mul(lens.shape);
      uv=p.mul(dot(q,q).mul(lens.bend).add(1).div(lens.bend.add(1))).mul(.5).add(.5).toVar();
    }
    if(extra?.show)return vec4(extra.add(extra.show(uv),uv),1);
    const sample=p=>texture(source,p).level(0).rgb;
    const x=vec2(pixel.x,0),y=vec2(0,pixel.y);
    const c=sample(uv).toVar();
    if(!smooth)return finish(c,uv);
    const l=sample(uv.sub(x)),r=sample(uv.add(x)),u=sample(uv.sub(y)),d=sample(uv.add(y));
    const luma=v=>max(0,dot(v,vec3(.25,.625,.125)));
    const gain=toneMappingExposure.mul(1/.6).toVar();
    // Approximate the display transform on luminance only. The function is
    // strictly increasing for y >= 0, so max/min over the five taps only need
    // two evaluations unless the pixel actually sits on a contrast edge.
    const light=y=>{
      const e=y.mul(gain).toVar();
      return sqrt(e.mul(e.add(.02458)).div(e.mul(e.mul(.98373).add(.43295)).add(.23808)));
    };
    const yc=luma(c).toVar(),yl=luma(l).toVar(),yr=luma(r).toVar(),yu=luma(u).toVar(),yd=luma(d).toVar();
    const high=light(max(yc,max(max(yl,yr),max(yu,yd))));
    const low=light(min(yc,min(min(yl,yr),min(yu,yd))));
    const range=high.sub(low).toVar();
    If(range.greaterThan(.075),()=>{
      const middle=light(yc),west=light(yl),east=light(yr),north=light(yu),south=light(yd);
      const edge=vec2(south.sub(north),west.sub(east));
      const walk=edge.div(max(abs(edge.x),abs(edge.y)).add(range.mul(.18))).mul(pixel,.66);
      const pair=sample(uv.add(walk)).add(sample(uv.sub(walk)));
      const corner=abs(north.add(south,west,east).mul(.25).sub(middle)).div(range);
      const line=pair.mul(.245).add(c.mul(.51));
      const result=mix(line,l.add(r,u,d).mul(.25),smoothstep(.21,.71,corner).mul(.25));
      c.assign(mix(c,result,smoothstep(.075,.27,range)));
    });
    return finish(c,uv);
  })();
  return new QuadMesh(mat);
}

// Most trips never turn mist on, so its script loads when it is picked. The
// plain picture carries on meanwhile, or for good if the download fails.
let creekMist,loading;
export function loadMist(){
  return loading??=import('./mist.js').then(m=>{creekMist=m.creekMist},()=>{loading=null});
}

export function soften(renderer,night){
  let target,pass,present,mist,extra,filtered,worn,wanted,spare,linking,waiting=false,cold=true,resting=false;
  const pixel=uniform(vec2(1,1)),lens={bend:uniform(0),shape:uniform(vec2(1,1))};
  return {
    // The cover draws without the filter, so the first view from the helm used
    // to build it while the player waited. Link both of its shaders in the
    // background, then draw them once into a single pixel, and keep them until
    // the real pair takes over. A promise means the links are on their way.
    // True means there is nothing left to do.
    prime(smooth){
      const air=!!night&&night.settings.air!=='off';
      if(pass||finisher||air||!smooth&&!bodycam.on||!needsWarmDraw(renderer))return true;
      if(spare?.smooth===smooth){spare.draw();return true}
      spare?.drop();
      const tiny=()=>new RenderTarget(1,1,{type:HalfFloatType,colorSpace:LinearSRGBColorSpace});
      const from=tiny(),filter=resolve(from.texture,pixel,null,smooth,bodycam.on&&lens);
      const screen=new RenderPipeline(renderer,filter.material.fragmentNode);
      const draw=()=>{
        const to=tiny();
        withTargets(renderer,()=>{
          renderer.setRenderTarget(to);
          screen.render();filter.render(renderer);
        });
        to.dispose();
      };
      spare={smooth,draw,drop(){from.dispose();filter.material.dispose();screen.dispose();spare=null}};
      const batch=gatherPrograms(renderer);
      batch.collect(draw);
      const mine=linking=batch.settle().then(()=>{if(linking===mine)linking=null});
      return mine;
    },
    resize(smooth){
      night?.configure();
      const {width,height}=renderer.domElement;
      const air=!!night&&night.settings.air!=='off',fog=air&&!!creekMist;
      wanted=smooth;waiting=air&&!fog;
      if(waiting)loadMist();
      const sized=!!width&&!!height,always=!!(smooth||fog||finisher);
      // The helm lens alone waits for a view that bends. Until then the cover
      // can link its shaders and other views hold no buffer for it.
      const needed=(always||bodycam.on&&(pass||bodycam.bend))&&sized;
      // A smaller picture has no filter. Performance may try that for only a second, and
      // building the filter again held an iPhone for 2.5 s. Keep its shaders and
      // give back its buffer. The helm lens can still use both.
      resting=!!pass&&!always&&sized&&!mist&&!extra&&worn===bodycam.on;
      // Smooth motion takes the place of the edge filter, so its picture is the
      // same on the cover and at the helm.
      if(pass&&!resting&&(!needed||!!mist!==fog||!extra?.show&&filtered!==smooth||worn!==bodycam.on||!!extra!==!!finisher)){
        pass.material.dispose();present.dispose();target.dispose();mist?.dispose();extra?.dispose();
        target=pass=present=mist=extra=null;
      }
      if(!pass&&!needed)return;
      if(!target){
        filtered=smooth;worn=bodycam.on;
        const depthTexture=fog||finisher?new DepthTexture(width,height):null;
        // Keep a desktop's edge smoothing under the mist. The lamp halos also
        // copy depth from this target and from the screen, so the two must
        // have the same number of samples.
        const samples=(fog||finisher||worn&&!smooth)&&renderer.samples||0;
        target=new RenderTarget(width,height,{type:HalfFloatType,depthTexture,samples,colorSpace:LinearSRGBColorSpace});
        if(fog)mist=creekMist(depthTexture,night);
        extra=finisher?.(target.texture,depthTexture,(c,uv)=>mist?mist.combine(c,uv):c);
        pass=resolve(target.texture,pixel,mist,smooth,worn&&lens,extra);
        // Fuse the filter and display transform into one screen draw.
        present=new RenderPipeline(renderer,pass.material.fragmentNode);
        resting=!always;
      }else target.setSize(width,height);
      if(resting)target.dispose();
      mist?.resize(width,height);extra?.resize(width,height);
      pixel.value.set(1/width,1/height);
      const reach=Math.hypot(width,height);
      lens.shape.value.set(width/reach,height/reach);
    },
    render(scene,camera,overlay){
      if(waiting&&creekMist)this.resize(wanted);
      if(bodycam.bend&&!pass)this.resize(wanted);
      // Three leaves out a screen whose shader isn't linked yet. Show the plain
      // picture until then. At rest, only the helm lens needs the screen pass.
      if(!pass||linking||resting&&!bodycam.bend)return renderer.render(scene,camera);
      lens.bend.value=bodycam.bend;
      extra?.aim(camera);
      try{drawInto(renderer,target,scene,camera)}
      finally{extra?.straighten(camera)}
      mist?.render(renderer,camera);extra?.render(renderer,camera,scene.fog?.density);
      // A second 3D scene blends over the filtered camera in linear light.
      // Keep Three's intermediate color buffer alive for that draw.
      // Use that path on the loading frame too. It also prepares Three's
      // output transform, which the fused display normally skips.
      // Also submit the normal display under the first WebGL frame.
      // A cold link otherwise runs on the first throttle input.
      if(cold&&needsWarmDraw(renderer))present.render();
      if(overlay||cold){pass.render(renderer);cold=false}
      else present.render();
      spare?.drop();
    }
  };
}
