// Reuse the existing 112 m wake pass. Build one height and
// its cross-slope per texel, alongside separate hull and propeller foam.
// The water mesh and the lighting read the same rolling front.
import {If,abs,attribute,dot,exp,float,fract,instanceIndex,max,sign,sin,smoothstep,vec3,vec4} from 'three/tsl';
import {fall} from './shore.js';
import {rollingStrip} from '../wake.js';

const bell=x=>exp(x.mul(x).negate());

function deposit(flow){
  const run=attribute('run','vec4');
  const x=flow.x,len=flow.y,age=flow.z,side=sign(x),aft=max(0,len.sub(3));
  const load=side.mul(run.y),fast=run.w,thrust=run.z;
  const {halfWidth,spread:flare,reach}=rollingStrip;
  const room=len.mul(flare).add(halfWidth).sub(abs(x));
  const weight=flow.w.mul(smoothstep(.35,2.5,room),fall(0,7,age),fall(34,reach,len));
  // Phase follows the time of release, not distance from the live stern.
  // Two oblique sheets fold over each other at different rates. Shear
  // stretches their tips as they drain. A turn spreads the unloaded side.
  const t=run.x,open=smoothstep(1,13,aft);
  const beat=sin(t.mul(6.7).add(side.mul(1.81),age.mul(2.1)));
  const surge=sin(t.mul(13.2).add(beat.mul(1.73),side.mul(2.3),age.mul(3.7)));
  const lift=surge.mul(.17).add(.83,beat.mul(.19),load.mul(.22));
  const width=len.mul(.077).add(.73).mul(load.mul(-.18).add(1));
  const spread=smoothstep(.3,5,len).mul(.9).add(open.mul(load,-.83));
  const centre=len.mul(.21).add(1.16,spread,beat.mul(.4),surge.mul(.23));
  const r=abs(x).sub(centre).div(width);
  const curl=sin(t.mul(17).add(side.mul(4),age.mul(4.2),r.mul(2.4),beat.mul(2)));
  // Foam spreads beyond the crest. Stretch around the inside edge so
  // the trough stays dark and a broad patch stays connected.
  const fan=smoothstep(.45,5,len).mul(beat.mul(.19).add(.72,fast.mul(.72),load.mul(-.32)));
  const sheet=r.sub(fan.mul(.61)).div(fan.mul(.42).add(1)).add(curl.mul(.24),surge.mul(.19));
  const comb=sin(t.mul(24.7).add(sheet.mul(3.6),age.mul(2.2),curl.mul(2.8)));
  // Fresh water at the crest is opaque. Release and load control how
  // quickly each patch opens and breaks into thin outer fingers.
  // The dense layer drains both with age and distance. Keep it until
  // just beyond the transom even when a turn stretches one shoulder.
  const fresh=fall(.35,1.87,age).mul(fall(6,fast.mul(-6).add(27),len));
  const packet=smoothstep(-.72,.78,surge.mul(.58).add(beat.mul(.43),load.mul(.68),curl.mul(.41)));
  const tear=smoothstep(-.58,.66,comb.mul(.79).add(curl.mul(.53),surge.mul(.26)));
  const fill=packet.mul(1.17).add(.21,fresh.mul(2.51),fast.oneMinus().mul(.97));
  const crest=bell(sheet.mul(fresh.mul(-.19).add(1.19)));
  const tips=bell(sheet.sub(.76,comb.mul(.34)).mul(1.64));
  const wash=smoothstep(.2,2.5,len).mul(weight,exp(aft.mul(-.021)));
  // Let adjacent fragments separate as the dense film drains. The
  // thinnest tips tear first. Keep excess churn out of the wave normals.
  const shell=crest.mul(fill,tear.mul(.91).add(.52,fresh.mul(.38)));
  const fringe=tips.mul(tear,packet.add(.62));
  // The unloaded side stretches into a thinner film. Preserve the
  // solid shoulder directly under the hull as the boat starts to turn.
  const drain=open.mul(fast,load.min(0),.46).add(1);
  const hull=shell.mul(drain).add(fringe).min(2.65).mul(wash);

  // A steep inward face rises from the trough. A lower second crest
  // follows it out. Suppress displacement at the transom and as it ages.
  const d=r.add(.49,curl.mul(.12)),lip=d.mul(1.72),trough=d.add(.93).mul(1.43),tail=d.sub(1.33);
  const a=bell(lip).mul(.47),b=bell(trough).mul(-.165),c=bell(tail).mul(.16);
  const force=wash.mul(lift,smoothstep(1.36,2.36,abs(x)),fall(1.8,5.8,age));
  const slope=a.mul(lip,1.72).add(b.mul(trough,1.43),c.mul(tail)).mul(-2,side,force).div(width);
  const bend=sin(t.mul(8.34).add(age.mul(1.63),sin(t.mul(4.2)).mul(1.86)));
  const radius=aft.mul(fast.mul(.027).add(.028)).add(.44).mul(bend.mul(.17).add(1));
  const band=abs(x.add(bend.mul(.18))).div(radius);
  const charge=weight.mul(smoothstep(2.8,3.9,len),thrust,exp(aft.mul(-.014)));
  const prop=bell(band).mul(fast.mul(1.09).add(.45,fresh.mul(.91))).add(bell(band.sub(.74).mul(3.3))).mul(charge);
  const cross=sin(aft.mul(1.77).add(band.mul(.77),age.mul(3.4))).mul(charge,.14,bell(band.mul(.76)));
  return vec4(a.add(b,c).mul(force).add(cross),slope,hull,prop);
}

function height(strip,delta,shore){
  const h=strip.sample(delta.div(112).add(.5)).level(0).r;
  return h.mul(smoothstep(0,2,shore));
}

function read(strip,delta,right,jitter,fine,wide){
  const sample=vec4(0).toVar();
  If(dot(delta,delta).lessThan(3025),()=>{
    const shift=jitter.mul(.29).add(wide.sub(.5).mul(.31),fine.sub(.5).mul(.14));
    sample.assign(strip.sample(delta.add(right.mul(shift)).div(112).add(.5)).level(0));
  });
  const islands=smoothstep(-.34,.36,jitter.mul(.51).add(wide.sub(.5),fine.sub(.5).mul(.48)));
  return {line:sample.z.mul(islands.mul(.86).add(.61)),prop:sample.w.mul(islands.mul(.27).add(.87)),
    slope:right.mul(sample.y)};
}

// Reuse the film and eddy samples already in the foam shader. Narrow bands
// of focused sunlight show through holes in the film, below the white tips.
function bubbles(full,{sternFoam},film,fine,eddies,churn,normal,sun,sunlit,lightColor,night,rain){
  const mask=smoothstep(.001,.095,sternFoam);
  const lace=film.g.oneMinus().mul(.5).add(fine.a.oneMinus().mul(.34),film.r.mul(.36));
  const gaps=eddies.b.sub(.5).mul(.85).add(fine.b.sub(.5).mul(.17));
  const density=churn.mul(.76).add(lace.mul(.46),gaps);
  const cover=smoothstep(.39,1.23,density).mul(smoothstep(.03,.36,churn));
  if(!full)return {mask,cover,shade:lace.mul(.32).add(.12,normal.y.mul(.36))};
  const focus=bell(eddies.b.sub(.5).add(dot(normal.xz,sun.xz).mul(.26)).mul(15));
  // Fade the light with the thinning bubble layer before the map edge.
  const air=smoothstep(.04,.7,sternFoam);
  const light=lightColor.mul(sunlit,night.oneMinus(),rain.oneMinus(),air,focus,.32);
  const shade=normal.y.mul(.32).add(.13,lace.mul(.24),dot(sun,normal).mul(.11));
  return {mask,cover,light,shade};
}

function pixels(fade,focal,distance){
  const size=fract(float(instanceIndex).mul(.618034));
  return fade.oneMinus().mul(.04).add(.02).mul(size.mul(size,1.49).add(.71),focal).div(max(.01,distance)).clamp(1.15,18);
}

export function rolling(full){
  return {compact:!full,deposit,height,read,bubbles:bubbles.bind(null,full),pixels,drop:vec3(.84,.9,.94)};
}
