// A sea-level view through spherical shells. Distances are in km.
// The view table stores radiance before tone mapping. It has more samples
// at grazing angles and near the sun. The last row stores the direct beam
// at different altitudes for the cloud lighting pass.
import {DataTexture,DataUtils,HalfFloatType,LinearFilter,RGBAFormat} from 'three';
import {ease} from './marsh-weather.js';

const earth=6371,air=8,dust=1.2;
const rayleigh=[.0058,.0135,.0331],aerosol=.012;
const width=20,rows=36,steps=18;
const pixels=new Uint16Array(width*(rows+1)*4);
export const atmosphere=new DataTexture(pixels,width,rows+1,RGBAFormat,HalfFloatType);
atmosphere.minFilter=atmosphere.magFilter=LinearFilter;
const write=(x,y,c,value)=>{
  pixels[(x+y*width)*4+c]=DataUtils.toHalfFloat(value);
};

// Approximate the remaining exponential column. At the horizon the ray
// curves away from the surface, so a horizontal path has finite depth.
function column(h,mu,H){
  const u=Math.abs(mu)*.5;
  const outward=H*Math.exp(-h/H)/(u+Math.sqrt(u*u+2*H/(Math.PI*earth)));
  if(mu>=0)return outward;
  const tangent=h-earth*mu*mu*.5;
  return Math.sqrt(2*Math.PI*earth*H)*Math.exp(-Math.max(0,tangent)/H)-outward;
}
export function beam(h,mu,out){
  const disc=ease(-.0047,.0047,mu+Math.sqrt(2*h/earth));
  const gas=column(h,mu,air),haze=column(h,mu,dust)*aerosol;
  for(let c=0;c<3;c++)out[c]=disc*Math.exp(-rayleigh[c]*gas-haze);
  return out;
}

const light=[0,0,0],sum=[0,0,0];
// Integrate once at sky refresh, independent of the screen and cube sizes.
// The observer's path is the same at every bearing for a given elevation.
export function updateAir(degrees){
  const elevation=Math.sin(degrees*Math.PI/180);
  const exposure=12.5+6*(1-ease(0,.32,elevation));
  // By day, thin the glow around the sun and bring back the green the
  // evening tint takes out. A winter noon would otherwise turn lavender.
  const day=ease(12,34,degrees),glow=.9*(1-.72*day),tint=[.97-.27*day,.80+.04*day,1];
  for(let row=0;row<rows;row++){
    const y=(row/(rows-1))**2;
    const far=120/(y+Math.sqrt(y*y+120/earth));
    for(let i=0;i<width;i++){
      // Angular separation is represented by chord length to keep good
      // precision around the aerosol lobe without an inverse cosine.
      const mu=1-2*(i/(width-1))**2;
      const phaseR=.05968*(1+mu*mu);
      const g=.76,phaseM=.07958*(1-g*g)/(1+g*g-2*g*mu)**1.5;
      sum.fill(0);
      let gas=0,mist=0;
      for(let k=0;k<steps;k++){
        const mid=(k+.5)/steps,s=far*mid*mid,ds=2*far*mid/steps;
        const h=s*(y+s/(2*earth));
        const dr=ds*Math.exp(-h/air),dm=ds*Math.exp(-h/dust)*aerosol;
        beam(h,(earth*elevation+s*mu)/(earth+h),light);
        for(let c=0;c<3;c++){
          const beta=rayleigh[c];
          const view=Math.exp(-(gas+.5*dr)*beta-mist-.5*dm);
          sum[c]+=view*light[c]*(dr*beta*phaseR+dm*glow*phaseM);
        }
        gas+=dr;mist+=dm;
      }
      // Diffuse fill stands in for higher scattering orders. It persists
      // after the sun sets, until the game's night sky takes over.
      const fill=(.43+.57*ease(-.08,.22,elevation))*(1+.55*(1-y));
      for(let c=0;c<3;c++)write(i,row,c,sum[c]*exposure*tint[c]+fill*[.016,.048,.135][c]);
    }
  }
  for(let i=0;i<width;i++){
    beam(8*i/(width-1),elevation,light);
    for(let c=0;c<3;c++)write(i,rows,c,light[c]);
  }
  atmosphere.needsUpdate=true;
}
export const table={width,rows};
