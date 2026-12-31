// Smooth motion. Each frame samples a slightly different point inside every
// pixel, and earlier frames are carried to where that surface is now. Rails,
// leaves and siding settle instead of crawling. The same travel then feeds a
// short shutter, so near water streaks a little at speed.
//
// Nothing here needs a velocity from each material, which would mean a second
// output in every shader. Depth gives the place, and only two things carry the
// eye along: the world stands still and the boat moves as one piece.
import {Box3,HalfFloatType,LinearFilter,Matrix4,NoBlending,QuadMesh,RenderTarget,Vector3} from 'three/webgpu';
import {Fn,If,abs,all,clamp,dot,float,getViewPosition,length,max,min,mix,screenUV,select,smoothstep,sqrt,texture,uniform,vec2,vec3,vec4} from 'three/tsl';
import {withTargets} from '../passes.js';
import {nodePass} from './material.js';

let boat;
export const follow=model=>{boat=model};
// The hull and motors in the boat's own space, where every point keeps its
// place from one frame to the next.
function outline(lo,hi){
  const box=new Box3(),turned=boat.matrixWorld.clone().invert(),part=new Box3(),m=new Matrix4();
  boat.traverseVisible(o=>{
    if(!o.isMesh||!o.geometry?.attributes.position)return;
    // The outboards share one instanced mesh.
    const owner=o.isInstancedMesh?o:o.geometry;
    if(!owner.boundingBox)owner.computeBoundingBox();
    if(owner.boundingBox.isEmpty())return;
    part.copy(owner.boundingBox).applyMatrix4(m.multiplyMatrices(turned,o.matrixWorld));
    if(part.max.x-part.min.x<4&&part.max.z-part.min.z<12)box.union(part);
  });
  if(box.isEmpty())return;
  lo.copy(box.min);hi.copy(box.max);
}

// Halton points in base two and three.
const spots=Array.from({length:8},(_,i)=>[2,3].map(b=>{let f=1,r=0;for(let n=i+1;n;n=Math.floor(n/b)){f/=b;r+=f*(n%b)}return r-.5}));
const luma=vec3(.2126,.7152,.0722);
// Weigh by brightness, or one glint would decide the pixel for many frames.
const press=c=>c.div(dot(c,luma).add(1)),release=c=>c.div(max(float(1).sub(dot(c,luma)),1e-3));

export function steady(color,depth,finish){
  const make=()=>new RenderTarget(1,1,{type:HalfFloatType,depthBuffer:false,minFilter:LinearFilter,magFilter:LinearFilter});
  const frames=[make(),make()];
  const back=uniform(new Matrix4()),before=uniform(new Matrix4()),carry=uniform(new Matrix4()),local=uniform(new Matrix4());
  const lo=uniform(new Vector3(-1.4,.1,-4)),hi=uniform(new Vector3(1.4,3.4,4));
  const pixel=uniform(vec2(1)),fresh=uniform(1),shutter=uniform(0);
  const older=texture(frames[1].texture),newest=texture(frames[0].texture);
  const now=new Matrix4(),was=new Matrix4(),pose=new Matrix4(),view=new Matrix4(),eye=new Vector3(),last=new Vector3(),ahead=new Vector3(),aimed=new Vector3();
  let turn=0,known=false,plain;

  // How far this pixel has come since the last frame, and how much of it is
  // open water, whose waves move on their own.
  const travel=st=>{
    const z=texture(depth,st).level(0).r;
    const world=getViewPosition(st,z,back).toVar();
    const q=local.mul(vec4(world,1)).xyz.toVar();
    const aboard=all(q.greaterThan(lo)).and(all(q.lessThan(hi))).toVar();
    const old=select(aboard,carry.mul(vec4(world,1)).xyz,world);
    const c=before.mul(vec4(old,1)).toVar();
    const from=vec2(c.x.div(c.w).mul(.5).add(.5),c.y.div(c.w).mul(-.5).add(.5));
    const wet=select(aboard,0,smoothstep(1.1,.35,abs(world.y))).mul(select(z.lessThan(.99999),1,0));
    return {from:mix(from,st,fresh),wet};
  };
  const mat=nodePass({name:'Steady picture',blending:NoBlending,depthTest:false,depthWrite:false,toneMapped:false});
  mat.fragmentNode=Fn(()=>{
    const st=screenUV,sample=(x,y)=>max(texture(color,st.add(pixel.mul(vec2(x,y)))).level(0).rgb,0);
    // Shade and mist vary slowly, so the neighbors can borrow the center's.
    const raw=sample(0,0).toVar(),done=max(finish(raw,st),0).toVar();
    const gain=dot(done,luma).add(1e-4).div(dot(raw,luma).add(1e-4)).toVar();
    const read=(x,y)=>press(sample(x,y).mul(gain));
    const c=press(done).toVar(),l=read(-1,0).toVar(),r=read(1,0).toVar(),u=read(0,-1).toVar(),d=read(0,1).toVar();
    const {from,wet}=travel(st);
    const at=from.toVar(),step=st.sub(at).toVar();
    const mean=c.add(l,r,u,d).div(5).toVar();
    const spread=sqrt(max(c.mul(c).add(l.mul(l),r.mul(r),u.mul(u),d.mul(d)).div(5).sub(mean.mul(mean)),0)).mul(1.25);
    const old=press(max(older.sample(at).level(0).rgb,0));
    const low=min(min(min(l,r),min(u,d)),c),high=max(max(max(l,r),max(u,d)),c);
    const held=clamp(old,max(low,mean.sub(spread)),min(high,mean.add(spread)));
    const outside=at.x.lessThan(0).or(at.x.greaterThan(1)).or(at.y.lessThan(0)).or(at.y.greaterThan(1));
    // Waves and glints should sparkle, so water leans on the past less.
    const keep=select(outside,0,mix(.88,.5,wet)).mul(float(1).sub(fresh));
    return vec4(release(mix(c,held,keep)),length(step.div(pixel)));
  })();
  const quad=new QuadMesh(mat);
  function draw(renderer){renderer.setRenderTarget(frames[0]);quad.render(renderer)}
  return {
    picture:newest,
    resize(w,h){
      pixel.value.set(1/w,1/h);
      for(const f of frames)f.setSize(w,h);
      known=false;
    },
    // Shift the lens by a fraction of a pixel while the scene is drawn.
    aim(camera){
      camera.updateMatrixWorld();
      now.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      plain=[camera.projectionMatrix.clone(),camera.projectionMatrixInverse.clone()];
      const [x,y]=spots[turn=(turn+1)%spots.length],e=camera.projectionMatrix.elements;
      e[8]+=x*2*pixel.value.x;e[9]+=y*2*pixel.value.y;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    },
    straighten(camera){
      camera.projectionMatrix.copy(plain[0]);camera.projectionMatrixInverse.copy(plain[1]);
    },
    render(renderer,camera,dt){
      back.value.multiplyMatrices(camera.matrixWorld,plain[1]);
      eye.setFromMatrixPosition(camera.matrixWorld);camera.getWorldDirection(ahead);
      // A new camera, a jump on the chart or a long pause starts over.
      const cut=!known||eye.distanceTo(last)>9||ahead.dot(aimed)<.93;
      fresh.value=cut?1:0;
      before.value.copy(cut?now:was);
      if(boat){
        if(cut)outline(lo.value,hi.value);
        view.copy(boat.matrixWorld);local.value.copy(view).invert();
        carry.value.multiplyMatrices(cut?view:pose,local.value);
        pose.copy(view);
      }
      // A quarter of the frame, shorter than a film shutter, and never longer than
      // at 30 fps, so a slow phone doesn't smear.
      shutter.value=dt>0?.25*Math.min(1,.0333/dt):0;
      withTargets(renderer,draw);
      newest.value=frames[0].texture;
      older.value=frames[0].texture;
      frames.reverse();
      was.copy(now);last.copy(eye);aimed.copy(ahead);known=true;
    },
    // The settled picture, sharpened a touch, along the path of the shutter.
    show:st=>{
      const c=newest.sample(st).level(0).toVar(),sum=c.rgb.toVar();
      const around=vec3(0).toVar();
      for(const [x,y] of [[-1,0],[1,0],[0,-1],[0,1]])around.addAssign(newest.sample(st.add(pixel.mul(vec2(x,y)))).level(0).rgb);
      If(c.a.mul(shutter).greaterThan(1.5),()=>{
        const {from,wet}=travel(st),way=st.sub(from).mul(shutter).mul(wet.mul(-.6).add(1)).toVar();
        const far=length(way).toVar();
        way.mulAssign(min(1,float(.004).div(max(far,1e-5))));
        const total=vec4(c.rgb,1).toVar();
        for(const k of [-.5,-.3,-.1,.1,.3,.5]){
          const s=newest.sample(st.add(way.mul(k))).level(0);
          // The boat holds still in the picture. Don't drag it over the water.
          total.addAssign(vec4(s.rgb,1).mul(smoothstep(.3,.7,s.a.div(c.a))));
        }
        sum.assign(total.rgb.div(total.a));
      }).Else(()=>{
        const edge=c.rgb.sub(around.mul(.25)),y=dot(c.rgb,luma);
        sum.assign(max(c.rgb.add(clamp(edge.mul(.45),y.mul(-.18),y.mul(.18))),0));
      });
      return sum;
    },
    dispose(){for(const f of frames)f.dispose();mat.dispose()}
  };
}
