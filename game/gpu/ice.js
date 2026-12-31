import {BRDF_Lambert,abs,cameraWorldMatrix,cross,dFdx,dFdy,diffuseContribution,dot,exp,float,floor,fract,instanceIndex,length,
  max,min,mix,modelWorldMatrix,modelWorldMatrixInverse,normalGeometry,normalView,normalViewGeometry,normalWorld,normalize,positionGeometry,
  positionLocal,positionView,positionViewDirection,pow,reflect,refract,sign,sin,cos,smoothstep,texture,vec2,vec3,vec4} from 'three/tsl';
import {bed} from '../fishing/ice.js';
import {span} from '../fishing/ice-shade.js';
import {look as chosen} from '../governor.js';
import {raised} from './air.js';

// Fidelity bends the view through each cube. Performance paints the outside.
export const clearIce=chosen('ice');

function hash(p){
  const v=fract(p.mul(vec3(.1031,.11369,.13787))),r=v.add(dot(v,v.zyx.add(19.19)));
  return fract(r.x.add(r.y).mul(r.z));
}
export function cloud(p){
  const i=floor(p),f=fract(p),u=f.mul(f,f.mul(-2).add(3));
  const row=(y,z)=>mix(hash(i.add(vec3(0,y,z))),hash(i.add(vec3(1,y,z))),u.x);
  const layer=z=>mix(row(0,z),row(1,z),u.y);
  return mix(layer(0),layer(1),u.z).sub(.5);
}

// Everything in the chest shares its frame, on the title stage or a deck.
// Read positions there, not in the world. Miles from the origin a float
// can only place a point to the nearest few millimetres, which shows as blocks.
const place=positionLocal;
// Bumps are cut in the chest's own units, whatever size it is on deck.
const unit=length(modelWorldMatrix.mul(vec4(1,0,0,0)).xyz);
const turn=v=>normalize(modelWorldMatrixInverse.mul(vec4(v,0)).xyz);
const look=(map,p)=>texture(map,p.xz.div(vec2(bed.x*2,bed.z*2)).add(.5)).level(0);
const height=t=>t.r.mul(span.high-span.low).add(span.low);
// How much open sky a point sees. Four looks across the height map stand in
// for traced rays, starting just off the surface so nothing shades itself.
export function openness(map,p,n,reach=.17){
  const from=p.add(n.mul(vec3(.07,.02,.07)));
  let blocked=float(0);
  for(const [x,z] of [[.8,.6],[-.6,.8],[-.8,-.6],[.6,-.8]]){
    const rise=height(look(map,from.add(vec3(x*reach,0,z*reach)))).sub(from.y);
    blocked=blocked.add(rise.div(reach*1.3).saturate());
  }
  return blocked.mul(.25).oneMinus();
}
// How much of the ground close by is under shrimp.
function shade(map,p){
  let near=float(0);
  for(const [x,z] of [[0,0],[.2,.09],[-.09,.2],[-.2,-.09],[.09,-.2]])near=near.add(look(map,p.add(vec3(x,0,z))).g);
  return near.mul(.3).saturate();
}
// Ice swallows red first, so deep gaps turn blue before they turn black.
const tinted=(open,least=.2)=>pow(open.mul(1-least).add(least),vec3(1.2,1.04,.97));
export function shadeOnIce(m,map){
  // A shrimp that went over the side is on open deck, off the map.
  const deck=smoothstep(bed.top-.7,bed.top-.3,place.y).oneMinus();
  const open=max(openness(map,place,turn(normalWorld),.2),deck).toVar();
  m.aoNode=open.mul(.8).add(.2);
  return open.mul(open).mul(.72).add(.28);
}

export function frost(m,map){
  const p=positionGeometry,melt=fract(float(instanceIndex).mul(.61803399)).toVarying();
  const chips=sin(p.yzx.mul(3.2).add(melt.mul(76))).mul(cos(p.zxy.mul(2.8).add(melt.mul(56))));
  const dent=normalGeometry.mul(melt.mul(.09).add(.058),exp(dot(p,p).mul(-5).add(3)));
  const setup=m.setupPosition;
  m.setupPosition=function(builder){
    positionLocal.assign(p.mul(chips.mul(.114).add(1)).sub(dent));
    return setup.call(this,builder);
  };
  m.metalnessNode=float(0);
  if(clearIce)clear(m,map,p,melt);
  else plain(m,map,p,melt);
}

// One noise and five reads of the map. No ray is bent.
function plain(m,map,p,melt){
  const at=place.toVar(),open=openness(map,at,turn(normalWorld)).toVar(),here=look(map,at).toVar();
  const film=cloud(p.add(melt.mul(9)).mul(3.1)).toVar();
  const milk=melt.mul(melt,.34).add(film.mul(.7),.24).saturate();
  const under=here.g.mul(smoothstep(-.1,.22,height(here).sub(at.y))).mul(.82).oneMinus();
  m.colorNode=vec4(mix(vec3(.32,.39,.41),vec3(.76,.82,.84),milk).mul(tinted(open),under),1);
  m.aoNode=open.mul(.75).add(.25);
  m.roughnessNode=mix(float(.05),.26,smoothstep(.04,.26,film));
  m.normalNode=raised(normalViewGeometry,film.mul(.024,unit));
}

function clear(m,map,p,melt){
  // Bend the eye's ray into the cube and carry it over to the cube's own
  // axes, so cracks and bubbles hang at a depth and shift as you look round.
  const n=normalViewGeometry,ray=refract(positionViewDirection.negate(),n,1/1.31).toVar();
  const dx=dFdx(positionView),dy=dFdy(positionView),gx=dFdx(p),gy=dFdy(p);
  const down=dot(ray,n).negate().max(.3),flat=ray.add(n.mul(down));
  const u=cross(dy,n),v=cross(n,dx),det=dot(dx,u),fix=sign(det).div(max(abs(det),1e-9));
  const size=length(dx).add(length(dy)).div(max(length(gx).add(length(gy)),1e-6));
  const side=gx.mul(dot(flat,u)).add(gy.mul(dot(flat,v))).mul(fix,size).clamp(-1.2,1.2);
  const inward=side.sub(normalGeometry.mul(down));
  const near=p.add(inward.mul(.3)),core=p.add(inward.mul(.85)).toVar();

  const f=core.add(melt.mul(5));
  const murk=cloud(f.mul(2.1)).mul(1.45).add(cloud(f.mul(5.5)).mul(.72)).toVar();
  const sheet=abs(dot(near,vec3(.43,.76,.318)).add(murk.mul(.09),.46).sub(melt));
  const crack=exp(sheet.mul(-52)).add(exp(abs(sheet.sub(.24).sub(murk.mul(.055))).mul(-70)).mul(.6));
  const cell=near.add(melt.mul(5)).mul(6.3),seed=hash(floor(cell)),bubble=length(fract(cell).sub(.5)).sub(seed.mul(.17));
  const speck=smoothstep(0,.1,bubble).oneMinus().mul(smoothstep(.66,.93,seed));
  // Bagged ice freezes from the outside in. Clear walls, cloudy heart.
  const heart=exp(dot(core,core).mul(-3)).mul(murk.mul(.55).add(melt.mul(melt,melt,.8),.1));
  const w=abs(p),rounded=smoothstep(.62,.95,max(min(w.x,w.y),max(min(w.y,w.z),min(w.x,w.z))));
  const milk=heart.add(crack.mul(.3),speck.mul(.65),rounded.mul(.06)).saturate();

  const at=place.toVar(),up=turn(normalWorld).toVar(),eye=turn(cameraWorldMatrix.mul(vec4(positionViewDirection,0)).xyz);
  const open=openness(map,at,up).toVar();
  // Where the bent ray comes out, there may be more ice, a gap or a shrimp.
  const out=at.add(refract(eye.negate(),up,1/1.31).mul(.34)).toVar(),behind=look(map,out).toVar();
  const lit=height(behind).sub(out.y).div(.42).saturate().oneMinus();
  const ice=mix(vec3(.1,.145,.16),vec3(.62,.71,.735),lit.mul(.75).add(murk.mul(.12),.2).saturate());
  const shrimp=behind.g.mul(smoothstep(-.12,.1,height(behind).sub(out.y)));
  const through=mix(ice,vec3(.17,.155,.115),shrimp.mul(.82));
  m.colorNode=vec4(mix(through,vec3(.8,.86,.88),milk).mul(tinted(open),shade(map,at).mul(smoothstep(-.1,.22,height(look(map,at)).sub(at.y))).mul(.6).oneMinus()),1);
  m.aoNode=open.mul(.75).add(.25);

  // Meltwater lies smooth over most of a cube and leaves frosted patches.
  const s=p.add(melt.mul(9)),film=cloud(s.mul(3.1)).add(cloud(s.mul(8.3)).mul(.4)).toVar();
  const dry=smoothstep(.12,.36,film.sub(up.y.mul(.1)));
  m.roughnessNode=mix(float(.04),.26,dry);
  m.normalNode=raised(normalViewGeometry,film.mul(.011).add(crack.mul(.0006)).mul(unit));
  const lighting=m.setupLightingModel;
  m.setupLightingModel=function(builder){
    const model=lighting.call(this,builder),{direct,indirect}=model;
    model.direct=function(lamp,build){
      const {lightDirection,lightColor,reflectedLight}=lamp,before=reflectedLight.directDiffuse.toVar();
      direct.call(this,lamp,build);
      // Clear ice stops little light at its skin. Only the milk does.
      reflectedLight.directDiffuse.assign(mix(before,reflectedLight.directDiffuse,milk.mul(.55).add(.45)));
      // Light entering the far side comes out here. Some bounces off an
      // inner face or a crack first and arrives as a hard spark.
      const inner=normalize(normalView.add(vec3(murk,film.mul(1.6),crack.sub(.3)).mul(1.2)));
      const pass=dot(ray,lightDirection).saturate(),spark=dot(reflect(ray,inner),lightDirection).saturate();
      reflectedLight.directDiffuse.addAssign(lightColor.mul(BRDF_Lambert({diffuseColor:diffuseContribution}),
        pass.mul(pass,.9).add(dot(normalView,lightDirection).add(.55).div(1.55).saturate().mul(.3))));
      reflectedLight.directSpecular.addAssign(lightColor.mul(pow(spark,28).mul(1.3).add(pow(spark,260).mul(9)),milk.oneMinus(),open));
    };
    // The film mirrors the open sky above the box, most at a glance.
    model.indirect=function(build){
      indirect.call(this,build);
      const {irradiance,reflectedLight}=build.context;
      const graze=dot(normalView,positionViewDirection).saturate().oneMinus();
      const sky=smoothstep(.3,.6,turn(reflect(eye.negate(),normalWorld)).y.add(film.mul(.9)));
      reflectedLight.indirectSpecular.addAssign(irradiance.mul(1/Math.PI,sky,open,dry.mul(-.7).add(1),
        graze.mul(graze,graze,graze).mul(.9).add(.17)));
    };
    return model;
  };
}

// The crushed ice underneath. It drains, so only the grains shine.
export function crushed(m,map){
  const at=place.toVar(),open=openness(map,at.add(vec3(0,.02,0)),vec3(0,1,0),.15).mul(.7).add(.3)
    // Hardly any light finds its way in between bodies lying side by side.
    .mul(shade(map,at).mul(.72).oneMinus()).toVar();
  const coarse=cloud(at.mul(17)),grit=(clearIce?coarse.add(cloud(at.mul(41)).mul(.6)):coarse).toVar();
  m.colorNode=vec4(vec3(.6,.67,.7).mul(grit.mul(.4).add(.92),tinted(open,.12)),1);
  m.aoNode=open;
  m.roughnessNode=smoothstep(-.2,.3,grit).mul(.4).add(.1);
  m.normalNode=raised(normalViewGeometry,grit.mul(.004).mul(unit));
}
