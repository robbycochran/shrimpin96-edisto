// Fidelity water contact. Only the two switches in fidelity.js load
// these nodes. Both reuse the surface, wake and existing wind samples.
import {Break,If,Loop,abs,cameraPosition,clamp,cos,dot,float,floor,fract,int,length,log2,max,mix,
  normalize,round,select,sign,sin,smoothstep,vec2,vec3,vec4} from 'three/tsl';
import {spacing} from '../motor-rack.js';
import {cells,limit,shortReach,slowFlow} from '../water-contacts.js';
import {fall,hullDistance} from './shore.js';
import {bell,turn} from './ripples.js';

function chop({transom,hullSize,speed,t},q,radius){
  // Short crossing waves curl off the corners under power. Keep room
  // for their crests even when a swell presses against the whole stern.
  const aft=q.z.sub(transom.x,transom.y.mul(q.y));
  const run=smoothstep(.6,9,abs(speed)).mul(fall(.12,.85,abs(aft)));
  const ripple=sin(q.x.mul(8).add(aft.mul(5),t.mul(5.1))).mul(.6)
    .add(sin(q.x.mul(12).sub(aft.mul(8),t.mul(8.9),q.y.mul(8))).mul(.4));
  const amplitude=run.mul(.036).add(.012).mul(smoothstep(-.28,-.12,q.y.sub(hullSize.w)),fall(6,16,radius));
  return {amplitude,height:ripple.mul(amplitude)};
}

function sternWash(u,wp,local,wind,hull,lip){
  const {swivel}=u,z=local.y,stern=z.add(u.transom.z);
  const half=u.engines.sub(1).mul(.5),size=u.transom.w;
  const slot=clamp(floor(local.x.div(spacing).add(half,.5)),0,half.mul(2)).sub(half);
  const start=vec2(local.x.sub(slot.mul(spacing)),stern.sub(2.933));
  const leg=start.mul(cos(swivel)).add(turn(start).mul(sin(swivel)));
  const casing=length(leg.sub(vec2(0,size.mul(.143))).mul(vec2(1,.57))).sub(size.mul(.081));
  hull.assign(hullDistance(vec2(local.x,mix(z,stern,smoothstep(0,1.6,z)))));
  meniscus(u,wp,wind,hull,lip,casing);
  return {leg,casing,stern};
}

// Carry individual bubbles with the tide. Give each a bright rim, then
// let it pop. At a distance only the existing foam texture needs to show.
function beads({driftPhase,t},wp,amount,contact,air,noise){
  If(amount.greaterThan(.025),()=>{
    const uv=wp.xz.sub(driftPhase).mul(22).add(noise.mul(.63));
    const h=fract(floor(uv).xyx.mul(vec3(.1031,.103,.0973)));
    const m=h.add(dot(h,h.yzx.add(33.33)));
    const seed=fract(m.xxy.add(m.yzz).mul(m.zyx));
    const age=fract(t.mul(.87).add(seed.z));
    const p=fract(uv).sub(seed.xy.mul(.52).add(.24));
    const r=length(p).div(seed.y.mul(.145).add(.064));
    const shell=fall(.65,1.17,r).mul(smoothstep(.21,.83,r).mul(.5).add(.5));
    const life=smoothstep(.01,.16,age).mul(fall(.68,1,age),fall(4,12,length(cameraPosition.sub(wp))));
    const bead=shell.mul(life,clamp(amount.mul(1.66).sub(seed.x.mul(.94)),0,.85));
    air.assign(max(air,bead));
    contact.addAssign(bead.mul(.25));
  });
}

function froth(u,wp,hull,{jitter,c},contact,air){
  const speed=abs(u.speed),fast=smoothstep(1.6,10,speed);
  const rim=fall(.025,fast.mul(.23).add(.14),abs(hull.add(jitter.mul(.066))));
  const wet=rim.mul(smoothstep(.15,1.7,speed),u.lifted.oneMinus());
  const patch=smoothstep(.18,.82,c.b.add(jitter.mul(.28)));
  // At first only loose bubbles cling to the hull. As it planes, break
  // up the solid white edge and thread the bubbles through the wash.
  contact.mulAssign(wet.mul(.58,patch.oneMinus()).oneMinus());
  contact.addAssign(wet.mul(fast,patch,.68));
  beads(u,wp,wet.mul(fast.mul(.53).add(.56)),contact,air,c.rg);
}

export const waterline={chop,sternWash,froth};

// Sample the two stations around this point on the tilted hull. Each
// half of the table starts at the waterline, then 5, 10 and 24 cm out.
// lip.x shows wet paint through the surface, lip.y catches the sky.
function meniscus({boat,hullFrame,hullSize,widths,transom,lifted},wp,{deriv,jitter},hull,lip,casing){
  const p=wp.xz.sub(boat.xy);
  const q=hullFrame.mul(vec4(p.x,wp.y,p.y,1)).xyz;
  const h=q.y.sub(hullSize.w),depth=abs(h);
  If(hullSize.x.greaterThan(0).and(abs(q.x).lessThan(1.5),abs(q.z).lessThan(3.7),depth.lessThan(.3)),()=>{
    const z=clamp(q.z.add(3).div(.15),0,39.999);
    const i=int(floor(z).add(select(h.lessThan(0),41,0)));
    const row=mix(widths.element(i),widths.element(i.add(1)),z.sub(floor(z)));
    const f=depth.div(.05);
    const beam=mix(row.x,row.y,clamp(f,0,1))
      .add(row.z.sub(row.y).mul(clamp(f.sub(1),0,1)),row.w.sub(row.z).mul(clamp(depth.sub(.1).div(.14),0,1)));
    const side=abs(q.x).sub(beam),aft=q.z.sub(transom.x,transom.y.mul(q.y));
    const edge=max(side,aft);
    const wet=smoothstep(.04,.2,beam).mul(fall(.24,.3,depth));
    hull.assign(mix(hull,edge,wet.mul(fall(.22,.42,edge))));
    const normal=mix(boat.zw.mul(sign(q.x)),turn(boat.zw),smoothstep(-.03,.03,aft.sub(side)));
    const bend=bell(edge.mul(22)).mul(-.43,wet);
    deriv.addAssign(normal.mul(bend));
    // Only let paint through when the eye ray runs into the hull.
    const eye=normalize(cameraPosition.sub(wp)),facing=smoothstep(.05,.65,dot(normal,eye.xz));
    const width=clamp(jitter.mul(.069).add(.081,fall(.08,.36,eye.y).mul(.049)),.043,.16);
    const film=bell(edge.div(width)).mul(.85,wet,facing);
    const leg=bell(casing.mul(23)).mul(.56,lifted.oneMinus(),fall(.24,.3,depth));
    const glint=bell(edge.sub(.042).add(jitter.mul(.025)).mul(55)).mul(wet,facing);
    lip.assign(vec2(max(film,leg),glint));
  });
}

// A fish landing or a dolphin sounding leaves an expanding ring behind.
// Move its bubbles downstream with the water while the animal moves on.
function plunge(u,wp,delta,age,flow,{deriv,jitter,c},contact,air){
  const p=delta.sub(flow.xy.mul(flow.z,age)),r=length(p);
  const phase=r.sub(age.mul(.96),.055).add(jitter.mul(.025));
  const power=fall(.08,1.15,age).mul(flow.w);
  const lip=bell(phase.mul(16)),echo=bell(phase.add(.135).mul(19));
  deriv.addAssign(p.div(max(.001,r)).mul(lip.sub(echo.mul(.61)),power,.33));
  const spray=bell(r.mul(4)).mul(fall(0,.52,age));
  const airLine=lip.mul(.53,c.b.add(.39)).add(spray).mul(power);
  contact.addAssign(airLine.mul(.84));
  beads(u,wp,airLine,contact,air,c.rg);
}

// The offset to the nearest point on the submerged centreline gives a
// round post, a swimmer or a long hull using the same pressure profile.
function washPast(u,wp,delta,spot,form,flow,{deriv,jitter,c},contact,air,lip){
  const {t}=u,axis=form.xy,stem=form.z;
  const station=clamp(dot(delta,axis),stem.negate(),stem);
  const offset=delta.sub(axis.mul(station));
  const section=station.div(max(.001,stem));
  const taper=section.mul(section,spot.w,select(section.greaterThan(0),.58,1));
  const radius=spot.z.mul(taper.oneMinus());
  const r=length(offset),dir=offset.div(max(.001,r));
  const gap=r.sub(radius),down=dot(dir,flow.xy);
  const speed=flow.z.div(form.w),gain=clamp(speed.div(1.1),0,1);
  const reach=down.mul(.58).add(1),along=gap.div(reach);
  const fade=fall(.12,gain.mul(.85).add(.65),along).mul(smoothstep(-.04,.05,gap));
  const phase=along.mul(22).sub(t.mul(6.8)).add(jitter.mul(.55),spot.x.mul(.37));
  const wave=sin(phase).mul(gain,fade,down.mul(.085).add(.23));
  const edge=gap.add(jitter.mul(.018)),curl=bell(edge.mul(26));
  deriv.addAssign(dir.mul(wave.sub(curl.mul(.36)),flow.w));
  const facing=smoothstep(.02,.49,dot(dir,normalize(cameraPosition.sub(wp)).xz));
  const film=facing.mul(flow.w,curl,.17);
  const glint=bell(edge.sub(.029).mul(57)).mul(facing,flow.w,c.b.mul(.63).add(.19));
  lip.assign(max(lip,vec2(film,glint)));

  // Put the start of the trail at the downstream end of the body. The
  // two shoulders shed strands which widen and meet in the lee.
  const projection=dot(flow.xy,axis);
  const end=delta.sub(axis.mul(stem,clamp(projection.mul(2),-1,1)));
  const run=dot(end,flow.xy),across=dot(end,turn(flow.xy));
  const fast=smoothstep(.32,1.48,speed),span=fast.mul(2.14).add(.52,clamp(stem,0,1.5).mul(gain));
  // A pair of small diverging crests starts at the shoulders. The low
  // ridges catch the sky even when there is too little speed to make foam.
  const distance=run.add(stem.mul(1.76,abs(projection)));
  const crest=abs(across).sub(spot.z.mul(spot.w.mul(-.34).add(1)),distance.mul(.28)).add(jitter.mul(.038));
  const shoulder=smoothstep(-.06,.19,distance).mul(fall(.09,span.add(stem.mul(1.84)),distance),
    smoothstep(.03,.52,speed),flow.w,smoothstep(-.055,.015,gap));
  const ridge=bell(crest.mul(17)),trough=bell(crest.add(.095).mul(21));
  deriv.addAssign(turn(flow.xy).mul(sign(across),ridge.sub(trough.mul(.67)),shoulder,.35));
  lip.y.assign(max(lip.y,ridge.mul(shoulder,c.b.add(.28))));
  const tail=max(0,run).div(span);
  const eddy=sin(run.sub(dot(flow.xy,u.driftPhase)).mul(11).add(jitter.mul(1.5)));
  const strand=abs(across.add(jitter.mul(.091),eddy.mul(.044)))
    .sub(radius.mul(fall(0,1,tail)));
  const lee=bell(strand.div(tail.mul(.18).add(.072))).mul(fall(.04,1,tail),smoothstep(-.09,.15,run));
  const rim=bell(gap.sub(.042).add(jitter.mul(.027)).mul(15)).mul(down.mul(.27).add(.73));
  const stir=max(rim,lee).mul(flow.w,smoothstep(-.038,.02,gap),smoothstep(.05,.45,speed))
    .add(shoulder.mul(ridge,.47));
  contact.addAssign(stir.mul(fast,c.b.mul(.64).add(.57,eddy.mul(.16),jitter.mul(.31))));
  beads(u,wp,stir.mul(fast.mul(.6).add(.56)),contact,air,c.rg);
}

export function floatRipples(u,wp,wind,contact,air,lip){
  const {floatCount,floats,flows,forms,contactCells,contactOrigin}=u,p=wp.xz;
  const tile=floor(p.sub(contactOrigin.xy).mul(contactOrigin.z));
  If(floatCount.greaterThan(0).and(tile.x.greaterThanEqual(0),tile.y.greaterThanEqual(0),
    tile.x.lessThan(cells),tile.y.lessThan(cells)),()=>{
    const row=contactCells.element(int(tile.y.mul(cells/4).add(floor(tile.x.div(4)))));
    const mask=int(row.element(int(tile.x).mod(int(4)))).toVar();
    Loop(limit,()=>{
      If(mask.equal(0),()=>{Break()});
      // Isolate one bit. Its value is a power of two on both renderers.
      const bit=mask.bitAnd(int(0).sub(mask)).toVar();
      mask.subAssign(bit);
      const slot=int(round(log2(float(bit))));
      const spot=floats.element(slot),delta=p.sub(spot.xy),form=forms.element(slot),flow=flows.element(slot);
      const slow=flow.z.lessThan(form.w.mul(slowFlow));
      const extent=spot.z.add(form.z,select(form.z.greaterThan(0),5,select(slow,shortReach,3)));
      If(dot(delta,delta).lessThan(extent.mul(extent)),()=>{
        If(form.w.lessThan(0),()=>{
          plunge(u,wp,delta,form.w.negate().sub(1),flow,wind,contact,air);
        }).Else(()=>{
          washPast(u,wp,delta,spot,form,flow,wind,contact,air,lip);
        });
      });
    });
  });
}
