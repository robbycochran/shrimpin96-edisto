// Small shared material graphs for the fitted crew. Retain the metallic /
// roughness lobes and the baked tangent normals from the glTF material.
import {Vector3,Vector4} from 'three';
import {describe,traitsOf} from '../finishes.js';
import {abs,attribute,dot,fract,fwidth,length,min,positionGeometry,uniform,uv,materialColor,materialRoughness,mix,normalViewGeometry,positionViewDirection,
  reflectVector,sin,smoothstep,varying,vec3,vec4} from 'three/tsl';
import {lighting} from '../sky.js';
import {link} from './air.js';

const daylight=link(lighting.night).oneMinus();
const edge=dot(normalViewGeometry,positionViewDirection).abs().saturate().oneMinus().pow(3);
const pigment=materialColor.rgb;
const skinEdge=pigment.mul(vec3(.187,.067,.038),edge,daylight);
// Skin, hair and the gear the crew wear differ in three numbers here. Set them
// for each material, so all of it shares one program. rim tints the light
// around the edge. grain is how far the pigment smooths the surface, and the
// limits it stays within.
const none=new Vector3(),level=new Vector3(0,0,1);
const flesh={rim:new Vector3(.187,.067,.038),grain:new Vector3(.096,.49,.92)};
const hair={rim:new Vector3(.79,.62,.49),grain:level},worn={rim:none,grain:level};
const rim=uniform('vec3').setName('crewRim').onObjectUpdate(({material})=>traitsOf(material)?.rim??none);
const grain=uniform('vec3').setName('crewGrain').onObjectUpdate(({material})=>traitsOf(material)?.grain??level);
const complexion={
  emissiveNode:pigment.mul(rim,edge,daylight),
  roughnessNode:materialRoughness.sub(pigment.r.mul(grain.x)).clamp(grain.y,grain.z)
};
// Analytic reflection of the water, low bank and bright gunwale. Use
// the reflected world direction so the edge travels across the two
// curved lenses as the camera or wearer turns. No extra reflection pass.
const r=reflectVector;
const azimuth=r.x.mul(13).add(r.z.mul(8));
const bank=r.y.sub(.055).add(sin(azimuth.mul(2)).mul(.019),sin(azimuth.mul(5)).mul(.009));
const line=(d,w)=>abs(d).div(w).oneMinus().saturate().pow(2);
const gradient=mix(vec3(.65,.76,.96),vec3(.072,.21,.46),smoothstep(.1,.86,r.y));
const water=vec3(.055,.156,.23).mul(sin(azimuth.add(r.y.mul(76))).mul(.23).add(.77));
const sky=mix(water,gradient,smoothstep(-.012,.051,bank));
// The bowed shield reflects a single tapering wake with broken
// highlights. Keep the lower lens dark and let the sky brighten the top.
const along=r.y.add(.164,r.x.mul(.11));
const wake=line(along,.142).mul(sin(azimuth.mul(1.87)).mul(.31).add(.45));
const rail=line(r.y.add(.377,r.z.mul(.19)),.031).mul(line(r.x.sub(.42),.72));
const upright=line(r.x.sub(.046,r.y.mul(.338)),.036).mul(line(r.y.add(.27),.26));
const glint=dot(r,vec3(.37,.27,-.889)).saturate().pow(118);
const glare=vec3(.052,.076,.107).mul(line(bank,.037))
  .add(vec3(.062,.092,.153).mul(wake),vec3(.23,.27,.29).mul(rail),
    vec3(.13,.15,.18).mul(upright),vec3(.9,.88,.68).mul(glint));
// World-space glare from the open sky. Keep the two dark lenses
// tinted while the skipper's blue mirror picks up the bright water.
const mirror=smoothstep(.039,.095,pigment.b);
const blue=mix(vec3(.009,.011,.017),vec3(.052,.102,.152),mirror);
const streak=line(r.x.add(r.z.mul(.29)).sub(.26),.19)
  .mul(line(bank.sub(.132),.29),mirror);
const reflection=pigment.add(blue).mul(sky).add(glare.mul(1.38),
  vec3(.24,.25,.23).mul(streak)).mul(daylight);

// The stainless wheel sees a stripe of sky, the boat and dark water.
// Attenuate its reflections under the palms, even when a hand slides
// relative to the spokes. The rubber spinner and hub share this draw.
function brightwork(mat,centers){
  const metal=smoothstep(.34,.71,attribute('surface','vec2').y);
  const distance=i=>length(positionGeometry.sub(uniform(centers[i])));
  const exposed=smoothstep(.036,.093,min(distance(0),distance(1)));
  const horizon=smoothstep(-.087,.134,bank);
  const hull=line(r.y.add(.51,r.z.mul(.18)),.37);
  const sun=dot(r,vec3(.42,.6,-.68)).saturate().pow(82);
  const environment=mix(vec3(.019,.023,.034),mix(gradient,vec3(.51,.52,.55),.55),horizon)
    .add(vec3(.69,.64,.58).mul(hull),vec3(.96,.93,.84).mul(sun),
      vec3(.46,.54,.61).mul(line(r.y.add(.19,r.x.mul(.14)),.066)));
  mat.emissiveNode=environment.mul(daylight,metal,exposed,.672);
  mat.colorNode=pigment.mul(mix(.24,.61,exposed));
}

// Find the nearest point on each tapered limb. Interpolate one
// occlusion value from the shirt vertices, avoiding a per-pixel loop.
const empty=new Vector4(0,-8,0,0);
const knots=Array.from({length:6},(_,i)=>uniform('vec4').onObjectUpdate(
  ({object})=>traitsOf(object)?.knots?.[i]??empty));
function clearance(a,b){
  const axis=b.xyz.sub(a.xyz);
  const t=dot(positionGeometry.sub(a.xyz),axis).div(dot(axis,axis).max(.00001)).saturate();
  const near=mix(a,b,t);
  return length(positionGeometry.sub(near.xyz)).sub(near.w);
}
function sleeveGap(i){
  return min(clearance(knots[i],knots[i+1]),clearance(knots[i+1],knots[i+2]));
}
const exposedCloth=varying(mix(.35,1,smoothstep(-.012,.128,min(sleeveGap(0),sleeveGap(3)))));
const skins=new Set(['Lids','Neck','arm','palm']),fibers=new Set(['Locks','Strands','Fringe','Whiskers']);
export function portrait(mat,part,centers){
  if(part==='Jersey')mat.colorNode=mat.colorNode.mul(vec4(vec3(exposedCloth),1));
  if(part==='Rim')brightwork(mat,centers);
  if(part==='Band'){
    const q=uv().x.mul(33);
    const ridge=line(fract(q).sub(.5),.425);
    const detail=smoothstep(.18,.72,fwidth(q)).oneMinus();
    const trim=line(abs(uv().y.sub(.5)).sub(.38),.076);
    mat.colorNode=pigment.mul(ridge.mul(1.68,detail).add(.72,trim));
    mat.emissiveNode=vec3(.054,.061,.07).mul(daylight,detail,sky,ridge.add(trim));
  }
  if(part==='Glass')mat.emissiveNode=reflection;
  if(part==='Cheeks'){
    // The opaque portrait stores dry-to-wet variation beside occlusion.
    // A narrow reflected strip of sky rolls across each exposed eye.
    const film=attribute('color','vec4').w.oneMinus();
    const eyes=smoothstep(.46,.89,film);
    const strip=smoothstep(.008,.35,r.y).mul(smoothstep(.45,.84,r.y).oneMinus());
    mat.roughnessNode=materialRoughness.sub(film.mul(.57));
    mat.emissiveNode=skinEdge.add(vec3(.092,.135,.177).mul(eyes,strip,daylight));
  }
  const look=skins.has(part)?flesh:fibers.has(part)?hair:
    mat.emissiveNode||mat.roughnessNode||mat.colorNode||mat.emissiveMap||mat.emissive.getHex()?null:worn;
  if(look)Object.assign(describe(mat,look),complexion);
}
