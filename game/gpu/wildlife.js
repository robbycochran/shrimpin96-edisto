// All the motion here runs on the encounter clock. Neither a paused
// viewfinder nor a second reflection pass can age a drop of water.
import {Vector4} from 'three/webgpu';
import {atan,cameraViewMatrix,dFdx,dFdy,dot,float,floor,fract,fwidth,length,materialColor,
  materialNormal,max,mix,normalize,normalView,positionGeometry,positionView,positionViewDirection,
  positionWorld,reflectVector,sign,sin,smoothstep,texture,uniform,uv,vec2,vec3,vec4} from 'three/tsl';
import {lighting} from '../sky.js';
import {link,raised} from './air.js';
import {fall} from './shore.js';

const resting=new Vector4();
const motion=uniform('vec4').onObjectUpdate(({object})=>object.userData.motion??resting);
const sun=link(lighting.solar),light=link(lighting.lightColor),day=link(lighting.night).oneMinus();
const rim=normalView.dot(positionViewDirection).saturate().oneMinus();

// A broad sheen follows each vane's shaft as the wrist rolls. Recover
// its direction from the UV chart after skinning, including on a bank.
function vanes(rough){
  const shaft=dFdx(positionView).mul(dFdy(uv().x)).sub(dFdy(positionView).mul(dFdx(uv().x)));
  const axis=shaft.div(max(length(shaft),1e-10));
  const lamp=cameraViewMatrix.mul(vec4(sun,0)).xyz;
  const half=normalize(lamp.add(positionViewDirection));
  const strand=dot(axis,half).toVar();
  const silk=strand.mul(strand).oneMinus().saturate().pow(16);
  const weight=dot(normalView,lamp).saturate().mul(.56).add(.21);
  return light.mul(weight,silk,rim.add(.22),smoothstep(.49,.64,rough),.087);
}

// Scatter ellipsoidal lenses on the rest pose, including tiny satellites
// left by a sliding bead. Fade before a lens gets smaller than one pixel.
function beads(st,travel){
  const cell=floor(st);
  const seed=fract(cell.xyx.mul(vec3(.1031,.103,.0973)));
  const more=seed.add(dot(seed,seed.yzx.add(33.33)));
  const rng=fract(more.xxy.add(more.yzz).mul(more.zyx)).toVar();
  const offset=fract(st).sub(.5,rng.xy.sub(.5).mul(.459));
  const slide=travel.mul(rng.z).mul(smoothstep(.71,1,rng.z));
  const p=vec2(offset.x,offset.y.sub(slide.mul(.108))).mul(vec2(1,.824));
  const r=rng.z.mul(rng.z).mul(.109).add(.048);
  const dome=dot(p,p).div(r.mul(r)).oneMinus().saturate();
  const q=p.sub(vec2(.062,-.176));
  const trail=dot(q,q).mul(490).oneMinus().saturate();
  return max(dome,trail.mul(.43,rng.z)).mul(smoothstep(.27,.59,rng.x),
    fall(.12,.39,length(fwidth(st))));
}

function scales(m,chart){
  const p=positionGeometry;
  const gator=m.name==='gator',dolphin=m.name==='dolphin';
  const height=positionWorld.y.sub(motion.y),t=motion.x;
  const skin=smoothstep(.138,.254,chart.g).mul(fall(.49,.9,chart.r));
  // Unroll around the spine. Keep the beads attached to the skin as
  // the spine bends, well away from the seams of the colour atlas.
  const across=atan(p.x,p.y.add(gator?.126:.069)).mul(dolphin?.261:.194);
  const fold=dolphin?smoothstep(.225,.322,p.y).mul(p.y.sub(.225),.757):float(0);
  const surface=vec2(across.add(fold),p.z.sub(p.y.mul(.17)));
  const grain=gator?texture(m.roughnessMap,surface.mul(3.76)).b.sub(.523):float(0);
  const flow=sin(t.mul(3.81).add(p.z.mul(22)));
  const bead=beads(surface.yx.mul(dolphin?50:62),flow).mul(skin);
  const film=fall(.003,dolphin?.261:.108,height).mul(skin);
  const relief=grain.mul(skin,.000683).add(bead.mul(.00067));
  m.normalNode=raised(materialNormal,relief);
  m.roughnessNode=max(.073,chart.g.sub(film.mul(.102),bead.mul(.28)));
  const dye=grain.mul(skin,1.147).add(1).sub(film.mul(.076));
  return {dye,shine:film.mul(.26).add(bead.mul(.99))};
}

export function wildlife(m){
  const chart=texture(m.roughnessMap),glass=chart.r.mul(chart.r);
  const eagle=m.name==='eagle';
  const {dye,shine}=eagle?{dye:float(1),shine:float(0)}:scales(m,chart);
  if(eagle)m.roughnessNode=chart.g;
  let color=materialColor.rgb.mul(dye);
  if(eagle||m.name==='gator'){
    // A translucent third lid sweeps from the inner corner of the eye.
    // Measure along the additional eye tile, mirrored on the far side.
    const x=uv().x.sub(eagle?.9:1-64/1408).mul(eagle?14.8:32.6,sign(positionGeometry.x));
    const cover=smoothstep(-.11,.11,motion.z.mul(2.42).sub(1.21).add(x)).mul(glass);
    color=mix(color,vec3(.126,.158,.163),cover.mul(.74));
  }
  m.colorNode=vec4(color,materialColor.a);
  // Reflect the sky above a dark riverbank and a narrower, moving solar
  // highlight. The red channel isolates the centre of the curved cornea.
  const r=reflectVector;
  const sky=mix(vec3(.002,.004,.003),vec3(.021,.041,.061),smoothstep(.021,.139,r.y));
  const bank=smoothstep(.01,.095,r.y).mul(fall(.118,.294,r.y));
  const glint=dot(r,sun).saturate().pow(193);
  const water=sky.add(vec3(.051,.053,.058).mul(bank),light.mul(glint,1.47));
  const wet=fall(.2,.48,chart.g).mul(rim.mul(rim,rim).add(.21),.67);
  const reflection=water.mul(glass.add(wet,shine));
  m.emissiveNode=(eagle?reflection.add(vanes(chart.g)):reflection).mul(day);
}
