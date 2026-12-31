import {nodePass} from './material.js';
import {AdditiveBlending,BackSide,BufferGeometry,CubeRenderTarget,Float32BufferAttribute,Mesh} from 'three/webgpu';
import {Fn,If,attribute,cameraProjectionMatrix,cameraViewMatrix,clamp,cross,cubeTexture,dot,exp,float,floor,fract,fwidth,length,max,mix,normalize,
  positionGeometry,screenSize,select,smoothstep,sqrt,texture,uniform,varyingProperty,vec2,vec3,vec4} from 'three/tsl';
import {fall} from './shore.js';
import {turn} from './ripples.js';
import {clearSky,deckCover,link,nightSky,skyFloor,squallVeil} from './air.js';
import {MAIN_DETAIL,REFLECTED_DETAIL} from '../mirror.js';
import {randomSeed} from '../math.js';

// Fidelity can stand cumulus along the horizon. See cumulus.js.
let heaped,arrange;
export function cloudsWith(paint,gather){heaped=paint;arrange=gather}

// Render the six faces only on a change of light. The resulting HDR sky
// lights the hull, supplies both backgrounds and feeds the storm layer.
function daylight(slots){
  const {solar,clouds,warmth,night}=slots;
  const sun=link(solar),cover=link(clouds),warm=link(warmth),dark=link(night);
  const field=texture(slots.tex.value);
  const noise=p=>{
    const f=fract(p);
    const uv=floor(p).add(f.mul(f,f.mul(-2).add(3)),.5).div(256);
    return field.sample(uv).level(0).r;
  };
  function bank(p){
    let q=p,n=noise(q).mul(.49);
    for(const gain of [.25,.14,.074,.04,.022]){
      q=q.mul(1.66).add(turn(q).mul(1.18));
      n=n.add(noise(q).mul(gain));
    }
    return n;
  }
  const mat=nodePass({side:BackSide,toneMapped:false});
  mat.fragmentNode=Fn(()=>{
    const d=normalize(positionGeometry),y=max(d.y,0);
    const eve=smoothstep(.7,1,cover);
    const {color:clear,near,orange}=clearSky(d,y,sun,warm);
    const color=mix(clear,nightSky(y),dark).toVar();
    const light=mix(orange,vec3(.44,.66,1),dark);
    // The share of a star's light that gets past the clouds. Alpha
    // carries it to nightLights() below. Nothing else reads the alpha.
    const open=float(1).toVar();
    If(y.greaterThan(.004).and(y.lessThan(.42)).and(cover.greaterThan(0)),()=>{
      const p=d.xz.div(y.add(.061));
      const curl=bank(p.mul(.86)).mul(1.36).add(bank(p.mul(4)).mul(.16));
      const wind=p.mul(vec2(.98,1.71)).add(vec2(15.5,22.1),vec2(0,curl)).toVar();
      const cirrus=bank(wind.mul(vec2(1,3.4))).toVar();
      const deck=bank(wind.mul(.55)).add(cirrus.sub(.5).mul(.21)).toVar();
      const thick=smoothstep(cover.mul(-.244).add(.63),cover.mul(-.19).add(.811),deck).toVar();
      const lit=clamp(deck.sub(bank(wind.mul(.55).add(sun.xz.mul(.29)))).mul(2.53).add(.61,cirrus.sub(.5).mul(.37)),0,1).toVar();
      const tops=mix(vec3(1.68,1.72,1.79),vec3(1.62,.824,.429),warm);
      const underside=mix(vec3(.31,.43,.6),vec3(.095,.105,.157),warm);
      const cloud=mix(underside,tops,lit.mul(lit)).toVar();
      const density=thick.toVar();
      // eve is 0 for cover <= 0.7 (4 of 5 sky presets); skip the 6-octave wisps fBM there.
      If(eve.greaterThan(0),()=>{
        const wisps=bank(wind.mul(vec2(.47,1.38)).add(cirrus.mul(.66)));
        const base=smoothstep(.31,.64,wisps.add(deck.mul(.07)));
        const rim=smoothstep(.14,.78,lit).mul(base.oneMinus());
        const dusk=mix(vec3(.069,.077,.108),vec3(.286,.313,.373),lit.mul(.68)).add(vec3(1.86,1.07,.436).mul(rim,near));
        cloud.assign(mix(cloud,dusk,eve));
        density.assign(mix(thick,clamp(thick.mul(.91).add(base.mul(.75)),0,1),eve));
      });
      cloud.addAssign(light.mul(near,mix(3,.94,eve),thick.oneMinus(),warm));
      const layer=smoothstep(.004,.051,y).mul(fall(.13,.42,y));
      const strands=smoothstep(.48,.89,cirrus).mul(.47);
      const hidden=layer.mul(cover,density.add(strands.mul(density.oneMinus()))).toVar();
      color.assign(mix(color,cloud.mul(mix(1,.021,dark)),hidden));
      open.assign(hidden.oneMinus());
    });
    // How much a cloud hides of what lies behind it. Without the clouds this
    // adds no code, so Performance's shader text stays the same.
    const veil=heaped?.(color,{d,y,sun,warm,dark,cover,bank,noise});
    const behind=(shine,share)=>veil?shine.mul(veil.mul(share).oneMinus()):shine;
    if(veil)open.mulAssign(veil.oneMinus());
    const sunVis=dark.oneMinus().mul(smoothstep(-.02,.008,sun.y));
    If(sunVis.greaterThan(0),()=>{
      const a=length(d.sub(sun));
      const disc=fall(.0073,.0107,a);
      const glow=float(.027).div(a.add(.016)).add(exp(a.mul(-18)).mul(.68),exp(a.mul(-94)).mul(4.3));
      color.addAssign(light.mul(behind(glow.mul(mix(.53,1,warm),eve.mul(.46).oneMinus()),.94).add(behind(disc.mul(27),1)),sunVis));
    });
    return vec4(mix(color,skyFloor(dark),smoothstep(0,.094,d.y.negate())),open);
  })();
  return mat;
}

// A star is far smaller than a texel of the baked dome, and the moon spans
// only two on a phone. Draw both at the resolution of the screen instead. One
// draw, of the moon alone by day.
const STARS=1500,MOON=.012;
function nightLights(slots,dome,atRay){
  const rand=randomSeed(1996),at=[],corners=[],tint=[],index=[];
  function add(x,y,z,...color){
    const n=at.length/3;
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){at.push(x,y,z);corners.push(u,v);tint.push(...color)}
    index.push(n,n+1,n+2,n,n+2,n+3);
  }
  // No star sits below the horizon, so this marks the moon.
  add(0,-1,0,.87,.91,1);
  for(let i=0;i<STARS;i++){
    const y=.02+.98*rand(),a=rand()*Math.PI*2,flat=Math.sqrt(1-y*y);
    // Each step fainter has many more stars, as in the real sky.
    const shine=Math.min(1.7,.08*Math.pow(rand()+1e-4,-.76)),warm=rand()**3;
    add(flat*Math.cos(a),y,flat*Math.sin(a),shine*(.74+.26*warm),shine*(.86-.04*warm),shine*(1-.36*warm));
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(at,3));
  geometry.setAttribute('corner',new Float32BufferAttribute(corners,2));
  geometry.setAttribute('color',new Float32BufferAttribute(tint,3));
  geometry.setIndex(index);
  const sun=link(slots.solar),luna=link(slots.moon),night=link(slots.night),cover=link(slots.cloudCover),rain=link(slots.rain);
  // Ripples draw a point of light out toward the eye and spread it thin, so
  // the water shows only the brightest stars, as faint upright streaks.
  const mirrored=uniform(0).onRenderUpdate(({camera})=>+!(camera.layers.mask&1<<MAIN_DETAIL));
  const light=varyingProperty('vec3'),st=varyingProperty('vec2'),facing=varyingProperty('vec4');
  const mat=nodePass({name:'Stars and moon',depthWrite:false,blending:AdditiveBlending});
  mat.vertexNode=Fn(()=>{
    const corner=attribute('corner','vec2'),color=attribute('color','vec3');
    const isMoon=positionGeometry.y.lessThan(0),strength=max(color.r,color.b);
    const right=normalize(vec3(luna.z.negate(),0,luna.x)),up=cross(right,luna);
    const limb=luna.add(right.mul(corner.x).add(up.mul(corner.y)).mul(MOON*1.2));
    const d=normalize(select(isMoon,limb,positionGeometry)).toVar();
    const clip=cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(d,0)).xyz,1)).toVar();
    // Pixels per radian. Never smaller than a pixel or two, or it would blink.
    const scale=screenSize.y.mul(.5,cameraProjectionMatrix.element(1).element(1));
    const wide=max(.72,scale.mul(.00052)).mul(strength.mul(.3).add(1));
    const spread=mix(vec2(wide),vec2(wide.mul(1.5),wide.mul(5)),mirrored);
    st.assign(corner.mul(select(isMoon,1.2,2.6)));
    clip.xy.addAssign(select(isMoon,vec2(0),st.mul(spread,clip.w,2).div(screenSize)));
    // Which way the sun lies from the face of the moon, for its phase.
    facing.assign(vec4(dot(right,sun),dot(up,sun),dot(luna,sun).negate(),select(isMoon,1,0)));
    const seen=(atRay?atRay(d):cubeTexture(dome).sample(d).level(0)).a.mul(deckCover(cover,rain).oneMinus(),squallVeil(d));
    const low=smoothstep(.01,.2,d.y).mul(.85).add(.15);
    const star=smoothstep(.5,1,night).mul(low,smoothstep(MOON*.95,MOON*1.2,length(d.sub(luna))),
      mix(1,float(.075).div(max(.5,strength)),mirrored));
    const shown=seen.mul(select(isMoon,1,star));
    light.assign(color.mul(shown));
    // Collapse fully occluded star quads (all 4 corners share one direction d) and
    // keep the moon's corners intact so partial cloud edges interpolate smoothly.
    return select(isMoon.or(shown.greaterThan(0)),clip.xyww,vec4(2,2,2,1));
  })();
  mat.fragmentNode=Fn(()=>{
    // Keep r and fwidth(r) as explicit vars above the branch so WGSL keeps
    // derivative computation in uniform control flow.
    const r=length(st).toVar(),edge=max(.01,fwidth(r)).toVar();
    const weight=float(0).toVar();
    If(facing.w.greaterThan(.5),()=>{
      const face=vec3(st,sqrt(max(0,r.mul(r).oneMinus())));
      const phase=smoothstep(-.025,.03,dot(face,facing.xyz));
      weight.assign(phase.mul(night.mul(1.8).add(.65)).add(.018).mul(fall(float(1).sub(edge),float(1).add(edge),r)));
    }).Else(()=>{
      weight.assign(exp(r.mul(r,-.5)));
    });
    return vec4(light.mul(weight),1);
  })();
  const mesh=new Mesh(geometry,mat);
  mesh.name='Stars and moon';mesh.frustumCulled=false;
  // Unblended draws go first, in this order: the storm deck, which repaints the
  // dome, the stars, then the sheet of rain in the sky. So this one doesn't say
  // it is transparent. A waterspout and the trees' soft edges go over it later.
  mesh.renderOrder=.92;
  mesh.layers.set(MAIN_DETAIL);mesh.layers.enable(REFLECTED_DETAIL);
  return {mesh,update(){
    const dark=slots.night.value>.5;
    mesh.visible=dark||slots.moon.value.y>-MOON;
    geometry.setDrawRange(0,dark?index.length:6);
  }};
}

export const sky={material:daylight,nightLights,CubeRenderTarget,gather:ms=>arrange?.(ms)};
