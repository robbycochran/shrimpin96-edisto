import {abs,attribute,clamp,cos,dot,float,fract,fwidth,length,max,min,mix,normalViewGeometry,
  materialColor,materialRoughness,positionGeometry,positionLocal,positionWorld,pow,sin,smoothstep,step,texture,uniform,vec2,vec3} from 'three/tsl';
import {link,raised} from './air.js';
import {sun} from './field.js';
import {fall} from './shore.js';

// Rounded footprint of tires, boats and buildings in painted ground space.
function shadow(p,x,y,r){
  const d=abs(p).sub(vec2(x,y));
  return fall(-r,r,length(max(d,vec2(0))).add(min(max(d.x,d.y),0)));
}
const rotate=(p,a)=>vec2(p.x.mul(cos(a)).sub(p.y.mul(sin(a))),p.x.mul(sin(a)).add(p.y.mul(cos(a))));
const relief=(m,h)=>{m.normalNode=raised(normalViewGeometry,h)};
const p=positionGeometry.xz;

// World height follows the moving concrete at Bennett’s Point. The
// scored slab at Live Oak also retains highlights in the low cuts.
function dampConcrete(m,coord=positionWorld.xz,grit=float(.5),crack=float(0)){
  const h=positionWorld.y;
  const streak=sin(coord.x.mul(3.4).add(sin(coord.y.mul(4.1)).mul(.31))).mul(.4)
    .add(sin(coord.x.mul(11.2).add(coord.y.mul(1.1))).mul(.3));
  const high=h.add(streak.mul(.066),sin(coord.y.mul(25).add(sin(coord.x.mul(21.5)))).mul(.019),
    grit.sub(.5).mul(.045)).sub(crack.mul(.024));
  const damp=fall(.115,.46,high).mul(smoothstep(-.18,-.02,h));
  const beads=clamp(sin(dot(coord,vec2(19.6,2.41))).mul(.38).add(.62,grit.sub(.5).mul(.25)),0,1);
  const film=damp.mul(fall(.025,.245,high),beads.mul(.38).add(.62));
  const gloss=film.add(damp.mul(film.oneMinus(),crack.mul(.67).add(beads.mul(.19))));
  m.colorNode=(m.colorNode??materialColor.rgb).mul(damp.mul(streak.mul(.075).add(.45,crack.mul(.08))).oneMinus());
  m.roughnessNode=mix(m.roughnessNode??materialRoughness,beads.oneMinus().mul(.14).add(.31).sub(crack.mul(.14)),gloss);
}

function rigLight(coord,track){
  const tr=link(track),v=coord.sub(tr.xy);
  const car=rotate(v,tr.z),boat=rotate(v,tr.w);
  const axles=abs(car.add(vec2(0,3.205))).sub(vec2(.85,1.645));
  const occ=shadow(car.add(vec2(0,2.945)),1,2.72,.57).mul(.72)
    .add(shadow(boat.sub(vec2(0,4.81)),.85,2.79,.61).mul(.52),shadow(axles,.15,.13,.143).mul(.44),
      shadow(vec2(abs(boat.x).sub(1.03),boat.y.sub(4.87)),.117,.119,.14).mul(.52));
  return min(.93,occ).oneMinus();
}
export function pointSlipway(m,track){
  dampConcrete(m);
  m.colorNode=m.colorNode.mul(rigLight(positionWorld.xz,track));
}
export function slipway(m,{base,track}){
  const gravel=texture(base.value,p.mul(.39)).rgb,salt=texture(base.value,p.mul(.13)).r;
  const stained=sin(p.x.mul(2).add(sin(p.y.mul(3.6)))).mul(.36)
    .add(sin(p.y.mul(6.4).add(salt.mul(4))).mul(.27),salt);
  const wet=smoothstep(.6,7.6,p.y.add(stained.mul(1.3),cos(p.x.mul(7))));
  const algae=smoothstep(4,7.3,p.y.add(stained));
  const grooves=fall(.034,.151,abs(fract(p.y.mul(12.1)).sub(.5))).mul(fall(.025,.09,fwidth(p).y));
  const seam=fall(.004,.016,abs(fract(p.y.add(1.1).mul(.235)).sub(.5)).mul(4.25)).add(fall(.022,.059,abs(p.x.sub(2.14))));
  const lines=fall(.036,.079,abs(abs(p.x).sub(2.14)).add(salt.sub(.34).mul(.034)))
    .mul(fall(3,4,abs(p.x)),smoothstep(.27,.31,fract(p.y.add(1.75).div(3))));
  const tire=fall(.083,.369,abs(abs(p.x.sub(step(2.14,p.x).mul(4.28)).add(p.y.mul(.036))).sub(.87)));
  const cement=mix(gravel.mul(.79).add(.083),vec3(.97,.63,.124),lines.mul(salt.mul(.34).add(.66)));
  const dust=stained.mul(.109).add(.88).sub(tire.mul(.161),grooves.mul(.21),seam.mul(.5));
  m.colorNode=cement.mul(mix(vec3(1),vec3(.49,.55,.44),algae),dust,wet.mul(.52).oneMinus(),rigLight(p,track));
  m.roughnessNode=mix(.89,salt.mul(.25).add(.27),wet);
  dampConcrete(m,p,clamp(gravel.r.sub(.31).mul(2).add(.32),0,1),clamp(grooves.mul(.76).add(seam.mul(.94)),0,1));
  relief(m,gravel.r.mul(.0042).sub(grooves.mul(.0038),seam.mul(.005)));
}

export function riprap(m,base){
  const s=positionLocal,uv=s.xz.add(vec2(.64,-.91).mul(s.y));
  const rock=texture(base.value,uv.mul(.63)).rgb,grit=texture(base.value,uv.mul(.15)).g;
  const wet=smoothstep(1,6.2,s.z.add(grit.mul(2)));
  const crease=smoothstep(-.51,.1,s.y.add(abs(s.x.sub(2.14)).sub(4.67).mul(1.09)));
  m.colorNode=rock.mul(.99).add(.49,grit.mul(.34)).mul(crease.mul(.71).add(.29),wet.mul(.54).oneMinus());
  m.roughnessNode=float(.91).sub(wet.mul(.38));
  relief(m,rock.r.mul(.014).add(grit.mul(.038)));
}

export function parking(m,{aggregate,hitch}){
  const edge=attribute('verge','vec3'),tex=aggregate.value;
  const grain=texture(tex,p.mul(.37)).rgb,grit=texture(tex,p.mul(.081)).g,dapple=texture(tex,p.mul(.032)).b;
  const drift=sin(p.y.mul(.36)).mul(.208).add(cos(p.y.mul(.55)).mul(.21));
  const worn=fall(.12,.43,abs(abs(p.x.sub(1.64).add(drift)).sub(.96)).add(grit.sub(.5).mul(.28)));
  const arc=fall(.07,.44,abs(abs(length(p.add(vec2(9.7,52))).sub(12)).sub(.94)).add(grit.sub(.44).mul(.38)));
  const bend=fall(.08,.5,abs(abs(length(p.sub(vec2(9.6,-47))).sub(8.2)).sub(.92)).add(dapple.sub(.34).mul(.26)));
  const lane=fall(2,6,abs(p.x.sub(1.64)).add(edge.z).sub(.5));
  const wet=smoothstep(.35,.78,grit.mul(.4).add(dapple.mul(.27),edge.y.mul(.37),edge.z.mul(.19)));
  const d=p.sub(link(hitch)),v=vec2(d.x.sub(d.y.mul(.025)),d.y);
  const shade=shadow(v.add(vec2(0,2.89)),1.05,2.53,.62).mul(.72).add(
    shadow(v.sub(vec2(0,4.77)),.99,2.61,.96).mul(.54),
    shadow(vec2(abs(v.x).sub(.88),abs(v.y.add(2.96)).sub(1.49)),.22,.18,.29).mul(.31),
    shadow(vec2(abs(v.x).sub(1.02),v.y.sub(4.87)),.19,.2,.25).mul(.39));
  const trees=fall(-1.3,4.8,edge.x.add(edge.z.sub(.54).mul(1.8),dapple.sub(.39).mul(6)));
  const shell=vec3(.94,.803,.647).mul(grain.mul(.62).add(grit.mul(.246),dapple.mul(.19)));
  const dirt=vec3(.194,.118,.055).mul(grain.g.add(.35,edge.y.mul(.62)));
  const base=mix(shell,dirt,clamp(trees.mul(.7).add(lane.oneMinus().mul(.2),wet.mul(.19)),0,1));
  m.colorNode=base.mul(worn.mul(.25).add(arc.mul(.24),bend.mul(.15)).oneMinus(),min(.91,shade).oneMinus(),
    edge.y.sub(.3).mul(.21).add(.91).sub(wet.mul(.17)),trees.mul(.43).oneMinus(),mix(.51,1,smoothstep(-.83,-.007,positionGeometry.y)));
  relief(m,grain.r.mul(.011).add(grit.mul(.016)));
}

export function apron(m,{gravel,along}){
  const grain=texture(gravel,p.mul(.378)).rgb,grit=texture(gravel,p.mul(.113)).r,salt=texture(gravel,p.mul(.039)).g;
  const axis=uniform(along);
  const bearing=vec2(dot(axis,sun.xz),dot(vec2(axis.y.negate(),axis.x),sun.xz)).div(max(.20,sun.y));
  let contact=shadow(p.sub(vec2(.2,.9)),8.33,8.164,1.67);
  for(const [x,y,w,h,s] of [[.2,8.526,9.58,1.711,.85],[18.3,1.43,4.07,6.746,1.404],
    [66,4,5.285,7.042,1.031],[-18.98,1,4.431,5.982,1.416]]){
    contact=max(contact,shadow(p.sub(vec2(x,y)),w,h,s));
  }
  const roof=(height,x,y,w,h,s)=>shadow(p.add(bearing.mul(height)).sub(vec2(x,y)),w,h,s);
  const overhang=max(roof(4.02,.2,1.5,8.32,6.17,.394),max(
    roof(2.36,.1,8.36,3.72,1.39,.16),roof(2.84,18.3,1.43,4.21,6.03,.41)));
  contact=max(contact,overhang.mul(.61,smoothstep(.03,.25,sun.y)));
  contact=max(contact,shadow(p.sub(vec2(8.29,14.8)),1.29,5.93,.67).mul(.69));
  const swing=p.x.sub(40).add(pow(max(0,p.y.negate().sub(2)),2).mul(.019));
  const tires=fall(.12,.63,abs(abs(swing).sub(.936)).add(salt.sub(.34).mul(.56)));
  const path=fall(.45,1.72,abs(abs(p.y.add(14.53).sub(sin(p.x.mul(.156)).mul(1.3))).sub(.919)).add(grit).sub(.41));
  const wet=fall(4,14,p.y.add(grit.sub(.4).mul(7)));
  const base=mix(vec3(.253,.172,.112),vec3(.815,.739,.634),wet);
  m.colorNode=base.mul(grain.mul(.68).add(grit.mul(.213),salt.mul(.214)),positionGeometry.y.mul(.39).add(.61),
    tires.mul(.207).add(path.mul(.174)).oneMinus(),contact.mul(.798).oneMinus());
  relief(m,grain.r.mul(.009).add(grit.mul(.012)));
}
