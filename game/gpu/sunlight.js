// The sun against the sky. In a photograph of this creek the sunlit side is
// several times brighter than the shade. Performance keeps the shade open, so
// it reads on a small screen. Here the contact shade gives it form instead.
// Everything on this page is a uniform or part of the baked sky, so it costs
// nothing on the frames between two changes of light.
import {float,clamp,dot,exp,max,mix,normalize,smoothstep,vec3} from 'three/tsl';

export const balance=(warmth,twilight)=>({
  direct:1+(.32+.1*warmth)*(1-twilight),
  open:1-.36*(1-twilight)
});

// Low sun colors the haze and the undersides of the clouds on its own side of
// the sky, strongest along the horizon, and leaves the far side blue.
export function afterglow(color,{d,y,sun,warm,dark}){
  const side=dot(normalize(d.xz),normalize(sun.xz.add(1e-5))).mul(.5).add(.5);
  const low=smoothstep(.3,.02,max(sun.y,0)),reach=low.mul(warm,dark.oneMinus());
  const near=side.mul(side).toVar(),band=exp(y.mul(-3.6)).toVar();
  const bright=dot(color,vec3(.2126,.7152,.0722)).toVar();
  const ember=mix(vec3(1.5,.62,.2),vec3(1.62,.98,.42),clamp(bright.mul(.62),0,1));
  color.assign(mix(color,ember.mul(bright),clamp(near.mul(band,1.25),0,.86).mul(reach)));
  // Overhead and behind, the sky has less light left to give.
  color.mulAssign(mix(1,mix(.62,1,clamp(near.mul(.75).add(band.mul(.4)),0,1)),reach));
}
export const withGlow=clouds=>(color,sky)=>{afterglow(color,sky);return clouds?clouds(color,sky):float(0)};
