import {BRDF_Lambert,abs,attribute,cross,dFdx,dFdy,diffuseContribution,dot,float,length,materialColor,max,mix,normalView,
  normalViewGeometry,normalize,positionGeometry,positionView,positionViewDirection,refract,sign,smoothstep,texture,uv,vec3,vec4} from 'three/tsl';
import {strain} from './limber.js';
import {link} from './air.js';
import {wildlife} from './wildlife.js';
import {look} from '../governor.js';

// Light scattered under the skin, for a catch held up close. Each lamp the
// material already uses adds two small terms. The shaded edge softens, red
// farthest, and thin tissue carries light through from the far side. There
// is no extra pass, texture or lamp. In shade there is nothing to scatter.
// gpu/flesh.js reads these.
export const scatter={
  // How far past the shadow line red, green and blue reach into the flesh.
  reach:[.85,.34,.2],
  // Light spread evenly through a membrane, then gathered toward the eye.
  through:1.5,beam:2.2,bend:.3,
  // The sky and the ice also reach thin tissue from behind.
  around:.62,
  // How strongly a bend brightens the stretched side and dims the other.
  stretch:1.1,
  // Half thickness of a fish, as a share of its length, that stops the light.
  depth:.06
};
// Looking through the shell of a shrimp. Depths are in body units, where a
// shrimp is about one long. The clear shell hides least when seen face on.
export const layers={
  depth:.04,veil:.3,haze:.3,
  // How much of the photographed skin the deeper look repeats.
  own:.62,
  meat:[.2,.235,.235],muscle:[.44,.48,.46],organ:[.13,.05,.012],vein:[.02,.014,.01],
  // Dark parts cast their own shadow in light coming through from behind.
  block:.85
};
// What comes back out of a pile of clear bodies, measured from a video of a
// catch half in the sun. Direct sun goes deep and returns as straw gold with
// its blue lost on the way. Shade only skims the top, dim and without color.
export const pile={
  shell:{sun:[1.18,.93,.52],shade:[.64,.59,.55]},
  legs:{sun:[1.5,1.2,.75],shade:[.8,.7,.68]}
};
export const tissue={
  wildlife:{tint:[.83,.59,.39],soft:.43},
  fish:{tint:[.8,.52,.42],soft:.55},
  fin:{tint:[1.35,1.05,.8],soft:.6},
  shell:{tint:[2.1,1.7,1.2],soft:1},
  legs:{tint:[.95,.62,.4],soft:.8}
};

// Fidelity looks through the shell. Performance reads the photograph alone.
export const clearShell=look('shell');
const {reach,through,beam,bend,depth,around,stretch}=scatter;
const rim=normalView.dot(positionViewDirection).saturate().oneMinus();
// The sides of a fish are half its width from the middle, so the belly, lips
// and wrist of the tail pass light with no thickness texture.
const thickness={
  fish:smoothstep(0,depth,abs(positionGeometry.x)).oneMinus(),
  fin:float(1),
  shell:mix(smoothstep(.62,.97,uv().x).mul(.4).add(.35),1,rim.mul(rim)),
  wildlife:attribute('thin','float'),
  legs:float(1)
};

// Follow the eye through the wet shell, bent as water bends it, down to the
// meat. The screen derivatives turn that step into a step across the chart,
// so what lies underneath slides behind the shell as either one moves.
function beneath(under){
  const n=normalViewGeometry,dx=dFdx(positionView),dy=dFdy(positionView);
  const size=length(dx).add(length(dy)).div(max(length(dFdx(positionGeometry)).add(length(dFdy(positionGeometry))),1e-6));
  const ray=refract(positionViewDirection.negate(),n,1/1.36),down=max(dot(ray,n).negate(),.35);
  const step=ray.add(n.mul(down)).mul(size.mul(under).div(down));
  const u=cross(dy,n),v=cross(n,dx),det=dot(dx,u),scale=sign(det).div(max(abs(det),1e-9));
  const st=uv(),move=dFdx(st).mul(dot(step,u)).add(dFdy(st).mul(dot(step,v))).mul(scale);
  return st.add(move.clamp(-.14,.14));
}

// Lamps still arrive with their own shadow and falloff.
export function flesh(m,kind,limber=false,inside=null,open=null,flat=null){
  const {tint,soft}=tissue[kind],spread=vec3(...reach),color=vec3(...tint);
  // Only the rigged animals have a packed eye and skin chart. The
  // fallback alligator uses its grey scale relief for roughness too.
  if(kind==='wildlife'&&m.normalMap&&m.roughnessMap)wildlife(m);
  // Three includes every *Node property in the program key.
  m.fleshNode=thickness[kind].mul(color);
  // A flounder is thin all over, but its muscle is as dense as any.
  if(flat)m.fleshNode=m.fleshNode.mul(link(flat).mul(-.85).add(1));
  // Shell pulled thin over a bend lets more light out than shell bunched up.
  if(limber)m.fleshNode=m.fleshNode.mul(strain.mul(stretch).add(1));
  // Little light gets under the pile to shine back out.
  if(open)m.fleshNode=m.fleshNode.mul(open);
  if(inside&&!clearShell){
    const {veil,haze,own,meat}=layers,skin=materialColor.rgb;
    const core=mix(vec3(...meat),skin.mul(2),own);
    const seen=mix(core.mul(skin.mul(1.7).add(.55)),skin,rim.mul(haze).add(veil));
    m.colorNode=vec4(open?seen.mul(open):seen,1);
    m.fleshNode=m.fleshNode.mul(.7);
  }else if(inside){
    const {veil,haze,own,meat,muscle,organ,vein,block}=layers;
    // The vein runs just under the shell. Muscle and organs sit deeper.
    const near=texture(inside,beneath(layers.depth*.45)).g,below=beneath(layers.depth).toVar(),deep=texture(inside,below).toVar();
    const skin=materialColor.rgb,cover=rim.mul(haze).add(veil);
    // The same photograph, seen deeper, keeps every mark where it belongs.
    const photo=m.map?texture(m.map,below).rgb.mul(2):skin.mul(2);
    const body=mix(mix(vec3(...meat),vec3(...muscle),deep.b),photo,own);
    const core=mix(mix(body,vec3(...organ),deep.r.mul(.8)),vec3(...vein),near.mul(.42));
    // Tint what shows through by the shell in front of it.
    const seen=mix(core.mul(skin.mul(1.7).add(.55)),skin,cover);
    m.colorNode=vec4(open?seen.mul(open):seen,1);
    m.fleshNode=m.fleshNode.mul(max(deep.r.mul(.8),near).mul(block).oneMinus(),deep.b.mul(.5).add(.7));
  }
  const setup=m.setupLightingModel;
  m.setupLightingModel=function(builder){
    const model=setup.call(this,builder),direct=model.direct;
    // Direct sun arrives with its shadow. Every other lamp is a soft fill.
    const deep=(lit,sum,before)=>{if(open)sum.assign(before.add(sum.sub(before).mul(vec3(...lit))))};
    model.direct=function(lamp,build){
      const {lightDirection,lightColor,reflectedLight}=lamp;
      const before=reflectedLight.directDiffuse.toVar();
      direct.call(this,lamp,build);
      const facing=dot(normalView,lightDirection).toVar();
      const edge=facing.add(spread).div(spread.add(1)).saturate().sub(facing.saturate());
      const ray=dot(positionViewDirection,normalize(lightDirection.add(normalView.mul(bend)))).negate().saturate().toVar();
      const glow=m.fleshNode.mul(facing.negate().saturate().mul(through).add(ray.mul(ray,ray,beam)));
      reflectedLight.directDiffuse.addAssign(
        lightColor.mul(BRDF_Lambert({diffuseColor:diffuseContribution}),edge.mul(soft).add(glow)));
      deep(pile[kind]?.[lamp.lightNode.light.isDirectionalLight?'sun':'shade'],reflectedLight.directDiffuse,before);
    };
    const indirect=model.indirect;
    model.indirect=function(build){
      const before=build.context.reflectedLight.indirectDiffuse.toVar();
      indirect.call(this,build);
      const {irradiance,iblIrradiance,reflectedLight}=build.context;
      reflectedLight.indirectDiffuse.addAssign(
        irradiance.add(iblIrradiance).mul(BRDF_Lambert({diffuseColor:diffuseContribution}),m.fleshNode,around));
      deep(pile[kind]?.shade,reflectedLight.indirectDiffuse,before);
    };
    return model;
  };
}
