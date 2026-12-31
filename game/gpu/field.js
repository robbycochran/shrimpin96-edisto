import {abs,cameraPosition,fract,sin,clamp,dot,float,fwidth,max,mix,select,smoothstep,texture,uniform,vec2,vec3,vec4} from 'three/tsl';
import {lighting} from '../sky.js';
import {link,cloudDrift} from './air.js';
import {fall} from './shore.js';
import {look} from '../governor.js';

// One while Fidelity matches its leaves and grass to photographs of this creek.
// It waits at zero until fidelity.js knows this start may have its looks.
export const truer=look('foliage')?uniform(0):null;

export const sun=link(lighting.sun),light=link(lighting.lightColor),night=link(lighting.night);
export const rain=link(lighting.rain),wind=rain.add(link(lighting.gusts)),cloud=link(lighting.cloudCover);
export const marshWind=link(lighting.marshWind);
// The pursuit boom lifts the lens from 15 to 72 m, where the marsh is seen
// from above. The helm and the ordinary chase view never reach 7 m unless
// the skipper tips the orbit up.
export const aerial=smoothstep(7,15,cameraPosition.y);
// Fidelity's patrol boat lights the banks and the water. See patrol-lights.js.
export let patrolLight;
export const patrolWith=made=>{patrolLight=made};
const season=link(lighting.marshSeason);
// Fidelity can swap the even bands for uneven gusts. See gusts.js.
let uneven;
export const gustWith=fn=>{uneven=fn};
export function windPulse(p){
  if(uneven)return marshWind.z.mul(uneven(p));
  const q=p.sub(cloudDrift.xy.mul(3.8));
  const lane=dot(q,vec2(.044,.081)).add(sin(dot(q,vec2(.29,-.18))).mul(.074));
  return marshWind.z.mul(smoothstep(.18,.47,abs(fract(lane).sub(.5))));
}
// Grass laid over by a puff turns its pale side up, which is how a gust shows
// from a boat. The lulls between puffs darken with the strength of the wind, so
// still air and reduced motion leave the grass its own color. Only the uneven
// gusts add any of this, so the plain shader stays as is.
export const gustReach=k=>uneven?k*1.6:k;
export const gustSheen=(tint,pulse,y)=>uneven?tint.mul(mix(
  mix(vec3(1),vec3(.8,.8,.83),marshWind.z),vec3(1.62,1.58,1.38),pulse.mul(y.mul(.75).add(.25)))):tint;
// How far a blade's tip sinks as it leans, as a share of its height. The longer
// reach needs a deeper drop, or the blade stretches by a fifth. Stiff needlerush
// leans less than the pulse asks, so it sinks less too.
export const gustDrop=(pulse,lean=pulse)=>uneven?lean.mul(lean,.44):pulse.mul(.14);
const origin=link(lighting.canopyOrigin);
export function exposure(p){
  const roof=texture(lighting.shadows.value,p.xz.sub(origin).div(2048).add(.5)).r.mul(24);
  return fall(p.y,p.y.add(3.7),roof);
}

// Black needlerush holds the slightly higher ground in dark, gray stands.
const stands=(n,tide)=>smoothstep(.56,.70,tide.r.mul(.7).add(n.g.mul(.3)));

// Match the patch colors from several hundred metres out to the last
// few feet where we replace the grass cards with individual blades. Pass an
// object to learn how much of the patch is needlerush, in Fidelity only.
export function growth(marsh,p,y,found={}){
  const n=texture(marsh,p.div(128));
  const tide=texture(marsh,vec2(p.x.add(p.y.mul(.39)),p.y.sub(p.x.mul(.21))).div(387));
  const green=smoothstep(.30,.77,n.g.mul(.68).add(tide.g.mul(.36)).sub(n.r.mul(.055)));
  const bank=smoothstep(-.077,.168,y.add(n.r.sub(.48).mul(.27)));
  const h=bank.mul(smoothstep(-.12,.27,n.r),n.r.mul(.39).add(.72,tide.r.mul(.16)));
  const shade=mix(.49,1.11,n.b).mul(tide.b.mul(.44).add(.76),mix(1,.52,smoothstep(.63,1.46,y)));
  // Standing cordgrass is pale straw with green at its foot, not orange.
  const tan=(was,now)=>truer?mix(was,now,truer):was;
  const dry=mix(tan(vec3(.282,.158,.041),vec3(.235,.185,.062)),tan(vec3(.53,.352,.106),vec3(.52,.432,.17)),n.b);
  const olive=mix(vec3(.085,.105,.035),tan(vec3(.276,.265,.065),vec3(.27,.3,.085)),n.r);
  const grass=mix(dry,olive,mix(green,.93,fall(.075,.47,y).mul(.69))).mul(shade);
  // From the water the same stands show as from the air, clear of the wet edge.
  const rush=stands(n,tide);
  found.rush=truer?rush.mul(smoothstep(.12,.4,y),truer).toVar():null;
  const low=found.rush?mix(grass,mix(vec3(.062,.06,.036),vec3(.15,.138,.078),n.b).mul(shade),found.rush.mul(.85)):grass;
  // From the air whole stands show: straw, gold and olive, by season.
  const lush=clamp(season.mul(1.2).sub(.24).add(tide.g.sub(.5).mul(1.1),n.g.sub(.5).mul(.7)),0,1);
  const straw=mix(vec3(.186,.145,.070),vec3(.305,.236,.098),n.b);
  const leaf=mix(vec3(.074,.086,.031),vec3(.182,.178,.058),n.r);
  const high=mix(mix(straw,leaf,lush).mul(tide.b.mul(.62).add(.70)),vec3(.088,.080,.047),rush.mul(.72));
  return vec4(mix(low,high,aerial),h);
}

export function leafCoverage(alpha,cut,multisample=false){
  const w=clamp(fwidth(alpha).mul(.62),.10,.43);
  const mask=smoothstep(max(.021,float(cut).sub(w)),float(cut).add(w),alpha);
  return multisample?mask:select(mask.lessThan(.1),0,mix(.21,1,mask));
}
