import {If,abs,cameraViewMatrix,clamp,cos,dFdx,dFdy,dot,exp,float,fract,length,max,min,mix,normalize,pow,reflect,
  select,smoothstep,sqrt,vec2,vec3,vec4} from 'three/tsl';
import {clarityRange} from '../shallows.js';
import {nightLight} from '../governor.js';
import {cloudLight} from '../sky.js';
import {stormOver,trackUnder,waterUnder,wetShade} from './air.js';
import {aerial,patrolLight} from './field.js';
import {crossing} from '../sites.js';
import {wrackSpan} from '../froth.js';
import {wrackExtent} from '../shore/cordgrass.js';
import {fall} from './shore.js';
import {bell,rotate,turn} from './ripples.js';

function exposure({shadows,canopyOrigin,sun,boat},wp){
  const height=shadows.sample(wp.xz.sub(canopyOrigin).div(2048).add(.5)).r.mul(24);
  return underBridge(fall(wp.y,wp.y.add(3.7),height).toVar(),sun,boat,wp.xz);
}

// The Dawhoo deck's shadow at the waterline. Paint above it needs the
// same answer or sunlit ripples climb a hull parked in the shade.
// The light is passed in so the water's own shader stays as short as before.
export function underBridge(sunlit,sun,boat,p){
  If(boat.y.lessThan(crossing.z+1860),()=>{
    const bridge=p.sub(vec2(crossing.x,crossing.z));
    const deck=bridge.add(sun.xz.mul(float(22).div(max(.049,sun.y))));
    const offset=abs(deck.x.add(deck.y.mul(deck.y,.000334)));
    sunlit.mulAssign(fall(535,649,abs(deck.y)).mul(.93,fall(7.2,9.1,offset)).oneMinus());
  });
  return sunlit;
}

// The projection travels with the captured image, even on frames where
// the reflection is reused. Texture coordinates start at the top.
function reflectedBank({reflected,reflection},wp,dist,{deriv,chop}){
  const proj=reflected.mul(vec4(wp,1));
  const view=cameraViewMatrix.mul(vec4(deriv.x,0,deriv.y,0)).xz;
  const reach=float(1.1).div(dist.add(.35)).add(.243);
  const uv=proj.xy.div(proj.w).mul(vec2(.5,-.5)).add(.5,view.mul(reach,vec2(-.81,-1.43)));
  const rgb=reflection.sample(clamp(uv,.002,.998)).rgb;
  return mix(rgb,vec3(dot(rgb,vec3(.23,.68,.09))),chop.mul(.235).add(.22));
}

function estuary({night,storm,clarity,sun,ripple,cloudCover},normal,{depth,metres,coast},wind,sunlit){
  const {openSea,a,b,c,e,reach,tide,windPatch,jitter}=wind;
  // Geography sets the background colour independently of storm chop.
  const sea=max(openSea,coast.mul(.7));
  const haze=clarity.oneMinus();
  const deep=mix(vec3(.033,.039,.021),vec3(.014,.029,.033),sea)
    .mul(mix(.43,1,sunlit),mix(1,nightLight?.28:.143,night));
  const pool=smoothstep(.01,haze.mul(3).add(4),depth.add(e.b.sub(.5).mul(1.65),jitter.mul(.3)));
  const mud=mix(vec3(.084,.081,.045),vec3(.128,.115,.062),a.b);
  const bed=mix(mud,vec3(.158,.146,.091).mul(b.b.mul(.52).add(.71)),coast)
    .mul(mix(1,.045,night),sunlit.mul(.59).add(.43));
  const clouds=ripple.sample(rotate(reach).mul(vec2(.031,.083)).add(vec2(tide.b,e.b).mul(.048))).b.toVar();
  const strands=smoothstep(.27,.76,clouds.mul(.62).add(tide.b.mul(.38)));
  const nearBank=fall(3,35,depth);
  const sediment=haze.mul(.16).add(.195,nearBank.mul(.15),nearBank.mul(.15).add(.23).mul(strands))
    .mul(sea.mul(.78).oneMinus());
  const flat=smoothstep(1,21,depth).mul(fall(.45,2.46,metres));
  const shoaling=flat.mul(clarity.mul(.66).add(.29),windPatch.mul(.62).add(.41),storm.mul(.51).oneMinus());
  const top=fall(.18,1.04,metres.add(e.b.sub(.5).mul(.14)));
  const silt=mix(sediment,top.mul(.42).add(.47),shoaling);
  const light=e.b.mul(.25).add(.73,a.b.mul(.10),b.b.mul(.08),c.b.sub(.5).mul(.09),dot(normal,sun).mul(.36));
  const stirred=sea.oneMinus().mul(fall(.55,3.4,metres));
  const water=mix(bed,mix(deep,bed,silt),pool).mul(light).toVar();
  If(aerial.greaterThan(.001),()=>{
    // Tidal creeks are opaque. From the air they are one olive brown body
    // with a soft tan edge and slicks tens of metres long, not a bed.
    const slow=smoothstep(.22,.78,tide.b.mul(.72).add(e.b.mul(.28)));
    const body=mix(vec3(.049,.051,.026),vec3(.066,.067,.036),slow);
    const edge=fall(.5,15,depth.add(e.b.sub(.5).mul(7),tide.b.sub(.5).mul(9)));
    const tan=mix(body,vec3(.128,.105,.060),max(edge.mul(.78),shoaling.mul(.5)));
    const shown=mix(tan,vec3(.014,.029,.033),sea.mul(.85))
      .mul(mix(.5,1,sunlit),mix(1,.12,night),c.b.sub(.5).mul(.12).add(1));
    // Under a deck the same silt turns gray and loses its warmth.
    const dull=mix(shown,vec3(dot(shown,vec3(.3,.6,.1))).mul(vec3(.62,.68,.70)),cloudCover.mul(.8));
    water.assign(mix(water,dull,aerial.mul(coast.mul(.8).oneMinus())));
  });
  return {water,clouds,sea,stirred};
}

// Use the tide-adjusted bank distance, not bottom depth. A shallow bar
// out in the Sound should never collect a band of floating cordgrass.
function cordgrass({wrack,wrackSites,wrackOrigin,night},p,{depth,coast},{reach,current,tide,e,openSea},{prop,line},dist,sea,clouds,sunlit,color){
  const uv=rotate(reach.add(vec2(tide.b,e.b).mul(.12)).sub(current.xy.mul(.06))).div(wrackSpan);
  const dx=dFdx(uv).toVar(),dy=dFdy(uv).toVar();
  If(depth.lessThan(11).and(dist.lessThan(32),sea.lessThan(1)),()=>{
    const knot=fract(uv).sub(.5);
    const site=wrackSites.sample(p.sub(wrackOrigin).div(wrackExtent).add(.5)).level(0).r;
    const bits=wrack.sample(uv).grad(dx,dy).rg.mul(mix(site,1,smoothstep(.012,.018,dot(knot,knot))));
    const fringe=coast.oneMinus().mul(openSea.oneMinus(),smoothstep(-.15,.38,depth),fall(1.5,11,depth),fall(12,32,dist));
    const cover=fringe.mul(smoothstep(.24,.65,clouds).mul(.68).add(.32),clamp(prop.add(line),0,1).oneMinus());
    const straw=vec3(.026,.016,.006).mul(bits.r).add(vec3(.47,.32,.124).mul(bits.g));
    color.addAssign(straw.mul(mix(.33,1,sunlit),mix(1,.054,night)).sub(color.mul(bits.r)).mul(cover));
  });
}

// Refract the tapered keel and iron ribs of a charted wreck. Only
// exposed steel and the two ends of the closest hull disturb the foam.
function wrecks({wreckAxis,wreckCount,wreckForm,clarity,seaLevel,storm,night},p,water,wind,{contact,crest}){
  const {deriv,jitter,b,e}=wind;
  If(wreckCount.greaterThan(0),()=>{
    for(const [i,axis] of wreckAxis.entries()){
      const r=p.sub(axis.xy),form=wreckForm[i];
      If(wreckCount.greaterThan(i).and(dot(r,r).lessThanEqual(440)),()=>{
        const exposed=form.y.lessThan(1.5),side=turn(axis.zw).negate();
        const q=r.add(deriv.mul(.57),vec2(.08,.14).mul(jitter));
        const across=dot(side,q),along=dot(q,axis.zw);
        const end=along.div(max(.01,form.x));
        const breadth=form.x.mul(.245,max(.08,end.mul(end,select(end.lessThan(0),.91,.23)).oneMinus()));
        const d=abs(vec2(across,along)).sub(vec2(breadth,form.x));
        const skin=length(max(d,vec2(0))).add(min(0,max(d.x,d.y)));
        const ribs=smoothstep(.54,.93,cos(end.mul(48)));
        const iron=fall(-.31,.29,skin.add(jitter.mul(.17)));
        const detail=ribs.mul(.46).add(.25,bell(skin.mul(3)).mul(.27));
        const vis=clamp(clarity.mul(.5).add(.72).sub(seaLevel.mul(.151)),.26,1).mul(form.z,storm.mul(.65).oneMinus());
        const light=night.mul(.76).oneMinus();
        water.assign(mix(water,vec3(.012,.024,.021).mul(light),vis.mul(iron,detail,select(exposed,.94,.76))));
        water.addAssign(vec3(.021,.017,.009).mul(vis,light,bell(skin.sub(1.4).mul(.63)),e.b));
        If(exposed,()=>{
          contact.addAssign(bell(skin.add(.16,jitter.mul(.24)).mul(2.3)).mul(crest.mul(.59).add(.18,b.b.mul(.2)),form.z));
        }).ElseIf(form.y.lessThan(2.5),()=>{
          contact.addAssign(bell(length(r).sub(.31).add(jitter.mul(.21)).mul(2)).mul(.29,form.z));
        });
      });
    }
  });
}

// Fidelity can show what the boat has under the water, within so many meters.
let beneath;
export const showBeneath=(find,within)=>{beneath=find&&{find,within}};

// Around the longest boat, and up to the tips of its rods, in metres.
const boatReach={radius:5.6,height:3.6};
export function glints(u,wp,eye,dist,bed,wind,wake,compression){
  const {sun,night,flare,vortex,boat,lifted,lightColor,cloudCover,sheen}=u;
  const {chop,deriv,c,e,rainHit}=wind;
  const normal=normalize(vec3(deriv.x.negate(),1,deriv.y.negate()));
  const ray=reflect(eye.negate(),normal);
  const grazing=clamp(dot(normal,eye),0,1).oneMinus();
  const fresnel=mix(pow(grazing,sheen.x).mul(sheen.y).add(.021),pow(grazing,sheen.z).mul(sheen.w).add(.026),chop).toVar();
  const over=stormOver(wp.xz),rain=wetShade(over),cloudMask=waterUnder(wp.xz,rain);
  const sunlit=exposure(u,wp).mul(cloudMask.oneMinus()).toVar(),mirror=reflectedBank(u,wp,dist,wind);
  // Reuse the actual hull and crew depth on nearby water. Leave the
  // ambient contact below the keel even when the sun is obscured.
  // Only a sunbeam that passes the boat on its way down can be blocked.
  const near=dot(wake.local,wake.local);
  if(cloudLight)If(near.lessThan(144).and(sunlit.greaterThan(.004)).and(lifted.lessThan(.999)),()=>{
    const toward=vec2(dot(sun.xz,boat.zw),dot(sun.xz,turn(boat.zw))),flat=max(.0001,dot(toward,toward));
    const up=clamp(dot(wake.local,toward).div(flat).negate(),0,float(boatReach.height).div(max(.05,sun.y)));
    const pass=wake.local.add(toward.mul(up));
    If(dot(pass,pass).lessThan(boatReach.radius**2),()=>{
      const fade=fall(81,144,near).mul(lifted.oneMinus());
      sunlit.mulAssign(mix(1,cloudLight.hull.r,fade));
    });
  });
  const {water,clouds,sea,stirred}=estuary(u,normal,bed,wind,sunlit);
  wrecks(u,wp.xz,water,wind,wake);
  const sheet=bed.waterColumn.x,through=float(0).toVar();
  If(sheet.lessThan(1.4).and(dist.lessThan(56)),()=>{
    const path=sheet.div(sqrt(eye.y.mul(eye.y,.5625).add(.4375)));
    const visibility=mix(mix(clarityRange.mud,clarityRange.sand,bed.coast),clarityRange.concrete,bed.waterColumn.y).mul(mix(.82,1.18,u.clarity));
    through.assign(exp(path.negate().div(visibility)).mul(fall(30,56,dist),smoothstep(.035,.16,eye.y),fall(.54,1.15,sheet)));
    fresnel.mulAssign(mix(1,smoothstep(.001,.026,sheet).mul(.96).add(.04),through));
  });
  if(beneath)If(wake.hull.lessThan(beneath.within),()=>{through.assign(max(through,beneath.find(u,wake,eye)))});
  fresnel.assign(min(1,fresnel.mul(wind.windPatch.sub(.5).mul(.42,aerial).add(1))));
  const transmission=through.mul(fresnel.oneMinus()).toVar();
  const color=mix(water.mul(through.oneMinus()),mirror,fresnel).toVar();
  // Rain also darkens the reflected sky. A passing cloud only takes
  // direct light, which the estuary and the specular lobes share.
  const dim=cloudLight?rain:cloudMask;
  if(dim)color.mulAssign(dim.mul(.44).oneMinus());
  const lip=smoothstep(.06,.43,compression).mul(normal.y.mul(.48).add(.52));
  color.addAssign(vec3(.022,.049,.039).mul(lip,e.b.add(.41),night.mul(.93).oneMinus()));
  const micro=normalize(normal.add(vec3(c.r.sub(.5),0,c.g.sub(.5)).mul(.6,wind.glass.oneMinus())));
  const sparkle=max(0,dot(sun,ray)),glint=reflect(eye.negate(),micro);
  If(flare.w.greaterThan(.001),()=>{
    const delta=flare.xyz.sub(vec3(wp.x,0,wp.z));
    const l=delta.div(max(.01,length(delta)));
    const aligned=max(0,dot(ray,l)),flash=max(0,dot(glint,l));
    const power=pow(aligned,54).mul(2.87).add(.12,pow(flash,550).mul(10));
    color.addAssign(vec3(1,.045,.014).mul(flare.w,power).div(dot(delta,delta).mul(.009).add(1)));
  });
  patrolLight?.water(wp,eye,normal,micro,e.b,color);
  const facets=max(0,dot(sun,glint));
  const spec=float(0).toVar();
  // Below 0.80^113 (~1e-11) and 0.95^1518 (~1e-34) all five specular lobes vanish.
  If(sparkle.greaterThan(.8).or(facets.greaterThan(.95)),()=>{
    spec.assign(pow(sparkle,1780).mul(1.85).add(pow(sparkle,12800).mul(31),pow(sparkle,113).mul(.038),
      pow(facets,3890).mul(21),chop.mul(pow(facets,1518),9)).mul(aerial.mul(.84).oneMinus()));
  });
  If(aerial.greaterThan(.001),()=>{
    // Glitter covers every facet slope the wind can raise (Cox and Munk).
    // Up here that is a wide, loose field of flashes, not one hot spot.
    const half=normalize(eye.add(sun)),up=max(.05,half.y.mul(half.y));
    const spread=length(u.breeze.xy).mul(.00512).add(.006);
    const lobe=exp(up.oneMinus().div(up,spread).negate());
    // Bend two unequal scales by the slower ripples to hide their repeat.
    const bend=wp.xz.add(wind.a.rg.sub(.5).mul(2.6),wind.b.rg.sub(.5).mul(1.9));
    const small=u.ripple.sample(bend.mul(vec2(.83,1.09)).add(vec2(.11,-.07).mul(u.t))).b;
    const large=u.ripple.sample(rotate(bend).mul(vec2(.31,.37)).sub(vec2(.03,.05).mul(u.t))).b;
    const flash=small.mul(.46).add(large.mul(.34),c.b.mul(.20));
    const lit=smoothstep(0,.13,flash.sub(mix(.66,.49,lobe)));
    spec.addAssign(aerial.mul(lobe,lit.mul(1.05).add(.07)));
  });
  const strength=spec.mul(sunlit,mix(1,.07,night),smoothstep(.018,.27,mirror.r.add(night.mul(.18))),trackUnder(cloudCover,over));
  color.addAssign(mix(lightColor,vec3(1),.14).mul(strength));
  cordgrass(u,wp.xz,bed,wind,wake,dist,sea,clouds,sunlit,color);
  const ao=float(1).toVar();
  If(lifted.lessThan(.999).and(near.lessThan(144)),()=>{
    let hullAo=exp(max(0,wake.hull).mul(-1.85)).mul(.63).oneMinus();
    if(!cloudLight){
      const shade=wake.local.add(vec2(dot(sun.xz,boat.zw),dot(sun.xz,turn(boat.zw))).mul(1.77));
      hullAo=hullAo.mul(bell(shade.x.mul(.71)).mul(.39,bell(shade.y.mul(.447))).oneMinus());
    }
    ao.assign(mix(hullAo,1,lifted));
  });
  color.mulAssign(ao.mul(mix(mix(.53,1,smoothstep(0,1.51,bed.depth)),1,through)));
  // The steep part of the meniscus catches a broken sliver of sky.
  if(wake.lip)color.addAssign(vec3(.16,.225,.29).mul(wake.lip.y,smoothstep(.48,.98,ray.y),night.oneMinus(),sunlit));
  color.addAssign(vec3(.081,.142,.186).mul(rainHit,night.mul(.89).oneMinus()));
  If(vortex.z.greaterThan(0),()=>{
    color.mulAssign(vortex.z.mul(.41,bell(length(wp.xz.sub(vortex.xy)).div(max(.01,vortex.w)))).oneMinus());
  });
  return {sunlit,mirror,color,normal,ray,stirred,sheet,coast:bed.coast,through,transmission};
}
