// The cockpit's gelcoat, carried over the rest of the boat. The topsides and
// the liner get its waxed shine and wear. All three get depth:
// light sinks a little way into the resin and comes back out warmer, past the
// line where the sun stops. Every hull and every visitor shares these nodes.
import {Node} from 'three/webgpu';
import {abs,clamp,diffuseColor,dot,faceDirection,float,length,fwidth,mat3,materialColor,materialRoughness,max,min,mix,normalGeometry,normalView,normalViewGeometry,normalWorld,positionGeometry,
  positionViewDirection,positionWorld,sign,sin,smoothstep,varying,vec3} from 'three/tsl';
import {lighting} from '../sky.js';
import {cloudShade,link,raised} from './air.js';
import {side,under} from './finishes.js';
import {CabinReflection,aboard,canvas,facing,gelcoat,once,place,shaded,within,worn} from './cockpit.js';
import {skyOf,waxed} from './reflections.js';
import {fall} from './shore.js';

const sun=link(lighting.sun),light=link(lighting.lightColor),night=link(lighting.night),cover=link(lighting.cloudCover);

// The share of the sun that gets past the canvas to a point in the boat.
const sunlit=toward=>{
  const run=max(0,float(canvas).sub(place.y)).div(max(.12,toward.y)),spot=place.xz.add(toward.xz.mul(run));
  return fall(.88,1,abs(spot.x)).mul(smoothstep(-1.2,-1.08,spot.y),fall(1.12,1.24,spot.y),shaded).oneMinus();
};

// No mould is perfectly fair. Long, shallow waves bend what the side reflects,
// by a few degrees. They run along the hull, as its stringers do.
const unfair=()=>{
  const p=positionGeometry,a=p.z.mul(9.3).add(sin(p.y.mul(6.1)).mul(1.3)),b=p.z.mul(4.1).sub(p.y.mul(11.7));
  return sin(a).mul(.0033).add(sin(b).mul(.0042)).mul(fall(.02,.09,length(fwidth(p))));
};
// The transom's triangles are wound inward and drawn from both sides, and the
// finish under this one doesn't turn its normals round to match. Do it here,
// or the transom shades as if it faced the bow.
const outward=m=>m.normalNode?vec3(m.normalNode).mul(sign(dot(vec3(m.normalNode),normalViewGeometry).mul(faceDirection))):facing(m);
const own=m=>({rough:float(m.roughnessNode??materialRoughness),tone:vec3(m.colorNode?.rgb??m.colorNode??materialColor.rgb)});
function topsides(m){
  const {rough,tone}=own(m);
  // Water on the paint is already smoother than wax.
  const shine=clamp(rough.mul(.1).add(worn.mul(.052),.031),.02,.5);
  // Paint this white clips in full sun and hides its own shine. A darker base
  // leaves room for it.
  // The paint's painted-on shade runs blue toward the chine. White resin is
  // closer to neutral there. The wet bottom already has the creek's color and
  // its own polish.
  const low=mix(vec3(1.28,1.04,.95),vec3(1),max(under,smoothstep(.03,.68,side.y)));
  return {
    colorNode:tone.mul(low,.74,vec3(.035,.045,.075).mul(worn).oneMinus()),
    roughnessNode:mix(min(rough,shine),rough,under),
    normalNode:raised(outward(m),unfair())
  };
}
// The sole keeps its grip. Its sides are as smooth as the console.
function moulded(m){
  const {rough,tone}=own(m),tread=smoothstep(.7,.95,normalWorld.y);
  return {
    colorNode:tone.mul(.64,vec3(.055,.07,.11).mul(worn).oneMinus()),
    roughnessNode:rough.mul(mix(.18,1,tread)).add(worn.mul(.075),.044).min(rough),
    normalNode:outward(m)
  };
}

// Light that entered on the bright side leaves just past the edge of shadow.
// The red end travels farthest. Clouds and the canvas still block it.
let glow;
function depth(){
  if(glow)return glow;
  const toward=dot(normalWorld,sun),spread=vec3(.32,.27,.21);
  const wrapped=max(0,toward.add(spread).div(spread.add(1))),extra=max(0,wrapped.mul(wrapped).sub(max(0,toward).mul(max(0,toward))));
  const open=mix(1,sunlit(mat3(aboard).mul(sun)),within);
  // These change too slowly to work out for every pixel.
  const day=varying(light.mul(cover.mul(.8).oneMinus(),night.oneMinus(),cloudShade(positionWorld.xz).oneMinus(),smoothstep(0,.12,sun.y)));
  return glow=day.mul(extra,open);
}
// Rails, caps and the console mirror the open sky wherever the boat itself
// isn't in the way. The scene dims that sky for rough paint, so turn it up.
class OpenSky extends Node{
  static get type(){return 'OpenSky'}
  constructor(gain){super('vec3');this.gain=gain}
  setup(builder){
    if(!builder.scene?.environment)return vec3(0);
    const sky=skyOf(builder);
    return builder.context.getTextureLevel(this).isConstNode?sky:sky.mul(this.gain);
  }
}
// The console and caps, from the cockpit's own gelcoat.
function dimmed(m){return {colorNode:own(m).tone.mul(.68)}}
const above=new CabinReflection(new OpenSky(2),2.4);

// What the skin mirrors never reaches the white below it. Without this the
// dark water in a glancing reflection would vanish into the paint.
const graze=normalView.dot(positionViewDirection).max(0).oneMinus();
const skins={gelcoat:graze.pow(2).mul(.85).add(.08).oneMinus(),enamel:graze.pow(5).mul(.75).add(.04).oneMinus()};
// With the sun ahead, blue sky and blue water are all the transom gets, and it
// stops looking like white paint. Take most of that color out there and lift
// it to the level of the sides. The sun's own light keeps its color.
const stern=smoothstep(.5,.85,abs(normalGeometry.z)).mul(smoothstep(1.9,2.1,positionGeometry.z),under.oneMinus());
const pale=c=>vec3(1.7,1.76,1.8).mul(dot(c,vec3(.21,.72,.07)));
function whiten({indirectDiffuse:fill,indirectSpecular:mirror}){
  fill.assign(mix(fill,pale(fill),stern.mul(.88)));
  // Broken sky in the ripples astern would show as white dashes.
  mirror.assign(mix(mirror,min(pale(mirror),fill.mul(.6)),stern.mul(.88)));
}
function sink(m,skin,amount,aft){
  const build=m.setupLightingModel;
  m.setupLightingModel=function(shader){
    const model=build.call(this,shader),fill=model.indirect.bind(model);
    model.indirect=builder=>{
      fill(builder);
      const {directDiffuse,indirectDiffuse}=builder.context.reflectedLight;
      if(skin){directDiffuse.mulAssign(skin);indirectDiffuse.mulAssign(skin)}
      if(aft)whiten(builder.context.reflectedLight);
      indirectDiffuse.addAssign(diffuseColor.rgb.mul(depth(),amount));
    };
    return model;
  };
}

// Runs after the cockpit, which may have done the console, and before the salt.
export function fiberglass(m,info,done){
  const kind=info?.finish;
  if(kind==='gelcoat')once(m,topsides);
  else if(kind==='liner')once(m,moulded);
  else if(kind!=='enamel')return;
  else if(!done)once(m,gelcoat);
  // Without the reflections look, the hull keeps the plain sky.
  // The sole is too coarse to mirror it.
  if(kind==='enamel')m.envNode=above;
  else if(kind==='gelcoat'&&m.envNode)m.envNode=waxed;
  if(kind==='enamel')once(m,dimmed);
  sink(m,m.envNode&&skins[kind],kind==='gelcoat'?1.5:.9,kind==='gelcoat');
}
