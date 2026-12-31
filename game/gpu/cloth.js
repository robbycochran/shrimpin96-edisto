import {Vector3} from 'three/webgpu';
import {abs,clamp,cos,vec2,vec3,vec4,mix,min,max,step,sin,fract,floor,dot,
  fwidth,length,smoothstep,select,normalViewGeometry,positionGeometry,uv,texture,
  uniform,materialColor,materialNormal,materialRoughness} from 'three/tsl';
import {describe,traitsOf} from '../finishes.js';
import {objectMap,wet,raised} from './air.js';

const p=positionGeometry;
const speck=q=>fract(fract(dot(floor(q),vec2(.06711,.00583))).mul(52.982));
function deform(kind,wind){
  const wave=sin(wind.x.mul(17).sub(p.z.mul(23)).add(p.x.mul(28),p.y.mul(16)));
  const flutter=sin(wind.x.mul(27).add(p.x.mul(52)).sub(p.z.mul(39)).add(wave));
  if(kind==='jersey'){
    const slack=smoothstep(.08,.49,p.y).oneMinus(),back=smoothstep(-.12,.11,p.z);
    const pull=wind.y.mul(slack,back.mul(.61).add(.39));
    return p.add(vec3(wave.mul(.012).add(wind.z.mul(.017)),flutter.mul(.012).add(.016),
      wave.mul(.018).add(.029)).mul(pull));
  }
  if(kind==='locks'){
    // Free hair swings around the nape. Keep the roots and facial hair
    // pinned, even on cards sharing the same material as the mullet.
    const load=smoothstep(-.021,.057,p.z).mul(smoothstep(-.054,.122,p.y).oneMinus(),wind.y);
    const angle=load.mul(wave.mul(.053).add(.562,flutter.mul(.022)));
    const radius=p.y.negate().add(.115),rear=p.z.sub(.053);
    const rise=radius.mul(cos(angle).oneMinus()).add(rear.mul(sin(angle)));
    const drag=radius.mul(sin(angle)).sub(rear.mul(cos(angle).oneMinus()));
    return p.add(vec3(flutter.mul(.009).add(wind.z.mul(.031)).mul(load),rise,drag));
  }
  if(kind==='hair'){
    const tips=smoothstep(.039,.124,p.y).oneMinus().mul(smoothstep(-.035,.05,p.z),wind.y);
    return p.add(vec3(flutter.mul(.014).add(wind.z.mul(.022)),wave.mul(.013).add(.014),wave.mul(.012).add(.036)).mul(tips));
  }
  if(kind==='cap'){
    const bill=smoothstep(.109,.195,p.z.negate()).mul(wind.y);
    return p.add(vec3(0,wave.mul(.0016).add(.0036,flutter.mul(.0008)),.0018).mul(bill));
  }
  const lip=smoothstep(.03,.127,p.y.negate()).mul(wind.y);
  const push=vec3(wave.mul(.008),0,flutter.mul(.012).add(.009)).mul(lip);
  if(kind==='cuff'){
    // A fitted cuff can lift off the arm or slide around it. Project
    // away the component of the gust that pushes the knit into skin.
    const radial=vec3(p.x,0,p.z);
    const inward=min(0,dot(radial,push)).div(max(.0001,dot(radial,radial)));
    return p.add(push.sub(radial.mul(inward)).mul(.72));
  }
  return p.add(push);
}

// Original two-up prints use different key colors. The remaining designs
// have alpha and use the same dimensions, shoulder seam and camo panel.
function wearer({material,object}){
  const info=traitsOf(material);
  return info?.print?info:traitsOf(object.material);
}
function printInk(sheet,raglan,yoke){
  const st=uv(),type=uniform(0).setName('teePrint').onObjectUpdate(frame=>wearer(frame).print.value);
  const q=vec2(fract(st.x.mul(2)),st.y).sub(.5).mul(1.16).add(.5);
  const at=clamp(q,.004,.996);
  const rgb=texture(sheet,vec2(at.x.add(min(type,1)).mul(.5),at.y)).rgb;
  const key=select(type.greaterThan(.5),min(rgb.r.sub(rgb.g),rgb.r.sub(rgb.b)),min(rgb.b,rgb.g).sub(rgb.r));
  const edge=max(abs(q.x.sub(.5)),abs(q.y.sub(.5)));
  const alpha=smoothstep(.28,.61,key).oneMinus().mul(step(edge,.498),step(1.5,type).oneMinus());
  const light=dot(rgb,vec3(.299,.587,.114)),ink=mix(vec3(.82,.72,.54).mul(light),rgb,.42);
  const fleck=speck(st.mul(840));
  // Shadow passes use an override material without a paint color.
  const base=uniform('color').setName('teeDye').onObjectUpdate(({material,object})=>
    traitsOf(material)?.print?material.color:object.material.color);
  const first=mix(base,ink.mul(.54),alpha.mul(fleck.mul(.18).add(.65)));
  const local=objectMap(sheet,at,frame=>wearer(frame).local.value);
  const fabric=mix(first,local.rgb.mul(.89),local.a.mul(fleck.mul(.15).add(.84),step(2.5,type)));
  const h=p.y.sub(yoke);
  const seam=abs(p.x).add(h.mul(.58)).sub(.101),aa=max(fwidth(seam),.0008);
  const stitch=smoothstep(.001,aa.add(.002),abs(seam)).oneMinus();
  const panelUV=vec2(p.x.mul(1.86).add(p.z.mul(.8),.5),h.mul(1.78).add(.73));
  const camo=texture(raglan,clamp(panelUV,.003,.997)).rgb;
  return mix(fabric,camo,smoothstep(aa.negate(),aa,seam)).mul(fleck.mul(.074).add(.96).sub(stitch.mul(.26)))
    .add(vec3(.025,.02,.015).mul(smoothstep(.0005,aa.add(.0015),abs(seam.add(.004))).oneMinus()));
}

// Shadows can reuse the position graph on a replacement depth material.
// Use the crew's own deck even when the pass substitutes its paint.
const calm=new Vector3();
const wind=uniform('vec3').setName('deckWind').onObjectUpdate(({material,object})=>
  traitsOf(material)?.wind?.value??traitsOf(object.material)?.wind?.value??calm);
const motion=new Map(),plain={},textured={};
function weaveNodes(mat,color,alpha,normal=normalViewGeometry){
  const weave=p.xy.add(p.z.mul(vec2(.65,.27)));
  const thread=sin(weave.x.mul(1740)).mul(sin(weave.y.mul(2047)),smoothstep(.0009,.004,length(fwidth(weave))).oneMinus());
  const wear=sin(weave.x.mul(113).add(sin(weave.y.mul(72)))).mul(.24)
    .add(.5,sin(weave.y.mul(82).add(weave.x.mul(41))).mul(.21));
  const fade=color.mul(thread.mul(.092).add(.94,wear.mul(.15))).add(vec3(.014,.011,.007).mul(wear));
  mat.colorNode=vec4(fade.mul(wet.mul(wear.mul(.34).add(.17)).oneMinus()),alpha);
  mat.normalNode=raised(normal,thread.mul(.00013).add(wear.mul(.00031)));
  mat.roughnessNode=materialRoughness.mul(wet.mul(.27).oneMinus());
}

// The two shirt cuts share the same print sheet and shoulder texture.
// Keep changing graphics, ink and movement off the cached graphs.
const tailored={
  colorNode:vec4(materialColor.rgb.mul(wet.mul(.32).oneMinus()),materialColor.a),
  roughnessNode:materialRoughness.mul(wet.mul(.27).oneMinus())
};
const cuts=[];
function printed(sheet,raglan,yoke){
  const known=cuts.find(c=>c.sheet===sheet&&c.raglan===raglan&&c.yoke===yoke);
  if(known)return known.nodes;
  const nodes={};
  weaveNodes(nodes,printInk(sheet,raglan,yoke),1);
  cuts.push({sheet,raglan,yoke,nodes});
  return nodes;
}

weaveNodes(plain,materialColor.rgb,materialColor.a);
weaveNodes(textured,materialColor.rgb,materialColor.a,materialNormal);
export function cloth(mat,source,info){
  describe(mat,{wind:info.wind});
  if(!motion.has(info.cloth))motion.set(info.cloth,deform(info.cloth,wind));
  mat.positionNode=motion.get(info.cloth);
  if(info.cloth==='hair'||info.cloth==='locks'||info.crewSurface==='Rope')return;
  // The study atlas already contains thread relief and wear. Retain the
  // spray response and wind without another procedural weave over it.
  if(info.crewSurface){
    Object.assign(mat,tailored);
    return;
  }
  if(info.print){
    describe(mat,{print:info.print,local:info.local});
    Object.assign(mat,printed(source.map,info.raglan,info.yoke));
  }else Object.assign(mat,source?.normalMap?textured:plain);
}

function pores(mat,face){
  if(face){
    const pore=uv().mul(vec2(1774,887));
    const detail=speck(pore).sub(.5).mul(smoothstep(2,9,length(fwidth(pore))).oneMinus());
    const oil=sin(uv().y.mul(18).add(uv().x.mul(5))).mul(.5).add(.5);
    mat.colorNode=vec4(materialColor.rgb.mul(detail.mul(.12).add(1)),materialColor.a);
    mat.roughnessNode=clamp(oil.mul(-.17).add(.71,detail.mul(.15)),.42,.91);
  }else{
    const q=p.mul(710),grain=fract(sin(dot(floor(q),vec3(1.7,7.2,3.8))).mul(914));
    const hair=sin(q.x.mul(.89).add(sin(q.y.mul(.12)).mul(2))).add(cos(q.z.add(q.x.mul(.12))));
    mat.colorNode=materialColor.rgb.mul(grain.mul(.16).add(.893,hair.mul(.025))).add(vec3(.009,.003,.002).mul(cos(q.mul(.08))));
  }
}

const faces={},arms={};
pores(faces,true);
pores(arms,false);
export function skin(mat,face){
  Object.assign(mat,face?faces:arms);
}
