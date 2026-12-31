// Two RGBA16F targets per step. Three's screenCoordinate and sample()
// both start at the top of the image, even on the GL fallback. Use
// the physical pixel centre directly to avoid rounding near drying banks.
import {NodeMaterial,NoBlending,RenderTarget,OrthographicCamera,Vector4} from 'three/webgpu';
import {Fn,If,abs,clamp,cos,dot,exp,float,floor,length,max,min,mix,normalize,
  outputStruct,positionGeometry,property,screenCoordinate,sign,sin,smoothstep,texture,
  uniform,vec2,vec4} from 'three/tsl';
import {movingGrid,N,cell,span,step} from '../flow.js';
import {SIZE,RES} from '../shore-grid.js';
import {rest} from '../fishing/net-ripples.js';
import {bankDistance,hullDistance,fall} from './shore.js';

const pulse=x=>exp(x.mul(x).negate());
const extent=uv=>max(abs(uv.x.sub(.5)),abs(uv.y.sub(.5)));

// Resolve only the inputs shared with this pass. A binding has to follow
// the texture swap on every substep, even when the display is at 30 Hz.
const keys='prev momentum bank netRipple netPatch origin shift boat speed plow engines swivel motor t slam splash fishHit drift driftSlope seaLevel cold'.split(' ');
export function makeFluid(shared,impact=new Vector4(),size=SIZE,res=RES){
  return movingGrid(shared,impact,RenderTarget,controls=>pass(controls,size,res));
}
function pass(controls,size,res){
  const bindings=keys.map(key=>{
    const source=controls[key],v=source.value;
    return {key,source,node:v.isTexture?texture(v):uniform(v)};
  });
  const u=Object.fromEntries(bindings.map(({key,node})=>[key,node]));
  const {prev,momentum,bank,netRipple,netPatch,origin,shift,boat,speed,plow,engines,swivel,motor,t,slam,
    splash,fishHit,drift,driftSlope,seaLevel,cold}=u;
  // Explicit LOD 0 also permits reads inside divergent control flow in WGSL.
  const sample=(tex,uv)=>tex.sample(uv).level(0);
  const flowState=property('vec4');
  const surface=Fn(()=>{
    const uv=screenCoordinate.div(N),p=origin.add(uv.sub(.5).mul(span));
    const bc=p.div(size).add(.5),bed=sample(bank,bc);
    const shore=bankDistance(p,bed,seaLevel);
    const state=vec4(0).toVar();
    flowState.assign(vec4(0));
    If(shore.greaterThanEqual(0),()=>{
      state.assign(vec4(0,0,0,1));
      const at=uv.add(shift);
      If(cold.not().and(extent(at).lessThanEqual(.495)),()=>{
        const dx=vec2(1/N,0),dz=dx.yx;
        const c=sample(prev,at),l=sample(prev,at.sub(dx)),r=sample(prev,at.add(dx));
        const b=sample(prev,at.sub(dz)),a=sample(prev,at.add(dz));
        const curvature=dot(vec4(l.a,r.a,b.a,a.a),vec4(l.r,r.r,b.r,a.r).sub(c.r));
        const depth=max(.1,seaLevel.add(bed.g.mul(bed.g,20)).sub(1));
        const c2=clamp(depth.mul(9.81),1.64,19);
        const v=c.g.add(curvature.mul(c2,step).div(cell*cell)).sub(c.r.mul(.02,.64)).mul(.979).toVar();
        const d=p.sub(boat.xy);
        const boatFlow=vec2(0).toVar(),boatAir=float(0).toVar(),boatFoam=float(0).toVar();
        // Hull pressure, prop jet and slam pulses all decay below 1e-14 past 13 m.
        If(dot(d,d).lessThan(169),()=>{
          const right=boat.zw,aft=vec2(boat.w.negate(),boat.z);
          const local=vec2(dot(d,right),dot(d,aft)),hull=hullDistance(local);
          const k=min(1,abs(speed).mul(.079)),run=local.y.mul(sign(speed));
          const pressure=plow.mul(.73).add(1).mul(pulse(hull.sub(.115).mul(4.6)),pulse(run.add(1.54).mul(.91)));
          const trough=pulse(hull.sub(.51).mul(2.62)).mul(pulse(run.add(.46).mul(.84)));
          const leg0=local.sub(mix(vec2(0,2.933),vec2(-.716,-2.55),motor.z));
          const half=engines.sub(1).mul(.5,motor.z.oneMinus());
          const index=clamp(floor(leg0.x.div(.612).add(half,.5)),0,half.mul(2)).sub(half);
          const x=leg0.x.sub(index.mul(.612)),y=leg0.y,cs=cos(swivel),sn=sin(swivel);
          const leg=vec2(cs.mul(x).sub(sn.mul(y)),sn.mul(x).add(cs.mul(y)));
          const thrust=motor.x.mul(mix(1,.26,motor.z));
          const jet=pulse(leg.x.mul(mix(2.53,4.4,motor.z))).mul(
            pulse(leg.y.sub(sign(thrust).mul(.47)).mul(mix(.92,1.8,motor.z))));
          const turbulence=sin(leg.y.mul(12).sub(t.mul(28))).mul(.43).add(sin(leg.x.mul(21).add(t.mul(17))).mul(.39));
          const hit=slam.mul(pulse(hull.sub(.25).mul(1.69)),pulse(local.y.add(1.94).mul(.89)));
          const axis=aft.mul(cs).add(right.mul(sn));
          v.addAssign(hit.mul(.56));
          // Match fluid.js. A steady downward impulse exposes all four
          // anti-ventilation plates under sustained reverse.
          v.addAssign(k.mul(pressure.mul(.26).sub(trough.mul(.15))).add(abs(thrust).mul(jet,turbulence.mul(.52))));
          boatFlow.assign(right.mul(sign(local.x),k.mul(pressure,.61).add(hit.mul(1.92)))
            .add(axis.mul(thrust,1.42).add(right.mul(turbulence.mul(.26).sub(motor.y.mul(.63)),abs(thrust))).mul(jet),
              right.mul(pulse(hull.mul(3)),motor.y,clamp(local.y.negate(),-2,2),.048)));
          boatAir.assign(jet.mul(abs(thrust),.2));
          boatFoam.assign(hit.mul(.69).add(abs(thrust).mul(jet,.194),k.mul(pressure,.098)));
        });
        const ring=float(0).toVar(),splashFlow=vec2(0).toVar();
        If(splash.z.greaterThan(1.21).and(splash.w.greaterThan(0)),()=>{
          const rel=p.sub(splash.xy),radius=length(rel).sub(splash.w);
          ring.assign(pulse(radius.mul(7)).mul(min(1,splash.w.add(.32))));
          v.addAssign(ring.mul(float(1.265).sub(splash.z),6));
          splashFlow.assign(normalize(rel.add(.001)).mul(ring,.129));
        });
        // The leads of a cast net push the surface down wherever each one lands.
        const strike=float(0).toVar();
        If(netPatch.w.greaterThan(0),()=>{
          const q=p.sub(netPatch.xy).mul(netPatch.z).add(.5);
          If(extent(q).lessThan(.49),()=>{strike.assign(sample(netRipple,q).a.sub(rest).mul(2,netPatch.w));});
          v.subAssign(strike.mul(.19));
        });
        const spray=float(0).toVar();
        If(fishHit.z.greaterThan(0),()=>{
          const radius=length(p.sub(fishHit.xy));
          spray.assign(pulse(radius.mul(4.9)).mul(fishHit.z));
          v.addAssign(fishHit.z.mul(.16,pulse(radius.sub(.249).mul(6.3))).sub(spray.mul(.39)));
        });
        const old=sample(momentum,at);
        const offset=clamp(d,-12,12);
        const tide=drift.add(driftSlope.xy.mul(offset.x),driftSlope.zw.mul(offset.y));
        const back=at.sub(tide.add(old.xy).mul(step).div(span)),adv=sample(momentum,back);
        const w=sample(momentum,at.sub(dx)),e=sample(momentum,at.add(dx));
        const n=sample(momentum,at.sub(dz)),s=sample(momentum,at.add(dz));
        const diffX=e.xy.sub(w.xy),diffZ=s.xy.sub(n.xy);
        const div=diffX.x.add(diffZ.y).div(.32),curl=diffX.y.sub(diffZ.x).div(.32);
        const grad=vec2(abs(e.z).sub(abs(w.z)),abs(s.z).sub(abs(n.z)));
        const shear=grad.div(max(.12,length(grad)));
        const flow=adv.xy.mul(.983).add(w.xy.add(e.xy,n.xy,s.xy).sub(old.xy.mul(4)).mul(.028)).toVar();
        flow.subAssign(vec2(r.r.sub(l.r),a.r.sub(b.r)).mul(9.81*.02/.32));
        flow.addAssign(vec2(shear.y,shear.x.negate()).mul(curl,.0016));
        flow.addAssign(boatFlow.add(splashFlow));
        If(shore.lessThan(1.4),()=>{
          const edge=vec2(res===RES ? .0003472 : 1/res,0);
          const slope=delta=>sample(bank,bc.add(delta)).r.sub(sample(bank,bc.sub(delta)).r);
          const normal=vec2(slope(edge),slope(edge.yx));
          const dir=normal.div(max(length(normal),.0001));
          flow.subAssign(dir.mul(min(dot(flow.add(tide),dir),0),fall(.14,1.4,shore)));
        });
        flow.mulAssign(min(1,float(5.9).div(max(.001,length(flow)))));
        const air=clamp(adv.w.mul(.958).add(abs(curl).mul(.022),abs(div).mul(.014),boatAir),0,1);
        v.subAssign(clamp(div,-5,5).mul(.0018));
        const foam=clamp(sample(prev,back).b.mul(.991).add(smoothstep(.065,.30,abs(curvature)).mul(.16),
          spray.mul(.162),ring.mul(.105),max(0,strike).mul(.034),boatFoam,smoothstep(.29,1,air).mul(.036)),0,1);
        const edge=fall(.392,.49,extent(uv)),damp=edge.mul(smoothstep(0,1.22,shore).mul(.11).add(.89));
        flowState.assign(vec4(flow.mul(damp),clamp(curl,-24,24).mul(damp),air.mul(edge)));
        const velocity=clamp(v,-2.2,2.2),height=clamp(c.r.add(velocity.mul(step)),-.16,.16);
        state.assign(vec4(height.mul(damp),velocity.mul(damp),foam.mul(edge),1));
      });
    });
    return state;
  })();
  const material=new NodeMaterial();
  material.depthTest=material.depthWrite=material.toneMapped=material.fog=false;
  material.blending=NoBlending;
  material.vertexNode=vec4(positionGeometry.xy,0,1);
  material.fragmentNode=outputStruct(surface,flowState);
  function before(){
    for(const b of bindings)b.node.value=b.source.value;
  }
  return {material,camera:new OrthographicCamera(-1,1,1,-1,0,1),before};
}
