import * as T from 'three/webgpu';
import {Fn,uniform,exp,sqrt,max,abs,length,normalize,dot,reflect,pow,
  mix,smoothstep,sin,texture,vec2,vec3,vec4,positionWorld,positionGeometry,modelWorldMatrix,cameraPosition} from 'three/tsl';
import {viewLayers} from '../mirror.js';
import {frothTexture} from '../froth.js';
import {waterMesh} from '../water-mesh.js';
import {practiceWake} from './channel.js';

export function tile(scene,light){
  const wake=practiceWake(scene),films=texture(frothTexture());
  const pose=uniform(new T.Vector4(0,0,1,0));
  const mirror=new T.PerspectiveCamera();
  viewLayers(mirror,'reflection');
  const projection=uniform(new T.Matrix4());
  const target=new T.Vector3(),plane=new T.Plane(),clip=new T.Vector4(),q=new T.Vector4();
  const reflected=new T.RenderTarget(640,360,{type:T.HalfFloatType});
  reflected.texture.name='Across the creek';
  function capture(renderer,eye,trip,dt){
    const boat=trip?.boat;
    wake.step(renderer,trip,dt);
    mesh.position.set(eye.position.x,0,eye.position.z);
    if(boat)pose.value.set(boat.x,boat.z,Math.cos(boat.yaw),Math.sin(boat.yaw));
    else pose.value.set(0,0,1,0);
    mirror.position.copy(eye.position);mirror.position.y*=-1;
    eye.getWorldDirection(target);target.y*=-1;
    mirror.up.set(0,1,0).applyQuaternion(eye.quaternion);mirror.up.y*=-1;
    mirror.lookAt(target.add(mirror.position));mirror.updateMatrixWorld();
    mirror.coordinateSystem=eye.coordinateSystem;
    const p=mirror.projectionMatrix.copy(eye.projectionMatrix),e=p.elements;
    projection.value.multiplyMatrices(p,mirror.matrixWorldInverse);
    plane.setComponents(0,1,0,-.001).applyMatrix4(mirror.matrixWorldInverse);
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
    q.set((Math.sign(clip.x)+e[8])/e[0],(Math.sign(clip.y)+e[9])/e[5],-1,(1+e[10])/e[14]);
    // Clip-space z spans [0,w] on WebGPU and [-w,w] on GL.
    const gl=eye.coordinateSystem===T.WebGLCoordinateSystem;
    clip.multiplyScalar((gl?2:1)/clip.dot(q));
    e[2]=clip.x;e[6]=clip.y;e[10]=clip.z+(gl?1:0);e[14]=clip.w;
    mirror.projectionMatrixInverse.copy(p).invert();
    const old=renderer.getRenderTarget(),update=renderer.shadowMap.autoUpdate;
    try{
      mesh.visible=false;renderer.shadowMap.autoUpdate=false;
      renderer.setRenderTarget(reflected);
      renderer.render(scene,mirror);
    }finally{
      mesh.visible=true;renderer.shadowMap.autoUpdate=update;
      renderer.setRenderTarget(old);
    }
  }
  const {time,sun,direct,lamp,aim,night,noise}=light;
  function ripple(p){
    const v1=p.mul(vec2(1.32,4.62)).add(vec2(time.mul(.43),time.mul(-.93)));
    const v2=p.yx.mul(vec2(2.12,2.61)).add(vec2(time.mul(.7),time.mul(.76)));
    const v3=p.mul(vec2(5.4,15.3)).sub(vec2(time,time.mul(2.1)));
    const v4=p.mul(vec2(13.3,35.2)).add(vec2(time.mul(2.6),time.mul(2.1)));
    return noise(v1).mul(.41).add(noise(v2).mul(.19)).add(noise(v3).mul(.26)).add(noise(v4).mul(.14));
  }
  const surface=Fn(()=>{
    const pos=positionWorld.toVar();
    const p=pos.xz;
    const view=normalize(cameraPosition.sub(pos));
    const range=length(cameraPosition.sub(pos));
    const n=ripple(p),m=ripple(p.yx.mul(vec2(2.9,.6)).add(vec2(67,19)));
    const rough=n.sub(.5).mul(.37);
    const swell=sin(p.y.mul(5).add(p.x).sub(time.mul(2.6))).mul(.012);
    const patch=wake.field(p,time,n,m);
    const chop=patch.air.mul(.6).add(1,patch.foam.mul(.85));
    const N=normalize(vec3(m.sub(.5).mul(.257,chop).add(patch.slope.x),
      1,rough.mul(chop).add(swell,patch.slope.y)));
    const reflectedDir=reflect(view.negate(),N);
    const project=projection.mul(vec4(pos,1));
    const uv=project.xy.div(project.w).mul(vec2(.5,-.5)).add(.5);
    const warp=N.xz.mul(vec2(.13,.47)).mul(smoothstep(2,47,range).oneMinus().mul(.7).add(.3));
    const mirrorColor=texture(reflected.texture,uv.add(warp).clamp(.001,.999)).rgb;
    const incidence=max(.015,dot(view,N));
    const fresnel=pow(incidence.oneMinus(),3.8).mul(.73).add(.248);
    const water=vec3(.029,.075,.102).mul(mix(1,.088,night),n.mul(.61).add(.73));
    const cosSun=max(0,dot(reflectedDir,sun));
    const glints=direct.mul(pow(cosSun,3800).mul(6.2).add(pow(cosSun,86).mul(.16)),mix(1,.35,night));
    const delta=p.sub(pose.xy);
    const q=vec2(dot(delta,pose.zw),dot(delta,vec2(pose.w.negate(),pose.z)));
    const contact=length(vec2(q.x.mul(1.4),max(0,abs(q.y).sub(1.78))));
    const occlusion=smoothstep(.2,2.27,contact).mul(.73).add(.27);
    const under=mix(water,mirrorColor,fresnel).add(glints).mul(occlusion);
    // The advected mask stays in the channel after the stern turns.
    // Fine bubbles fade sooner than the underlying foam streaks.
    const rippleUV=vec2(n,m).sub(.5);
    const frothUV=p.sub(patch.velocity.mul(.098),vec2(.07,.14).mul(time,.195)).add(rippleUV.mul(.12));
    const eddy=light.noise(frothUV.mul(1.8));
    const base=vec2(frothUV.x.mul(.8).sub(frothUV.y.mul(.6)),dot(frothUV,vec2(.6,.8)));
    const film=films.sample(base.mul(vec2(.32,.66)).add(rippleUV.mul(.069)));
    const fine=films.sample(frothUV.mul(.89).add(vec2(.014,-.012).mul(time)));
    const bubbles=dot(film,vec4(.23,.16,.19,.42));
    const ring=exp(abs(contact.sub(1.57)).mul(-15)).mul(.16);
    const churn=patch.air.mul(.21).add(patch.froth.mul(.62),ring,patch.foam);
    const lace=eddy.sub(.5).mul(1.32).add(n.sub(.5).mul(.71),m.sub(.5).mul(.35),
      bubbles.sub(.38).mul(.69),fine.a.sub(.5).mul(.37));
    const foam=smoothstep(.21,1.05,churn.mul(.715).add(lace.mul(sqrt(churn))));
    const froth=foam.add(churn.mul(.153)).clamp(0,1).mul(
      bubbles.mul(.28).add(fine.b.mul(.13),fine.a.mul(.145),.57));
    const white=vec3(.73,.845,.93).mul(mix(1,.14,night),n.mul(.54).add(.51,film.r.mul(.14)));
    const beam=pos.sub(lamp);
    const nightLight=night.mul(smoothstep(.956,.994,dot(normalize(beam),aim)),pow(length(beam).mul(.168).add(1),-2));
    const color=mix(under.add(vec3(.024,.074,.056).mul(patch.air,mix(1,.08,night))),white,froth)
      .add(vec3(.72,.565,.34).mul(nightLight,n.mul(.43).add(.21)));
    return vec4(mix(color,light.air(view.negate()),smoothstep(68,310,range).mul(.59)),1);
  });
  const mat=new T.NodeMaterial();
  mat.fragmentNode=surface();
  mat.positionNode=Fn(()=>{
    const p=modelWorldMatrix.mul(vec4(positionGeometry,1)).xz;
    return vec3(positionGeometry.x,wake.elevation(p,time),positionGeometry.z);
  })();
  const mesh=waterMesh(mat);
  mesh.name='Big Bay Creek';
  scene.add(mesh);
  return {mesh,capture};
}
