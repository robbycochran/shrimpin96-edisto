// Midges over the marsh in the last light, for Fidelity. One draw of a few
// hundred tiny quads, and none at any other hour. The motion lives in the
// vertex shader and wildlife/midges.js places the swarms.
import * as T from 'three/webgpu';
import {Fn,attribute,cameraPosition,cameraProjectionMatrix,cameraViewMatrix,cos,dot,float,floor,instanceIndex,int,length,
  max,min,mix,normalize,positionGeometry,pow,screenSize,select,sin,smoothstep,texture,uniform,uniformArray,varyingProperty,vec2,vec3,vec4} from 'three/tsl';
import {randomSeed} from '../math.js';
import {lighting} from '../sky.js';
import {MAIN_DETAIL} from '../mirror.js';
import {calling,midgeSwarms,perSwarm,swarms} from '../wildlife/midges.js';
import {link} from './air.js';
import {fall} from './shore.js';
import {nodePass} from './material.js';

// Every beat repeats a whole number of times in one loop, so the clock can
// wrap without a jump and stays precise all day.
const loop=256;
// How a midge flies, fitted to tracks of real swarming midges filmed at 100
// frames a second (Sinhuber et al. 2019, doi.org/10.1038/sdata.2019.36). They
// drift through the swarm while they weave about once a second, and dart now
// and then. A typical one turns 50 degrees in a fifth of a second. Each row is
// beats a second, from and to, then the speed across and up in m/s.
export const flight=[[.05,.12,.12,.1],[.2,.42,.15,.1],[.6,1.1,.13,.11],[1.6,2.9,.1,.12]];
// Wings and all, drawn about twice life size so a phone can show one at all.
const body=.02,shutter=.022;

export function midgeCloud(places,stir,clock){
  const count=swarms*perSwarm,random=randomSeed(77003);
  const home=new Float32Array(count*4),phase=new Float32Array(count*4);
  const beats=flight.map(()=>new Float32Array(count*3));
  for(let i=0;i<count;i++){
    // Thick in the middle with a few strays, and taller than wide. W ranks the
    // insect, so a thin swarm loses whole midges.
    const a=6.283*random(),r=.42*Math.sqrt(-Math.log(1-.985*random()));
    // The first swarm is the few that find the boat, spread around the crew.
    const wide=i<perSwarm,reach=wide?1.1+2.4*random():r;
    home.set([reach*Math.cos(a),(wide?.8:1.25)*(random()+random()+random()-1.5),reach*Math.sin(a),random()],i*4);
    phase.set([6.283*random(),6.283*random(),6.283*random(),random()],i*4);
    flight.forEach(([from,to],k)=>{
      for(let axis=0;axis<3;axis++)beats[k][i*3+axis]=Math.round(loop*(from+(to-from)*random()));
    });
  }
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  g.setIndex([0,1,2,0,2,3]);
  g.setAttribute('home',new T.InstancedBufferAttribute(home,4));
  g.setAttribute('phase',new T.InstancedBufferAttribute(phase,4));
  beats.forEach((list,k)=>g.setAttribute('beat'+k,new T.InstancedBufferAttribute(list,3)));
  g.instanceCount=count;
  const m=nodePass({transparent:true,depthWrite:false});
  const ink=varyingProperty('float'),glow=varyingProperty('float');
  const sun=link(lighting.sun),origin=link(lighting.canopyOrigin),cloud=link(lighting.cloudCover);
  const swarm=uniformArray(places,'vec4'),bow=uniform(stir),time=uniform(clock.value).onRenderUpdate(()=>clock.value);
  m.vertexNode=Fn(()=>{
    const place=swarm.element(int(floor(float(instanceIndex).div(perSwarm)))).toVar();
    const rest=attribute('home','vec4'),own=attribute('phase','vec4');
    const p=place.xyz.add(rest.xyz).toVar(),going=vec3(0).toVar(),dart=vec3(1).toVar();
    flight.forEach(([,,across,up],k)=>{
      const rate=attribute('beat'+k,'vec3').mul(2*Math.PI/loop).toVar();
      const turn=rate.mul(time).add(own.xyz.mul(k*3+1)).toVar();
      const speed=vec3(across,up,across).mul(Math.SQRT2).mul(k===3?dart:1).toVar();
      p.addAssign(sin(turn).mul(speed).div(rate));
      going.addAssign(cos(turn).mul(speed));
      // The quickest turns come in bursts.
      if(k===1)dart.assign(pow(sin(turn.zxy).mul(.5).add(.5),vec3(3)).mul(1.8));
    });
    // The swarm opens around the bow and lifts a little.
    const away=p.xz.sub(bow.xy).toVar(),gap=max(.05,length(away)).toVar();
    const push=fall(1,7,gap).mul(fall(4,8,p.y),bow.z,2.8).toVar();
    p.addAssign(vec3(away.x.div(gap).mul(push),push.mul(.3),away.y.div(gap).mul(push)));
    const ray=p.sub(cameraPosition).toVar(),far=length(ray).toVar();
    const roof=texture(lighting.shadows.value,p.xz.sub(origin).div(2048).add(.5)).level(0).r.mul(24);
    const lit=fall(p.y,p.y.add(3.7),roof).mul(cloud.oneMinus());
    // Dark against the sky and bright water. Low sun behind the wings makes a
    // midge paler than the grass, and more so as it banks.
    const toward=max(0,dot(ray.div(far),normalize(sun)));
    const bank=pow(cos(own.x.add(time.mul(attribute('beat2','vec3').y).mul(2*Math.PI/loop))).mul(.5).add(.5),3);
    glow.assign(lit.mul(toward.pow(6)).mul(bank.mul(.4)));
    const shown=smoothstep(rest.w.sub(.08),rest.w,place.w).mul(smoothstep(1.2,2.5,far));
    // Stretch each one along the way it moved while a shutter was open. Below
    // a pixel, thin it out instead of shrinking it, or it would sparkle.
    const lens=cameraProjectionMatrix.mul(cameraViewMatrix);
    const clip=lens.mul(vec4(p,1)).toVar(),next=lens.mul(vec4(p.add(going.mul(shutter)),1)).toVar();
    const near=max(.1,clip.w).toVar();
    const path=next.xy.div(max(.1,next.w)).sub(clip.xy.div(near)).mul(screenSize,.5).toVar();
    const run=length(path).toVar(),along=path.add(vec2(1e-4,0)).normalize().toVar();
    const wide=screenSize.y.mul(.5*body,cameraProjectionMatrix[1][1],own.w.mul(.5).add(.75)).div(near).toVar();
    const thick=max(1.1,wide.mul(.4)).toVar(),long=max(1.2,wide.add(run).mul(.7)).toVar();
    ink.assign(shown.mul(min(1,wide.mul(wide.add(run.mul(.6))).mul(1.3).div(thick.mul(long)))));
    const spot=positionGeometry.xy;
    const shift=along.mul(spot.x.mul(long)).add(vec2(along.y.negate(),along.x).mul(spot.y.mul(thick)));
    return select(ink.greaterThan(.01).and(clip.w.greaterThan(0)),
      vec4(clip.xy.add(shift.mul(clip.w,2).div(screenSize)),clip.zw),vec4(2,2,2,1));
  })();
  const spot=positionGeometry.xy;
  const tone=link(lighting.lightColor).mul(mix(vec3(.035,.028,.02),vec3(1,.86,.62),glow));
  m.fragmentNode=vec4(tone,ink.mul(smoothstep(1,.35,length(spot))));
  const mesh=new T.Mesh(g,m);
  mesh.name='Midges';mesh.frustumCulled=false;mesh.visible=false;
  // The water never shows them, and they go over the reeds behind them.
  mesh.layers.set(MAIN_DETAIL);mesh.renderOrder=4;
  return mesh;
}

export function midges(parent,basin){
  const places=Array.from({length:swarms},()=>new T.Vector4()),stir=new T.Vector3(),clock={value:0};
  const mesh=midgeCloud(places,stir,clock),band=midgeSwarms(basin,places,stir);
  parent.add(mesh);
  return {mesh,update(boat,t,dt,sky,flow,weather,quiet){
    clock.value=t%loop;
    const n=band.update(boat,t,dt,quiet?0:calling(sky,flow,weather,boat.speed),flow);
    mesh.geometry.instanceCount=n*perSwarm;
    mesh.visible=!quiet&&n>0;
  }};
}
