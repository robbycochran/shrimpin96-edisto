import * as T from 'three';

// One shared WebGPU simulation follows the nearest burning tank. The fleet
// never exchanges voxels. R carries density, G heat, B sooty occlusion.
// Semi-Lagrangian backtrace through the previous 3D texture and continual
// injection at the fuel source. Curl of a travelling vector potential adds
// small turbulent eddies to the thermal, outflow and entrainment velocities.
const combustionWGSL=`
@group(0) @binding(0) var source: texture_3d<f32>;
@group(0) @binding(1) var result: texture_storage_3d<rgba8unorm, write>;
@group(0) @binding(2) var linearClamp: sampler;
@group(0) @binding(3) var<uniform> step: vec4f;
fn old(q:vec3f)->vec3f {
  if (step.w>.5 || any(q<vec3f(0.)) || any(q>vec3f(1.))) {return vec3f(0.);}
  return textureSampleLevel(source,linearClamp,q,0.).rgb;
}
fn curl(p:vec3f)->vec3f {
  let a=sin(p);
  let b=cos(p.yzx+vec3f(1.7));
  return a.zxy*b - a*b.zxy;
}
@compute @workgroup_size(4,4,4)
fn main(@builtin(global_invocation_id) pos:vec3u){
  let size=textureDimensions(result);
  if(any(pos>=size)){return;}
  let uv=(vec3f(pos)+vec3f(.5))/vec3f(size);
  let t=step.x;
  let blast=step.y;
  let dt=step.z;
  let dim=mix(vec3f(5.,7.,5.),vec3f(13.,15.,13.),blast);
  let p=(uv-vec3f(.5,0.,.5))*dim;
  let xz=p.xz-vec2f(.129,.041)*p.y;
  let r=length(xz);
  let s=p*mix(3.2,1.45,blast)-vec3f(.62,2.74,-.39)*t;
  let flow=curl(s+curl(s*1.67)*.52)+.51*curl(s*2.9+vec3f(.81));
  let lift=1.+blast*min(8.,1.85*t);
  let q=vec3f(xz.x,p.y-lift,xz.y);
  let impulse=blast*exp(-t*3.3);
  let prior=old(uv);
  let roll=exp(-(r-1.9)*(r-1.9)*.6241)*blast;
  let rise=1.27+1.3*prior.g+.9*roll;
  let up=vec3f(.21,rise,.08);
  let velocity=up+flow*(.97+.89*blast)+normalize(q+vec3f(.0001))*impulse*13.
    +vec3f(q.x,-r,q.z)*roll*vec3f(.4,.48,.4);
  let back=uv-dt*velocity/dim;
  let advected=old(back);
  let puff=dot(flow,vec3f(.11,.17,.21));
  let column=length(vec3f(xz.x,p.y*.48-.41,xz.y)+flow*.26);
  let pool=1.-smoothstep(.19,.56+.06*blast,column-.22*puff);
  let feed=mix(.95+.05*sin(t*23.),1.-smoothstep(1.25,4.5,t),blast);
  let radius=.47+2.35*(1.-exp(-6.*t));
  let rim=length(q+flow*.61)+puff*.52;
  let front=blast*(1.-smoothstep(.27,1.36,t))*(1.-smoothstep(.41*radius,radius,rim));
  let fuel=max(front,pool*feed);
  let temp=max(fuel,advected.g*exp(-dt*(2.01+.56*max(0.,puff))));
  let ash=advected.g*(1.-exp(-dt*.62));
  var mass=max(fuel*.88,advected.r*exp(-dt*(.91-.47*blast))+ash);
  let falloff=1.-smoothstep(.67,1.,max(max(abs(uv.x-.5)*2.,abs(uv.z-.5)*2.),uv.y));
  mass=mass*falloff;
  let shade=old(uv+vec3f(.023,.054,.012)).r*.67+old(uv+vec3f(.044,.098,.022)).r*.33;
  textureStore(result,pos,vec4f(mass,temp*falloff,shade,1.));
}
`;

// On the shared renderer, the transport kernel and ray marcher use the
// same device and two volumes. The old renderer alone needs staging.
// An explicit null selects analytic smoke with no adapter request.
export function smokeSolver(mobile,resident){
  // Phones never open WebGPU just for the smoke. Null uses the analytic plume.
  if(mobile)resident??=null;
  const shape=mobile?[64,48,32]:[64,72,48];
  const bytes=shape.reduce((a,b)=>a*b,4);
  let busy=false,device,params,staging,pipeline,fields,bindings,index=0;
  let last=-1,key='',output='',stamp=-1,volume,frames=0,state='idle',reason='';
  const stepData=new Float32Array(4);
  function fallback(e){
    state='fallback';reason=e?.message||String(e||'WebGPU unavailable');
    output='';busy=false;
  }
  async function prepare(){
    if(state!=='idle')return;
    state='loading';
    try{
      if(resident===null){fallback();return}
      if(resident)device=resident.device;
      else{
        const adapter=await navigator.gpu?.requestAdapter();
        if(!adapter){fallback();return}
        device=await adapter.requestDevice();
        device.lost.then(fallback);
        device.addEventListener('uncapturederror',e=>fallback(e.error));
      }
      const shader=device.createShaderModule({label:'Stern plume transport',code:combustionWGSL});
      const info=await shader.getCompilationInfo();
      const bad=info.messages.filter(m=>m.type==='error');
      if(bad.length){fallback(new Error(bad.map(m=>m.lineNum+' '+m.message).join('\n')));return}
      pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module:shader,entryPoint:'main'}});
      if(state!=='loading')return;
      const pair=resident?[resident.allocate(shape),resident.allocate(shape)]:null;
      fields=pair??[0,1].map(()=>device.createTexture({size:shape,dimension:'3d',format:'rgba8unorm',
        usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.COPY_SRC}));
      const sampler=device.createSampler({minFilter:'linear',magFilter:'linear'});
      params=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
      if(!resident)staging=device.createBuffer({size:bytes,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
      bindings=fields.map((f,i)=>device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:f.view??f.createView()},{binding:1,resource:fields[1-i].view??fields[1-i].createView()},
        {binding:2,resource:sampler},{binding:3,resource:{buffer:params}}
      ]}));
      if(!resident){
        volume=new T.Data3DTexture(new Uint8Array(bytes),...shape);
        volume.minFilter=volume.magFilter=T.LinearFilter;volume.needsUpdate=true;
      }
      state='webgpu';
    }catch(e){fallback(e)}
  }
  async function compute(owner,age,blast){
    busy=true;
    try{
      const reset=owner!==key||age<last-.07||age-last>.28;
      const dt=reset?0:Math.min(age-last,.087);
      last=age;key=owner;
      stepData[0]=age;stepData[1]=blast;stepData[2]=dt;stepData[3]=Number(reset);
      device.queue.writeBuffer(params,0,stepData);
      const commands=device.createCommandEncoder(),pass=commands.beginComputePass();
      pass.setPipeline(pipeline);pass.setBindGroup(0,bindings[index]);
      pass.dispatchWorkgroups(...shape.map(n=>n/4));pass.end();
      index=1-index;
      if(resident){
        device.queue.submit([commands.finish()]);
        volume=fields[index].texture;
      }else{
        commands.copyTextureToBuffer({texture:fields[index]},
          {buffer:staging,bytesPerRow:256,rowsPerImage:shape[1]},shape);
        device.queue.submit([commands.finish()]);
        await staging.mapAsync(GPUMapMode.READ);
        volume.image.data.set(new Uint8Array(staging.getMappedRange()));
        staging.unmap();
        volume.needsUpdate=true;
      }
      frames++;
      output=owner;stamp=age;
    }catch(e){fallback(e)}finally{busy=false}
  }
  function step(owner,age,blast){
    if(state!=='webgpu'){prepare();return null}
    if(!busy&&(key!==owner||age<last-.07||age-last>1/(mobile?18:27)))compute(owner,age,blast);
    return output===owner&&Math.abs(age-stamp)<.23?volume:null;
  }
  return {step,prepare,report:()=>({state,reason,frames,shape,resident:!!resident&&state==='webgpu'})};
}
