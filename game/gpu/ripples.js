// Wind lanes, tide and the short, steep waves over the Sound. The same
// texture fields break up the reflection and seed foam further downstream.
import {If,abs,atan,clamp,cos,dot,exp,float,floor,fract,length,max,min,mix,
  normalize,sign,sin,smoothstep,sqrt,vec2,vec3,vec4} from 'three/tsl';
import {SIZE} from '../shore-grid.js';
import {aerial,windPulse,marshWind} from './field.js';
import {offshore} from './waves.js';
import {decodeDistance,fall} from './shore.js';

export const bell=x=>exp(x.mul(x).negate());
export const turn=p=>vec2(p.y.negate(),p.x);
export const rotate=p=>p.mul(.857).add(turn(p).mul(.515));

function drops(p,time){
  const h=fract(floor(p).xyx.mul(vec3(.1031,.103,.0973)));
  const more=h.add(dot(h,h.yzx.add(33.33)));
  const hash=fract(more.xxy.add(more.yzz).mul(more.zyx));
  const born=time.add(hash.z),age=fract(born);
  const center=fract(hash.xy.add(vec2(.786,.397).mul(floor(born)))).mul(.522).add(.239);
  const d=fract(p).sub(center),r=length(d);
  const phase=r.sub(sqrt(age).mul(.191)).mul(47);
  const rim=bell(phase).sub(bell(phase.add(1.79)).mul(.58)).mul(age.oneMinus());
  const impact=bell(r.mul(27)).mul(fall(.01,.22,age));
  return vec3(d.mul(rim).div(max(.001,r)),impact.add(max(0,rim).mul(.094)));
}

function squall({rain,t,vortex},p,dist,deriv,spume,a,b){
  const hit=float(0).toVar();
  If(rain.greaterThan(.001).and(dist.lessThan(31)),()=>{
    const impacts=drops(p.mul(2.62),t.mul(2.16)).add(drops(rotate(p).mul(4.71),t.mul(2.8)).mul(.74));
    const fade=sqrt(rain).mul(fall(9,31,dist));
    deriv.addAssign(impacts.xy.mul(fade,.25));
    hit.assign(impacts.z.mul(fade));
  });
  If(vortex.z.greaterThan(0),()=>{
    const rel=p.sub(vortex.xy),r=length(rel).div(max(.01,vortex.w));
    If(r.lessThan(3.2),()=>{
      const dir=normalize(rel.add(.001));
      const curl=atan(dir.y,dir.x).add(r.mul(1.83)).sub(t.mul(.82));
      const band=bell(r.sub(1.04).add(a.b.sub(.5).mul(.32)).mul(2.47));
      const swirl=sin(curl.mul(7).add(b.b.mul(5))).mul(.49).add(.51);
      spume.addAssign(vortex.z.mul(band.mul(swirl.mul(1.52).add(.51)).add(bell(r.sub(1.49).mul(1.13)).mul(.48,swirl))));
      deriv.addAssign(dir.mul(b.b.sub(.43)).add(turn(dir).mul(swirl.mul(.25).add(.19))).mul(vortex.z,band));
    });
  });
  return hit;
}

function fins(p,swimmers,spume,deriv,noise,a){
  // Local to an existing wake. Keep the paddles visible as they dip.
  const beneath=float(0).toVar();
  for(const [i,pod] of swimmers.entries()){
    const v=p.sub(pod.xy);
    If(pod.z.greaterThan(0).and(dot(v,v).lessThan(19)),()=>{
      const axis=vec2(cos(pod.w),sin(pod.w));
      const aft=dot(v,turn(axis)).add(.7),side=dot(v,axis);
      const r=abs(side).sub(.12,aft.mul(.33)).add(noise.x.mul(.058));
      const amp=pod.z.mul(smoothstep(-.14,.46,aft),fall(.6,4,aft));
      const crest=bell(r.mul(12)).add(bell(r.add(.24).mul(13)).mul(.36));
      if(i<3){
        const away=length(vec2(side.mul(1.125),aft.sub(.66).mul(.74)));
        const reach=fall(.54,1.157,away).mul(smoothstep(0,.391,pod.z));
        beneath.assign(max(beneath,reach.mul(a.b.mul(.117).add(.426))));
        // A fast surfacing makes a broken, narrow sheet at each shoulder.
        // The turtle never reaches the same wake strength.
        const bow=smoothstep(.43,.9,pod.z).mul(smoothstep(-.39,.085,aft),fall(.41,1.79,aft));
        const shoulder=abs(side).sub(.198,aft.mul(.102)).add(noise.x.mul(.043));
        const curl=bell(shoulder.mul(13)).mul(bow);
        spume.addAssign(curl.mul(a.b.add(.25),1.39));
        deriv.addAssign(axis.mul(curl,sign(side),.42));
      }
      spume.addAssign(crest.mul(amp,a.b.add(.31)));
      deriv.addAssign(axis.mul(amp,sign(side),.24,crest));
    });
  }
  return beneath;
}

function pressureField({fluid,momentum,grid},p,deriv,a,b,c){
  const sim=p.sub(grid.xy).mul(grid.z).add(.5);
  const caps=float(0).toVar(),current=vec4(0).toVar();
  const at=q=>fluid.sample(q).level(0);
  If(max(abs(sim.x.sub(.5)),abs(sim.y.sub(.5))).lessThan(.49),()=>{
    const east=vec2(grid.w,0);
    const diff=offset=>at(sim.add(offset)).r.sub(at(sim.sub(offset)).r);
    deriv.addAssign(vec2(diff(east),diff(east.yx)).div(.32));
    caps.assign(at(sim).b);
    current.assign(momentum.sample(sim).level(0));
    deriv.addAssign(c.rg.sub(.5).mul(current.w,.22).add(turn(current.xy).mul(.0035,clamp(current.z,-6,6))));
    deriv.addAssign(current.xy.mul(.034,a.b.sub(b.b)));
  });
  return {caps,current};
}

// The two longest lanes also carry the light on a hull.
export const laneA=(p,t)=>p.mul(vec2(.041,.173)).add(vec2(.006,-.017).mul(t));
export const laneB=(p,t)=>rotate(p).mul(vec2(.069,.324)).sub(vec2(.016,.018).mul(t));

// Fidelity adds its own wavelets here. See wavelets.js.
let extra;
export const rippleWith=fn=>{extra=fn};

export function windField(u,p,dist,slope,{coast},size=SIZE){
  const {t,breeze,bank,ripple,storm,driftPhase,wind}=u;
  const openSea=offshore(p);
  const chop=max(storm.mul(.91),max(coast.mul(.64),max(openSea,smoothstep(2100,4530,p.y).mul(.51))));
  const sample=q=>ripple.sample(q);
  const a=sample(laneA(p,t));
  const b=sample(laneB(p,t));
  const c=sample(p.mul(vec2(.482,.605)).add(vec2(-.026,.059).mul(t)));
  const e=sample(rotate(p).mul(.029).add(vec2(-.0031,.0061).mul(t)));
  const noise=a.rg.add(b.rg.mul(.8),c.rg.mul(.56),e.rg.mul(1.04)).sub(1.7);
  const reach=p.sub(driftPhase);
  const tide=sample(rotate(reach).mul(vec2(.0019,.0077)).add(e.rg.sub(.5).mul(.003)));
  const windPatch=smoothstep(.13,.83,tide.b);
  const speed=length(breeze.xy),downwind=breeze.xy.div(max(.01,speed));
  const shelter=decodeDistance(bank.sample(p.sub(downwind.mul(32)).div(size).add(.5)).r);
  const exposure=smoothstep(-6,24,shelter).mul(.55).add(.45);
  const carried=p.sub(breeze.zw.mul(.82));
  const gust=sample(carried.mul(vec2(.127,.041)).add(a.rg.sub(.5).mul(.012)));
  const lane=smoothstep(.35,.76,gust.b);
  const pressure=exposure.mul(lane.mul(.93).add(.53),min(1,speed.mul(.127)));
  const seam=abs(fract(dot(reach,vec2(.046,.125)).add(e.b.mul(.37),tide.b.mul(.24))).sub(.5));
  const glass=marshWind.w.mul(smoothstep(.23,.44,seam),chop.oneMinus(),fall(39,115,dist));
  const gain=e.b.mul(1.08).add(.45).mul(wind.mul(.34).add(.64,pressure.mul(.38)),mix(windPatch.mul(.62).add(.68),1,chop),
    windPulse(p).mul(1.12,exposure).add(1),glass.oneMinus());
  // Stretched ripple trains line up into streaks from high above, like
  // weed on the bed. Leave a fine, even grain and the broad slicks.
  const grain=c.rg.sub(.5).mul(1.35).add(e.rg.sub(.5).mul(.42),b.rg.sub(.5).mul(.16));
  const chopped=mix(noise,grain,aerial.mul(chop.mul(.7).oneMinus()));
  const deriv=slope.add(chopped.mul(mix(vec2(.104,.177),vec2(.252,.34),chop),gain)).toVar();
  const gustBase=gust.g.sub(.5).add(b.g.sub(.5).mul(.61)).toVar();
  If(dist.lessThan(23),()=>{
    const close=fall(7,23,dist);
    const capillary=sin(dot(p,vec2(5.6,36.2)).add(t.mul(3.8),e.b.mul(7),a.b.mul(3.9),tide.b.mul(3)));
    deriv.addAssign(vec2(.004,.033).mul(capillary,close,gain));
    const flicker=sin(dot(carried,vec2(-12.6,-24.4)).add(a.b.mul(5.5)));
    gustBase.addAssign(flicker.mul(.37,close));
    deriv.addAssign(vec2(.021,-.014).mul(sin(dot(p,vec2(12.31,-8.81)).sub(t.mul(2.77)).add(b.b.mul(5.73),e.b)),fall(7,22,dist),gain));
  });
  deriv.addAssign(downwind.mul(chop.mul(.044).add(.086),pressure,gustBase));
  extra?.(u,p,dist,{gain,gust,chop},deriv);
  const spume=storm.mul(pressure,.27,smoothstep(.72,.935,abs(gust.r.sub(.5)).add(a.b.mul(.67)))).toVar();
  const rainHit=squall(u,p,dist,deriv,spume,a,b);
  const swimmer=fins(p,u.swimmers,spume,deriv,noise,a);
  If(chop.greaterThan(0).and(dist.lessThan(129)),()=>{
    const field=p.add(vec2(b.b,e.b).sub(.5).mul(.14)).sub(breeze.zw.mul(.21));
    const rollers=sample(field.mul(vec2(.078,.19)).add(vec2(-.009,.037).mul(t))).level(0);
    const fetch=sample(rotate(field).mul(vec2(.105,.207)).sub(vec2(.014,.041).mul(t))).level(0);
    const rough=vec2(rollers.b,fetch.b).sub(.5);
    deriv.addAssign(rough.mul(vec2(.213,.309)).add(rollers.rg.add(fetch.gr).sub(1).mul(.14),c.rg.sub(.5).mul(.19))
      .mul(chop,fall(24,129,dist)));
  });
  const jitter=a.b.add(b.b.mul(.66),c.b.mul(.48),c.a.mul(.28)).sub(1.21);
  return {a,b,c,e,tide,reach,glass,openSea,noise,jitter,windPatch,chop,deriv,spume,swimmer,rainHit,...pressureField(u,p,deriv,a,b,c)};
}
