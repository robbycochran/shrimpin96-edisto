import {Vector2} from 'three/webgpu';
import {abs,dot,exp,float,floor,fract,instanceIndex,length,max,mix,modelViewMatrix,normalGeometry,positionGeometry,positionLocal,
  positionView,positionWorld,screenCoordinate,screenSize,sin,smoothstep,texture,materialReference,vec2,vec3,
  materialColor,materialOpacity,materialRoughness,varying} from 'three/tsl';
import {lighting} from '../sky.js';
import {link} from './air.js';
import {fall} from './shore.js';

// The hull rises and rolls, the wet edge stays on the water.
function waterline(m){
  const t=link(lighting.seaState).x,p=positionGeometry,h=positionWorld.y;
  const along=p.z.add(p.x.mul(.37));
  const mark=sin(along.mul(2.1)).mul(.017).add(.082,sin(along.mul(9.1)).mul(.008));
  const wet=fall(.01,.22,h.sub(sin(t.mul(1.54).add(along.mul(3.7))).mul(.025)));
  const scum=fall(-.024,.068,p.y.sub(mark));
  const pool=sin(along.mul(7).add(sin(along.mul(19).add(t)).mul(.73),t.mul(1.85))).mul(.46).add(.54);
  m.colorNode=materialColor.rgb.mul(vec3(.18,.205,.26).mul(scum).add(wet.mul(.087)).oneMinus(),
    pool.mul(.14,fall(.09,.46,h)).add(1));
  m.roughnessNode=mix(materialRoughness,.194,wet.mul(.68));
}

function iron(m,tex){
  const p=positionGeometry,st=vec2(dot(p.xz,vec2(.73,.91)),p.y.add(p.z.mul(.074)));
  const freckle=texture(tex,st.mul(.43)),flake=texture(tex,st.mul(1.87));
  const patina=dot(freckle.xy,vec2(.52,.22)).add(dot(flake.xz,vec2(.18,.08)));
  const rust=mix(vec3(.023,.014,.012),vec3(.231,.074,.036),smoothstep(.25,.68,patina));
  const stain=mix(rust,vec3(.235,.276,.247),smoothstep(.658,.744,patina.add(freckle.y.sub(.5).mul(.055))));
  const line=p.y.add(flake.y.mul(.145),freckle.x.mul(.11),freckle.z.mul(.075));
  const kelp=mix(vec3(.024,.029,.013),vec3(.285,.243,.18),smoothstep(.57,.82,flake.x.add(freckle.z.mul(.14))));
  m.colorNode=mix(kelp,stain,smoothstep(.03,.6,line)).mul(flake.z.mul(.5).add(.66));
}

function pelican(m,clock){
  // Match flightMaterial in pelicans.js. A landing removes 125 instances.
  const t=link(clock),raw=positionGeometry,span=abs(raw.x),phase=float(instanceIndex.mod(125)).mul(2.32);
  const beating=smoothstep(.15,.63,sin(t.mul(.92).add(phase.mul(.76))));
  const stroke=sin(t.mul(12.1).add(phase).sub(span.mul(.95))).mul(beating),hinge=max(0,span.sub(.18));
  const flap=vec3(raw.x.mul(stroke.mul(stroke,hinge,.102).oneMinus()),raw.y.add(stroke.mul(hinge,.48)),raw.z);
  const setup=m.setupPosition;
  m.setupPosition=function(builder){
    positionLocal.assign(flap);
    return setup.call(this,builder);
  };
}

export function coastalDetails(m,info){
  if(info.verge){
    const p=positionGeometry;
    const offset=vec2(p.x.add(p.z),p.y.mul(.7).sub(p.x.mul(.12)));
    const patina=texture(info.verge,offset.mul(.16)).rgb;
    const stone=materialColor.rgb.mul(patina.mul(.81).add(.41));
    if(info.slimy){
      // Green slime to just under high water, black film above it, then stone.
      // The colors follow gpu/tideline.js, which only Fidelity loads.
      // Tires and feet keep the slime thin on a ramp.
      const flat=smoothstep(.4,.9,normalGeometry.y).mul(.8),film=vec3(.036,.043,.02);
      const slime=mix(mix(vec3(.03,.06,.01),vec3(.085,.115,.035),patina.r),patina.mul(vec3(.12,.112,.07)),flat);
      const h=p.y.add(patina.r.mul(.34)).toVar();
      m.colorNode=mix(slime,mix(film,stone,smoothstep(.78,1.16,h)),smoothstep(.5,.76,h));
    }else{
      // Fidelity ages this plain base in gpu/age.js.
      const moss=mix(vec3(.026,.022,.012),vec3(.075,.066,.042),patina);
      m.colorNode=mix(moss,stone,smoothstep(.24,1.34,p.y.add(patina.r.mul(.53))));
    }
  }
  if(info.steel){
    const p=positionGeometry,grain=p.yz.add(vec2(.21,.81).mul(p.x));
    const flakes=fract(fract(dot(floor(grain.mul(486)),vec2(.06711,.00583))).mul(52.982));
    const silt=exp(abs(p.y.sub(.6)).mul(-7)).mul(sin(grain.y.mul(16).add(p.y.mul(11))).mul(.22).add(.37,flakes.mul(.31)));
    m.colorNode=mix(materialColor.rgb.mul(flakes.mul(.067).add(.968)),vec3(.16,.129,.09),silt.mul(.37));
    m.roughnessNode=materialRoughness.add(silt.mul(.29));
  }
  if(info.workboat)waterline(m);
  if(info.corrosion)iron(m,info.corrosion);
  if(info.granite){
    const wet=fall(.074,.52,positionWorld.y.add(materialColor.g.sub(.18).mul(.163)));
    m.colorNode=materialColor.rgb.mul(mix(vec3(1),vec3(.27,.32,.28),wet));
    m.roughnessNode=mix(materialRoughness,.293,wet);
  }
  if(info.flock)pelican(m,info.flock);
  if(info.beat){
    const p=positionGeometry,tail=p.z.add(.22).mul(.489).clamp();
    m.positionNode=p.add(vec3(sin(link(info.beat).sub(tail.mul(3.84))).mul(.431),0,-.075).mul(tail,tail));
  }
}

// A material keeps its own visibility interval. All displays of the same
// kind share one graph, with the interval read from the current draw.
const band=materialReference('userData.fadeBand','vec2');
const reach=varying(fall(band.x,band.y,length(modelViewMatrix[3].xyz)));
const pixel=vec2(screenCoordinate.x,screenSize.y.sub(screenCoordinate.y));
const noise=fract(fract(dot(pixel,vec2(.06711056,.00583715))).mul(52.9829189));
export const dissolve=amount=>amount.greaterThanEqual(.999).or(noise.lessThan(amount));
const span=varying(fall(band.x,band.y,length(positionView)));
const atOrigin=dissolve(reach),acrossBatch=dissolve(span);
const show=span.greaterThan(.001),opacity=materialOpacity.mul(span);

export function visibility(m,info,range){
  if(range){
    // Long spans retain the per-vertex fade.
    m.userData.fadeBand=new Vector2(...range);
    m.maskNode=show;
    m.opacityNode=opacity;
  }else if(info?.vertexBand||info?.band){
    m.userData.fadeBand=info.vertexBand??info.band;
    m.maskNode=info.vertexBand?acrossBatch:atOrigin;
  }
}
