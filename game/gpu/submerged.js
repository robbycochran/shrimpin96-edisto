// See the hull and the motor legs through the first hand's breadth of creek.
// They are already drawn under the water. This finds how much murky water a
// line of sight crosses before it meets them, and lets that much show.
import {CircleGeometry,Mesh,MeshBasicNodeMaterial,Vector4} from 'three/webgpu';
import {MAIN_DETAIL} from '../mirror.js';
import {lighting} from '../sky.js';
import {link} from './air.js';
import {abs,clamp,dot,exp,length,max,min,mix,output,positionWorld,pow,sign,smoothstep,uniform,float,vec2,vec3,vec4} from 'three/tsl';
import {fall} from './shore.js';
import {turn} from './ripples.js';

// Meters of water that dim the hull to a third, in thick and clear creeks.
const range=[.20,.42],steps=4;

// The outline of the hull at its waterline, drawn in to a point at the bow.
// The flatter outline in shore.js has corners there, which would show.
// Half the beam, the transom, how blunt the bow is, and the depth of the keel.
const shape=uniform(new Vector4(.98,2.8,1.7,.34)),leg=uniform(3.08);
const taper=z=>clamp(z.negate().add(.7).div(3.1),0,1.2),width=z=>pow(taper(z),shape.z).oneMinus().mul(shape.x);
const outline=q=>max(abs(q.x).sub(width(q.y)).mul(.93),q.y.sub(shape.y));
// Legs hang a little behind the transom, one for each motor.
function legs(q,half){
  const slot=clamp(q.x.div(.62).add(half).add(.5).floor(),0,half.mul(2)).sub(half).mul(.62);
  return length(q.sub(vec2(slot,leg)).mul(vec2(1,.5))).sub(.055);
}
// It fades out 2 m from the hull. Callers skip the search beyond that.
export const nearHull=2;
export function submerged({boat,speed,lifted,engines,clarity},{local,hull},eye){
  const flat=max(.02,length(eye.xz)),down=max(.05,eye.y);
  const look=eye.xz.div(flat).negate(),ray=vec2(dot(look,boat.zw),dot(look,turn(boat.zw)));
  const half=engines.sub(1).mul(.5);
  let run=float(0),gap=float(1);
  for(let i=0;i<steps;i++){
    const q=local.add(ray.mul(run));
    gap=min(outline(q),legs(q,half));
    run=run.add(max(0,gap));
  }
  const end=local.add(ray.mul(run)),steep=down.div(flat),deep=run.mul(steep);
  // The keel lifts on plane, and the forefoot rises to meet the water.
  const planing=clamp(abs(speed).div(16),0,1),beam=max(.05,width(end.y));
  const keel=mix(shape.w,shape.w.mul(.47),planing).mul(smoothstep(-2.45,-1.3,end.y));
  // From the waterline the bottom slopes in to the keel. Aft it is so flat
  // that anyone looking down sees under it. The bow is steep enough to show.
  const inward=max(.02,ray.x.mul(sign(end.x)).sub(ray.y.mul(pow(taper(end.y),shape.z.sub(1)),shape.x.mul(shape.z).div(3.1))).negate());
  const spare=keel.div(beam).sub(steep.div(inward)),reach=deep.div(max(.02,spare));
  const bottom=smoothstep(0,.2,spare).mul(fall(beam.mul(.5),beam,reach));
  const lip=fall(.02,.07,deep),transom=keel.mul(abs(end.x).div(shape.x).oneMinus());
  const astern=smoothstep(-.03,-.01,end.y.sub(shape.y)).mul(fall(transom.mul(.7),transom.add(.01),deep));
  const foot=smoothstep(.02,.05,outline(end)).mul(fall(.38,.64,deep),fall(0,.05,gap));
  const path=run.add(reach.div(inward).mul(bottom)).div(flat);
  return exp(path.negate().div(mix(range[0],range[1],clarity)))
    .mul(max(max(bottom,lip),max(astern,foot)),fall(.02,.1,gap),smoothstep(-.4,-.3,hull),fall(1.2,nearHull,hull),lifted.oneMinus()).mul(.82);
}

// How high the water stands at the boat.
const afloat=uniform(0);
// Nothing is drawn below the creek away from the shore, so a sight line that
// just misses the hull would find the sky. This disk is the dark water there.
let depths;
export function sinkDepths(model){
  const m=new MeshBasicNodeMaterial({fog:false}),night=link(lighting.night);
  m.colorNode=vec3(.034,.037,.017).mul(night.mul(-.88).add(1));
  depths=new Mesh(new CircleGeometry(4,20).rotateX(-Math.PI/2),m);
  depths.name='Dark water';depths.layers.set(MAIN_DETAIL);
  // It follows the boat but stays level, or a hard turn would lift its edge
  // out of the creek.
  depths.updateMatrixWorld=function(){
    const {x,z}=model.position;
    this.matrixWorld.makeTranslation(x,afloat.value-1.3,z);
  };
  // Visiting boats are copies of ours, so this goes beside the boat, not in it.
  model.addEventListener('added',()=>model.parent.add(depths));
}
export function floatHull(boat,stage){
  if(depths)depths.visible=!stage&&!(boat.air>.1);
  afloat.value=boat.swell||0;
  leg.value=3.08-boat.aft;
  if(boat.model==='17')shape.value.set(.81,2.18,3.3,.23);
  else if(boat.model==='204c')shape.value.set(.99,2.74,1.85,.3556);
  else if(boat.model==='161')shape.value.set(.76,2.24,2.1,.1524);
  else shape.value.set(.98,boat.model==='19'?2.72:2.8,1.7,.34);
}
// Creek water takes the blue out of paint first, and dulls every highlight.
const under=max(0,afloat.sub(positionWorld.y)),murk=exp(under.mul(-14)).oneMinus();
const silted=new Map();
export function silt(m){
  const from=m.outputNode||output;
  if(!silted.has(from)){
    const seen=from.rgb,lit=min(dot(seen,vec3(.3,.5,.2)),.3);
    silted.set(from,vec4(mix(seen,vec3(1.08,1.02,.6).mul(lit).mul(exp(under.mul(-.8))),murk),from.a));
  }
  m.outputNode=silted.get(from);
}
