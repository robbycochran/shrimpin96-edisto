import {BackSide,BoxGeometry,CubeCamera,CubeRenderTarget,HalfFloatType,LinearMipmapLinearFilter,Mesh,Scene,ShadowNode,Vector3,Vector4} from 'three/webgpu';
import {BasicShadowFilter,PCFShadowFilter,Break,Fn,If,Loop,cameraPosition,cubeTexture,dot,exp,float,floor,int,sqrt,length,max,min,mix,normalize,positionGeometry,pow,
  smoothstep,texture,texture3D,uniform,vec2,vec3,vec4} from 'three/tsl';
import {atmosphere,table} from '../atmosphere.js';
import {withTargets} from '../passes.js';
import {skyAt} from '../almanac.js';
import {nightSky,skyFloor} from './air.js';
import {lighting,sunshine} from '../sky.js';
import {cloudField,response,span as footprint} from '../cloud-light.js';
import {layer,march,sink,advanceLayer,anchor,daylightAt,horizon,shadeHere,sunlight} from '../airmass.js';
import {readQuality} from '../governor.js';
import {nodePass} from './material.js';

// Concentrate vertical resolution near the horizon. Both the screen
// and the lighting probe undo this stretch before reading the dome.
const pitch=.64;
const project=d=>d.mul(vec3(1,1/pitch,1));
let first,second;
const weight=uniform(0),offsets=uniform(new Vector4());
// Replays and the phone bench select the shader set before the first
// frame via looks=on/off. Real trips usually have only a saved quality.
export function skyDetail(host=globalThis){
  const query=new URLSearchParams(host.location?.search);
  const rich=query.has('looks')?query.get('looks')==='on':!query.has('benchmark')&&readQuality(host)==='fidelity';
  return rich?{size:480,samples:march.fidelity}:{size:352,samples:march.performance};
}
// A small, unwarped lighting probe for the hull. Supply the mip sizes
// expected by Three r187's PMREMNode. Hardware box filtering approximates
// roughness here so a sky change never runs the full GGX convolution.
function lightingProbe(renderer,initial,spare){
  first=cubeTexture(initial);
  second=cubeTexture(spare);
  const size=64;
  const target=new CubeRenderTarget(size,{type:HalfFloatType,depthBuffer:false,
    generateMipmaps:true,minFilter:LinearMipmapLinearFilter});
  const image=target.texture;
  for(let n=size;n>=1;n>>=1)image.mipmaps.push({width:n,height:n});
  image.isPMREMTexture=true;
  const camera=new CubeCamera(.1,10,target),room=new Scene();
  // Painted once per step and shown behind the ramp, so its shader can't come later.
  room.userData.kept=true;
  const mat=nodePass({side:BackSide,depthTest:false,depthWrite:false,toneMapped:false});
  mat.fragmentNode=Fn(()=>skyAtRay(normalize(positionGeometry)))();
  room.add(new Mesh(new BoxGeometry(2,2,2),mat));
  // Sample the same moving sky for the trim, in four small steps. The
  // total number of probe pixels stays equal to one 128-pixel cube.
  let level=-1;
  return {texture:image,blend(t){weight.value=t},publish(current,reset){
    if(reset)level=-1;
    // Drift is relative to the newest anchor. Keep tracking the older
    // one as well, so neither texture snaps back when the anchor moves.
    const {snapshot,shown,period,base}=layer;
    const dx=(snapshot.x-shown.x)*period/base,dz=(snapshot.y-shown.y)*period/base;
    if(current===initial)offsets.value.set(0,0,dx,dz);
    else offsets.value.set(dx,dz,0,0);
    layer.shown.copy(layer.snapshot);
    layer.shown.w=1;
  },refresh(){
    const next=Math.round(weight.value*4);
    if(next===level)return;
    level=next;
    camera.update(renderer,room);
  }};
}

const at=uniform(layer.snapshot),shift=uniform(layer.offset);
const map=texture(layer.map);
// Include transmittance so the sun, stars and reflection fade together.
// Outside the transition only one texture is sampled.
function skyAtRay(d){
  // Approximate a distant bank near the horizon, then the closer
  // condensation layer overhead. Applying base speed to the high tops
  // would push them ahead of the next image and pull them back at a fade.
  const y=max(d.y,0);
  const reach=mix(min(y.mul(.78),.076),y.mul(.78),smoothstep(.38,.86,y));
  const sample=(image,offset)=>{
    const slide=shift.xy.add(offset).mul(reach);
    return image.sample(project(d.add(vec3(slide.x,0,slide.y)))).level(0);
  };
  const color=vec4(0).toVar();
  If(weight.lessThan(1),()=>{color.assign(sample(first,offsets.xy))});
  If(weight.greaterThan(0),()=>{color.assign(mix(color,sample(second,offsets.zw),weight))});
  return color;
}

const air=texture(atmosphere);
function readAir(x,y){
  return air.sample(vec2(x.mul(table.width-1).add(.5).div(table.width),
    y.add(.5).div(table.rows+1))).level(0).rgb;
}
function vault(d,y,sun){
  const chord=min(1,length(d.sub(sun)).mul(.5));
  return readAir(chord,sqrt(y).mul(table.rows-1));
}

function volumeSky(samples){
  // All six faces must see the same sun, including at fast clock rates.
  const sun=uniform(layer.sun),tone=uniform(layer.tone),warm=tone.x,dark=tone.y;
  const limit=uniform(samples,'int');
  const field=texture3D(layer.volume);
  const noise=p=>field.sample(p).level(0).rg;
  // Units are kilometres. Broad coverage sets the height of the cloud
  // top. The lower edge rests at a shared condensation level.
  function density(p,fine){
    const h=p.y.sub(layer.base/1000);
    const tilted=p.xz.add(vec2(-.22,.14).mul(h));
    const bank=map.sample(tilted.mul(1000/layer.period)).level(0).rg.toVar();
    const top=bank.g.mul(6).sub(at.w.mul(sink));
    const uv=p.mul(.152);
    const edge=min(.097,min(top.sub(h).mul(.133),top.mul(.19).sub(.315)));
    const profile=h.sub(.38).mul(h.sub(.38),.152);
    const shape=max(bank.r.sub(at.z).sub(profile),edge).toVar();
    const rho=float(0).toVar();
    // Even the strongest turbulence cannot raise density here. Skip
    // both 3D reads in clear air and above the caps of the towers.
    If(shape.greaterThan(fine?-.309:-.201),()=>{
      const n=noise(uv).r.sub(.5).toVar();
      const ridge=shape.add(n.mul(.376));
      // Both fine scales come from the same filtered volume sample.
      const body=fine?ridge.add(dot(noise(uv.mul(4)).sub(.5),vec2(.19,.026))):ridge;
      rho.assign(smoothstep(-.013,.076,body).mul(smoothstep(-.17,.29,h.add(n.mul(.98)))));
    });
    return rho;
  }
  const mat=nodePass({side:BackSide,toneMapped:false});
  mat.fragmentNode=Fn(()=>{
    const d=normalize(positionGeometry.mul(vec3(1,pitch,1))).toVar(),y=max(d.y,0);
    const color=vault(d,y,sun);
    const clear=mix(color,nightSky(y),dark).toVar();
    const trans=float(1).toVar(),scatter=vec3(0).toVar();
    If(y.greaterThan(.97/march.distance),()=>{
      // Concentric shells stay fixed when the ray changes pitch. Space
      // them more closely near the eye, where small edges fill the view.
      const scale=float(march.spacing/samples);
      const entry=floor(sqrt(float(.97).div(y)).div(scale)).toVar();
      const end=min(march.distance,float(7.6).div(y));
      const origin=vec3(at.x,0,at.y).mul(layer.period/1000);
      const side=pow(max(0,dot(d,sun)),12).toVar();
      const phase=side.mul(.84).add(1.02).mul(dark.oneMinus()).toVar();
      const base=mix(vec3(.215,.29,.40),vec3(.055,.076,.125),warm);
      const bounce=mix(base,vec3(.009,.016,.03),dark);
      Loop({start:int(0),end:limit,type:'int',condition:'<'},({i})=>{
        const mid=entry.add(float(i),.5).mul(scale).toVar();
        const range=mid.mul(mid).toVar(),step=mid.mul(2,scale);
        If(range.greaterThan(end),()=>{Break()});
        const p=origin.add(d.mul(range)).toVar();
        const rho=density(p,true).toVar();
        If(rho.greaterThan(.002),()=>{
          // The sun sees more atmosphere through the bottom of the cloud.
          // Include the optical depth of this step in its own shadow.
          const beam=readAir(p.y.mul(.125),float(table.rows)).toVar();
          const path=density(p.add(sun.mul(.078)),true).mul(1.65)
            .add(density(p.add(sun.mul(.41)),false).mul(2.76),
              density(p.add(sun.mul(1.63)),false).mul(3.45),rho.mul(step,1.55)).toVar();
          const direct=exp(path.negate()).mul(1.65).add(exp(path.mul(-.32)).mul(.42))
            .mul(smoothstep(1.12,1.79,p.y).mul(.51).add(.49));
          const ambient=min(1.56,p.y.sub(1.25).mul(.29).add(.68)).mul(rho.mul(-.23).add(1));
          const lit=bounce.mul(ambient).add(beam.mul(direct,phase));
          // Limit forward glare to the air between the cloud and the eye.
          const haze=exp(range.mul(vec3(-.023,-.027,-.036)));
          const opacity=exp(rho.mul(step,-7.6,smoothstep(0,march.fade,float(march.distance).sub(range)))).oneMinus().toVar();
          scatter.addAssign(mix(clear.div(clear.mul(.18).add(1)),lit,haze).mul(trans,opacity));
          trans.mulAssign(opacity.oneMinus());
        });
        If(trans.lessThan(.008),()=>{Break()});
      });
    });
    const result=clear.mul(trans).add(scatter);
    return vec4(mix(result,skyFloor(dark),smoothstep(0,.094,d.y.negate())),trans);
  })();
  return mat;
}

// Direct light at screen resolution. Cloud transmittance also hides stars.
function overhead(background,d,sun,warm,discLight){
  const r=length(d.sub(sun)).toVar();
  const disc=smoothstep(.0038,.0057,r).oneMinus().mul(26);
  const glow=exp(r.mul(-62)).mul(1.8).add(exp(r.mul(-160)).mul(7.4));
  const light=mix(vec3(1,.94,.8),vec3(1,.427,.081),warm);
  const beam=discLight?mix(discLight,background.a,smoothstep(.0057,.024,r)):background.a;
  const visible=smoothstep(-.009,.007,sun.y).mul(beam,smoothstep(-.004,.004,d.y));
  return background.rgb.add(light.mul(disc.add(glow),visible));
}

// Keep the storm pass and its reflection. Both can read the moving
// daylight, and the stars use the same two images for their visibility.
function projection(){
  const field=cloudField(layer.period,sunlight);
  const shadow=texture(field.map),uv=uniform(field.uv);
  return {field,
    sample:p=>dot(shadow.sample(p.mul(1/footprint).add(uv.xy)).level(0).rg,uv.zw),
    // Carry the eye's ray down to the water plane, also for the camera
    // under the water that supplies the reflected sky.
    visible(eye){
      const h=eye.y/Math.max(.025,sunshine.y);
      // Overcast veils the direct beam before the storm deck mixes
      // the sky colours. Otherwise the HDR core shines through rain.
      return (1-field.shade(eye.x-h*sunshine.x,eye.z-h*sunshine.z))*(1-lighting.cloudCover.value);
    },
    // Ripples hide the soft edge of the boat's shadow, so the water takes one
    // filtered sample where the deck takes five.
    attach(sun){
      sun.shadow.filterNode=Fn(({depthTexture,shadowCoord,shadow:caster,depthLayer},builder)=>
        (builder.material.name==='Edisto water'?BasicShadowFilter:PCFShadowFilter)({depthTexture,shadowCoord,shadow:caster,depthLayer}));
      this.hull=sun.shadow.shadowNode=new ShadowNode(sun);
    }
  };
}
export function install(port,detail=skyDetail(),host=globalThis){
  const {sky,weather}=port;
  const shared=new URLSearchParams(host.location?.search).get('cloudlight')!=='off'&&
    !host.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const light=shared?projection():null;
  const disc=light&&uniform(1).onRenderUpdate(({camera})=>light.visible(camera.position));
  const station=uniform(layer.local);
  const daylight=(d,sun,warm)=>{
    if(!light)return overhead(skyAtRay(d),d,sun,warm);
    // The cube is centred on the boat. Shift the lookup for each eye.
    const parallax=cameraPosition.xz.sub(station.xy).mul(max(0,d.y))
      .sub(d.xz.mul(cameraPosition.y)).mul(.78/layer.base);
    return overhead(skyAtRay(normalize(d.add(vec3(parallax.x,0,parallax.y)))),d,sun,warm,disc);
  };
  port.weather={...weather,volume:layer.volume,
    clouds:(slots,dome,field)=>weather.clouds(slots,dome,field,daylight)};
  port.sky={...sky,material:()=>volumeSky(detail.samples),gather:undefined,resolution:detail.size,
    prepare:(...args)=>prepare(light,...args),
    get balance(){return sky.balance},
    nightLights:(slots,dome)=>sky.nightLights(slots,dome,skyAtRay)};
}

function prepare(light,renderer,eye,backdrop,spare){
  const field=light?.field,ray=new Vector3();
  const probe=lightingProbe(renderer,eye.renderTarget.texture,spare.texture);
  const cache=skyCache(renderer,eye,backdrop,spare,probe.publish,probe.blend,field);
  return {environment:probe.texture,daylightAt,light,shadeHere:field?.shade??shadeHere,local:layer.local,
    forecast(force,clock,seconds,boat,solar,lat,lon){
      if(force||!cache.busy){
        const span=force?0:horizon(clock.rate,boat.speed);
        const ms=clock.ms+1000*clock.rate*span;
        const target=span?skyAt(ms,lat,lon):solar;
        anchor(ms,boat,seconds+span,target.elevation,target.sun);
        if(field){
          // At 120x and 300x a cube can arrive faster than direct light
          // can blend. Aim the rays at the end of that short exposure.
          const cast=span&&span<response?skyAt(clock.ms+1000*clock.rate*response,lat,lon):target;
          field.begin(layer.snapshot,ray.fromArray(cast.elevation< -4?cast.moon:cast.sun));
        }
        cache.begin(force,seconds,span);
      }
      cache.step(seconds,clock.rate);
    },
    drift(ms,flow,cover,boat,altitude,dir){
      advanceLayer(ms,flow,dir,cover,boat,altitude,field);
      probe.refresh();
    }};
}

// Spend most of each interval interpolating towards a forecast, rather
// than waiting for a stale sky to need correction. Round only the ends
// of the ramp so cloud speed stays nearly constant between keyframes.
export function ramp(t){
  const edge=.06;
  const lead=x=>x*x/(2*edge*(1-edge));
  if(t<edge)return lead(t);
  if(t>1-edge)return 1-lead(1-t);
  return (t-edge/2)/(1-edge);
}

export function skyCache(renderer,eye,backdrop,spare,publish,blend,field){
  const primary=eye.renderTarget;
  let active,next,face=0,start,end;
  function drawFace(){
    renderer.setRenderTarget(next,face);
    renderer.render(backdrop,eye.children[face]);
  }
  function begin(force,seconds,span){
    if(force||!active){
      eye.update(renderer,backdrop);
      next=null;
      active=primary;
      start=undefined;
      if(field){
        for(let i=0;i<6;i++)field.strip();
        field.publish(true);
      }
      publish(active.texture,true);
      blend(0);
    }else if(!next&&start===undefined){
      next=active===primary?spare:primary;
      end=seconds+span;
      face=0;
    }
  }
  function step(seconds,rate){
    if(next){
      field?.strip();
      withTargets(renderer,drawFace);
      if(++face!==6){
        field?.blend(1,seconds);
        return;
      }
      active=next;
      next=null;
      field?.publish(false);
      publish(active.texture,false);
      start=seconds;
      end=Math.max(end,start+.12);
    }
    if(start===undefined)return;
    // If the clock speeds up, finish the existing transition smoothly
    // before forecasting again. Do not step the weight on a rate change.
    const t=Math.max(0,Math.min(1,(seconds-start)/(end-start)));
    if(rate>0&&end-seconds>45/rate){
      end=seconds+45/rate;
      start=seconds-(end-seconds)*t/(1-t);
    }
    const mixed=ramp(t);
    field?.blend(mixed,seconds);
    blend(active===primary?1-mixed:mixed);
    if(t===1)start=undefined;
  }
  return {begin,step,get busy(){return !!next||start!==undefined}};
}
