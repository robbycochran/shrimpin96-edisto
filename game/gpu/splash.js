// A hull that falls into the creek bursts the water out from under it. Video
// of small Whalers landing shows a dense white cloud with a feathery top. It
// leaves both sides low and fast, the air stops it within a boat length, and
// the boat drives out of it while it hangs and thins behind the stern.
// One small mesh of soft puffs draws the cloud. The vertex shader works out
// where each puff has got to from the time since the landing, so there is
// nothing to update on the CPU.
import * as T from 'three/webgpu';
import {abs,attribute,cameraProjectionMatrix,cameraViewMatrix,clamp,dot,exp,Fn,fract,max,mix,normalize,positionGeometry,select,smoothstep,texture,uniform,varyingProperty,vec2,vec3,vec4} from 'three/tsl';
import {randomSeed} from '../math.js';
import {MAIN_DETAIL} from '../mirror.js';
import {lighting} from '../sky.js';
import {link} from './air.js';
import {fall} from './shore.js';

const life=2.3,count=64;
// Where the hull touched down and how the boat was moving.
const slope=uniform(0),spot=uniform(new T.Vector4()),way=uniform(new T.Vector4(0,1,0,0)),age=uniform(99),seed=uniform(0);
let sheet,kick=0,shown=false;

function puffs(){
  const geo=new T.InstancedBufferGeometry(),random=randomSeed(7715),dice=[];
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  for(let i=0;i<count;i++)dice.push(i%2?1:-1,random(),random(),random());
  geo.setAttribute('dice',new T.InstancedBufferAttribute(new Float32Array(dice),4));
  geo.instanceCount=count;
  return geo;
}
export function landingSheet(scene,noise,shine){
  const mat=new T.NodeMaterial();
  Object.assign(mat,{transparent:true,depthWrite:false,fog:false});
  const dice=attribute('dice','vec4'),side=dice.x,coord=positionGeometry.xy;
  // Each landing reshuffles the same dice.
  const roll=k=>fract(dice.y.mul(k).add(dice.z.mul(k*1.7),dice.w.mul(k*.6),seed.mul(k)));
  const energy=way.w,speed=way.z,wind=link(lighting.breeze);
  const old=varyingProperty('float'),height=varyingProperty('float'),place=varyingProperty('vec4'),glow=shine&&varyingProperty('float');
  mat.vertexNode=Fn(()=>{
    // A third of them are thin jets that make the feathery edge.
    const jet=smoothstep(.6,.95,dice.y),along=dice.z,reach=dice.w;
    // The low end hits first. On a flat landing the whole bottom loads
    // together. A little scatter breaks up the leading edge of the spray.
    const leaves=abs(spot.w).mul(.5).sub(along.sub(.5).mul(spot.w)).add(roll(5.3).mul(.012));
    const t=max(0,age.sub(leaves)).toVar();
    const drag=mix(3.1,2.05,jet),slowed=exp(t.mul(drag).negate()).oneMinus().div(drag);
    const push=energy.mul(.6).add(.4);
    const out=push.mul(reach.mul(9.8).add(3.3,jet.mul(3.2)));
    const up=push.mul(roll(3.1).mul(3.55).add(1.62,jet.mul(3.6)));
    const z=mix(-1.6,2.6,along),beam=smoothstep(-1.9,-.3,z).mul(.19).add(.87);
    const forward=leaves.min(age).mul(speed).add(slowed.mul(speed,.69)).sub(z);
    const x=side.mul(beam.add(out.mul(slowed)));
    // Jets fall like water. The mist around them only sinks.
    const y=up.mul(slowed).sub(t.mul(t,mix(.55,2.6,jet))).add(.05);
    const turn=(right,ahead)=>vec2(way.y.mul(right).add(way.x.mul(ahead)),way.x.mul(right).sub(way.y.mul(ahead)));
    const flat=turn(x,forward).add(wind.xy.mul(t,.5));
    const at=vec3(spot.x.add(flat.x),spot.y.add(y).sub(z.mul(slope)),spot.z.add(flat.y)),eye=cameraViewMatrix.mul(vec4(at,1));
    if(shine)glow.assign(shine.toward(at));
    const fly=turn(side.mul(out),speed.mul(.2));
    const axis=normalize(cameraViewMatrix.mul(vec4(fly.x,up,fly.y,0)).xy.add(.001));
    const grown=exp(t.mul(-3.3)).oneMinus();
    const wide=mix(grown.mul(roll(7.7).mul(.49).add(.77)).add(.17),grown.mul(.65).add(.099),jet).mul(push);
    const long=mix(wide.mul(1.09),grown.mul(1.14).add(.19).mul(push),jet);
    const corner=axis.mul(coord.x,long).add(vec2(axis.y.negate(),axis.x).mul(coord.y,wide));
    old.assign(t);height.assign(y.add(axis.y.mul(coord.x,long),axis.x.mul(coord.y,wide)));
    place.assign(vec4(roll(11.3),roll(13.9),jet,smoothstep(.5,1.6,eye.z.negate())));
    return select(age.lessThan(life).and(t.greaterThan(0)),cameraProjectionMatrix.mul(vec4(eye.xy.add(corner),eye.zw)),vec4(2,2,2,1));
  })();
  const night=link(lighting.night),flash=link(lighting.flash),color=link(lighting.lightColor),haze=link(lighting.hazeColor);
  mat.fragmentNode=Fn(()=>{
    const map=texture(noise.value),jet=place.z;
    // Mist breaks up like smoke. A jet is a fan of fine streaks that fray
    // toward its tip, where the water has gone to drops.
    const drift=place.xy.sub(vec2(old.mul(.025),0));
    const soft=coord.mul(.16).add(drift),comb=vec2(coord.x.mul(.09),coord.y.add(coord.x.mul(coord.x,place.x.sub(.5),.7)).mul(.27)).add(drift);
    const big=map.sample(mix(soft,comb,jet)).b,fine=map.sample(mix(soft.mul(3.1),comb.mul(vec2(3.4,2.6)),jet).add(place.yx)).b;
    const grain=map.sample(coord.mul(mix(vec2(.9),vec2(.6,1.1),jet)).add(place.yx)).a;
    const body=big.mul(.5).add(fine.mul(.5));
    const round=dot(coord,coord).oneMinus(),tip=coord.x.mul(.5).add(.5);
    const thin=clamp(old.div(life),0,1);
    const cloud=round.mul(1.05).add(body.sub(.5).mul(2.6)).sub(thin.mul(.9).add(.12));
    const fan=body.sub(.5).mul(3.4).add(round.mul(.8),.12).sub(tip.mul(.75),thin.mul(1.1));
    const dense=clamp(mix(cloud,fan,jet),0,1);
    const alpha=smoothstep(0,1,dense).mul(smoothstep(0,.35,round),smoothstep(-.12,.2,height),fall(life*.4,life-.2,old),smoothstep(0,.015,old),place.w)
      .mul(mix(.68,.3,thin),grain.mul(.6).add(.55));
    // Thick spray shades itself: bright on top, gray and blue underneath.
    const top=clamp(height.mul(.27).add(body.sub(.5).mul(2.3),.2,coord.y.mul(.1),grain.mul(.15)),0,1);
    const water=mix(vec3(.36,.45,.51),vec3(.86,.99,1.05),top);
    // The cloud is thick enough to glow in the dark, so the moon gives it far
    // less than the sun does. Lightning still lights it fully.
    const lit=vec3(night.mul(-.42).add(.48)).add(color.mul(.59),haze.mul(.24)).mul(night.mul(-.66).add(1)).add(flash.mul(.57));
    const plain=water.mul(lit);
    return vec4(shine?shine.through(plain,glow,dense):plain,alpha);
  })();
  sheet=new T.Mesh(puffs(),mat);
  sheet.name='Landing sheet';sheet.frustumCulled=false;sheet.layers.set(MAIN_DETAIL);
  scene.add(sheet);
}
export function throwSheet(boat,dt,stage,on=true){
  if(!sheet)return;
  // After a lost graphics device the old spray is back, so this one stops.
  if(!on){sheet.visible=false;return}
  const now=boat.airborne?0:boat.landKick||0;
  if(now>kick+.08){
    age.value=boat.landing?.since||0;
    slope.value=boat.landing?.slope??boat.surge??0;
    // A low frame rate can leave several physics steps between impact
    // and the first draw. Anchor the sheet back at the point of contact.
    const sn=Math.sin(boat.yaw),cs=Math.cos(boat.yaw),travel=boat.speed*age.value;
    spot.value.set(boat.x-sn*travel,boat.swell||0,boat.z+cs*travel,boat.landing?.sweep||0);
    way.value.set(sn,cs,boat.speed,Math.min(1,now*1.15));
    seed.value=(seed.value+.618)%1;
  }else age.value+=dt;
  kick=now;
  // It stays in view until the first drive, so its shader is ready by then.
  shown||=!stage&&dt>0&&boat.speed>2;
  sheet.visible=!shown||age.value<life;
}
