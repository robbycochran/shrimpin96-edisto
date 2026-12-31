import * as T from 'three/webgpu';
import {checkTargets} from './targets.js';

// Three r187 asks a pending link for its status on every frame. Once a lost
// canvas is restored, its old programs never answer, so the poll would run
// for good and keep the old renderer from being disposed. Report every link
// as finished instead, and leave its broken program alone.
export function abandonLinks(backend,canvas){
  const {gl,parallel}=backend,query=gl.getProgramParameter;
  let gone=false;
  gl.getProgramParameter=function(program,key){
    if(gone)return key===parallel?.COMPLETION_STATUS_KHR?true:null;
    return query.call(this,program,key);
  };
  for(const name of ['_completeCompile','_completeComputeCompile']){
    const complete=backend[name];
    backend[name]=function(...args){if(!gone)complete.apply(this,args)};
  }
  const abandon=()=>{gone=true};
  canvas.addEventListener('webglcontextlost',abandon,{once:true});
  return abandon;
}

// Three r187 keeps every compiled shader beside the program linked from it, so
// the graphics process holds the text of about 300 shaders for the whole visit.
// iOS closes that process at 300 MB. A linked program doesn't need them, so
// let them go. A stage that a later program shares is compiled again.
export function dropShaders(backend){
  const {createRenderPipeline,_completeCompile}=backend,linking=new WeakMap();
  backend.createRenderPipeline=function(renderObject,promises){
    const {pipeline}=renderObject;
    linking.set(pipeline,[pipeline.fragmentProgram,pipeline.vertexProgram].map(stage=>{
      if(!this.get(stage).shaderGPU)this.createProgram(stage);
      return [stage,this.get(stage).shaderGPU];
    }));
    return createRenderPipeline.call(this,renderObject,promises);
  };
  backend._completeCompile=function(renderObject,pipeline){
    const {programGPU}=this.get(pipeline);
    _completeCompile.call(this,renderObject,pipeline);
    for(const [stage,shader] of linking.get(pipeline)){
      this.gl.detachShader(programGPU,shader);
      // Another program may still be linking with it. The driver waits for that.
      this.gl.deleteShader(shader);
      const data=this.get(stage);
      if(data.shaderGPU===shader)data.shaderGPU=null;
    }
    linking.delete(pipeline);
  };
}

// Three r187 keeps every WebGPU shader module beside its stage for the whole
// visit. On iOS, each live GPUShaderModule holds its parsed WGSL in the
// ~300 MB graphics process. Pipelines keep their own compiled code, so drop
// the reference once the pipeline call finishes, and rebuild a stage if a
// later pipeline shares it.
export function dropModules(backend){
  const {createRenderPipeline,createComputePipeline}=backend;
  function prepare(stages){
    return stages.map(stage=>{
      if(!backend.get(stage).module)backend.createProgram(stage);
      return [stage,backend.get(stage).module];
    });
  }
  function release(used){
    for(const [stage,shader] of used){
      const data=backend.get(stage);
      if(data.module===shader)data.module=null;
    }
  }
  function finish(used,promises,before){
    if(promises&&promises.length>before){
      const done=()=>release(used);
      promises[promises.length-1].then(done,done);
    }else release(used);
  }
  backend.createRenderPipeline=function(renderObject,promises){
    const {pipeline}=renderObject;
    const used=prepare([pipeline.fragmentProgram,pipeline.vertexProgram]);
    const before=promises?.length??0;
    try{return createRenderPipeline.call(this,renderObject,promises)}
    finally{finish(used,promises,before)}
  };
  if(createComputePipeline){
    backend.createComputePipeline=function(pipeline,bindings,promises=null){
      const used=prepare([pipeline.computeProgram]);
      const before=promises?.length??0;
      try{return createComputePipeline.call(this,pipeline,bindings,promises)}
      finally{finish(used,promises,before)}
    };
  }
}

// Three r187 lets the page draw while a background compile waits. Resizing the
// screen in that gap deletes the depth texture the compile started with, its
// format goes missing and the browser refuses the pipeline. The replacement has
// the default screen format, so give the compile that one.
export function keepDepthFormat(utils){
  const ask=utils.getCurrentDepthStencilFormat;
  utils.getCurrentDepthStencilFormat=function({depth,stencil,depthTexture}){
    return ask.call(this,{depth,stencil,depthTexture})??ask.call(this,{depth,stencil,depthTexture:null});
  };
}

// The same gap can delete the picture a waiting shader was meant for, such as the
// water's reflection. Remember what each one was made as.
export function keepColorFormat(backend){
  const {createTexture,utils}=backend,ask=utils.getTextureFormatGPU,made=new WeakMap();
  backend.createTexture=function(texture,options){
    createTexture.call(this,texture,options);
    made.set(texture,ask.call(utils,texture));
  };
  utils.getTextureFormatGPU=function(texture){return ask.call(this,texture)??made.get(texture)};
}

// Three r187 counts who uses the camera's uniforms, and frees them with the last
// one. A thing counts from its first draw, but dropping it always takes one off.
// The gatherer leaves things out until their shaders are ready, so one can go
// without ever being drawn. The count then ran out while the rest of the view
// still used that buffer, which stopped the game on WebGPU.
export function keepSharedUniforms(bindings){
  const drop=bindings.deleteForRender;
  bindings.deleteForRender=function(object){
    if(this.get(object).initialized===true)drop.call(this,object);
    else this.delete(object);
  };
}

// Three r187 keeps a Set of what changed in each group of uniforms, empties it
// after every draw, and walks the uniforms with an iterator. In Safari's engine
// that is most of a frame's garbage, about 180 KB, which the 13 mini keeps
// until its next cleanup. Mark the ranges themselves instead: same ranges,
// same order, nothing new made. The class isn't exported, so catch it when the
// first group gets its buffer, before anything is written to it.
function addUniformUpdateRange(uniform){
  let range=this._updateRangeCache.get(uniform.index);
  if(!range)this._updateRangeCache.set(uniform.index,range={start:0,count:0,listed:false});
  if(range.listed)return;
  range.start=uniform.offset;
  range.count=uniform.itemSize;
  range.listed=true;
  this.updateRanges.push(range);
}
function clearUpdateRanges(){
  const ranges=this.updateRanges;
  for(let i=0;i<ranges.length;i++)ranges[i].listed=false;
  ranges.length=0;
}
function updateUniforms(){
  const uniforms=this.uniforms;
  let updated=false;
  for(let i=0;i<uniforms.length;i++)if(this.updateByType(uniforms[i])===true)updated=true;
  return updated;
}
export function reuseRanges(backend){
  const create=backend.createUniformBuffer;
  backend.createUniformBuffer=function(group){
    if(group.isUniformsGroup){
      let shared=group;
      while(shared&&!Object.hasOwn(shared,'addUniformUpdateRange'))shared=Object.getPrototypeOf(shared);
      if(shared)Object.assign(shared,{addUniformUpdateRange,clearUpdateRanges,update:updateUniforms});
      delete backend.createUniformBuffer;
    }
    return create.call(this,group);
  };
}

// Three r187 swaps the scene's override material, background, name,
// matrixWorldAutoUpdate and camera layers inside ShadowNode.updateShadow and
// PassNode.updateBefore without try/finally. A graphics loss mid-pass throws
// out before Three restores them, leaving the shared scene poisoned for the
// replacement renderer (for example, drawing faded meshes through the dead
// ShadowMaterial on the next main pass). Restore every shared scene and camera
// field if either pass throws.
const guardedPasses=new WeakSet();
export function keepSceneState(ShadowNode=T.ShadowNode,PassNode=T.PassNode){
  if(ShadowNode?.prototype&&!guardedPasses.has(ShadowNode.prototype)){
    const updateShadow=ShadowNode.prototype.updateShadow;
    if(typeof updateShadow==='function'){
      guardedPasses.add(ShadowNode.prototype);
      ShadowNode.prototype.updateShadow=function(frame){
        const scene=frame?.scene,renderer=frame?.renderer,shadow=this.shadow||this.light?.shadow;
        if(!scene)return updateShadow.call(this,frame);
        const {background,backgroundNode,overrideMaterial,matrixWorldAutoUpdate,name}=scene;
        const mask=shadow?.camera?.layers?.mask;
        const renderObject=renderer?.getRenderObjectFunction?.();
        const target=renderer?.getRenderTarget?.();
        try{return updateShadow.call(this,frame)}
        catch(error){
          scene.background=background;
          scene.backgroundNode=backgroundNode;
          scene.overrideMaterial=overrideMaterial;
          scene.matrixWorldAutoUpdate=matrixWorldAutoUpdate;
          scene.name=name;
          if(mask!==undefined)shadow.camera.layers.mask=mask;
          if(renderer){
            renderer.setRenderObjectFunction?.(renderObject);
            renderer.setRenderTarget?.(target);
          }
          throw error;
        }
      };
    }
  }
  if(PassNode?.prototype&&!guardedPasses.has(PassNode.prototype)){
    const updateBefore=PassNode.prototype.updateBefore;
    if(typeof updateBefore==='function'){
      guardedPasses.add(PassNode.prototype);
      PassNode.prototype.updateBefore=function(frame){
        const {scene,camera}=this,renderer=frame?.renderer;
        if(!scene)return updateBefore.call(this,frame);
        const {overrideMaterial,name}=scene;
        const mask=camera?.layers?.mask;
        const target=renderer?.getRenderTarget?.();
        const mrt=renderer?.getMRT?.();
        try{return updateBefore.call(this,frame)}
        catch(error){
          scene.overrideMaterial=overrideMaterial;
          scene.name=name;
          if(mask!==undefined)camera.layers.mask=mask;
          if(renderer){
            renderer.setRenderTarget?.(target);
            renderer.setMRT?.(mrt);
          }
          throw error;
        }
      };
    }
  }
}

// Ask for only the features this workload can use. A browser can expose
// navigator.gpu yet return a null adapter (including some simulators).
export async function openRenderer(canvas,api,lost,valid,antialias=false){
  let device,renderer,abandon,started=false,closed=false;
  const webgpu=api==='g';
  function changed(event){
    event.preventDefault();
    const error=new Error('WebGPU rejected a draw or shader. '+(event.error?.message?.slice(0,140)||''));
    // A bad draw would invalidate this run. A fresh GPU cannot repair a
    // shader, so do not classify this as a device loss or repeat the test.
    if(typeof GPUValidationError!=='undefined'&&event.error instanceof GPUValidationError){
      error.name='GPUValidationError';
    }else if(typeof GPUOutOfMemoryError!=='undefined'&&event.error instanceof GPUOutOfMemoryError){
      error.name='GPUOutOfMemoryError';
    }else if(typeof GPUInternalError!=='undefined'&&event.error instanceof GPUInternalError){
      error.name='GPUInternalError';
    }
    lost(error);
  }
  function dispose(){
    if(closed)return;
    closed=true;
    abandon?.();
    device?.removeEventListener('uncapturederror',changed);
    if(started){
      renderer.onDeviceLost=()=>{};
      // We pass our own canvas, so Three does not retire its GL context.
      // Let asynchronous program disposal finish before losing that canvas.
      // The backend can differ from the requested API on an internal fallback.
      const gl=renderer.backend.isWebGLBackend?renderer.getContext():null;
      const lose=()=>gl.getExtension('WEBGL_lose_context')?.loseContext();
      function release(){
        if(!gl)return;
        // The browser restores a lost canvas later, even after its
        // replacement is on screen. Give that one up as it returns.
        if(gl.isContextLost())canvas.addEventListener('webglcontextrestored',lose,{once:true});
        else lose();
      }
      try{Promise.resolve(renderer.dispose()).then(release,release)}
      catch{release()}
    }
    device?.destroy();
  }
  try{
    if(webgpu){
      if(!navigator.gpu)throw new Error('This browser did not expose WebGPU.');
      const adapter=await navigator.gpu.requestAdapter();
      if(!adapter)throw new Error('The browser offered no WebGPU adapter.');
      if(!valid())return;
      if(adapter.limits.maxColorAttachments<2||adapter.limits.maxColorAttachmentBytesPerSample<16){
        throw new Error('This adapter has too few color outputs for the wake.');
      }
      try{
        const requiredFeatures=['float32-filterable'].filter(name=>adapter.features.has(name));
        device=await adapter.requestDevice({requiredFeatures});
      }catch{throw new Error('The browser declined the WebGPU device request.')}
      if(!valid()){dispose();return}
      device.addEventListener('uncapturederror',changed);
    }
    keepSceneState();
    renderer=new T.WebGPURenderer({canvas,device,forceWebGL:!webgpu,alpha:false,antialias});
    if(webgpu)dropModules(renderer.backend);
    else dropShaders(renderer.backend);
    renderer.onDeviceLost=()=>lost(new Error('Graphics connection lost. Retry the test or switch renderer.'));
    await renderer.init();
    started=true;
    reuseRanges(renderer.backend);
    keepSharedUniforms(renderer._bindings);
    if(renderer.backend.isWebGLBackend)abandon=abandonLinks(renderer.backend,canvas);
    else{keepDepthFormat(renderer.backend.utils);keepColorFormat(renderer.backend)}
    if(!valid()){dispose();return}
    const actual=renderer.backend.isWebGPUBackend?'g':renderer.backend.isWebGLBackend?'f':null;
    if(actual!==api)throw new Error('WebGPU initialization failed.');
    // WebGL can hold one row of an attribute for a whole draw. WebGPU steps on
    // with every instance.
    renderer.holdsRows=!webgpu;
    const gl=webgpu?null:renderer.getContext();
    const maxSize=webgpu?device.limits.maxTextureDimension2D:gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const attachments=webgpu?device.limits.maxColorAttachments:gl.getParameter(gl.MAX_COLOR_ATTACHMENTS);
    const caps=await checkTargets(renderer);
    return {actual,renderer,canvas,dispose,caps:{...caps,maxSize,attachments}};
  }catch(e){
    dispose();throw e;
  }
}
