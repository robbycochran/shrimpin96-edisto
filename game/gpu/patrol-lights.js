// The patrol boat's blue lights for Fidelity: two halogen lamps turning in a
// pair of domes, as on a 1996 light bar. Each reflector throws a beam that
// sweeps the fog, the water, the banks and the boats. No light joins the
// scene. Every surface asks for the same two beams, and pays nothing more
// than one test while no patrol is after you.
import {AdditiveBlending,BufferGeometry,Float32BufferAttribute,Mesh,MeshBasicNodeMaterial,Vector2,Vector3,Vector4} from 'three/webgpu';
import {Fn,If,Loop,abs,atan,attribute,cameraPosition,cameraProjectionMatrix,clamp,cos,diffuseColor,dot,exp,float,length,max,min,mix,
  modelViewMatrix,modelWorldMatrixInverse,normalLocal,normalWorld,normalize,positionGeometry,positionLocal,positionWorld,pow,reflect,
  select,sin,smoothstep,step,uniform,varying,vec2,vec3,vec4} from 'three/tsl';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {lighting} from '../sky.js';
import {clearAir,link} from './air.js';
import {nodePass} from './material.js';

// The lamps in the hull's own space, and the roof below them. Its edges hide
// the beams from the deck and from the water close by.
const lampX=.332,lampY=2.618,lampZ=-.541;
const roof={below:.147,side:.87,ahead:.38,astern:1.79};
// The lamps face opposite ways, so a point sees 2.5 flashes a second. Three
// is the limit, and circling the patrol adds a little. Beams keep this pace
// over the water, because a skiff that spins with them would flash faster.
export const turn=8;
export function aimLamps(t,out){
  const a=t*turn;
  return out.set(Math.sin(a),-Math.cos(a),-Math.sin(a),Math.cos(a));
}

const beams=new Vector4(),source=new Vector4(),heading=new Vector2(),middle=new Vector3();
let owner,spill=0,rested=false;
// A hull can be put away without another update. Its lights go with it.
const at=link({get value(){source.w=owner?.visible?1:0;return source}});
const aim=link({value:beams}),head=link({value:heading}),steady=link({get value(){return spill}});
const night=link(lighting.night),rain=link(lighting.rain),mist=link(lighting.marshAir);
const blue=vec3(.03,.2,1);

// A tight beam in a faint wide one, from a single exponential.
const lobe=Fn(([c])=>{
  const wide=exp(c.sub(1).mul(4.8)).toVar(),square=wide.mul(wide);
  return square.mul(square,wide).add(wide.mul(.14));
});
// The lamps face opposite ways, so only one of them reaches any point.
const lamps=dir=>lobe(abs(dot(dir,aim.xy))).add(steady);
// What leaves the domes toward a point, past the edge of the roof.
function beam(away){
  const flat=max(length(away.xz),.05).toVar(),dir=away.xz.div(flat).toVar();
  const across=abs(dot(dir,vec2(head.x,head.y))),along=dot(dir,vec2(head.y,head.x.negate())).toVar();
  const drop=away.y.negate(),slope=drop.div(flat).toVar();
  const limit=max(across.div(roof.side),along.div(roof.ahead),along.div(-roof.astern)).mul(roof.below);
  const clear=max(smoothstep(.7,1.4,slope.div(limit)).oneMinus(),smoothstep(.15,.21,drop).oneMinus());
  return {clear,power:lamps(dir).mul(clear).div(slope.mul(slope,7).add(1))};
}
// Bright at a few metres, then the inverse square of the distance.
const reach=away=>dot(away,away).mul(.006).add(1).reciprocal();
// Daylight drowns the beams but not the lamps themselves.
const dark=night.mul(.93).add(.07);

const arrives=away=>blue.mul(beam(away).power,reach(away),dark);
const leafLight=Fn(([p])=>{
  const light=vec3(0).toVar();
  If(at.w.greaterThan(.5),()=>{light.assign(arrives(p.sub(at.xyz).toVar()).mul(2.53))});
  return light;
});
const faceLight=Fn(([p,n])=>{
  const light=vec3(0).toVar();
  If(at.w.greaterThan(.5),()=>{
    const away=p.sub(at.xyz).toVar(),facing=dot(n,normalize(away).negate());
    light.assign(arrives(away).mul(max(0,facing.mul(.88).add(.12)),4.6));
  });
  return light;
});

// How a ray passes the lamps: how close, and the angles it covers seen from them.
function pass(eye,ray,end){
  const to=at.xyz.sub(eye),near=dot(to,ray).toVar(),side=ray.mul(near).sub(to).toVar(),h=max(.22,length(side)).toVar();
  return {near,side,h,till:atan(end.sub(near).div(h)).toVar()};
}
// A sample of the air close to the lamps is worth many far from them, so space
// the samples by angle. The beam is a smooth hump, so a dozen even steps add up
// to it without any grain. Turn a unit vector, not a tangent for each step.
const steps=12;
const gather=(eye,ray,{near,side,h,till},field,drift)=>{
  const from=atan(near.negate().div(h)),by=till.sub(from).div(steps).toVar(),first=from.add(by.mul(.5)).toVar();
  const angle=vec2(cos(first),sin(first)).toVar(),c=cos(by).toVar(),s=sin(by).toVar(),sum=float(0).toVar();
  Loop(steps,()=>{
    const past=h.mul(angle.y.div(angle.x)).toVar(),away=side.add(ray.mul(past)).toVar(),p=away.add(at.xyz).toVar();
    const wisp=field.sample(p.xz.add(drift).mul(vec2(.31,.47).div(256))).level(0).r;
    const low=exp(max(0,p.y.sub(.4)).mul(-.8)).mul(night,.05);
    const air=low.add(mist.x.mul(3),rain.mul(.03),.011).mul(wisp.mul(1.1).add(.45));
    const far=h.div(angle.x).toVar(),r=far.mul(far);
    const toward=max(0,angle.y.negate()).toVar(),two=toward.mul(toward).toVar(),four=two.mul(two);
    const phase=four.mul(four,two,2.6).add(.75);
    sum.addAssign(beam(away).power.mul(air,phase,r.div(r.add(.35)),exp(near.add(past,far).mul(-.012)),smoothstep(0,.35,p.y)));
    angle.assign(vec2(angle.x.mul(c).sub(angle.y.mul(s)),angle.y.mul(c).add(angle.x.mul(s))));
  });
  return sum.mul(by);
};

export const patrolLight={
  // The mist asks this before it skips a clear day.
  get lit(){return !!owner?.visible},
  leaf:leafLight,face:faceLight,
  // Silt glows a little. The facets that face the lamp carry the streak.
  water(wp,eye,normal,micro,grain,color){
    If(at.w.greaterThan(.5),()=>{
      const away=wp.sub(at.xyz).toVar(),l=normalize(away).negate().toVar(),lit=arrives(away).toVar();
      const mirror=max(0,dot(reflect(eye.negate(),normal),l)).toVar(),facet=max(0,dot(reflect(eye.negate(),micro),l));
      const flat=clamp(dot(normal,eye),0,1).oneMinus().toVar(),graze=flat.mul(flat,flat,.9).add(.1);
      // The 9th and 70th powers of the mirror, by squaring.
      const two=mirror.mul(mirror).toVar(),four=two.mul(two).toVar(),eight=four.mul(four).toVar();
      const most=eight.mul(eight).toVar(),half=most.mul(most).toVar();
      const shine=half.mul(half,four,two,9).add(eight.mul(mirror,.24),pow(facet,420).mul(46)).mul(graze);
      color.addAssign(lit.mul(l.y.mul(1.4).add(.13).mul(grain.mul(.6).add(.5)).add(shine)));
    });
  },
  // The beams in the air, for a small picture of their own. The second number
  // is how far around the lamps the ray got before it met something.
  air(eye,ray,end,field,drift){
    const out=vec4(0,0,0,1).toVar();
    If(at.w.greaterThan(.5),()=>{
      const way=pass(eye,ray,end);
      out.assign(vec4(gather(eye,ray,way,field,drift),way.till,0,1));
    });
    return out;
  },
  // Between outlines the small picture is as good as another march. Where the
  // ray ends somewhere else than its neighbors did, take the march.
  fog(eye,ray,end,small,field,drift,scatter){
    If(at.w.greaterThan(.5),()=>{
      const way=pass(eye,ray,end),sum=small.x.toVar();
      If(abs(way.till.sub(small.y)).greaterThan(.05),()=>{sum.assign(gather(eye,ray,way,field,drift))});
      scatter.addAssign(blue.mul(sum,dark,30).div(way.h));
    });
  }
};

// Paint, skin, cloth and boards take the sweep like any other light.
export function sweep(m,info,paint){
  if(info?.glass||paint.transparent)return;
  const build=m.setupLightingModel;
  m.setupLightingModel=function(shader){
    const model=build.call(this,shader),fill=model.indirect.bind(model);
    model.indirect=builder=>{
      fill(builder);
      builder.context.reflectedLight.indirectDiffuse.addAssign(diffuseColor.rgb.mul(faceLight(positionWorld,normalWorld)));
    };
    return model;
  };
}

// Skiffs share these materials, and one may be moored while another chases.
const lit=uniform(0).onObjectUpdate(({object})=>object.userData.lit?1:0);

// Look through the dome at the reflector as it comes around.
function dome(){
  const mat=new MeshBasicNodeMaterial({name:'Patrol domes',fog:false});
  // The hull's own distance fade must not fork this material.
  mat.userData.hazeRange=true;
  const center=vec3(attribute('lamp','float').mul(lampX),lampY,lampZ);
  mat.positionNode=positionLocal.sub(center).mul(step(length(cameraPosition.sub(positionWorld)),345)).add(center);
  mat.colorNode=Fn(()=>{
    const eye=modelWorldMatrixInverse.mul(vec4(cameraPosition,1)).xyz,ray=normalize(positionGeometry.sub(eye)).toVar();
    const side=attribute('lamp','float'),way=select(side.greaterThan(0),aim.xy,aim.zw);
    // Turn the beam back into the hull's own axes.
    const a=vec3(dot(way,head),0,dot(way,vec2(head.y.negate(),head.x))).toVar();
    const facing=dot(a,ray).negate();
    const flat=select(abs(facing).lessThan(.05),.05,facing.negate());
    const hit=eye.add(ray.mul(dot(center.sub(eye),a).div(flat))).sub(center);
    const disc=smoothstep(.058,.068,length(hit)).oneMinus(),bulb=exp(dot(hit,hit).mul(-1900));
    const front=smoothstep(.02,.2,facing);
    const out=positionGeometry.sub(center),spot=dot(normalize(out.xz.add(vec2(1e-4))),a.xz);
    const ribs=sin(positionGeometry.x.mul(420)).mul(.07).add(.93);
    const inside=exp(spot.sub(1).mul(9)).mul(1.9).add(.07,steady.mul(1.6));
    const dish=disc.mul(front).mul(lobe(facing).mul(16).add(.35),bulb.mul(5).add(.5)).add(steady.mul(bulb,9));
    const tail=disc.mul(front.oneMinus(),.7).oneMinus();
    const n=normalLocal,fresnel=pow(clamp(dot(n,ray).negate(),0,1).oneMinus(),4);
    const shell=blue.mul(.11).add(vec3(.006,.012,.03)).mul(mix(1,.05,night),n.y.mul(.35).add(.65));
    const glow=blue.add(vec3(.004,.02,0)).mul(inside.mul(tail,ribs).add(dish)).add(vec3(.3,.55,1).mul(dish.mul(bulb),.16));
    return shell.add(glow.mul(lit),vec3(.5,.62,.75).mul(fresnel,mix(.55,.05,night)));
  })();
  mat.outputNode=clearAir();
  return mat;
}

// The glare belongs to the eye, so it is measured in angle: a hot core, a
// long tail that fades as the square, short spikes and a halo in wet air.
function glare(){
  const mat=nodePass({name:'Patrol glare',transparent:true,depthWrite:false,blending:AdditiveBlending});
  const corner=attribute('corner','vec2');
  const place=x=>modelViewMatrix.mul(vec4(x,lampY,lampZ,1)).xyz;
  const c=place(0),away=length(c),{clear}=beam(cameraPosition.sub(at.xyz));
  const dir=normalize(cameraPosition.xz.sub(at.xz));
  const flash=vec2(lobe(dot(dir,aim.xy)),lobe(dot(dir,aim.zw))).add(steady)
    .mul(mix(.05,1,clear),float(1).div(away.mul(away,.0009).add(1)).add(.12),night.mul(.62).add(.38)).mul(at.w);
  const power=varying(flash),top=max(flash.x,flash.y);
  const size=varying(clamp(pow(top,.4),.2,1).mul(.34));
  const angle=varying(corner.mul(size));
  const a=place(lampX),b=place(-lampX),flatten=v=>v.xy.div(v.z.negate()).sub(c.xy.div(c.z.negate()));
  const right=varying(flatten(a)),left=varying(flatten(b));
  const wet=varying(clamp(rain.mul(.7).add(mist.x.mul(60),night.mul(.35)),0,1));
  // Bring it forward, clear of its own roof and whips. The far corner of the
  // roof is 2 m from the lamps, and any part in front of this cuts the glow.
  const face=c.mul(float(1).sub(min(.45,float(2.4).div(max(away,1)))));
  const spot=vec4(face.xy.add(angle.mul(face.z.negate())),face.z,1);
  mat.vertexNode=select(top.greaterThan(.004),cameraProjectionMatrix.mul(spot),vec4(2,2,2,1));
  mat.fragmentNode=Fn(()=>{
    const q=length(angle).div(size),window=pow(clamp(q.mul(q).oneMinus(),0,1),2);
    const star=(offset,k)=>{
      const v=angle.sub(offset),r2=dot(v,v),r=r2.add(1e-7).sqrt(),phi=atan(v.y,v.x).add(k);
      const spikes=pow(abs(cos(phi.mul(3))),40).mul(.0022).div(r.add(.012)).mul(exp(r.mul(-17)));
      return float(.00042).div(r2.add(.00011)).add(spikes,exp(r.mul(-15)).mul(wet,.16));
    };
    const shine=star(right,.35).mul(power.x).add(star(left,.35).mul(power.y)).mul(window);
    // Past a certain strength the eye loses the color.
    return vec4(blue.mul(shine,1.7).add(vec3(.32,.6,1).mul(shine.mul(shine),.05)),1);
  })();
  return mat;
}

let shared;
function fittings(){
  if(shared)return shared;
  const shells=[-1,1].map(s=>{
    const g=new RoundedBoxGeometry(.61,.172,.226,4,.07).translate(s*lampX,lampY,lampZ);
    return g.setAttribute('lamp',new Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(s),1));
  });
  const quad=new BufferGeometry();
  quad.setAttribute('position',new Float32BufferAttribute(Array(4).fill([0,lampY,lampZ]).flat(),3));
  quad.setAttribute('corner',new Float32BufferAttribute([-1,-1,1,-1,1,1,-1,1],2));
  quad.setIndex([0,1,2,0,2,3]);
  return shared={shell:mergeGeometries(shells),quad,dome:dome(),glare:glare()};
}

export function lightBar(hull){
  rested=false;
  const parts=fittings();
  const domes=new Mesh(parts.shell,parts.dome),flare=new Mesh(parts.quad,parts.glare);
  domes.name='Patrol domes';flare.name='Patrol glare';
  flare.frustumCulled=false;flare.renderOrder=7;
  hull.add(domes,flare);
  return (ship,t,reduced)=>{
    domes.userData.lit=!!ship.active;
    flare.visible=!!ship.active&&!rested;
    if(!ship.active){if(owner===hull)owner=null;return}
    if(!rested)owner=hull;
    hull.updateMatrixWorld();
    source.copy(hull.localToWorld(middle.set(0,lampY,lampZ)));
    heading.set(Math.cos(ship.yaw),Math.sin(ship.yaw));
    // With reduced motion nothing turns. Both lamps breathe slowly.
    if(reduced){beams.set(0,0,0,0);spill=.3+.12*Math.sin(t*2.1)}
    else{aimLamps(t,beams);spill=.04}
  };
}
// After lost graphics the domes still turn, so you can see who is chasing you,
// but the glare and the light on the scenery stay off.
export function lightsOut(){owner=null;rested=true}
// What the shaders read. For tests.
export const aimed=()=>({lit:patrolLight.lit,at:source.toArray().slice(0,3),beams:beams.toArray(),steady:spill});
