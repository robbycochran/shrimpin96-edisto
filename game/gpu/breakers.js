import {If,abs,clamp,cos,dot,exp,float,length,max,min,mix,normalize,sin,smoothstep,vec2,vec4} from 'three/tsl';
import {SIZE} from '../shore-grid.js';
import {beachSlope} from '../channel.js';
import {hullDistance,fall} from './shore.js';
import {breaker} from './waves.js';
import {rollerAt,wash,stern as rollingWake} from './wash.js';
import {bell,turn} from './ripples.js';
import {rest,steep} from '../fishing/net-ripples.js';
import {aerial} from './field.js';

// Propeller and diverging crests share the same strip as the vertex pass.
// A ferry can leave a broader boil behind its stern.
function trail(u,p,delta,depth,{a,b,c,e,deriv,jitter}){
  const {boat,t,ship,vessel}=u;
  const wake=wash(u.wake,delta,boat.zw,t,u.plow,u.motor,jitter,b.b,e.b);
  const broken=smoothstep(.08,.59,rollerAt(u.rollers,delta).w).mul(smoothstep(0,3,depth));
  // A planing hull leaves one bright, tapering streak. Its diverging
  // crests show as light and shade, and soon stop breaking into foam.
  const reach=length(delta),arms=rollingWake?1:mix(1,fall(4,36,reach).mul(.46),aerial);
  const line=wake.line.add(broken.mul(a.b.mul(.57).add(.33,c.b.mul(.39)))).mul(arms);
  const prop=wake.prop.mul(mix(1,exp(reach.mul(-.024)).mul(1.12),aerial)).toVar();
  deriv.addAssign(wake.slope);
  If(ship.y.greaterThan(.01),()=>{
    const offset=p.sub(vessel.xy);
    const aft=dot(offset,turn(vessel.zw)).sub(ship.x);
    If(aft.greaterThan(-2).and(aft.lessThan(42)),()=>{
      const side=abs(dot(offset,vessel.zw));
      const mask=smoothstep(-2,1,aft).mul(fall(6,42,aft),ship.y);
      const r=side.sub(aft.mul(.31),ship.x.mul(.41)).add(jitter.mul(.64));
      const foam=mix(.73,fall(2,24,aft).mul(.3),aerial),streak=mix(.081,.047,aerial);
      prop.addAssign(mask.mul(bell(side.div(max(.31,aft.mul(streak).add(.81)))).add(bell(r.mul(.92)).mul(foam))));
      deriv.addAssign(vessel.zw.mul(mask,.25,sin(r.mul(4)),bell(r.mul(.32))));
    });
  });
  deriv.addAssign(c.rg.add(b.rg).sub(1).mul(.71,prop.add(line)));
  return {line,prop,sternFoam:rollingWake&&wake.line.add(wake.prop)};
}

// Performance uses the original hull and single propeller approximation.
function basicWash(local,swivel,hull){
  const start=local.sub(vec2(0,2.933));
  const leg=start.mul(cos(swivel)).add(turn(start).mul(sin(swivel)));
  const casing=length(leg.sub(vec2(0,.143)).mul(vec2(1,.57))).sub(.081);
  hull.assign(hullDistance(local));
  return {leg,casing,stern:local.y};
}

function hullWash(u,wp,local,wind,air){
  const {a,b,deriv,jitter}=wind;
  const {speed,swivel,lifted,slam}=u;
  const contact=float(0).toVar(),hull=float(20).toVar(),lip=air&&vec2(0).toVar();
  // Beyond 12 m from the boat center every hull bell and AO term decays below 1e-9.
  If(dot(local,local).lessThan(144),()=>{
    const x=abs(local.x),z=local.y,k=clamp(abs(speed).mul(.071),0,1);
    const {leg,casing,stern}=u.waterline?u.waterline.sternWash(u,wp,local,wind,hull,lip):basicWash(local,swivel,hull);
    hull.assign(min(hull,casing));
    const edge=abs(hull.sub(.069).add(jitter.mul(.101)));
    const gap=length(vec2(x.mul(.82),stern.sub(3.31).mul(1.41)));
    contact.assign(bell(edge.div(k.mul(.201).add(.178))).mul(k.mul(.84).add(.19,a.b.mul(.17))));
    contact.addAssign(bell(gap.sub(.57,jitter.mul(.21)).mul(2.4)).mul(k.mul(.22).add(.123)));
    contact.addAssign(bell(gap.sub(.43).div(.59)).mul(k.mul(.46).add(.118)));
    contact.addAssign(clamp(speed.mul(-.24),0,1).mul(bell(abs(leg.x).sub(.5).add(jitter.mul(.27)).mul(2.55)),
      bell(leg.y.sub(.15).mul(2.3)),.57));
    contact.mulAssign(mix(.07,1,smoothstep(-.005,.225,casing.add(jitter.mul(.05))))
      .mul(smoothstep(0,1.6,abs(speed)).mul(.924).add(.076),lifted.oneMinus()));
    contact.addAssign(slam.mul(bell(hull.sub(.21).add(jitter.mul(.36)).mul(2.21)),1.65));
    If(speed.lessThan(0),()=>{contact.addAssign(bell(z.add(2.44).mul(1.72)).mul(bell(x),k,2.2));});
    u.waterline?.froth(u,wp,hull,wind,contact,air);
    // A plan view of the bow can still be over the trough while the
    // actual stem is clear. Only foam where this wave reaches the hull.
    If(u.storm.greaterThan(.55).and(u.hullSize.x.greaterThan(0)),()=>{
      const d=wp.xz.sub(u.boat.xy);
      const h=u.hullFrame.mul(vec4(d.x,wp.y,d.y,1)).y.sub(u.hullSize.w);
      const keel=mix(-.46,-.12,smoothstep(.4,2.45,z.negate()));
      const wet=smoothstep(keel.sub(.12),keel.add(.12),h);
      contact.mulAssign(mix(1,wet,smoothstep(.55,.9,u.storm)));
    });
    deriv.addAssign(a.rg.add(b.rg).sub(1).mul(.45,contact));
  });
  return {contact,hull,lip};
}

// Fidelity lets the foam of each wave linger. See swash.js.
let lingering;
export const lingerWith=look=>{lingering=look};

function bankFoam(u,p,elevation,{coast,depth},{a,b,c,e,tide,jitter,deriv},compression){
  const {bank,t,storm,widthRock,stone}=u;
  const breakers=float(0).toVar(),carry=lingering&&vec2(0).toVar();
  If(coast.greaterThan(.001).and(depth.greaterThan(-5),depth.lessThan(65)),()=>{
    const surf=breaker(p,t,depth,storm,coast);
    const uv=p.div(SIZE).add(.5),east=vec2(3.8/SIZE,0);
    const read=q=>bank.sample(q).level(0).r;
    const gradient=d=>read(uv.add(d)).sub(read(uv.sub(d)));
    const slope=vec2(gradient(east),gradient(east.yx)).mul(102/7.6);
    deriv.addAssign(slope.mul(surf.y));
    // The fringe reaches further up the beach under a passing crest.
    const fringe=depth.add(elevation.div(beachSlope),jitter.mul(.33),a.b.sub(.5).mul(.61));
    const wash=bell(fringe.sub(.59).mul(.89)).mul(b.b.mul(.75).add(.49));
    const front=smoothstep(.32,.91,surf.z.add(jitter.mul(.41),a.b.sub(.5).mul(.26))).mul(smoothstep(.55,5.7,depth));
    const gap=smoothstep(.05,.72,e.b.mul(.69).add(tide.b.mul(.31),c.b.sub(.5).mul(.15)));
    const sheet=front.mul(b.b.mul(.62).add(.36,e.b.mul(.26)),gap.mul(.81).add(.34));
    const run=fall(storm.mul(7).add(13),storm.mul(10).add(34),depth);
    breakers.assign(coast.mul(run,sheet.add(wash.mul(.95),bell(fringe.sub(2).mul(.62)).mul(.18,e.b))));
    if(lingering){
      const {old,carry:moved}=lingering.left(p,t,depth,coast,slope);
      breakers.assign(max(breakers,old.mul(smoothstep(.2,.75,e.b).mul(.7).add(.5))));
      carry.assign(moved);
    }
    deriv.addAssign(c.rg.sub(.5).mul(.18,wash));
    // Wrap thin strands of foam around the ends of each groin.
    for(const [i,s] of stone.entries()){
      const width=widthRock['xyz'[i]];
      If(width.greaterThan(0),()=>{
        const rel=p.sub(s.xy),axis=s.zw;
        const f=clamp(dot(rel,axis).div(max(.0001,dot(axis,axis))),0,1);
        const r=rel.sub(axis.mul(f)),edge=length(r).sub(width).add(jitter.mul(.55));
        const wrap=bell(edge.sub(.14).mul(.89)).mul(front.mul(1.1).add(.36,wash.mul(.34)));
        breakers.addAssign(wrap.mul(b.b.mul(.76).add(.5)));
        deriv.addAssign(normalize(r.add(.001)).mul(wrap,.084,cos(edge.mul(5).sub(t.mul(3.61)))));
      });
    }
  });
  const crest=smoothstep(storm.mul(-.074).add(.25),storm.mul(-.076).add(.48),compression.add(jitter.mul(.116)));
  breakers.addAssign(crest.mul(a.b.mul(.54).add(.51)));
  If(storm.greaterThan(.02),()=>{
    const squall=smoothstep(.59,.86,b.b.mul(.58).add(a.b.mul(.37),compression.mul(.31)));
    breakers.addAssign(storm.mul(squall,e.b.mul(.52).add(.32),smoothstep(1,16,depth)));
  });
  const shoal=float(0).toVar();
  If(depth.lessThan(3.5),()=>{
    shoal.assign(bell(depth.sub(.18).add(jitter.mul(.49)).mul(2.3)).mul(smoothstep(.25,.76,e.b.add(jitter.mul(.45)))));
  });
  return {shoal,breakers,crest,carry};
}

export function vesselField(u,wp,bed,wind,compression,bloom){
  const {boat,splash,netRipple,netPatch}=u,p=wp.xz;
  const delta=p.sub(boat.xy),local=vec2(dot(delta,boat.zw),dot(delta,turn(boat.zw)));
  const trailFoam=trail(u,p,delta,bed.depth,wind);
  const air=(u.waterline||u.floatRipples)&&float(0).toVar();
  const {contact,hull,lip}=hullWash(u,wp,local,wind,air);
  u.floatRipples?.(u,wp,wind,contact,air,lip);
  // One circular disturbance for a bait ball or a lure.
  If(splash.z.greaterThan(0).and(splash.w.greaterThan(0)),()=>{
    const since=float(1.32).sub(splash.z),q=p.sub(splash.xy);
    const f=length(q).sub(splash.w),front=f.sub(since.mul(1.59));
    wind.deriv.addAssign(normalize(q.add(.00001)).mul(sin(front.mul(34)),bell(front.mul(2.6)),.21,splash.z));
    contact.addAssign(bell(f.add(wind.jitter.mul(.27)).sub(since.mul(.57)).mul(6)).mul(splash.z));
  });
  // The net's leads and web, solved in net-ripples.js.
  If(netPatch.w.greaterThan(0),()=>{
    const q=p.sub(netPatch.xy).mul(netPatch.z).add(.5);
    If(max(abs(q.x.sub(.5)),abs(q.y.sub(.5))).lessThan(.492),()=>{
      const net=netRipple.sample(q).level(0);
      bloom?.net(net,netPatch.w);
      wind.deriv.addAssign(net.rg.sub(rest).mul(steep*255/127,netPatch.w));
      contact.addAssign(net.b.mul(wind.jitter.mul(.5).add(1.12),netPatch.w));
    });
  });
  return {...trailFoam,contact,hull,lip,air,local,...bankFoam(u,p,wp.y,bed,wind,compression)};
}
