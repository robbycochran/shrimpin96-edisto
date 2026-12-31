// What the cockpit is made of, seen from the helm. Polished parts reflect the
// white sole, the coaming and the canvas around them, not only the sky. Shade
// picks up light from the deck, gelcoat gets its gloss, molded plastic its
// grain and canvas its weave. One analytic box stands in for the boat, so there
// is no extra draw, light or reflection map.
import * as T from 'three/webgpu';
import {abs,clamp,diffuseColor,dot,exp,faceDirection,fwidth,length,materialColor,materialMetalness,materialRoughness,max,mix,
  normalViewGeometry,normalWorld,positionGeometry,positionWorld,renderGroup,select,sin,smoothstep,uniform,varying,vec2,vec3,vec4,
  vertexColor} from 'three/tsl';
import {lighting} from '../sky.js';
import {raised} from './air.js';
import {skyOf} from './reflections.js';
import {fall} from './shore.js';

// Everything below is in boat coordinates, 12 inches from sole to waterline.
let ours,roof;
export const aboard=uniform(new T.Matrix4()).onRenderUpdate(()=>ours&&aboard.value.copy(ours.matrixWorld).invert());
export const shaded=uniform(0).onRenderUpdate(()=>roof?.visible?1:0);
export function boardCockpit(model){ours=model;roof=model.getObjectByName('T-top')}
const sole=.31;
export const canvas=2.27;

// What the corners can carry, no pixel has to work out: how much of the bounce
// off the sole gets this high, whether the seat is astern and the canvas
// overhead, and how far the point is inside our boat. Other players' decks
// share these programs and keep their own sky.
export const place=aboard.mul(vec4(positionWorld,1)).xyz;
export const within=fall(1.15,1.4,abs(place.x)).mul(fall(2.75,3.1,place.z),smoothstep(-3,-2.6,place.z),smoothstep(.1,.3,place.y),fall(2.5,2.8,place.y));
const share=varying(vec4(place.y.mul(-.21).add(.54).mul(within),fall(.8,.95,place.z),fall(2.2,2.3,place.y).mul(shaded),within));
// Light that is the same all over the boat is worked out once a draw of the
// scene, not in every pixel.
const now=slot=>lighting[slot].value;
const white=new T.Vector3(.72,.70,.65),dim=new T.Vector3(),glare=new T.Vector3(),toward=new T.Vector3(),shine=new T.Vector3(),turn=new T.Matrix4();
const step=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)};
// How much of the deck around the console the sun reaches past the canvas.
const spots=[[-.8,-.6],[-.8,.2],[-.8,1],[.8,-.6],[.8,.2],[.8,1],[0,.5]];
function patch(){
  if(!roof?.visible)return 1;
  toward.copy(now('sun')).transformDirection(turn.copy(ours.matrixWorld).invert());
  const run=(canvas-sole)/Math.max(.12,toward.y);
  return spots.reduce((sum,[x,z])=>{
    const u=Math.abs(x+toward.x*run),v=z+toward.z*run;
    return sum+1-(1-step(.88,1,u))*step(-1.2,-1.08,v)*(1-step(1.12,1.24,v));
  },0)/spots.length;
}
let done=-1;
function relight({renderId}){
  if(done===renderId||!ours)return;
  done=renderId;
  const day=1-now('night'),dark=1-.9*now('night'),{r,g,b}=now('lightColor'),lit=patch(),high=now('sun').y;
  shine.set(r,g,b).multiplyScalar(1-.7*now('cloudCover'));
  upward.value.setFromMatrixColumn(ours.matrixWorld,1).normalize();
  astern.value.setFromMatrixColumn(ours.matrixWorld,2).normalize();
  // White laminate, in the shade and what the sun adds. It is as bright as the
  // foam in signals.js.
  dim.set(.23,.27,.32).multiply(white).multiplyScalar(dark);
  glare.copy(shine).multiply(white).multiplyScalar(.82*dark);
  floor.value.copy(dim).addScaledVector(glare,lit);
  bench.value.copy(dim).addScaledVector(glare,.12);
  cloth.value.copy(shine).multiplyScalar(1.3).addScalar(.35).multiplyScalar(dark);
  cloth.value.x*=.016;cloth.value.y*=.024;cloth.value.z*=.045;
  // What `shade` adds to the sky's fill, before each point's own share.
  warmth.value.set(.27,.09,-.1).multiplyScalar(day);
  bounce.value.copy(shine).multiplyScalar(Math.max(.15,high)*.58*day*(.5*lit+.35));
  bounce.value.y*=.95;bounce.value.z*=.85;
  through.value.copy(shine).multiplyScalar(Math.max(0,high)*.9*day);
}
const frame=()=>uniform(new T.Vector3()).setGroup(renderGroup).onRenderUpdate(relight);
const upward=frame(),astern=frame(),floor=frame(),bench=frame(),cloth=frame(),warmth=frame(),bounce=frame(),through=frame();

export class CabinReflection extends T.Node{
  static get type(){return 'CabinReflection'}
  constructor(base=null,gain=1){super('vec3');Object.assign(this,{base,gain})}
  setup(builder){
    if(!builder.scene?.environment)return vec3(0);
    const {getUV,getTextureLevel}=builder.context,level=getTextureLevel(this);
    const beyond=vec3(this.base??skyOf(builder));
    // The light a rough surface gathers is in `shade` below.
    if(level.isConstNode)return beyond;
    const ray=getUV(this,builder);
    // Three bands by height: the white deck, whatever is out there, and the
    // canvas, from where a ray off the console would meet it. The seat and the
    // skipper hide the horizon from anything that faces aft.
    const rise=dot(upward,ray),spread=level.mul(level).mul(1.4).add(.02);
    const deck=rise.div(spread).mul(-.5).add(.5).clamp(0,1),top=rise.sub(.5).add(spread).div(spread.mul(2).add(.1)).clamp(0,1);
    const seat=dot(astern,ray).div(spread.add(.1)).clamp(0,1).mul(rise.mul(-4).add(2.4).clamp(0,1));
    const boat=mix(mix(mix(beyond,floor,deck),bench,seat.mul(share.y)),cloth,top.mul(share.z));
    return mix(beyond,boat.mul(this.gain),share.w);
  }
}

// The shared fill is sky blue from every side. Aboard, most of the light in the
// shade has bounced off white laminate, so it is closer to neutral, and it
// comes from below as much as above.
function shade(m,sheer=false){
  const build=m.setupLightingModel;
  m.setupLightingModel=function(shader){
    const model=build.call(this,shader),fill=model.indirect.bind(model);
    model.indirect=builder=>{
      fill(builder);
      const {indirectDiffuse}=builder.context.reflectedLight,up=dot(upward,normalWorld);
      let added=bounce.mul(up.oneMinus().mul(share.x));
      // Sun through canvas.
      if(sheer)added=added.add(through.mul(up.mul(-2).add(.2).clamp(0,1),share.w));
      indirectDiffuse.mulAssign(warmth.mul(share.w).add(1));
      indirectDiffuse.addAssign(diffuseColor.rgb.mul(added));
    };
    return model;
  };
}

// Pebbled plastic, one bump every 1.2 mm. It fades out before it is finer than
// a pixel. The dash is the only plastic close enough to show it.
const pebble=()=>{
  const p=positionGeometry,q=p.xy.mul(830),sharp=fall(.25,.8,length(fwidth(p.xy)).mul(260));
  return sin(q.x.add(sin(q.y.mul(.41)).mul(2))).mul(sin(q.y.add(sin(q.x.mul(.37)).mul(2)))).mul(.00005,sharp);
};

// Written as in alike.js, so both sides of a sheet can share a program.
export const facing=m=>m.normalNode??normalViewGeometry.mul(faceDirection);
// Soft patches, dulled where hands and salt have been.
const spot=positionGeometry;
export const worn=max(0,sin(spot.x.mul(9.1).add(spot.y.mul(7.7),sin(spot.z.mul(8.3).sub(spot.y.mul(5.9))).mul(1.6))).mul(-.5).add(-.1));
export function gelcoat(m){
  const rough=m.roughnessNode??materialRoughness,tone=vec3(m.colorNode?.rgb??m.colorNode??materialColor.rgb);
  // A waxed shine.
  return {
    colorNode:tone.sub(tone.mul(vec3(.07,.085,.13),worn)),
    roughnessNode:clamp(rough.mul(.42).add(worn.mul(.12),.07),.1,.5)
  };
}
// Soft shadows around what is bolted to the dash, in its own coordinates. They
// fall downward, since the light comes in over the windshield.
const rim=(x,y,w,h)=>{
  const p=positionGeometry,q=max(0,abs(p.x.sub(x)).sub(w/2)),v=p.y.sub(y),lift=select(v.greaterThan(0),v.sub(h/2),v.negate().sub(h/2).mul(.55));
  return exp(length(vec2(q,max(0,lift))).mul(-34));
};
const contact=()=>{
  const parts=[rim(-.258,-.008,.262,.214),rim(.056,.012,.33,.23)];
  return parts.reduce((a,b)=>max(a,b)).mul(smoothstep(.03,.05,positionGeometry.z),fall(.059,.063,positionGeometry.z));
};
function dashboard(m){
  const nodes=fittings(m,pebble());
  nodes.colorNode=nodes.colorNode.mul(contact().mul(.52).oneMinus());
  return nodes;
}
// Fittings share one palette. Their own color and metalness tell paint, metal
// and plastic apart.
function fittings(m,grain){
  const rough=m.roughnessNode??materialRoughness,metal=m.metalnessNode??materialMetalness;
  const own=m.vertexColors?vertexColor().rgb:materialColor.rgb,bright=max(own.r,max(own.g,own.b));
  const sorted=vec2(fall(.03,.09,bright),smoothstep(.5,.7,bright)).mul(fall(.3,.5,metal));
  // A palette has one color for each face, so its corners can sort it.
  const {x:plastic,y:paint}=m.vertexColors&&m.metalnessNode?varying(sorted):sorted;
  const base=vec3(m.colorNode?.rgb??m.colorNode??materialColor.rgb),chalk=vec3(.0177,.0182,.0187);
  const nodes={roughnessNode:mix(mix(rough,rough.mul(.5).add(.067),paint),.5,plastic)};
  if(grain)nodes.normalNode=raised(facing(m),grain.mul(plastic));
  // Three tints after colorNode. Black plastic needs its bloom after the tint.
  if(m.vertexColors){nodes.colorNode=base.mul(own).add(chalk.mul(plastic));nodes.vertexColors=false}
  else nodes.colorNode=base.add(chalk.mul(plastic));
  return nodes;
}
const sets=new Map(),mirrors=new Map();
export function once(m,build){
  const key=[build.name,m.colorNode?.id,m.roughnessNode?.id,m.metalnessNode?.id,m.normalNode?.id,m.vertexColors].join();
  if(!sets.has(key))sets.set(key,build(m));
  Object.assign(m,sets.get(key));
}
// The scene dims its sky for rough paint. Polish gives that back.
function mirror(m,gain){
  const base=m.envNode??null,key=(base?.id??'')+':'+gain;
  if(!mirrors.has(key))mirrors.set(key,new CabinReflection(base,gain));
  m.envNode=mirrors.get(key);
}
// Runs before the salt, which has to land on top.
export function cockpit(m,info,source){
  if(source.name==='Sunbrella'){shade(m,true);return}
  const kind=info?.finish;
  if(!kind&&!info?.cabin||kind==='gelcoat')return;
  if(kind==='enamel')once(m,gelcoat);
  else if(info.cabin==='dash')once(m,dashboard);
  else if(!kind||kind==='cockpit')once(m,fittings);
  // The liner and rubber are too rough for their mirror image to show.
  if(!['teak','vinyl','liner','rubber'].includes(kind))mirror(m,kind==='enamel'?2.4:1.7);
  shade(m);
}
