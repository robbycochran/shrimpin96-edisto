import {Fn,If,Loop,abs,exp,float,attribute,cameraPosition,clamp,cross,densityFogFactor,dFdx,dFdy,dot,fwidth,length,max,mix,
  normalize,positionGeometry,positionWorld,pow,reflect,sin,smoothstep,texture,vec2,vec3,vec4} from 'three/tsl';
import {beachSlope} from '../channel.js';
import {lighting} from '../sky.js';
import {breaker} from './waves.js';
import {span} from '../shore/strand-shade.js';
import {nightLight} from '../governor.js';
import {rillSpan} from '../rills.js';
import {aerial,cloud,exposure,growth,light,night,patrolLight,rain,sun} from './field.js';
import {link,landLight,lamplit,moonlight,skyUnder,stormOver,fullHaze,marshDepth,shoreSight,airLight} from './air.js';
import {nodePass} from './material.js';
import {fall} from './shore.js';

function ooze({wet,speckle,c,d}){
  const raw=mix(vec3(.019,.016,.014),vec3(.129,.096,.073),speckle).mul(c.mul(.91).add(.31,d.mul(.53)));
  return mix(raw,raw.mul(vec3(.48,.7,.82)).add(pow(c,6).mul(.043)),wet);
}
function mudflat({a,b,c,d,h,shell},mud){
  const wrack=smoothstep(.43,.71,a.mul(.58).add(b.mul(.42)));
  const highWater=fall(.02,.18,abs(h.sub(.23).add(b.sub(.5).mul(.31))));
  const bed=highWater.mul(wrack.add(.2)),litter=smoothstep(.56,.8,shell.mul(.7).add(d.mul(.3))).mul(bed);
  return mix(mud,mud.mul(.42),bed.mul(.46)).add(vec3(.231,.194,.145).mul(litter),
    vec3(.173,.144,.115).mul(smoothstep(.66,.84,b.mul(.27).add(c.mul(.34),d.mul(.39)))));
}
function beachStripes(sand,{p,dune,level,speckle,drift,shell,sample,a,b,c,d},relief){
  const tide=vec2(dot(p,vec2(.616,.788)),dot(p,vec2(.788,-.616)));
  const rib=sin(tide.x.mul(12.6).add(a.mul(3.8),b.mul(4.3),c.mul(1.78)));
  const wash=fall(.08,.63,level.add(b.sub(.5).mul(.19)));
  const pebble=sample(drift.mul(vec2(.068,.181)));
  const grass=smoothstep(12,27,dune.x.add(a.sub(.5).mul(6),b.sub(.5).mul(4)));
  const wrack=fall(.39,1.55,abs(dune.x.sub(9.6).add(a.sub(.5).mul(5.8),b.sub(.5).mul(1.4))));
  const weed=wrack.mul(smoothstep(.48,.78,pebble.mul(.62).add(d.mul(.24),b.mul(.14))).mul(.95).add(.16)).toVar();
  sand.mulAssign(rib.mul(relief?.03:.091,fall(1,5,length(fwidth(tide)).mul(14))).add(1,shell.sub(.5).mul(.16)));
  sand.mulAssign(mix(vec3(1),vec3(.76,.72,.71),wash));
  If(p.x.lessThan(0),()=>{
    const line=dune.x.add(a.sub(.5).mul(8),b.sub(.5).mul(1.9),c.sub(.5).mul(.47));
    const streak=sin(line.mul(1.61).add(a.mul(1.5))).mul(.54)
      .add(sin(line.mul(3.9)).mul(.3),sin(line.mul(6.5)).mul(.16));
    const dark=smoothstep(.32,.89,streak.add(pebble.mul(.42))).mul(wash);
    const ridge=fall(.09,.42,abs(line.sub(7.4)));
    sand.assign(mix(sand.mul(vec3(1.14,1.18,1.25)),vec3(.152,.149,.129),wash.mul(dark.mul(.41).add(.34))));
    sand.assign(mix(sand,vec3(.113,.081,.049),ridge.mul(smoothstep(.25,.7,pebble))));
    sand.addAssign(streak.mul(.079,fall(.5,2.1,fwidth(line))));
    weed.mulAssign(1.31);
  });
  sand.assign(mix(sand,vec3(.084,.064,.024),clamp(weed.mul(.79),0,1)));
  sand.addAssign(vec3(.19,.17,.146).mul(smoothstep(.61,.89,pebble.mul(.6).add(c.mul(.4)))));
  sand.assign(mix(sand,vec3(.203,.154,.084).mul(c.mul(.74).add(.26)),grass.mul(b.mul(.39).add(.51))));
  const path=smoothstep(1.13,1.366,dune.y.add(b.sub(.5).mul(.082)));
  sand.assign(mix(sand,vec3(.46,.387,.282).mul(speckle.mul(.6).add(.63)),path));
}

// The last five breaker samples approximate drainage without accumulating
// a screen-space history. A camera cut or pause preserves the same beach.
// Fidelity leaves some of each wave's foam on the sand. See swash.js.
let stranding;
export const strandWith=look=>{stranding=look};
function wetSand(base,{p,level,h,dune,b,c},normal,eye,cover,sandbar,fade){
  const state=link(lighting.seaState);
  If(dune.y.greaterThan(.01).and(dune.y.lessThan(1.5),sandbar.greaterThan(.08),
    level.lessThan(.43),level.greaterThan(-.23),fade.greaterThan(0)),()=>{
    const edge=dune.x.negate().sub(level.sub(h).div(beachSlope));
    const y=level.add(b.sub(.5).mul(.025),c.sub(.5).mul(.009));
    const film=float(0).toVar();
    Loop(5,({i})=>{
      const age=float(i).mul(.41);
      const crest=breaker(p,state.x.sub(age),edge,state.z,float(1)).x;
      film.assign(max(film,smoothstep(-.024,.021,crest.sub(y)).mul(exp(age.negate()))));
    });
    const area=smoothstep(-.23,-.04,level).mul(sandbar,cover.oneMinus(),fade);
    const stain=fall(.085,.33,y.add(c.sub(.5).mul(.055)));
    base.mulAssign(area.mul(max(stain.mul(.33),film.mul(.45))).oneMinus());
    const flatSand=normalize(mix(vec3(.029,1,.036),normal,.21));
    const angle=pow(clamp(dot(eye,flatSand),0,1).oneMinus(),4.3);
    const reflectance=area.mul(film,b.mul(.24).add(.63),smoothstep(-.067,-.027,level));
    const sky=mix(vec3(.13,.23,.42),link(lighting.hazeColor).mul(.48),cloud.mul(.70).add(.16));
    base.assign(mix(base,sky,reflectance.mul(angle.mul(.934).add(.096))));
    stranding?.stranded(base,{p,b,c},{t:state.x,edge,y,storm:state.z,area,light:vec3(.24,.29,.36).add(light.mul(.8))});
  });
}

// Creeks too narrow for the chart, and the marsh as it looks from the air:
// tall dark grass along every creek, short pale grass between them, a mud
// or shell margin that comes and goes along the channel, scattered wrack.
function marshTop(base,{p,dune,level,wet,sample,a,b,c},vegetation,soil,marsh,rills,eye){
  const plain=fall(.02,.1,abs(dune.y)).mul(clamp(soil.r.abs(),0,1).oneMinus());
  const rill=texture(rills,p.div(rillSpan)).r.mul(25.5).sub(3).add(b.sub(.5).mul(.5)).toVar();
  const pixel=max(length(dFdx(p)),length(dFdy(p))).toVar();
  If(aerial.greaterThan(.001),()=>{
    const broad=texture(marsh,p.yx.div(301));
    const lit=normalize(sun.xz.add(vec2(.001,0))).mul(1.3);
    const tuft=sample(p.mul(.0031)),relief=a.sub(sample(p.add(lit.mul(.42)).mul(.008)));
    const grain=tuft.mul(.26).add(a.mul(.33),sample(p.mul(.0013)).mul(.17),sample(p.mul(.021)).mul(.24));
    const d=dune.x.add(broad.r.sub(.5).mul(5),b.sub(.5).mul(1.2));
    const tall=max(fall(1,13,rill),fall(4,15,d).mul(.8));
    const inner=smoothstep(12,22,rill).mul(smoothstep(14,30,d));
    const top=vegetation.rgb.mul(grain.mul(1.75).add(.15),relief.mul(.75).add(1),mix(1,.63,tall)).toVar();
    const short=vec3(.185,.158,.083).mul(grain.mul(1.1).add(.45));
    top.assign(mix(top,short,inner.mul(broad.b.mul(.7).add(.12))));
    // Pale silt or crushed shell on the accreting reaches. A scalloped
    // dark cut where the current undermines the opposite bank.
    const silt=smoothstep(.47,.64,broad.g),margin=mix(1.1,4.3,silt);
    const shore=fall(margin.sub(1.3),margin.add(.9),d.add(tuft.sub(.5).mul(1.5)));
    const pale=mix(vec3(.108,.083,.058),vec3(.242,.196,.132),silt.mul(.8).add(c.mul(.2)));
    const mud=pale.mul(grain.mul(.95).add(.5),mix(1,.47,wet),smoothstep(-1,3,d).mul(.42).add(.58));
    top.assign(mix(top,mud,shore));
    const wrack=smoothstep(.63,.71,sample(p.mul(.0023)).mul(.42).add(a.mul(.16),broad.b.mul(.42)))
      .mul(smoothstep(4,6,d),fall(8,11,d));
    top.assign(mix(top,vec3(.40,.325,.195).mul(grain.mul(.8).add(.6)),wrack.mul(.8)));
    base.assign(mix(base,top,aerial.mul(plain)));
  });
  // Near the horizon one pixel spans many creeks. Let them fade out there
  // instead of averaging mud over grass that has none.
  const feather=clamp(pixel.mul(.7),.3,1.6),distinct=fall(2.5,9,pixel);
  const cut=fall(feather.negate(),feather,rill).mul(plain,distinct,smoothstep(.3,2.5,dune.x)).toVar();
  If(cut.greaterThan(.004),()=>{
    const deep=clamp(rill.negate().mul(.62),0,1);
    const silt=mix(vec3(.098,.077,.055),vec3(.262,.207,.134),smoothstep(.1,.75,deep))
      .mul(c.mul(.35).add(.8));
    // The bed falls away from the sod. The tide fills it from the middle.
    const flood=fall(-.05,.09,level.sub(.31).sub(deep.mul(.52)).add(b.sub(.5).mul(.06)));
    const glance=pow(clamp(eye.y,0,1).oneMinus(),3).mul(.8).add(.06);
    const sky=mix(vec3(.21,.33,.50),link(lighting.hazeColor),cloud.mul(.6).add(.2));
    const water=mix(vec3(.062,.058,.036),sky,glance);
    base.assign(mix(base,mix(silt,water,flood),cut));
  });
  return cut;
}

// The mesh moves with the tide. Use local elevation for plant cover and
// oyster lines, world elevation for water, darkened mud and specular light.
// Fidelity passes in its wet mud and the relief of its sand.
export function island(marsh,contact,noise,rills,exposedMud,sandRelief){
  // The sky haze replaces scene fog on the ground.
  const mat=nodePass({fog:!fullHaze});
  const origin=link({value:contact.origin});
  mat.fragmentNode=Fn(()=>{
    const dune=attribute('foreshore','vec2'),soil=attribute('color','vec3');
    const p=positionGeometry.xz,h=positionGeometry.y,world=positionWorld,level=world.y;
    const sample=uv=>texture(noise,uv).r;
    const a=sample(p.mul(.008)),b=sample(p.mul(.043)),c=sample(p.mul(.214)),d=sample(p.mul(.479));
    const speckle=a.mul(.36).add(b.mul(.21),c.mul(.25),d.mul(.18));
    const wet=fall(.025,.36,level.add(b.sub(.5).mul(.118)));
    const drift=p.add(vec2(a,b).mul(.18)),shell=sample(drift.mul(vec2(.047,.087)));
    const ground={p,h,dune,level,wet,speckle,drift,shell,sample,a,b,c,d};
    const rise=smoothstep(.095,.31,h.add(b.sub(.5).mul(.08)));
    // Nothing grows on bare mud, sand or upland forest, so skip the two marsh
    // texture reads when both plant cover and aerial marsh tint are zero.
    const vegetation=vec4(0).toVar();
    If(soil.b.mul(rise).add(aerial).greaterThan(0),()=>{vegetation.assign(growth(marsh,p,h));});
    const cover=vegetation.a.mul(soil.b,rise).toVar();
    const thatch=mix(vec3(.041,.033,.018),vegetation.rgb,.46).mul(speckle.add(.26));
    const dry=smoothstep(.3,.4,h).mul(fall(.55,.94,h));
    const field=mix(thatch,vegetation.rgb.mul(speckle.mul(.78).add(.36)),dry);
    const sandbar=smoothstep(.19,.83,soil.r.add(a.sub(.5).mul(.18)));
    // Shell bars, sand, plants, the forest floor and the small creeks all
    // cover the mud. From the air the marsh has a mud margin of its own.
    const cut=clamp(soil.r.negate(),0,1);
    const bare=exposedMud&&cover.oneMinus().mul(sandbar.oneMinus(),soil.g.mul(smoothstep(.27,.68,h)).oneMinus(),
      smoothstep(-.3,-.01,dune.y),fall(.01,.3,dune.y),aerial.oneMinus(),fall(.34,.56,h.sub(cut.mul(.5))),smoothstep(-.12,-.02,level)).toVar();
    let plain=ooze(ground),base;
    if(exposedMud){
      // The wet mud hides the shells and weed, so leave them out below it.
      plain=plain.toVar();base=plain.toVar();
      const litter={...ground,shell:sample(drift.mul(vec2(.047,.087)))};
      If(bare.lessThan(1),()=>{base.assign(mix(mudflat(litter,plain),field,cover))});
    }else base=mix(mudflat(ground,plain),field,cover).toVar();
    If(dune.y.lessThan(-.01),()=>{
      const patches=vec2(dot(p,vec2(.93,-.39)),dot(p,vec2(.39,.93)));
      const bed=sample(patches.mul(vec2(.221,.67))),chip=texture(marsh,p.mul(.0181)).a;
      const white=smoothstep(.684,.83,chip.mul(.61).add(bed.mul(.26),c.mul(.13)));
      const shells=vec3(.079,.076,.069).mul(bed.mul(.85).add(.14,sample(p.mul(.764)).mul(.67)))
        .add(vec3(.45,.416,.338).mul(white));
      base.assign(mix(base,shells,smoothstep(0,.69,dune.y.negate()).mul(a.mul(.4).add(.57))));
    });
    const eye=normalize(cameraPosition.sub(world));
    const creeks=marshTop(base,ground,vegetation,soil,marsh,rills,eye);
    const floor=mix(vec3(.013,.019,.012),vec3(.118,.108,.053),b.mul(c).add(a.mul(.26)));
    base.assign(mix(base,floor,soil.g.mul(smoothstep(.27,.68,h))));
    If(sandbar.greaterThan(0),()=>{
      const row=sin(dot(p,vec2(.72,2.73)).add(a.mul(9),b.mul(1.3))).mul(.5).add(.5);
      const sand=vec3(.56,.479,.358).mul(speckle.mul(.81).add(.47,row.mul(.06))).toVar();
      If(dune.y.greaterThan(.01).and(dune.y.lessThan(1.5)),()=>{beachStripes(sand,ground,sandRelief);});
      if(sandRelief)If(sandbar.greaterThan(.01),()=>{sandRelief(sand,ground);});
      base.assign(mix(base,sand.mul(wet.mul(.52).oneMinus()),sandbar));
    });
    If(dune.y.greaterThan(1.5),()=>{
      const fiber=sample(dune.mul(vec2(.021,1))),grain=sample(dune.mul(vec2(.003,.19)));
      const bleached=smoothstep(.16,.68,grain.add(fiber.mul(.21)));
      base.assign(soil.mul(fiber.mul(.81).add(.48),mix(vec3(.31,.23,.18),vec3(1,1,1.08),bleached),
        mix(.34,1,smoothstep(0,.95,level.add(c.sub(.5).mul(.32))))));
      cover.assign(0);
    });
    const normal=normalize(cross(dFdx(world),dFdy(world)));
    const mud=exposedMud?.(ground,base,normal,eye,bare.mul(creeks.oneMinus()),plain);
    // The face of a cut bank is the mud beside it, darker and in clods.
    If(cut.greaterThan(0),()=>{
      const clod=sample(vec2(p.x.add(p.y),h.mul(1.7)).mul(.16));
      base.mulAssign(mix(float(1),clod.mul(.75).add(c.mul(.3),.08),cut));
    });
    // The wet mud is lit as a flat. This part of it stands up, and stays damp.
    if(mud){mud.facing.assign(normalize(mix(mud.facing,normal,cut)));base.mulAssign(cut.mul(mud.amount,.5).oneMinus())}
    const over=stormOver(world.xz);
    const open=landLight(world.xz,over);
    const direct=exposure(world).mul(open.sun).toVar(),fade=fall(49,76,length(cameraPosition.xz.sub(p)));
    If(dune.y.lessThan(1.5).and(fade.greaterThan(0)),()=>{
      const occlusion=texture(contact.texture,p.sub(origin).div(span).add(.5)).r.mul(fade);
      direct.mulAssign(occlusion.oneMinus());
      base.mulAssign(occlusion.mul(.23).oneMinus());
    });
    const relief=clamp(dot(mud?.facing??normal,sun).mul(.98).add(.33),.14,1);
    const swept=patrolLight?.face(world,normal).mul(base).toVar();
    const unlit=nightLight&&base.toVar();
    base.mulAssign(open.fill(skyUnder(vec3(.24,.29,.36),over)).add(direct.mul(light,relief,1.16)));
    // The film below replaces this shine, which turns to grain in the far
    // creeks where the world position runs out of digits.
    const glaze=mud?wet.mul(mud.amount.oneMinus()):wet;
    const damp=glaze.mul(wet,cover.oneMinus());
    // cover from growth() can exceed 1 on dense reeds, making damp negative;
    // guard against 0 rather than > 0 so negative sheen matches main exactly.
    If(damp.notEqual(0),()=>{
      const sheen=vec3(.69,.8,.91).mul(pow(max(0,dot(normal,eye)).oneMinus(),4));
      const shine=pow(max(0,dot(reflect(eye.negate(),normal),sun)),26);
      base.addAssign(damp.mul(sheen.mul(.038).add(light.mul(shine,direct,d.mul(.44).add(.19)))));
    });
    mud?.shine(direct);
    wetSand(base,ground,normal,eye,cover,sandbar,fade);
    const shaded=lamplit(base.mul(rain.mul(.26).oneMinus(),mix(vec3(1),moonlight(vec3(.018,.04,.106)),night)),world,unlit&&unlit.mul(vec3(3,2.95,2.6)));
    const soilColor=swept?shaded.add(swept):shaded;
    const reach=length(cameraPosition.sub(world));
    if(!fullHaze)return vec4(mix(airLight(eye.negate()),soilColor,exp(marshDepth(level,reach).negate())),1);
    const seen=shoreSight(eye.negate(),reach);
    const murk=link(lighting.murk);
    return vec4(mix(mix(airLight(eye.negate()),soilColor,seen),murk.xyz,densityFogFactor(murk.w)),1);
  })();
  return mat;
}
