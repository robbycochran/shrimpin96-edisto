import {Fn,If,abs,cameraPosition,clamp,dot,exp,float,length,max,min,mix,normalize,sin,smoothstep,vec2,vec3,vec4,
  modelWorldMatrix,positionGeometry,varyingProperty} from 'three/tsl';
import {depthSpan} from '../tide.js';
import {SIZE} from '../shore-grid.js';
import {bankDistance,beach,fall,tideHeight} from './shore.js';
import {ridgeHeight,rollerAt} from './wash.js';
import {offshore,phaseSlope,seaTrain,swellPhase} from './waves.js';

export function soundings(u,p,size=SIZE){
  const bed=u.bank.sample(p.div(size).add(.5)).level(0).rg;
  const coast=beach(p);
  const depth=bankDistance(p,bed,u.seaLevel,coast);
  const metres=max(.1,bed.g.mul(bed.g,depthSpan).add(u.seaLevel).sub(1));
  return {coast,depth,metres};
}

// The 4 m grid moves with the terrain. Trace the second sample a short
// way down the eye ray. Inside a slipway use the actual incline instead.
function column({bedCenter,groundBed,seaLevel,rampAxis,rampProfile},p,height,radius,shore){
  const q=p.sub(bedCenter),result=vec2(4,0).toVar();
  const near=shore.lessThanEqual(27).or(rampProfile.z.greaterThan(0));
  If(near.and(max(abs(q.x),abs(q.y)).lessThanEqual(248),radius.lessThanEqual(62)),()=>{
    const eye=normalize(cameraPosition.sub(vec3(p.x,height,p.y)));
    const uv=q.add(2).div(512).add(.5);
    const level=tideHeight(seaLevel);
    const h=height.add(1.65).sub(level);
    // One is the packed height of open water. There is no bed mesh.
    const code=groundBed.sample(uv).level(0).r.mul(255);
    const vertical=h.sub(code.div(41));
    const travel=eye.xz.mul(clamp(vertical.div(max(.11,eye.y)),0,3));
    const along=h.sub(groundBed.sample(uv.sub(travel.div(512))).level(0).r.mul(255/41));
    result.x.assign(mix(4,max(0,mix(vertical,along,.68)),smoothstep(1.5,6,code)));
    If(rampProfile.z.greaterThan(0),()=>{
      const delta=p.sub(rampAxis.xy);
      const u=abs(dot(delta,vec2(rampAxis.w,rampAxis.z.negate()))),v=dot(delta,rampAxis.zw);
      const slab=fall(rampProfile.z.sub(.16),rampProfile.z.add(.38),u).mul(smoothstep(0,2,v),fall(rampProfile.w.sub(1),rampProfile.w,v));
      const dy=height.sub(rampProfile.x).add(v.mul(rampProfile.y)),normal=max(.08,eye.y);
      const slope=normal.div(max(.08,normal.add(rampProfile.y.mul(dot(eye.xz,rampAxis.zw)))));
      result.assign(vec2(mix(result.x,max(0,dy.mul(slope)),slab),slab));
    });
  });
  return result;
}

// The cockpit sole starts at .308 m in all four moulds. Intersect a
// vertical line with a plane just under it in the rendered boat frame,
// including trim, heel, trailer and jumps. Ease down the tallest crests
// and feather the correction outside the rim, allowing for
// the footprint of a triangle on the expanding, camera-centred grid.
function dryCockpit(u,local,height,radius){
  const {hullFrame,hullSize}=u;
  const up=hullFrame.element(1).xyz;
  If(hullSize.x.greaterThan(0).and(dot(local,local).lessThan(36),up.y.greaterThan(.35)),()=>{
    const q=hullFrame.mul(vec4(local.x,height,local.y,1)).xyz;
    // Above .22 m, compress the remaining rise toward .05 m without
    // clipping a whole wave flat. Even with short chop the surface stays
    // below .27 m because the crest reserves its full amplitude first.
    const chop=u.waterline?.chop(u,q,radius);
    const rise=max(0,(chop?q.y.add(chop.amplitude):q.y).sub(.22));
    const trim=rise.mul(rise).div(rise.add(.05));
    const excess=(chop?trim.sub(chop.height):trim).div(up.y).toVar();
    const deck=q.sub(up.mul(excess));
    const edge=max(abs(deck.x).sub(hullSize.x),max(deck.z.sub(hullSize.y),deck.z.negate().sub(hullSize.z)));
    const guard=min(1.4,radius.mul(.045).add(.24));
    height.subAssign(excess.mul(fall(guard,guard.add(.8),edge)));
  });
}

// Mesh vertices move vertically in the boat's world. Carry the analytic
// gradient across triangles so reflections stay smooth at the edges.
export function oceanMesh(u,size=SIZE){
  const waterColumn=varyingProperty('vec2'),slope=varyingProperty('vec2'),compression=varyingProperty('float');
  const {t,boat,storm,vortex,grid}=u;
  const position=Fn(()=>{
    const p=modelWorldMatrix.mul(vec4(positionGeometry,1)).xz;
    const radius=length(positionGeometry.xz);
    const height=float(0).toVar(),baseSlope=vec2(0).toVar();
    If(radius.lessThan(71),()=>{
      const phase=swellPhase(p,t);
      const att=fall(24,71,radius).mul(offshore(p).mul(.65).add(.34));
      height.assign(dot(sin(phase),vec3(.028,.016,.008)).mul(att));
      baseSlope.assign(phaseSlope(phase).mul(att));
    });
    const {coast,depth,metres}=soundings(u,p,size);
    compression.assign(0);
    If(radius.lessThan(430),()=>{
      const train=seaTrain(p,t,depth,storm,metres,coast);
      height.addAssign(train.x.mul(fall(81,202,radius)));
      compression.assign(train.w.mul(fall(94,212,radius)));
      baseSlope.addAssign(train.yz.mul(fall(150,430,radius)));
    });
    If(vortex.z.greaterThan(0),()=>{
      const r=length(p.sub(vortex.xy)).div(max(.01,vortex.w));
      height.addAssign(vortex.z.mul(exp(r.sub(1).mul(r.sub(1),-12)).mul(.21).sub(exp(r.mul(r,-2)).mul(.24))));
    });
    const local=p.sub(boat.xy),packet=rollerAt(u.rollers,local);
    const swim=smoothstep(0,3,depth);
    slope.assign(baseSlope.add(packet.yz.mul(swim)));
    height.addAssign(packet.x.mul(swim));
    const q=p.sub(grid.xy).mul(grid.z).add(.5);
    If(max(abs(q.x.sub(.5)),abs(q.y.sub(.5))).lessThan(.495),()=>{
      height.addAssign(u.fluid.sample(q).level(0).r);
    });
    If(dot(local,local).lessThan(3025),()=>{height.addAssign(ridgeHeight(u.wake,local,depth,t));});
    dryCockpit(u,local,height,radius);
    waterColumn.assign(column(u,p,height,radius,depth));
    return vec3(positionGeometry.x,height,positionGeometry.z);
  })();
  return {position,slope,compression,waterColumn};
}
