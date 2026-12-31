import {drawInto} from './passes.js';
import * as T from 'three';
import {randomSeed} from './math.js';

// A repeating volume for cloud billows, wind-torn scud and the condensation
// funnel. Store the soft density and finer erosion noise in two channels.
export function turbulence(){
  const n=64,count=n*n*n,rng=randomSeed(19554),field=new Float32Array(count);
  const data=new Uint8Array(count*2);
  const lo=new Uint8Array(n),hi=new Uint8Array(n),frac=new Float32Array(n),inv=new Float32Array(n);
  for(const [size,weight] of [[8,.53],[16,.28],[32,.14],[64,.05]]){
    if(size===n){
      // At 1:1 grid spacing every smoothstep fraction is 0, so trilinear lookup
      // is just the cell sample itself; avoid allocating a 1 MiB scratch array.
      for(let k=0;k<count;k++){
        const g=Math.fround(rng());
        const f=Math.fround(field[k]+g*weight);
        data[k*2]=255*f;data[k*2+1]=255*g;
      }
      continue;
    }
    const len=size**3,noise=new Float32Array(len);
    for(let i=0;i<len;i++)noise[i]=rng();
    for(let i=0;i<n;i++){
      const u=i*size/n,l=Math.floor(u),f=u-l,s=f*f*(3-2*f);
      lo[i]=l;hi[i]=(l+1)%size;frac[i]=s;inv[i]=1-s;
    }
    const row=size*size;
    for(let z=0,k=0;z<n;z++){
      const z0=lo[z]*row,z1=hi[z]*row,w=frac[z],w1=inv[z];
      for(let y=0;y<n;y++){
        const y0=lo[y]*size,y1=hi[y]*size,v=frac[y],v1=inv[y];
        const a=z0+y0,b=z0+y1,c=z1+y0,d=z1+y1;
        for(let x=0;x<n;x++,k++){
          const i=lo[x],j=hi[x],u=frac[x],u1=inv[x];
          const p=(noise[a+i]*u1+noise[a+j]*u)*v1+(noise[b+i]*u1+noise[b+j]*u)*v;
          const q=(noise[c+i]*u1+noise[c+j]*u)*v1+(noise[d+i]*u1+noise[d+j]*u)*v;
          field[k]+=(p*w1+q*w)*weight;
        }
      }
    }
  }
  const tex=new T.Data3DTexture(data,n,n,n);
  tex.format=T.RGFormat;
  tex.minFilter=tex.magFilter=T.LinearFilter;
  tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping;
  tex.needsUpdate=true;
  return tex;
}

// Integrate cloud optical depth and directional occlusion in the GPU once.
// The lookup spans all bearings, so an orbit, the planar reflection and
// both the chase and helm cameras see the same storm front.
function integrate(renderer,volume,mobile,port,target){
  const width=mobile?768:1536;
  // Draw and sample only. Reference readback would need a WebGLRenderTarget.
  const atlas=target??new T.RenderTarget(width,width/4,{depthBuffer:false});
  atlas.texture.wrapS=T.RepeatWrapping;
  const pass=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  pass.userData.kept=true;
  const mat=port.integrate(volume,mobile);
  const plane=new T.Mesh(new T.PlaneGeometry(2,2),mat);
  plane.frustumCulled=false;pass.add(plane);
  try{drawInto(renderer,atlas,pass,camera)}
  catch(error){atlas.dispose();throw error}
  finally{mat.dispose();plane.geometry.dispose()}
  return atlas;
}

export function stormSky(renderer,scene,background,uniforms,mobile,port){
  const target=integrate(renderer,uniforms.volume,mobile,port),field=target.texture;
  const m=port.clouds(uniforms,background,field);
  const sky=new T.Mesh(new T.BoxGeometry(2,2,2),m);
  sky.frustumCulled=false;// After the water, before the trees. Their soft edges blend with whatever
  // is already drawn, then write depth, so the deck cannot be last.
  sky.renderOrder=.9;scene.add(sky);
  // The moving sky has nothing else behind the trees, so this shader goes ahead
  // of what else is in line. The ramp opens without it. gpu/gather.js notes
  // which of the two views, the main one and the water's, had to go without.
  const missing=[false,false];
  Object.assign(sky.userData,{vital:true,later:true,missing});
  return {
    refresh:()=>integrate(renderer,uniforms.volume,mobile,port,target),
    // While it's only wanted `soon`, it asks for its shaders and draws nothing.
    show(now,soon){
      sky.visible=now||soon;
      sky.geometry.setDrawRange(0,now?Infinity:0);
    },
    // True once it can be the whole sky in both views.
    get covers(){return sky.visible&&sky.geometry.drawRange.count>0&&!missing.includes(true)}
  };
}
