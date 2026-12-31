// A wake slapping a dock's pilings, for Fidelity. A thin sheet of water climbs
// the face the wave hits and falls back with a few drops. It leaves a ring of
// foam on that side and two pale strands that the tide pulls off the post.
// The water shader has no room for another texture, so this is a small mesh of
// its own. All of it is one draw, and there is none while the water is quiet.
import * as T from 'three/webgpu';
import {Fn,If,abs,attribute,cameraPosition,cameraProjectionMatrix,cameraViewMatrix,cos,cross,dot,exp,float,fract,length,max,mix,normalize,
  positionGeometry,select,sin,smoothstep,texture,uniform,varyingProperty,vec2,vec3,vec4} from 'three/tsl';
import {randomSeed} from '../math.js';
import {frothTexture} from '../froth.js';
import {MAIN_DETAIL} from '../mirror.js';
import {lighting} from '../sky.js';
import {Slaps,slapLife,slapLimit} from '../slaps.js';
import {link} from './air.js';
import {nodePass} from './material.js';
import {fall} from './shore.js';
import {rollerAt} from './wash.js';

const SHEET=0,DROP=1,FOAM=2,drops=16;
const bell=x=>exp(x.mul(x).negate());

// One slap: the sheet, its drops, then the foam. The third coordinate says
// which part a corner belongs to.
function pieces(){
  const at=[],corner=[],index=[],roll=randomSeed(198);
  function grid(across,up,part){
    const first=at.length/3;
    for(let j=0;j<=up;j++)for(let i=0;i<=across;i++){at.push(i/across*2-1,part===FOAM?j/up*2-1:j/up,part);corner.push(0,0)}
    for(let j=0;j<up;j++)for(let i=0;i<across;i++){
      const a=first+j*(across+1)+i,b=a+across+1;
      index.push(a,a+1,b,b,a+1,b+1);
    }
  }
  grid(14,3,SHEET);
  for(let k=0;k<drops;k++){
    const u=roll()*2-1,v=roll(),first=at.length/3;
    for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]){at.push(u,v,DROP);corner.push(x,y)}
    index.push(first,first+1,first+2,first,first+2,first+3);
  }
  grid(10,6,FOAM);
  return {at,corner,index};
}

function water(slots,clock){
  const m=nodePass({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
  m.name='Piling slap';
  const now=uniform(0).onRenderUpdate(()=>clock.value);
  const boat=uniform(slots.boat.value).onRenderUpdate(()=>slots.boat.value),rollers=texture(slots.rollers.value);
  const night=link(lighting.night),sunlight=link(lighting.lightColor),rain=link(lighting.rain);
  // Where on the part, which part, its age and strength.
  const spot=varyingProperty('vec4'),state=varyingProperty('vec4'),face=varyingProperty('vec4');
  m.vertexNode=Fn(()=>{
    const slap=attribute('slap','vec4'),flow=attribute('flow','vec4'),post=attribute('post','vec3');
    const p=positionGeometry,part=p.z,u=p.x,v=p.y,r=post.x,power=slap.w;
    const age=now.sub(slap.z).toVar(),f=flow.xy,side=vec2(f.y.negate(),f.x);
    const tide=length(flow.zw),still=tide.lessThan(.03),along=select(still,f.negate(),flow.zw.div(max(.001,tide))).toVar();
    const adrift=tide.mul(age,.85);
    // Fast enough to reach this high, in metres.
    const jump=power.mul(.44).add(.06).mul(19.6).sqrt();
    const place=vec2(0).toVar(),lift=float(0).toVar(),axis=vec3(0,1,0).toVar(),wide=float(0).toVar(),long=float(0).toVar();
    If(part.lessThan(.5),()=>{
      // The water takes a moment to close around the post.
      const a=u.mul(1.95),since=max(0,age.sub(abs(a).mul(.075)));
      const rise=max(0,jump.mul(since).sub(since.mul(since,4.9)));
      const lobes=sin(a.mul(5).add(post.z.mul(40))).mul(.2).add(sin(a.mul(11).sub(post.z.mul(23))).mul(.13),.8);
      const top=rise.mul(cos(a.mul(.72)).max(0),lobes).add(.012);
      const n=f.mul(cos(a)).add(side.mul(sin(a)));
      place.assign(n.mul(r.add(.015,v.mul(v,since,.34))));
      lift.assign(v.mul(top).sub(.02));
      spot.assign(vec4(a.mul(.21),v.mul(top),v,top));
    }).ElseIf(part.lessThan(1.5),()=>{
      const a=u.mul(1.45),pick=fract(v.mul(57.3).add(post.z)),n=f.mul(cos(a)).add(side.mul(sin(a)));
      const out=pick.mul(1.1).add(.3).mul(power.mul(.7).add(.3)),up=jump.mul(v.mul(.6).add(.72));
      place.assign(n.mul(r.add(.03,out.mul(age))));
      lift.assign(up.mul(age).sub(age.mul(age,4.9)));
      axis.assign(vec3(n.x.mul(out),up.sub(age.mul(9.8)),n.y.mul(out)));
      wide.assign(pick.mul(pick,.012).add(.005));
      long.assign(wide.add(length(axis).mul(.007)));
      spot.assign(vec4(attribute('corner','vec2'),0,1));
    }).Else(()=>{
      const span=mix(-1.25,adrift.add(1.25),u.mul(.5).add(.5)),across=v.mul(1.2);
      place.assign(along.mul(span).add(vec2(along.y.negate(),along.x).mul(across)));
      lift.assign(.012);
      spot.assign(vec4(span,across,adrift,select(still,0,1)));
    });
    const q=slap.xy.add(place);
    const swell=rollerAt(rollers,q.sub(boat.xy)).x.mul(post.y);
    const world=vec3(q.x,swell.add(lift),q.y).toVar(),toward=normalize(cameraPosition.sub(world));
    const d=attribute('corner','vec2'),dir=normalize(axis);
    world.addAssign(dir.mul(d.y,long).add(normalize(cross(dir,toward).add(1e-5)).mul(d.x,wide)));
    state.assign(vec4(part,age,power,r));
    face.assign(vec4(dot(f,along),dot(f,vec2(along.y.negate(),along.x)),post.z,lift));
    // Other ripples move the drawn water a little. Lean toward the eye, so that
    // the foam is not cut off by them. The post is still in front.
    const flat=smoothstep(1.4,1.6,part).mul(.11),clip=cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world.add(toward.mul(flat)),1)));
    return select(age.greaterThanEqual(0).and(age.lessThan(part.lessThan(1.5).select(.9,slapLife))),clip,vec4(2,2,2,1));
  })();
  m.fragmentNode=Fn(()=>{
    const part=state.x,age=state.y,power=state.z,r=state.w,seed=face.z;
    const cover=float(0).toVar(),white=float(1).toVar();
    const film=texture(frothTexture(),select(part.lessThan(.5),vec2(spot.x.add(seed),spot.y.mul(.9).sub(age.mul(.55))),
      spot.xy.sub(vec2(spot.z,0)).mul(.47).add(seed.mul(7.3)))).toVar();
    If(part.lessThan(.5),()=>{
      // Holes open toward the ragged top and as the sheet falls back.
      const thick=power.mul(.4).add(.72).sub(spot.z.mul(.62),age.mul(.62));
      const torn=film.r.mul(.5).add(film.b.mul(.35),film.a.oneMinus().mul(.15));
      cover.assign(smoothstep(0,.3,thick.sub(torn.oneMinus().mul(.55))).mul(smoothstep(.015,.05,spot.w),.8));
      white.assign(torn.mul(.5).add(.55));
    }).ElseIf(part.lessThan(1.5),()=>{
      cover.assign(fall(.3,1,length(spot.xy)).mul(smoothstep(-.02,.02,face.w),fall(.55,.9,age),.8));
      white.assign(1.05);
    }).Else(()=>{
      const q=spot.xy,d=length(q),gap=d.sub(r),n=q.div(max(.01,d)),front=dot(n,face.xy);
      // The same bubbles, larger, tear every edge below.
      const broad=texture(frothTexture(),spot.xy.sub(vec2(spot.z,0)).mul(vec2(.13,.21)).add(seed.mul(3.7))).toVar();
      const ragged=broad.b.sub(.45).mul(.34).add(sin(n.x.mul(4).add(n.y.mul(3),seed.mul(20))).mul(.09));
      // A ring runs back out from the struck side and breaks up.
      const reach=exp(age.mul(-1.1)).oneMinus().mul(.95),spread=smoothstep(.02,.4,reach);
      const ring=bell(gap.sub(reach).add(ragged.mul(spread)).div(age.mul(.13).add(.08))).mul(smoothstep(-.45,.6,front.add(ragged)),fall(.5,2.4,age),1.05);
      const collar=exp(max(0,gap.add(ragged.mul(.3))).mul(-7)).mul(fall(1,4.2,age),.85);
      // Two strands peel off the sides of the post and stretch down the tide.
      const down=q.x.sub(r.mul(.2)),wander=ragged.mul(.5).add(sin(down.mul(3.1).sub(age.mul(.8)).add(seed.mul(9))).mul(.05));
      const strand=bell(abs(q.y).sub(r.mul(.85),down.mul(.06)).add(wander).div(max(0,down).mul(.05).add(.08)))
        .mul(smoothstep(-.12,.1,down),fall(spot.z.mul(.62),spot.z.add(.35),down),fall(2.6,slapLife,age),spot.w);
      // Flecks, not a drawn line. Fresh foam is nearly solid.
      const churn=max(ring,max(collar,strand)).mul(power.mul(.6).add(.5));
      const web=broad.g.oneMinus().mul(.42).add(film.g.oneMinus().mul(.36),film.b.mul(.22)),bare=churn.mul(.8).add(ragged.mul(.6)).oneMinus();
      cover.assign(smoothstep(bare.sub(.05),bare.add(.3),web).mul(smoothstep(.04,.35,churn),smoothstep(0,.02,gap),.9));
      white.assign(mix(.5,1.05,web));
    });
    const light=vec3(.42,.59,.76).add(sunlight.mul(.4)).mul(mix(1,.147,night),rain.mul(.29).oneMinus());
    return vec4(light.mul(white),cover);
  })();
  return m;
}

export function pilingSlaps(slots,slaps=new Slaps()){
  const {at,corner,index}=pieces(),g=new T.InstancedBufferGeometry(),clock={value:0};
  g.setAttribute('position',new T.Float32BufferAttribute(at,3));
  g.setAttribute('corner',new T.Float32BufferAttribute(corner,2));
  g.setIndex(index);
  const stream=n=>new T.InstancedBufferAttribute(new Float32Array(slapLimit*n),n);
  const slap=stream(4),flow=stream(4),post=stream(3);
  g.setAttribute('slap',slap);g.setAttribute('flow',flow);g.setAttribute('post',post);
  for(let i=0;i<slapLimit;i++)slap.setZ(i,-99);
  const mesh=new T.Mesh(g,water(slots,clock));
  mesh.name='Piling slaps';mesh.frustumCulled=false;
  // The mirror goes without. Draw over the water and under the spray.
  mesh.layers.set(MAIN_DETAIL);mesh.renderOrder=.6;
  let count=0,drawn=0,tide;
  const ends=new Float32Array(slapLimit);
  mesh.onAfterRender=()=>{drawn++};
  function hit(p,x,z,power,calm){
    // Take the first slot that has finished, or the one nearest its end.
    let i=0;
    for(let k=0;k<slapLimit&&ends[i]>clock.value;k++)if(ends[k]<ends[i])i=k;
    slap.setXYZW(i,p.x,p.z,clock.value,power);
    flow.setXYZW(i,x,z,tide?.u??0,tide?.v??0);
    post.setXYZ(i,p.r,calm,(++count*.6180339)%1);
    slap.needsUpdate=flow.needsUpdate=post.needsUpdate=true;
    ends[i]=clock.value+slapLife;
  }
  return {mesh,slaps,update(scene,boat,dt,on){
    if(scene&&!mesh.parent)scene.add(mesh);
    clock.value+=dt;tide=boat.tidal;
    if(on)slaps.update(boat,dt,hit);
    // One empty draw while the page loads keeps the first wake from stalling.
    let live=slapLimit;
    while(live&&ends[live-1]<=clock.value)live--;
    g.instanceCount=live||1;
    mesh.visible=!drawn||on&&live>0;
  }};
}
