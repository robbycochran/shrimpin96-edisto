import {NodeUpdateType} from 'three/webgpu';
import {Fn,If,texture,abs,clamp,sin,smoothstep,vec2,vec3,vec4,mix,min,max,dot,cross,sign,length,exp,float,pow,
  normalize,dFdx,dFdy,output,uniform,uniformArray,positionView,positionWorld,cameraPosition} from 'three/tsl';
import {lighting,cloudLight} from '../sky.js';
import {along,across} from '../squall.js';
import {fall} from './shore.js';
import {look,nightLight} from '../governor.js';

// Fidelity fades distance into the sky at its own bearing. Performance keeps
// one haze color with a glow around the sun.
export const fullHaze=look('haze');

// Bind a game's uniform slot. This also follows a reassignment, for example
// when the angler changes a shirt or a visiting boat changes its colors.
// A packed array keeps the same vectors and only changes their components.
export const link=slot=>slot.packed?uniformArray(slot.value):uniform(slot.value).onRenderUpdate(()=>slot.value);
// TextureNode.setup owns updateType for matrix and UV flips. An update
// registered with onRenderUpdate can be lost on a backend with no flip.
// Rebind the live slot before uniforms. Keep its built-in updates intact.
export function changingMap(read,st){
  return boundMap(read(),st,read,NodeUpdateType.RENDER);
}

// Unlike a single catch, several different paints can use one graph in
// the same eye. Resolve the current object's map before bindings update.
export function objectMap(initial,st,read){
  return boundMap(initial,st,read,NodeUpdateType.OBJECT);
}

function boundMap(initial,st,read,frequency){
  const map=texture(initial,st);
  // A placeholder may be shared until another boat repaints. Both the
  // uniform lookup and NodeFrame's per-render update cache need to
  // distinguish the slots while they still point at the same texture.
  map.getUniformHash=()=>map.uuid;
  map.updateReference=()=>map;
  map.updateBeforeType=frequency;
  map.updateBefore=frame=>{map.value=read(frame)};
  return map;
}
export const wet=link(lighting.wetDeck);
const sun=link(lighting.sun),warm=link(lighting.warmth),night=link(lighting.night);
const cloud=link(lighting.cloudCover),rain=link(lighting.rain);
const haze=link(lighting.hazeColor),key=link(lighting.lightColor),solar=link(lighting.solar),painted=link(lighting.clouds);
const band=link(lighting.frontBand),front=link(lighting.frontStrength);
const fuel=link(lighting.fuel),propScatter=link(lighting.propScatter);

const marshAir=link(lighting.marshAir);
export const cloudDrift=link(lighting.cloudDrift);
export function marshDepth(height,distance){
  const eye=abs(cameraPosition.y);
  const inside=clamp(marshAir.z.sub(min(eye,height)).div(max(.65,abs(eye.sub(height)))),0,1);
  return marshAir.x.add(marshAir.y.mul(inside)).mul(distance);
}
// Fidelity can add the storm's own shadow. See squall-shade.js. Without it
// these add no code, so Performance's shader text stays the same.
let squall;
export const squallWith=looks=>{squall=looks};
// Its rain can be a sheet with an edge, drawn over the finished view. Then the
// sky leaves its own curtain out. See rain-sheet.js.
let sheet=false;
export const sheetWith=(on=false)=>{sheet=on};
export const sheeted=()=>sheet;
export const stormOver=p=>squall?.shade(p);
export const skyUnder=(color,over)=>over?color.mul(squall.skylight(over)):color;
export const trackUnder=(cover,over)=>over?squall.track(over,cover):cover.oneMinus();
const covered=(a,b)=>a.oneMinus().mul(b.oneMinus()).oneMinus();
export const wetShade=over=>over&&squall.water(over);
export const waterUnder=(p,wetCover)=>wetCover?covered(driftShade(p),wetCover):driftShade(p);
export function cloudShade(p,over=stormOver(p)){
  return over?covered(driftShade(p),over.x):driftShade(p);
}
// Grass and soil under a passing cloud lose the sun, not the sky. The bright
// cloud around the gap throws some light back, so raise their open light.
const underCloud=1.1;
export function landLight(p,over=stormOver(p)){
  if(!cloudLight)return {sun:cloudShade(p,over).oneMinus(),fill:sky=>sky};
  const shade=driftShade(p).toVar();
  return {sun:(over?covered(shade,over.x):shade).oneMinus(),fill:sky=>sky.mul(shade.mul(underCloud).add(1))};
}
// A tree card carries its sun and sky as one color.
export const crownLight=p=>cloudShade(p).mul(cloudLight?.5:.82).oneMinus();
function driftShade(p){
  if(cloudLight)return cloudLight.sample(p);
  const q=p.sub(cloudDrift.xy.mul(6.7));
  const bank=sin(dot(q,vec2(.022,.036))).add(sin(dot(q,vec2(-.017,.025))).mul(.72));
  return cloudDrift.z.mul(smoothstep(-.38,1.09,bank));
}
const sight=(ray,distance,scatter)=>{
  const glare=pow(max(0,dot(ray,sun)),6);
  const [low,clear]=fullHaze?[.00004,.00016]:[.00009,.000217];
  const k=warm.mul(low).add(clear,glare.mul(.000334),cloud.mul(.00192),scatter.mul(.00191));
  return exp(k.negate().mul(distance,min(2.6,distance.mul(.00063)).mul(.41).add(.59)));
};
export const shoreSight=(ray,distance)=>{
  const depth=marshDepth(cameraPosition.y.add(ray.y.mul(distance)),distance);
  return sight(ray,distance,rain).mul(exp(depth.negate()));
};
// The clear sky before its clouds and disc. The baked dome and the haze over
// distant land both start here, so a far shore fades into the sky behind it.
export function clearSky(d,y,disc,warmth){
  const near=exp(length(d.sub(disc)).mul(-2.8)),lift=exp(y.mul(-4));
  const horizon=mix(vec3(.798,1.11,1.26),vec3(.66,.316,.153),warmth);
  const blue=mix(vec3(.029,.154,.467),vec3(.034,.115,.261),warmth);
  const orange=mix(vec3(1,.901,.76),vec3(1,.381,.094),warmth);
  const color=mix(blue,horizon,exp(y.mul(mix(-18,-19,warmth))))
    .add(vec3(.006,.066,.137).mul(lift,warmth.oneMinus()))
    .add(orange.mul(warmth.mul(.69).add(.011),near,lift))
    .add(orange.mul(pow(max(0,dot(d,disc)),20),warmth.mul(.29).add(.063)));
  return {color,near,orange};
}
const headlight=link(lighting.headlight);
export const lampReach=link(lighting.lampReach);
// The bow lamp far from the boat. The scene's own light can't reach the marsh,
// trees and water, which shade themselves. A wide cone, fading with distance.
function longLamp(p){
  const d=p.xz.sub(headlight.xy),far=dot(d,headlight.zw),side=dot(d,vec2(headlight.w,headlight.z.negate()));
  const off=side.div(max(0,far).mul(.5).add(2)),up=p.y.sub(1.4).div(max(0,far).mul(.13).add(1.5));
  return exp(off.mul(off).add(up.mul(up)).negate()).mul(smoothstep(2,9,far),fall(110,200,far)).div(far.mul(far).div(5200).add(1)).mul(night,lampReach);
}
// Add it to a color already lit. By day, and at a bait pole, skip the sum. Store
// the paint first, so nothing the caller shares is worked out only in the branch.
export function lamplit(color,p,paint){
  if(!nightLight)return color;
  const bare=paint.toVar(),lit=color.toVar();
  If(night.greaterThan(.01).and(lampReach.greaterThan(.01)),()=>{lit.addAssign(bare.mul(longLamp(p)))});
  return lit;
}
// Moonlight on the banks loses color as it gets stronger.
export const moonlight=dark=>nightLight?dark.mul(1.96).add(vec3(.045,.051,.069)):dark;
export const nightSky=y=>{
  const dark=vec3(.0015,.004,.016).add(vec3(.022,.037,.062).mul(exp(y.mul(-14))));
  return nightLight?dark.mul(1.9):dark;
};
// How much of the clear dome the storm deck hides.
export const deckCover=(cover,shower)=>cover.mul(mix(.76,1,smoothstep(.17,.55,shower)));
// A squall down the Sound darkens the low sky long before it arrives here.
// This is the rain curtain of clouds.js, averaged over its streaks.
function squallLine(color,d){
  const {under,height}=squallAt(d);
  const curtain=mix(vec3(.068,.11,.15),vec3(.23,.297,.36),fall(0,308,height))
    .mul(mix(vec3(1),vec3(.052,.089,.134),night));
  return mix(curtain,color,squallSight(under));
}
function squallAt(d){
  const axis=vec2(along,across),size=max(vec2(.01),band.zw);
  const local=p=>vec2(dot(p,axis),dot(p,vec2(across,-along))).div(size);
  const offset=local(cameraPosition.xz.sub(band.xy)),dir=local(d.xz);
  const reach=max(0,dot(offset,dir).negate().div(max(1e-12,dot(dir,dir))));
  const under=fall(.37,1.18,length(offset.add(dir.mul(reach))));
  return {under,height:d.y.mul(reach)};
}
const squallSight=under=>exp(front.mul(fall(.43,.94,cloud),under,-2.65));
// How much of a star's light gets through that curtain. The sheet of rain is
// drawn over the finished view, stars and all, so it needs no share here.
export const squallVeil=d=>sheet?float(1):squallSight(squallAt(d).under);
const plainLight=ray=>haze.add(key.mul(warm.mul(.23).add(.051),pow(max(0,dot(ray,sun)),27),night.oneMinus(),cloud.oneMinus()));
function skyLight(ray){
  // Stay just above the waterline, also when looking down at the sea.
  const y=clamp(ray.y,.004,.03),d=normalize(vec3(ray.x,y,ray.z));
  const {color,orange}=clearSky(d,y,solar,warm);
  // A softer core than the painted disc, which would burn through a treeline.
  // It leaves with the sun, and evening cloud dims it, as on the dome.
  const glow=float(.027).div(length(d.sub(solar)).add(.05)).mul(mix(.53,1,warm),
    smoothstep(.7,1,painted).mul(.46).oneMinus(),smoothstep(-.02,.008,solar.y));
  const clear=mix(color.add(orange.mul(glow)),nightSky(y),night);
  // From a chase camera high overhead the air below is dimmer than the
  // horizon. Its bright band would turn the creeks milky.
  const down=smoothstep(.05,.35,ray.y.negate());
  return mix(squallLine(mix(clear,haze,deckCover(cloud,rain)),d),haze,down);
}
export const airLight=fullHaze?skyLight:plainLight;

export function atmosphere(color,p){
  const delta=p.sub(cameraPosition),d=length(delta),ray=delta.div(max(d,.001));
  return mix(airLight(ray),color,sight(ray,d,propScatter));
}
export const marineAir=Fn(()=>{
  const lit=output.rgb.toVar();
  If(fuel.w.greaterThan(0),()=>{
    const away=positionWorld.sub(fuel.xyz);
    lit.addAssign(vec3(1,.207,.029).mul(fuel.w,1.72).div(dot(away,away).add(.46)));
  });
  return vec4(atmosphere(lit,positionWorld),output.a);
});
export const clearAir=Fn(()=>vec4(atmosphere(squall?squall.building(output.rgb):output.rgb,positionWorld),output.a));

// Same derivative-based relief as the original distance fields. No UV
// tangent frame required on the rails, deck or a moving shirt.
export function raised(normal,height){
  const dx=dFdx(positionView),dy=dFdy(positionView);
  const u=cross(dy,normal),v=cross(normal,dx),det=dot(dx,u);
  const gradient=u.mul(dFdx(height)).add(v.mul(dFdy(height)));
  return normalize(normal.mul(max(abs(det),1e-10)).sub(gradient.mul(sign(det))));
}

// The baked sky is this flat colour below the horizon. Paint takes it
// back out before adding the creek.
export const skyFloor=dark=>vec3(.031,.066,.101).mul(mix(1,nightLight?.171:.09,dark));
