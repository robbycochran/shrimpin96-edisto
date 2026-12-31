import * as T from 'three';
import {Fn,abs,vec2,vec3,float,mix,min,max,step,smoothstep,clamp,fract,exp,pow,
  sin,cos,length,sign,normalize,floor,dot,fwidth,materialColor,materialMetalness,materialRoughness,
  normalGeometry,positionGeometry,positionWorld,normalViewGeometry,texture,texture3D,uniform,uv} from 'three/tsl';
import {boatWear,hullMarks,runoff,beamPrint,trailerWear} from '../ramp-art.js';
import {artSampler,describe,traitsOf} from '../finishes.js';
import {postRadius,railPosts,weldAt} from '../hull.js';
import {objectMap,wet,raised} from './air.js';
import {deckGrid,deckPlanes} from '../deck-light.js';
import {unpackPlane} from '../packed.js';

// Static radiance transfer, not a fixed daylight texture. The material
// takes the current indirect sky irradiance and removes rays hidden by the
// fixed liner, adds the warm first bounce, and subtracts the actual roof.
// Direct sun, spotlight, moving shadows, fire and specular stay untouched.
let probes;
export function deckProbes(){
  if(!probes){
    const [nx,ny,nz]=deckGrid,count=nx*ny*nz;
    const planes=unpackPlane(deckPlanes,nx,count*4),texels=new Uint8Array(planes.length);
    for(let i=0;i<planes.length;i++)texels[i]=planes[(i&3)*count+(i>>2)];
    probes=new T.Data3DTexture(texels,nx,ny,nz);
    probes.minFilter=probes.magFilter=T.LinearFilter;
    probes.needsUpdate=true;
  }
  return probes;
}

// Fidelity's moving light off the water replaces this painted-on shimmer.
export const paintwork={shimmer:true};
const fall=(a,b,x)=>smoothstep(a,b,x).oneMinus();
const dist=(x,y)=>length(max(vec2(x,y),vec2(0)));
const stain=(a,n)=>exp(abs(a).mul(-n));

// Three can substitute a depth material when it draws the same mesh
// in the shadow pass. The original object still owns the paint then.
const paint=({material,object})=>traitsOf(material)??traitsOf(object.material);

// The finishes were laid out on the 190. Read another hull at the
// matching place, leaving the shared console and seats where they are.
const unmoved=new T.Vector4();
const hull=uniform(new T.Vector4()).setName('deckHull').onObjectUpdate(frame=>paint(frame).covered.hull||unmoved);
const sink=uniform(0).setName('deckSink').onObjectUpdate(frame=>paint(frame).covered.hull?.sink||0);
const raw=positionGeometry;
const p=vec3(raw.x.add(sign(raw.x).mul(hull.x,smoothstep(.58,.84,abs(raw.x)))),raw.y,
  raw.z.add(hull.y.mul(smoothstep(1.4,1.95,raw.z)))),d=abs(p.x);
export const side=vec3(p.x,p.y.add(mix(sink.negate(),hull.z,smoothstep(sink,sink.add(.45),p.y))),p.z);

// One program lights every seat, even when a neighboring boat has no roof.
let bounceLight;
export function deckLight(){
  if(bounceLight)return bounceLight;
  const roof=uniform(0).setName('deckRoof').onObjectUpdate(frame=>paint(frame).covered.value);
  const at=vec3(d,p.y.sub(.306),p.z.add(2.52)).div(vec3(.1,.1,.117)).add(.5).div(vec3(12,14,47));
  const sky=texture3D(deckProbes(),clamp(at,0,1));
  const lift=max(vec2(0),sky.xy.sub(sky.zw.mul(roof,.88)));
  const bounce=vec3(.99,1,1.01).mul(lift.x).add(vec3(.96,.832,.68).mul(lift.y));
  bounceLight=mix(vec3(1),bounce.mul(.72).add(.28),fall(.91,1.19,d).mul(fall(1.62,1.97,p.y)));
  return bounceLight;
}

function occlusion(){
  const helm=dist(d.sub(.51),abs(p.z.add(.37)).sub(.56));
  const seat=dist(d.sub(.55),abs(p.z.sub(1.06)).sub(.33));
  const objects=min(min(helm,seat),dist(float(.48).sub(d),abs(p.z.sub(2.17)).sub(.36)));
  const deck=exp(max(0,p.y.sub(.304)).mul(-6));
  const dark=deck.mul(exp(objects.mul(-7)).mul(.54).add(smoothstep(.66,.943,d).mul(.46)))
    .add(exp(length(vec2(max(0,d.sub(.49)),p.y.sub(.625))).mul(-4)).mul(.46,smoothstep(2.22,2.77,p.z)),
      stain(p.y.sub(.964),8).mul(.21,fall(.22,.54,abs(p.z.sub(1.023)))),stain(p.y.sub(2.26),4).mul(.17));
  return max(.24,dark.oneMinus());
}

// Distance to the weld at each end of the four pairs of sloping stanchions.
function seams(){
  const q=vec3(d,p.yz);
  const bead=(base,head)=>{
    const ab=head.sub(base),axis=normalize(ab),offset=q.sub(base),y=dot(offset,axis);
    const radial=length(offset.sub(axis.mul(y))).sub(postRadius);
    return length(vec2(radial,min(abs(y.sub(weldAt.foot)),abs(y.sub(length(ab)).add(weldAt.head))))).sub(.003);
  };
  return railPosts.map(([foot,head])=>bead(vec3(...foot),vec3(...head))).reduce((a,b)=>min(a,b));
}
const blank=new T.DataTexture(new Uint8Array(4),1,1);
Object.assign(blank,artSampler);
blank.needsUpdate=true;

// The bottom faces the creek, so it takes brown light off the water in place
// of the sky's blue. It leaves the water wet and stays wet through a jump.
// The flare of the bow also leans over the water, but it rides dry.
export const under=max(smoothstep(.42,.8,normalGeometry.y.negate()).mul(fall(0,.12,side.y)),fall(-.1,.02,side.y));
// Only the retrieved boat has a drying clock. A visitor can share the
// program and the artwork without taking on the player's wet waterline.
const hullWet=uniform(0).onObjectUpdate(frame=>paint(frame).covered.runoff??0);
function weathered(color,rough,ridge,cover,aging){
  const stern=smoothstep(2.4,2.76,p.z).mul(smoothstep(.72,.94,abs(normalGeometry.z)));
  const u=mix(p.z,p.x,stern).mul(320/2048).add(.5);
  const v=clamp(float(1.15).sub(side.y).mul(320/1024),.004,.496).add(stern.mul(.5));
  // Draw the plate on first shader use. Cataloguing the materials
  // needs neither a canvas nor an upload.
  const ink=Fn(()=>texture(hullMarks(),vec2(u,v)).rgb)();
  if(boatWear){
    const bare=cover.oneMinus().mul(smoothstep(.01,.25,side.y));
    const rub=ink.r.mul(bare),arcs=ink.g.mul(bare);
    const sun=smoothstep(.07,.59,side.y).mul(aging.mul(.32).add(.66),cover.oneMinus());
    color=color.mul(vec3(.105,.19,.30).mul(sun).oneMinus(),vec3(.29,.32,.35).mul(rub).oneMinus()).add(arcs.mul(.19));
    rough=rough.add(sun.mul(.22),arcs.mul(.31),rub.mul(.26));
    ridge=ridge.sub(arcs.mul(.00021),rub.mul(.00017));
  }
  if(runoff){
    // The waterline retreats smoothly. Small trails above it reflect the sky.
    const height=side.y.add(aging.mul(.022));
    const water=fall(.115,.27,height.add(hullWet.oneMinus().mul(.41))).mul(smoothstep(0,.21,hullWet));
    const glint=ink.b.mul(hullWet,cover.oneMinus());
    color=color.mul(vec3(.49,.40,.32).mul(water).oneMinus()).add(glint.mul(.12));
    rough=mix(rough,.036,water);
    ridge=ridge.add(glint.mul(.00022));
  }
  return {color,rough,ridge};
}
function gelcoat(weather,aging,height){
  const scale=uniform(0).setName('printScale').onObjectUpdate(frame=>paint(frame).ink.printScale.value);
  const shade=mix(mix(vec3(.55,.67,.81),vec3(1.14,1.09,1.06),smoothstep(.03,.68,side.y)),vec3(.82,.77,.66),under);
  const shimmer=sin(p.z.mul(9).add(side.y.mul(22))).mul(sin(p.z.mul(19).sub(side.y.mul(28))));
  // Light off the ripples only reaches a hull that is on the water.
  const subsurface=vec3(.069,.081,.081).mul(paintwork.shimmer?shimmer.mul(fall(.5,1.4,height)).add(1):1,exp(max(side.y,0).mul(-6)),under.oneMinus());
  let color=materialColor.rgb.mul(shade).add(subsurface)
    .mul(smoothstep(2.79,2.84,p.z).mul(.47,exp(max(0,d.sub(.26)).mul(-3.6))).oneMinus(),
      smoothstep(.64,.707,side.y).mul(.269,smoothstep(-1,.58,p.z)).oneMinus());
  const sheer=p.z.mul(-.034).add(.408,pow(max(0,p.z.negate()),2).mul(.017));
  const coord=vec2(sign(p.x).negate().mul(p.z.add(.17),scale),side.y.sub(sheer).div(.45)).add(.5);
  const vinyl=objectMap(blank,coord,frame=>paint(frame).ink.vinyl.value||blank);
  const edge=max(abs(coord.x.sub(.5)),abs(coord.y.sub(.5)));
  const cover=vinyl.a.mul(step(edge,.5),step(.6,d),step(.001,scale));
  color=mix(color,vinyl.rgb,cover);

  const along=p.z.add(d.mul(.63));
  const cell=vec2(along.mul(19),side.y.mul(12));
  const seed=fract(sin(dot(floor(cell),vec2(74.7,51.9))).mul(837.89));
  const q=fract(cell).sub(.5).mul(vec2(.05263,.08333));
  const drop=length(vec2(q.x,q.y.sub(clamp(q.y,seed.mul(-.006),.002)))).sub(seed.mul(.0031));
  const meniscus=height.sub(.069).sub(sin(along.mul(11)).mul(.014)).sub(sin(along.mul(39)).mul(.005));
  const wash=fall(-.026,.056,meniscus),film=fall(.026,.32,meniscus).mul(wash.oneMinus());
  const beads=film.mul(fall(.07,.48,length(fwidth(cell))),fall(-.001,.001,drop));
  const tide=stain(side.y.sub(.084).add(aging.mul(.019)),24),rub=stain(side.y.sub(.533).sub(sin(p.z.mul(4)).mul(.056)),67).mul(pow(aging,3));
  color=color.mul(wash.mul(.086).add(film.mul(.037)).oneMinus(),
    vec3(.19,.18,.25).mul(tide,weather.add(.46)).oneMinus()).add(rub.mul(.083));
  const down=max(0,float(.66).sub(side.y));
  const streak=stain(p.z.sub(2.61).add(down.mul(.043),aging.mul(.008)),83).mul(exp(down.mul(-4.7)));
  const drain=stain(d.sub(.819).add(aging.mul(.009)),53).mul(smoothstep(2.78,2.84,p.z),fall(.225,.283,side.y),stain(side.y.sub(.23),9));
  const saddle=min(abs(p.z.add(1.12)),min(abs(p.z.sub(.31)),abs(p.z.sub(1.86))));
  const straps=step(0,p.x).mul(smoothstep(.41,.72,side.y),exp(saddle.mul(-12)),weather);
  color=color.mul(vec3(.12,.26,.41).mul(streak.add(drain),weather.mul(.66).add(.34)).add(straps.mul(.09)).oneMinus());
  // Trailer bunks dull two lanes, and silt settles in long streaks.
  const bunks=stain(d.sub(.52),17),silt=sin(p.x.mul(31).add(sin(p.z.mul(.9)).mul(2))).mul(sin(p.x.mul(83).add(p.z.mul(.7)))).mul(.5).add(.5);
  color=color.mul(vec3(.10,.13,.19).mul(under,silt.mul(.6).add(bunks.mul(.55))).oneMinus());
  const rough=mix(materialRoughness.add(cover.mul(.063)),.076,max(wash.add(beads.mul(.87)),under.mul(bunks.mul(-.3).add(.75))))
    .add(.0335,rub.mul(.146),straps.mul(.33));
  const ridge=beads.mul(.0016).add(stain(meniscus,69).mul(.0005));
  if(boatWear||runoff)return weathered(color,rough,ridge,cover,aging);
  return {color,rough,ridge};
}

// A new graph per berth would make Three rebuild four identical shaders
// on every first arrival. Only the finish type changes the expressions.
const programs=new Map();
export function finish(mat,info){
  const {finish:kind,ink,covered}=info;
  describe(mat,{ink,covered});
  // A lost device brings the painted-on shimmer back.
  const key=kind+paintwork.shimmer;
  if(!programs.has(key)){
    const nodes={};
    buildFinish(nodes,kind);
    programs.set(key,nodes);
  }
  Object.assign(mat,programs.get(key));
}

function buildFinish(mat,kind){
  const aging=sin(p.x.mul(28).add(p.z.mul(21),sin(p.y.mul(163)))).mul(.26)
    .add(.5,sin(p.y.mul(17).add(p.z.mul(47),sin(p.x.mul(61)))).mul(.24));
  const fiber=p.xy.add(p.z.mul(vec2(.37,.82))).mul(540);
  const weather=mix(fract(fract(dot(floor(fiber),vec2(.06711,.00583))).mul(52.982)),.5,
    smoothstep(.81,4,length(fwidth(fiber))));
  let color=materialColor.rgb.mul(occlusion()),rough=materialRoughness,ridge;
  switch(kind){
    case 'gelcoat':
      ({color,rough,ridge}=gelcoat(weather,aging,positionWorld.y));
      break;
    case 'metal':{
      // The welds were placed by hand on the 190's rail.
      const gap=seams().add(hull.w),aa=max(.0007,fwidth(gap).mul(.62));
      const weld=fall(aa.negate(),aa,gap),patina=stain(gap.sub(.003),140);
      // Polished tube and castings. Grain here breaks up the sun's highlight,
      // so only the heat tint and the weld itself interrupt the mirror.
      color=color.mul(patina.mul(-.24).add(1),vec3(.045,.12,.17).mul(patina).oneMinus());
      rough=rough.add(weld.mul(.119),patina.mul(.075));
      ridge=weld.mul(.0014).sub(patina.mul(.0006));
      break;
    }
    case 'vinyl':{
      const pitch=abs(fract(p.x.add(sin(p.y.mul(18)).mul(.008)).mul(20)).sub(.5));
      const stitch=fall(.01,.11,pitch).mul(fall(.012,.04,fwidth(p.x)));
      const spot=smoothstep(.82,.98,weather).mul(.22);
      color=color.mul(vec3(.99,.964,.913),spot.oneMinus().sub(stitch.mul(.115)).add(aging.mul(.044)));
      ridge=stitch.mul(-.00186).add(weather.mul(.00019));rough=rough.add(aging.mul(.16));
      break;
    }
    case 'teak':{
      // Oiled teak. Open pores are rougher and a little lower than the wood
      // between them. Both fade out before they are smaller than a pixel.
      const wood=dot(materialColor.rgb,vec3(.3,.5,.2)),open=fall(.12,.29,wood);
      ridge=wood.mul(.00045,fall(.3,1.1,length(fwidth(uv())).mul(512)));
      rough=rough.add(open.mul(.21),aging.sub(.5).mul(.07));
      // Bare wood drinks the water, so it darkens more than paint does.
      color=color.mul(mix(vec3(1),vec3(.68,.6,.53),wet));
      break;
    }
    case 'enamel':{
      // Smooth gelcoat. Keep the grime near the sole, but no fleck or relief.
      const grime=stain(p.y.sub(.33),13).mul(.29);
      color=color.mul(vec3(1,.984,.952),grime.add(.0265).oneMinus());
      ridge=float(0);rough=rough.add(aging.mul(.16));
      break;
    }
    case 'rubber':{
      const scuff=pow(max(0,aging),3).mul(smoothstep(.33,.82,weather));
      color=color.add(vec3(.052,.044,.036).mul(scuff));ridge=scuff.mul(-.00032);
      rough=rough.add(aging.mul(.14));break;
    }
    case 'liner':{
      const q=abs(p.xz.sub(vec2(0,2.05))).sub(vec2(.319,.367));
      const lid=length(max(q,0)).add(min(max(q.x,q.y),0)).sub(.064);
      const sole=fall(.001,.008,abs(p.y.sub(.308))),aa=max(.0006,fwidth(lid).mul(.65));
      const groove=sole.mul(hull.w.oneMinus(),fall(float(.004).sub(aa),aa.add(.004),abs(lid)));
      const grid=vec2(p.x.add(p.z),p.x.sub(p.z)).mul(92);
      const nonslip=sole.mul(fall(.16,.69,length(fwidth(grid))),fall(.21,.37,length(abs(fract(grid).sub(.5)))));
      color=color.mul(groove.mul(.56).add(nonslip.mul(.043)).oneMinus(),aging.mul(.084).add(.042).mul(weather).oneMinus());
      rough=rough.sub(groove.mul(.28));ridge=groove.mul(-.0036).add(nonslip.mul(.00032));
      break;
    }
    default:mat.colorNode=color;return;
  }
  const cell=p.xy.add(p.z.mul(vec2(.79,.41))).mul(68);
  const seed=fract(dot(floor(cell),vec2(.63217,.39169)));
  const lens=length(fract(cell).sub(.5)).sub(seed.mul(.146));
  const bead=fall(-.06,.06,lens).mul(fall(.28,.85,length(fwidth(cell))),wet);
  const depth=wet.mul(aging.mul(.52).add(.41));
  mat.colorNode=color.mul(depth.mul(.16).oneMinus());
  mat.roughnessNode=mix(rough,min(.116,rough),min(1,depth.add(bead)));
  mat.normalNode=raised(normalViewGeometry,ridge.add(bead.mul(.0012)));
}

// A single lookup on each box-section rail. No separate fasteners,
// reflectors or tread geometry. Only the moving trailer uses this finish.
const railWet=uniform(0).onObjectUpdate(({object})=>object.parent?.userData.runoff??0);

export function trailerFinish(m,part){
  const at=positionGeometry;
  if(part==='bunk'){
    const carpet=smoothstep(2.6,3.2,at.z);
    m.colorNode=materialColor.rgb.mul(trailerWear?carpet.mul(2.8).add(1):1,railWet.mul(carpet,.82).oneMinus());
    m.roughnessNode=mix(materialRoughness,.26,railWet.mul(carpet));
    return;
  }
  if(part==='tail'){
    const u=abs(at.x).sub(.891),v=at.y.sub(.423);
    const rim=smoothstep(.77,.94,max(abs(u).div(.076),abs(v).div(.051)));
    const rings=cos(length(vec2(u,v.mul(1.22))).mul(635)).mul(.2).add(.78);
    const lens=mix(vec3(.75,.033,.009).mul(rings),vec3(.049,.044,.04),rim);
    m.colorNode=mix(materialColor.rgb,lens,smoothstep(7.29,7.33,at.z));
    return;
  }
  const pool=railWet.mul(fall(.96,1.27,at.y),smoothstep(1.1,3.8,at.z));
  if(!trailerWear){
    m.colorNode=materialColor.rgb.mul(pool.mul(.42).oneMinus());
    m.roughnessNode=mix(materialRoughness,.106,pool);
    return;
  }
  const x=abs(at.x),z=abs(at.z.sub(4.87));
  const rail=smoothstep(.916,.933,x).mul(fall(.95,.98,x),abs(normalGeometry.x),fall(.08,.1,abs(at.y.sub(.42))));
  const print=Fn(()=>texture(beamPrint(),vec2(at.z.div(8),at.y.oneMinus().add(.13))).rgb)();
  const ink=mix(vec3(.68,.71,.74).add(print.g.sub(.72).mul(.37)),print,rail);
  const top=abs(normalGeometry.y).mul(smoothstep(.945,1,x),fall(.72,.87,z));
  const stamp=abs(sin(at.z.add(at.x).mul(84)).mul(cos(at.z.sub(at.x).mul(84))));
  const tread=smoothstep(.61,.85,stamp).mul(top,fall(.006,.04,length(fwidth(at))));
  const grip=fall(.285,.29,z).mul(smoothstep(.108,.115,z),fall(.108,.118,abs(x.sub(1.045))),top);
  const lamp=smoothstep(.22,.49,ink.r.sub(ink.b));
  // A shallow painted recess. Tilting the normal across a subpixel lip
  // breaks the reflected highlight into a dotted line as the rig moves.
  const web=fall(.015,.023,abs(at.y.sub(.418))).mul(rail,lamp.oneMinus());
  m.colorNode=ink.mul(ink,web.mul(.47).oneMinus(),grip.mul(.86).oneMinus(),pool.mul(.42).oneMinus()).add(tread.mul(.25));
  m.roughnessNode=mix(clamp(grip.mul(.45).add(.31,ink.g.sub(.7).mul(.4)),.14,.85),.106,pool);
  m.metalnessNode=materialMetalness.mul(.74,max(lamp,grip).oneMinus());
  m.normalNode=raised(normalViewGeometry,tread.mul(.0019).add(ink.g.mul(.0018)));
}
