import * as T from 'three';
import {texture,uniform,vec2,abs,max,smoothstep} from 'three/tsl';
import {encodeBank} from '../swell.js';
import {encodeBottom} from '../tide.js';
import {clearance} from './ride.js';
import {waveTexture} from '../froth.js';
import {makeWake} from '../wake.js';
import {bowSpray} from '../bow-spray.js';
import {rollerMap} from '../roller-map.js';
import {trailPort,sheets,ridgeHeight,wash,rollerAt} from './wash.js';
import {makeFluid} from './fluid.js';

const edge=384,res=768;
function channel(){
  const bed=new Uint8Array(res*res*2);
  // The test bed has half-metre cells. Keep the same signed bank and
  // non-linear depth encoding as the full game. Rows face south.
  for(let y=0;y<res;y++){
    const z=(y+.5)*edge/res-edge/2;
    for(let x=0,i=y*res*2;x<res;x++){
      const across=(x+.5)*edge/res-edge/2;
      const d=Math.abs(across)>83?-20:clearance(across,z);
      bed[i++]=encodeBank(d);
      bed[i++]=encodeBottom(Math.max(-1,Math.min(6,d*.32)));
    }
  }
  const tex=new T.DataTexture(bed,res,res,T.RGFormat);
  tex.magFilter=tex.minFilter=T.LinearFilter;tex.needsUpdate=true;
  return tex;
}

export function practiceWake(scene){
  const trail=makeWake(scene,trailPort),strip=texture(trail.texture);
  const bow=bowSpray(scene,true,{value:waveTexture()},sheets);
  const still=[],packets={visible:still};
  const atlas=rollerMap(packets,true,trailPort),waves=texture(atlas.texture);
  const water={
    bank:{value:channel()},boat:{value:new T.Vector4(0,0,1,0)},
    drift:{value:new T.Vector2(.07,.14)},splash:{value:new T.Vector4(0,0,-1,0)},
    speed:{value:0},t:{value:0},swivel:{value:0},plow:{value:0},
    engines:{value:1},slam:{value:0},seaLevel:{value:1.17}
  };
  const sim=makeFluid(water,undefined,edge,res);
  const {grid,fluid,momentum,motor}=sim.uniforms;
  const area=uniform(grid.value),surface=texture(fluid.value),current=texture(momentum.value);
  const heading=uniform(water.boat.value),plow=uniform(0),thrust=uniform(motor.value);
  const bed=texture(water.bank.value);
  const moored={x:0,z:0,yaw:0,steer:0,throttle:0,yawRate:0,speed:0,vent:0,plow:0,slam:0};
  let previous=-1,active=false;
  function step(renderer,trip,dt){
    const b=trip?.boat||moored,time=trip?.time||0;
    if(previous<0||time<previous||active!==!!trip){sim.reset();trail.reset();bow.reset();atlas.invalidate()}
    else if(!trip)return;
    active=!!trip;previous=time;
    water.boat.value.set(b.x,b.z,Math.cos(b.yaw),Math.sin(b.yaw));
    water.t.value=time;
    water.speed.value=b.airborne||b.air>.12?0:b.speed;
    water.swivel.value=b.steer*.446;
    plow.value=water.plow.value=b.plow;
    water.engines.value=b.engines||1;
    water.slam.value=b.slam;
    sim.update(renderer,b,trip?dt:0,false);
    packets.visible=b.rollers?.visible||still;
    atlas.draw(renderer,b);
    trail.update(renderer,b,time,trip?dt:0);
    if(trip)bow.update(b,time,dt);
    surface.value=fluid.value;
    current.value=momentum.value;
  }
  function elevation(p,time){
    const uv=p.sub(area.xy).mul(area.z).add(.5);
    const gap=bed.sample(p.div(edge).add(.5)).level(0).r.mul(255).sub(48).mul(.4);
    const d=p.sub(heading.xy),crest=rollerAt(waves,d).x.mul(smoothstep(0,3,gap));
    return surface.sample(uv).level(0).r.add(ridgeHeight(strip,d,gap,time),crest);
  }
  function field(p,time,n,m){
    const d=p.sub(area.xy).mul(area.z);
    const factor=smoothstep(.4,.49,max(abs(d.x),abs(d.y))).oneMinus();
    const q=d.add(.5),dx=vec2(area.w,0),dz=dx.yx;
    const at=uv=>surface.sample(uv).level(0);
    const slope=delta=>at(q.sub(delta)).r.sub(at(q.add(delta)).r);
    const flow=current.sample(q).level(0);
    const gradient=vec2(slope(dx),slope(dz)).mul(2.58).add(flow.xy.mul(.021));
    const detail=wash(strip,p.sub(heading.xy),heading.zw,time,plow,thrust,n.add(m).sub(1),m,n);
    const packet=rollerAt(waves,p.sub(heading.xy));
    const foam=detail.line.mul(.74).add(detail.prop.mul(.88),smoothstep(.08,.59,packet.w).mul(.72));
    return {slope:gradient.mul(factor).sub(detail.slope,packet.yz),froth:at(q).b.mul(factor),air:flow.w.mul(factor),
      velocity:flow.xy.mul(factor),foam};
  }
  return {step,field,elevation};
}
