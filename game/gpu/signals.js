import {If,Loop,abs,atan,clamp,cos,dot,exp,float,floor,fract,fwidth,length,max,mix,
  normalize,pow,select,sin,smoothstep,sqrt,step,vec2,vec3,vec4} from 'three/tsl';
import {bell,rotate} from './ripples.js';
import {fall} from './shore.js';
import {patrolLight} from './field.js';
import {stern} from './wash.js';
import {lampReach} from './air.js';
import {nightLight} from '../governor.js';

// The long throw takes light from the pool in front of the bow. A bright pool
// there hides what lies past it.
const pool=nightLight?lampReach.mul(.45).oneMinus():1;
export function bowLight({beam,feeding,t,night},p,{a,e},light){
  const {normal,color}=light;
  const cone=float(0).toVar();
  If(night.greaterThan(0),()=>{
    const lamp=p.sub(beam.xy),aim=beam.zw.sub(beam.xy);
    const span=max(.01,length(aim));
    const along=dot(lamp,aim).div(span),across=dot(lamp,vec2(aim.y,aim.x.negate())).div(span);
    cone.assign(night.mul(pool,bell(across.div(max(0,along).mul(.19).add(.42))),
      smoothstep(0,.82,along),fall(.94,1.94,along.div(span))));
    color.addAssign(vec3(.61,.68,.49).mul(cone,e.b.mul(.47).add(.24,a.b.mul(.31),normal.z.mul(.18))));
  });
  light.cone=cone;
  // Bright flicks where feeding shrimp break the surface.
  const q=p.sub(feeding.xy);
  If(feeding.z.greaterThan(.01).and(dot(q,q).lessThan(7)),()=>{
    Loop(9,({i})=>{
      const f=float(i),phase=t.mul(.85).add(f.mul(.387)),age=fract(phase);
      const angle=f.mul(2.4).add(floor(phase).mul(1.57));
      const v=q.sub(vec2(cos(angle),sin(angle)).mul(fract(f.mul(.613)).mul(1.35).add(.36)));
      const d=length(v),rim=bell(d.sub(age.mul(.46)).mul(36));
      const flash=bell(d.mul(19)).mul(fall(0,.29,age));
      const kick=feeding.z.mul(age.oneMinus(),step(f.div(10),feeding.w));
      color.addAssign(vec3(.79,.92,.72).mul(cone.mul(.57).add(.43),kick,flash.mul(4.6).add(rim.mul(.52))));
    });
  });
}

// Fidelity can break the foam into lace. See lace.js.
let lacy;
export const foamWith=look=>{lacy=look};

export function bubbles(u,p,wind,wake,{color,normal,cone,sunlit,stirred,sheet,coast,through,transmission},wp,push){
  const {t,breeze,ripple,films,night,rain,driftPhase,lightColor}=u;
  const {jitter,b,c,noise,current,caps,spume}=wind;
  const {line,prop,contact,shoal,breakers,carry}=wake;
  const wash=mix(lacy?.wash??vec3(.046,.086,.078),vec3(.14,.091,.037),stirred);
  color.addAssign(wash.mul(prop.add(line.mul(.45)),mix(1,.12,night)));
  color.addAssign(mix(lacy?.wash.mul(.6)??vec3(.024,.063,.05),vec3(.091,.062,.022),stirred).mul(current.w,mix(1,.08,night)));
  // Skip the three foam textures and lighting on calm open water where every
  // churn source is below 1e-4 (foam is 0 and froth is at most 2e-5).
  const maxChurn=spume.mul(.8).add(breakers,prop.mul(.88),line.mul(.74),contact.mul(.87),shoal.mul(.37),max(0,caps).mul(1.25));
  const foam=float(0).toVar(),stirs=maxChurn.greaterThan(.0001).or(through.greaterThan(0));
  // The glow in the wake reuses two of these reads. A cast net can light water
  // that has no foam, so its push needs them too.
  const eddy=push&&float(0).toVar(),grain=push&&float(0).toVar();
  If(push?stirs.or(push.mul(night).greaterThan(.0001)):stirs,()=>{
    const still=p.sub(current.xy.mul(.098)),swirl=carry?still.sub(carry):still,drift=breeze.zw.mul(-.195);
    const eddies=ripple.sample(swirl.mul(.41).sub(driftPhase.mul(.034)).add(drift.mul(.53)));
    const stretch=rotate(swirl.add(drift,noise.mul(.117),eddies.rg.mul(.052)));
    // The lace moves these two reads to its own scales, and adds none.
    const [film,fine]=lacy?.reads(films,stretch,eddies)??[
      films.sample(stretch.mul(vec2(.32,.66)).add(b.rg.sub(.5).mul(.069))),
      films.sample(rotate(stretch).mul(.89).add(vec2(.014,-.012).mul(t)))];
    if(push){eddy.assign(eddies.b);grain.assign(fine.b)}
    const beads=dot(film,vec4(.23,.16,.19,.42));
    const whitecaps=caps.mul(eddies.b.mul(1.1).add(.47));
    const churn=max(0,spume.mul(.8).add(breakers,prop.mul(.88),line.mul(.74),contact.mul(.87),shoal.mul(.37),whitecaps.mul(.78)));
    const lace=eddies.b.sub(.5).mul(.79).add(c.b.sub(.5).mul(.51),beads.sub(.38).mul(.69),fine.a.sub(.5).mul(.37));
    const threads=lacy?.foam(film,fine,churn,wind,eddies);
    foam.assign(threads?threads.cover:smoothstep(.21,1.05,churn.mul(.715).add(jitter.mul(.44).add(lace).mul(sqrt(churn)))));
    const roll=stern?.bubbles(wake,film,fine,eddies,churn,normal,u.sun,sunlit,lightColor,night,rain);
    if(roll){
      foam.assign(mix(foam,roll.cover,roll.mask));
      if(roll.light)color.addAssign(roll.light);
    }
    const lit=vec3(.42,.59,.76).add(lightColor.mul(sunlit,.61)).mul(mix(1,.147,night),rain.mul(.29).oneMinus())
      // White water in the bow lamp is the brightest thing in it.
      .add(vec3(.69,.74,.57).mul(cone));
    const white=patrolLight?lit.add(patrolLight.leaf(wp)):lit;
    const froth=clamp(foam.add(threads?threads.veil:churn.mul(.153)),0,1).mul(threads?.94:beads.mul(.28).add(.57,fine.b.mul(.13),fine.a.mul(.145))).toVar();
    if(roll)froth.assign(mix(froth,foam.mul(.94),roll.mask));
    if(wake.air)froth.assign(max(froth,wake.air));
    If(through.greaterThan(0),()=>{
      const wetFilm=smoothstep(.007,c.b.sub(.5).mul(.014).add(.047),sheet);
      const thin=bell(sheet.sub(.024,eddies.b.sub(.5).mul(.021)).mul(94));
      const web=smoothstep(.19,.66,fine.a.mul(.39).add(film.b.mul(.16),beads.mul(.22),eddies.b.mul(.23)));
      const washEdge=smoothstep(.032,.145,sheet).mul(.35).add(.65).mul(wetFilm);
      const edge=froth.mul(mix(smoothstep(0,.02,sheet),washEdge,coast));
      froth.assign(mix(froth,edge.add(coast.mul(thin,web,.81,smoothstep(.005,.021,sheet))),smoothstep(0,.21,through)));
      transmission.mulAssign(clamp(froth,0,1).oneMinus());
    });
    // Leave the lace out entirely when it is off. Even a factor of one would
    // change Performance's shader, and every phone would build it again.
    const bright=white.mul(c.b.mul(.54).add(.51,film.r.mul(.14)));
    const body=threads?bright.mul(threads.body):bright;
    color.assign(mix(color,roll?mix(body,white.mul(roll.shade),roll.mask):body,clamp(froth,0,1)));
  });
  // The thin film against the gelcoat still shows paint through the
  // foam. Fade the reflected light and its opacity together.
  if(wake.lip){
    color.mulAssign(wake.lip.x.oneMinus());
    transmission.assign(mix(transmission,1,wake.lip.x));
  }
  return {foam,eddy,grain};
}

export function incidents({drift,night,churnSpot,combustion},wp,{a,b,e,jitter},{ray,color}){
  // Sediment stays where the stern hit the bar, then drifts on the tide.
  If(churnSpot.z.greaterThan(.001),()=>{
    const age=churnSpot.z.oneMinus();
    const offset=wp.xz.sub(churnSpot.xy,drift.mul(age,4));
    const swirl=offset.add(a.rg.add(b.rg).sub(1).mul(age.mul(3).add(1)));
    const cloud=exp(dot(swirl,swirl).negate().div(age.mul(5).add(.87))).mul(churnSpot.z);
    const muck=mix(vec3(.122,.068,.032),vec3(.278,.197,.12),churnSpot.w);
    color.assign(mix(color,muck.mul(e.b.mul(.71).add(.71),mix(.94,.16,night)),clamp(cloud.mul(jitter.mul(.83).add(.87)),0,1)));
  });
  If(combustion.w.greaterThan(.001),()=>{
    const delta=combustion.xyz.sub(wp);
    const alignment=clamp(dot(normalize(delta),ray),0,1);
    const glow=pow(alignment,19).mul(5.2).add(.28).div(dot(delta,delta).mul(.24).add(1));
    color.addAssign(vec3(1,.227,.033).mul(combustion.w,glow));
  });
}

export function baitSpot({mark,plume,chart},p,metres,jitter,foam,color){
  If(chart.greaterThan(.5),()=>{
    const shallows=mix(vec3(.062,.37,.39),vec3(.014,.103,.235),smoothstep(.4,3.6,metres));
    const bathymetry=mix(shallows,vec3(.007,.028,.106),smoothstep(3,8.8,metres));
    color.assign(mix(color,bathymetry,foam.oneMinus().mul(.54)));
  });
  // Take the derivative in uniform control flow. The ring widens as the
  // camera pulls up, with tick marks in the overhead view.
  const rel=p.sub(mark.xy),d=length(rel);
  const aa=max(.008,fwidth(d)).toVar();
  If(mark.z.greaterThan(0),()=>{
    const u=clamp(dot(rel,plume.xy).div(max(.01,dot(plume.xy,plume.xy))),0,1);
    const trail=length(rel.sub(plume.xy.mul(u))).sub(.24,u.mul(1.42));
    const ring=abs(d.sub(mark.z)).sub(mix(.043,.026,chart));
    const tick=select(chart.greaterThan(.5),step(.24,fract(atan(rel.y,rel.x).mul(3.82))),1);
    const ink=fall(aa.negate(),aa,ring);
    const tint=mix(vec3(1,.47,.02),vec3(.11,1,.77),mark.w);
    const alpha=plume.z.mul(fall(-.08,.37,trail.add(jitter.mul(.27))),.4,u.oneMinus());
    color.assign(mix(color,vec3(.14,.7,.36),alpha));
    color.assign(mix(color,tint,max(ink.mul(tick),chart.mul(fall(.09,.14,d))).mul(.77)));
  });
}
