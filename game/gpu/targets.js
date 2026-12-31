import * as T from 'three/webgpu';
import {Fn,float,vec2,vec4,screenUV,texture,outputStruct,step} from 'three/tsl';

// A linked program or an empty draw can leave work for the first
// complete primitive on the WebGL backend. Keep this device detail
// out of the shared materials and the warm-up queue.
export function needsWarmDraw(renderer){
  return renderer.backend?.isWebGLBackend===true;
}

// Large bitmap uploads can stall WebGL for a frame. Copy two bands
// into an existing sheet, one per draw, and make the mipmaps once.
// Keep the destination hidden until send returns true.
export function bitmapBands(renderer,target){
  const backend=renderer?.backend;
  if(!backend?.isWebGLBackend||target.image.height%2)return;
  let source;
  return {
    drawn:()=>backend.has(target)&&!!backend.get(target).textureGPU,
    send(image){
      const rows=image.height/2,y=source?rows:0;
      const area=new T.Box2(new T.Vector2(0,y),new T.Vector2(image.width,y+rows));
      // Three r187 reads directly from a bitmap without a GPU handle.
      // Initializing a second full sheet would cost another 24 MiB.
      const input=source??new T.Texture(image),auto=target.mipmapsAutoUpdate;
      if(!y)target.mipmapsAutoUpdate=false;
      try{backend.copyTextureToTexture(input,target,area,area.min)}
      finally{target.mipmapsAutoUpdate=auto}
      source=input;
      return y>0;
    }
  };
}

// Single-sampled, filtered half-floats are required by the moving grid.
// Resolve to RGBA8 before the readback. No assumptions about the host's
// half-float read type. Reading a 64-pixel row also meets WebGPU alignment.
export async function checkTargets(renderer){
  const width=64,height=8;
  const gpu=renderer.backend.isWebGPUBackend;
  const pair=new T.RenderTarget(width,height,{
    type:T.HalfFloatType,count:2,depthTexture:new T.DepthTexture(width,height,T.UnsignedIntType)
  });
  const result=new T.RenderTarget(width,height,{depthBuffer:false});
  const old=renderer.getRenderTarget(),auto=renderer.autoClear;
  const materials=[];
  function layer(fragment,z,alpha=false){
    const mat=new T.NodeMaterial();
    mat.toneMapped=mat.fog=false;
    mat.transparent=alpha;mat.blending=alpha?T.NormalBlending:T.NoBlending;
    mat.depthWrite=!alpha;
    // QuadMesh supplies its own full-screen vertex node. Write the
    // probe depth in normalized device depth on both backends.
    mat.depthNode=float(z);
    mat.fragmentNode=fragment;
    materials.push(mat);
    return new T.QuadMesh(mat);
  }
  try{
    const right=step(.5,screenUV.x),bottom=step(.5,screenUV.y);
    const nearest=layer(outputStruct(vec4(right,bottom,0,1),vec4(.5,0,0,1)),.25);
    const behind=layer(outputStruct(vec4(1,0,0,1),vec4(1,1,1,1)),.75);
    const tint=layer(outputStruct(vec4(0,0,0,.25),vec4(1,0,0,.5)),.1,true);
    renderer.setRenderTarget(pair);renderer.autoClear=true;
    nearest.render(renderer);
    renderer.autoClear=false;behind.render(renderer);tint.render(renderer);
    const sample=texture(pair.texture,screenUV.add(vec2(.5/width,0)));
    const second=texture(pair.textures[1],screenUV);
    const depth=texture(pair.depthTexture,screenUV);
    const display=layer(vec4(sample.rg,second.r,depth.r),.5);
    renderer.autoClear=true;renderer.setRenderTarget(result);display.render(renderer);
    const bytes=await renderer.readRenderTargetPixelsAsync(result,0,0,width,height);
    if(bytes?.length!==width*height*4)throw new Error('Unexpected graphics readback size.');
    for(const y of [1,6])for(const x of [2,31,53]){
      const offset=((gpu?y:height-1-y)*width+x)*4;
      const expected=[x===2?0:x===31?96:191,y===1?0:191,191,64];
      if(expected.some((value,j)=>Math.abs(bytes[offset+j]-value)>2)){
        throw new Error('Color or depth check failed at '+x+','+y+' ('+[...bytes.slice(offset,offset+4)]+')');
      }
    }
    return {targets:2,format:'RGBA16F',samples:1,depth:'sampled depth',rows:gpu?'top first':'bottom first'};
  }finally{
    renderer.autoClear=auto;renderer.setRenderTarget(old);
    for(const mat of materials)mat.dispose();
    pair.dispose();result.dispose();
  }
}

// Convert the active camera's projected depth, including an oblique
// water-plane clip, to the normalized value stored in a depth attachment.
export const clipDepth=Fn(([hit],builder)=>{
  const z=hit.z.div(hit.w);
  return builder.renderer.coordinateSystem===T.WebGLCoordinateSystem?z.mul(.5).add(.5):z;
});

// Bridge the existing transport kernel to renderer-owned 3D textures.
// Keep raw handles here. Every consumer receives ordinary Three textures.
export function plumeFields(renderer){
  const backend=renderer.backend;
  if(!backend.isWebGPUBackend)return null;
  return {
    device:backend.device,
    allocate(shape){
      const texture=new T.Storage3DTexture(...shape);
      texture.name='Stern plume transport';
      texture.generateMipmaps=false;
      renderer.initTexture(texture);
      const native=backend.get(texture).texture;
      if(!native){texture.dispose();throw Error('No transport volume')}
      return {texture,view:native.createView()};
    }
  };
}
