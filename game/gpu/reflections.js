// What polished paint and metal see around the boat. One node answers the
// base lobe, the clearcoat and the diffuse fill. A ray meets the tide at
// y=0, the skyline ring at the horizon, or the baked sky. No extra draws.
import {Node} from 'three/webgpu';
import {Fn,If,abs,atan,cameraPosition,clearcoatRoughness,dFdx,dFdy,dot,exp,float,fwidth,length,log2,max,min,mix,
  modelWorldMatrix,normalView,normalize,pmremTexture,pow,positionViewDirection,positionWorld,reflect,smoothstep,specularColorBlended,sqrt,texture,uniform,vec2,vec3} from 'three/tsl';
import {SIZE} from '../shore-grid.js';
import {BEARINGS} from '../skyline.js';
import {lighting} from '../sky.js';
import {airLight,cloudShade,link,shoreSight,skyFloor} from './air.js';
import {underBridge} from './glints.js';
import {bankDistance,fall} from './shore.js';
import {bell,laneA,laneB} from './ripples.js';
import {offshore,swellSlope} from './waves.js';
import {rollerAt} from './wash.js';

// Fixed at launch. A phone keeps the plane, skyline and one ripple lane.
const size=new URLSearchParams(globalThis.location?.search).get('reflections');
const lean=size==='lean'||size!=='full'&&!!globalThis.matchMedia?.('(pointer:coarse)').matches;

const sun=link(lighting.sun),night=link(lighting.night),light=link(lighting.lightColor);
const cover=link(lighting.cloudCover),time=link(lighting.seaState).x,origin=link(lighting.canopyOrigin);

// The world registers its water before the first compile. Every other
// scene, including the tackle box and the showroom, keeps its own sky.
const worlds=new WeakMap(),skies=new WeakMap(),domes=new WeakMap();
export const reflectIn=(scene,slots)=>{worlds.set(scene,slots)};
export function skyOf({renderer,scene},kept=skies,...aim){
  if(!kept.has(renderer))kept.set(renderer,new WeakMap());
  const known=kept.get(renderer),env=scene.environment;
  if(!known.has(env))known.set(env,pmremTexture(env,...aim));
  return known.get(env);
}
// The sky straight up, blurred. Three sets a node up once per shader, so a
// second context around skyOf() would only repeat its first sample.
const overhead=builder=>skyOf(builder,domes,vec3(0,1,0),float(1));
// Read each image at the level the reflected cone covers. A branch then
// needs no derivatives and a distant ripple settles to its average.
const lod=(foot,scale)=>log2(max(1,foot.mul(scale*512)));
// Share of a GGX lobe, half-width w in slope units, under an edge at s.
export const under=(s,w)=>s.div(sqrt(s.mul(s).add(w.mul(w)))).mul(.5).add(.5);

// The texel written for bearing k in skyline.js, at its center.
export const around=heading=>atan(heading.x,heading.y).div(2*Math.PI).add(.5/BEARINGS);

// Another boat's speed, from the group its parts were batched into.
// A hull that reports none counts as moving.
export const pace=uniform(9).setName('hullPace').onObjectUpdate(({object})=>object.parent?.userData.pace??9);
export const idling=speed=>fall(.5,2.4,abs(speed));
// Its paint is one batch around the hull's origin. The liner faces in, and
// the console and seats stand closer to the center than the gunwale does.
// Reach is a face's distance out along its normal, astern how far that
// normal points along the keel. These skiffs are three times as long as wide.
export const outboard=(reach,astern)=>{
  const inner=mix(.5,2.2,astern);
  return smoothstep(inner,inner.add(.25),reach);
};

// Does the player's boat stand between the sun and the water? Follow the ray
// from (x,z) by (dx,dz), up to the height of the motors and seats, in a frame
// where the outline of the boat is a unit circle.
export const clearOf=(x,z,dx,dz)=>{
  const near=x.mul(dx).add(z.mul(dz)).negate().div(max(1e-4,dx.mul(dx).add(dz.mul(dz)))).clamp(0,1);
  const a=x.add(dx.mul(near)),b=z.add(dz.mul(near));
  return smoothstep(.8,1.15,sqrt(a.mul(a).add(b.mul(b))));
};

function creek(slots,visitor){
  const ripple=texture(slots.ripple.value),bed=texture(slots.bank.value),rollers=texture(slots.rollers.value);
  const crowns=texture(lighting.shadows.value),ring=texture(slots.skyline.value),boat=link(slots.boat);
  const axis=link(slots.rampAxis),ramp=link(slots.rampProfile);
  const tide=link(slots.seaLevel),speed=link(slots.speed),lifted=link(slots.lifted);
  const bank=p=>bankDistance(p,bed.sample(p.div(SIZE).add(.5)).level(0),tide);
  const open=p=>cloudShade(p,null).oneMinus().mul(underBridge(float(1).toVar(),sun,boat,p));
  const sunlit=p=>lean?open(p):fall(0,3.7,crowns.sample(p.sub(origin).div(2048).add(.5)).level(0).r.mul(24)).mul(open(p));
  // At speed the hull crosses a band of light every frame, which reads as
  // flicker. Keep it for idling and trolling. A visiting boat goes by its
  // own speed and slides past the camera, so it has to be nearly still.
  // Other players' hulls don't report one, so leave those dark.
  const settled=(p,n)=>visitor?idling(pace).mul(outboard(dot(p.sub(modelWorldMatrix[3].xz),n),
    abs(dot(normalize(modelWorldMatrix[2].xz),n)))):fall(1.5,7,abs(speed)).mul(fall(0,.16,lifted),fall(7,12,length(p.sub(boat.xy))));
  const across=v=>dot(v,boat.zw).div(1.3),along=v=>dot(v,vec2(boat.w,boat.z.negate())).div(3.7);
  const lee=p=>{
    if(!visitor)return float(1);
    const from=p.sub(boat.xy),run=sun.xz.mul(float(1.5).div(max(.18,sun.y)));
    return clearOf(across(from),along(from),across(run),along(run));
  };
  const wakeAt=p=>rollerAt(rollers,p.sub(boat.xy));
  const lanes=(p,foot)=>{
    const a=ripple.sample(laneA(p,time)).level(lod(foot,.173)).rgb.sub(.5).toVar();
    const b=lean?a.brg:ripple.sample(laneB(p,time)).level(lod(foot,.324)).rgb.sub(.5).toVar();
    return {a,b};
  };
  // The deep color matches estuary() in glints.js. Mud and night are the
  // average of its patches, since a hull only sees them blurred.
  const body=(p,d,lit)=>{
    const sea=offshore(p),deep=mix(vec3(.026,.037,.019),vec3(.014,.029,.033),sea).mul(mix(.43,1,lit));
    const mud=vec3(.102,.087,.041).mul(lit.mul(.59).add(.43));
    return mix(deep,mud,fall(3,35,d).mul(.33).add(.14).mul(sea.mul(.78).oneMinus())).mul(mix(1,.12,night));
  };
  const yard=(p,d)=>{
    const slab=float(0).toVar(),dry=fall(-1,1,d).toVar();
    If(ramp.z.greaterThan(0),()=>{
      const q=p.sub(axis.xy),u=abs(dot(q,vec2(axis.w,axis.z.negate()))),v=dot(q,axis.zw);
      slab.assign(fall(ramp.z.sub(.16),ramp.z.add(.38),u).mul(smoothstep(-6,0,v),fall(ramp.w.sub(1),ramp.w,v)));
      dry.assign(mix(dry,smoothstep(-.04,.05,ramp.x.sub(v.mul(ramp.y))),slab));
    });
    return {slab,dry};
  };
  const ambient=(albedo,lit,dark)=>albedo.mul(vec3(.21,.26,.34).add(light.mul(lit,cover.mul(.7).oneMinus())),mix(vec3(1),dark,night));
  return {lee,settled,ring,boat,bank,sunlit,wakeAt,lanes,body,yard,ambient};
}

class LocalReflection extends Node{
  static get type(){return 'LocalReflection'}
  constructor(gain,lacquer=0,visitor=false,snap=0,color=1,most=0){super('vec3');Object.assign(this,{gain,lacquer,visitor,snap,color,most})}
  setup(builder){
    if(!builder.scene?.environment)return vec3(0);
    const sky=skyOf(builder),slots=worlds.get(builder.scene);
    if(!slots)return sky;
    const {getUV,getTextureLevel}=builder.context;
    const level=getTextureLevel(this),ray=getUV(this,builder),water=creek(slots,this.visitor);
    // Three asks for diffuse irradiance with a constant level of one.
    if(level.isConstNode)return this.fill(ray,sky,water);
    // Under a clearcoat, only the coat needs moving water.
    const plain=builder.material.useClearcoat===true&&level!==clearcoatRoughness;
    let seen=this.gloss(ray,level,sky,water,plain).mul(this.gain);
    let boost=float(1);
    // A tube a few pixels wide averages sky and water into gray. Push the two
    // apart so that bright steel keeps its light top and dark underside.
    if(this.snap){
      seen=seen.toVar();
      // Judge light and dark against the sky of the moment, or dusk loses both.
      const luma=c=>dot(c,vec3(.21,.72,.07)),dome=overhead(builder);
      boost=pow(max(.0005,luma(seen)).div(max(.002,luma(dome).mul(this.gain,.62))),this.snap).clamp(.16,2.5).toVar();
      seen=seen.mul(boost);
    }
    // Over white, a strong reflection of marsh or teak reads as a stain.
    if(this.color<1)seen=mix(vec3(dot(seen,vec3(.21,.72,.07))),seen,this.color);
    // Paint mirrors little face on and nearly everything at its very edge. The
    // gain is for the first. Let it go toward the second, so no paint is far
    // brighter than what it mirrors, or the outline of the hull burns white.
    // Smoothed normals there can face away, which Three takes for the edge.
    if(this.most){
      const edge=pow(max(0,dot(normalView,positionViewDirection)).oneMinus(),5).mul(.96).add(.04);
      seen=seen.mul(min(1,float(this.most).div(edge.mul(this.gain,boost))));
    }
    if(!this.lacquer)return seen;
    // Dark, slightly metallic paint reflects almost nothing by itself.
    // Raise it to a coat of lacquer and leave bright metal alone.
    const own=max(specularColorBlended.r,specularColorBlended.g,specularColorBlended.b);
    return seen.mul(max(1,float(this.lacquer).div(max(.01,own))));
  }
  fill(normal,sky,{lanes,wakeAt,bank,sunlit,body,settled,lee}){
    return Fn(()=>{
      const at=positionWorld,pixel=length(fwidth(at)).toVar(),h=max(0,at.y);
      const down=normal.y.mul(-.5).add(.5),floor=skyFloor(night);
      const tone=body(at.xz,float(30),float(1)).add(airLight(vec3(0,1,0)).mul(.05));
      const out=max(vec3(0),sky.add(tone.sub(floor).mul(down,down))).toVar();
      // Sun turned up by the ripples. Paint shades it like any other light.
      const travel=h.add(.04).div(max(.18,sun.y)),p=at.xz.add(sun.xz.mul(travel));
      const day=smoothstep(.03,.18,sun.y).mul(night.oneMinus(),fall(.25,.87,cover));
      const reach=exp(h.mul(-2.34)).mul(smoothstep(-.05,.05,at.y),smoothstep(.1,.85,dot(sun.xz,normal.xz)),day,fall(.043,.18,pixel),settled(at.xz,normalize(normal.xz.add(1e-5)))).toVar();
      If(reach.greaterThan(.004).and(cameraPosition.y.greaterThan(0)),()=>{
        // Finer ripples than this draw thin lines that look like scratches.
        const wake=wakeAt(p).toVar(),{a,b}=lanes(p.add(wake.yz.mul(travel,.55)),max(.07,pixel));
        const tilt=swellSlope(p,time).mul(.34).add(a.rg.add(b.rg.mul(.8)).mul(vec2(.056,.095)),wake.yz.mul(.45));
        const width=max(.014,pixel.mul(.6));
        const focus=bell(dot(tilt,sun.xz).div(width).mul(1.245)).mul(min(1,float(.016).div(width)));
        out.addAssign(light.mul(reach,focus,sunlit(p),lee(p),smoothstep(-1,1.5,bank(p)),6));
      });
      return out;
    })();
  }
  gloss(direction,rough,sky,water,plain){
    const {ring,boat,bank,sunlit,wakeAt,lanes,body,yard,ambient}=water;
    return Fn(()=>{
      const r=direction.toVar(),at=positionWorld,flat=max(.001,length(r.xz)),slope=r.y.div(flat).toVar();
      const jump=max(abs(dFdx(r)),abs(dFdy(r))),alpha=rough.mul(rough),lobe=alpha.mul(2).div(alpha.add(1));
      const w=min(1,sqrt(lobe.mul(lobe).add(dot(jump,jump).mul(.25),1e-5))).toVar();
      const heading=r.xz.div(flat).toVar(),h=max(.04,at.y).toVar();
      const skyline=ring.sample(vec2(around(heading),.5)).level(0)
        .mul(fall(40,120,length(at.xz.sub(boat.xy)))).toVar();
      const shore=h.negate().mul(skyline.r),crest=max(shore,skyline.g.sub(h.mul(skyline.b)));
      const wet=under(shore.sub(slope),w).toVar(),land=under(crest.sub(slope),w).sub(wet).toVar();
      const aim=r.toVar(),blur=rough.toVar(),keep=float(1).toVar(),add=vec3(0).toVar(),folded=float(0).toVar();
      If(wet.greaterThan(.003),()=>{
        // A lobe across the horizon meets the water below its axis.
        const fallAway=max(r.y.negate(),w.mul(.35)).toVar(),reach=min(420,h.div(max(.02,fallAway)).mul(flat)).toVar();
        const p=at.xz.add(heading.mul(reach)).toVar(),d=bank(p).toVar(),{slab,dry}=yard(p,d);
        const lit=sunlit(p).toVar(),n=vec3(0,1,0).toVar(),white=float(0).toVar(),lost=float(1).toVar(),tone=float(1).toVar();
        if(!plain)If(cameraPosition.y.greaterThan(0).and(dry.lessThan(1)),()=>{
          const foot=reach.mul(w).div(max(.08,fallAway)).toVar(),{a,b}=lanes(p,foot);
          lost.assign(smoothstep(.1,2.4,foot));
          const s=swellSlope(p,time).mul(lost.oneMinus(),.8).add(a.rg.add(b.rg.mul(.8)).mul(vec2(.13,.21))).toVar();
          if(!lean){const wake=wakeAt(p).toVar();s.addAssign(wake.yz.mul(fall(1.5,7,foot)));white.assign(smoothstep(.12,.62,wake.w))}
          n.assign(normalize(vec3(s.x.negate(),1,s.y.negate())));
          tone.assign(a.b.mul(.75).add(b.b.mul(.55),1,dot(n.sub(vec3(0,1,0)),sun).mul(1.4)));
        });
        const incoming=normalize(vec3(r.x,min(r.y,-.02),r.z)),facing=min(1,max(.02,dot(incoming,n).negate()));
        const fresnel=pow(facing.oneMinus(),4.5).mul(.933).add(.028),up=reflect(incoming,n).toVar();
        up.y.assign(max(.012,abs(up.y)));up.assign(normalize(up));
        aim.assign(normalize(mix(r,up,wet)));
        blur.assign(min(1,rough.add(lost.mul(.13).add(.05).mul(wet))));
        const share=fresnel.mul(fall(.6,.98,r.y.negate()),white.oneMinus(),dry.oneMinus()).toVar();
        const color=body(p,d,lit).mul(tone).toVar(),width=w.mul(w,.5).add(lost.mul(.004),.0011);
        const spark=exp(dot(up,sun).oneMinus().negate().div(width)).mul(min(1,float(.0011).div(width)));
        color.addAssign(light.mul(spark,lit,cover.oneMinus(),mix(1,.07,night),4));
        // Foam as in signals.js, without rain.
        const foam=vec3(.42,.59,.76).add(light.mul(lit,.61)).mul(mix(1,.147,night));
        color.assign(mix(color,foam.mul(.7),white));
        const ground=ambient(mix(vec3(.33,.29,.225),vec3(.215,.21,.19),slab),lit.mul(max(.12,sun.y)),vec3(.035,.05,.09));
        add.assign(mix(color.mul(share.oneMinus()),ground,dry).mul(wet));
        folded.assign(share.mul(wet,under(skyline.g.sub(up.y.div(max(.001,length(up.xz)))),w.add(.03))));
        keep.assign(share.mul(wet));
      }).Else(()=>{keep.assign(0)});
      const open=max(0,float(1).sub(wet,land)),band=land.add(folded).toVar();
      const out=sky.context({getUV:()=>aim,getTextureLevel:()=>blur}).mul(open.add(max(0,keep.sub(folded)))).add(add).toVar();
      If(band.greaterThan(.002),()=>{
        const away=float(1).div(max(.0012,skyline.b)),way=vec3(heading.x,0,heading.y);
        // Reeds are 1.7 m tall. Woods stand well above them.
        const tall=smoothstep(3,8,skyline.g.mul(away)),front=dot(heading,normalize(sun.xz.add(1e-4))).mul(-.5).add(.5);
        const bankside=ambient(mix(vec3(.205,.165,.05),vec3(.041,.055,.026),tall),front.mul(front,1.15).add(.12),vec3(.018,.042,.111));
        out.addAssign(mix(airLight(way),bankside,shoreSight(way,away)).mul(band));
      });
      return out;
    })();
  }
}
// The gains and the reflectance floors are set by eye. One node per finish. Its id is part of Three's program key.
// The water's own picture of the hull is taken from below, at a glancing angle
// that would turn its edge white.
export const waxed=new LocalReflection(mix(3,16,smoothstep(-.01,.01,cameraPosition.y)),0,false,1.2,.5,2);
const paint=new LocalReflection(2.2),polish=new LocalReflection(1.5),steel=new LocalReflection(1.7,0,false,1.15),lacquer=new LocalReflection(1.5,.07);
const visitors={polish:new LocalReflection(1.5,0,true),lacquer:new LocalReflection(1.5,.07,true),pane:new LocalReflection(1.5,.24,true)};
export function reflections(m,info,source){
  if(source.name==='Truck glass')m.envNode=polish;
  if(!info)return;
  if(info.finish==='gelcoat')m.envNode=paint;
  else if(info.visitor)m.envNode=visitors[info.visitor];
  else if(info.lacquer)m.envNode=lacquer;
  else if(info.finish==='metal')m.envNode=steel;
  else if(info.steel)m.envNode=polish;
}
