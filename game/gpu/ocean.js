import {NodeMaterial} from 'three/webgpu';
import {Fn,If,cameraPosition,length,max,mix,positionWorld,smoothstep,texture,uniform,vec3,vec4} from 'three/tsl';
import {airLight,fullHaze,lamplit,link,marshDepth,sheeted,shoreSight,skyFloor} from './air.js';
import {makeFluid} from './fluid.js';
import {trailPort,sheets} from './wash.js';
import {fall} from './shore.js';
import {oceanMesh,soundings} from './sea-mesh.js';
import {windField} from './ripples.js';
import {vesselField} from './breakers.js';
import {glints} from './glints.js';
import {bowLight,bubbles,incidents,baitSpot} from './signals.js';

// Fidelity stretches the dock lamps over the waves here. See lamp-tracks.js.
let tracks,plankton,waterline,floatRipples;
export const tracksWith=look=>{tracks=look};
export const planktonWith=look=>{plankton=look};
export function contactsWith(hull,floats){
  waterline=hull||null;floatRipples=floats||null;
}

// The simulation owns these slots. Bind scalar and vector changes at draw
// time. Rebind moving texture targets only after the final grid substep.
function material(slots){
  // Rebuilding after a device loss leaves out the Fidelity functions
  // even if the original water inputs are still present.
  const u={
    get waterline(){return this.widths&&waterline},
    get floatRipples(){return this.floats&&floatRipples}
  };
  for(const [name,slot] of Object.entries(slots)){
    const value=slot.value;
    if(value==null)continue;
    u[name]=Array.isArray(value)&&!slot.packed?value.map(v=>uniform(v)):value.isTexture?texture(value):link(slot);
  }
  const mat=new NodeMaterial();
  mat.name='Edisto water';
  mat.fog=false;
  const {position,slope,compression,waterColumn}=oceanMesh(u);
  mat.positionNode=position;
  mat.fragmentNode=Fn(()=>{
    const wp=positionWorld,p=wp.xz;
    const delta=cameraPosition.sub(wp),dist=length(delta),eye=delta.div(max(.0001,dist));
    const bed={...soundings(u,p),waterColumn};
    const wind=windField(u,p,dist,slope,bed);
    const bloom=plankton?.();
    const wake=vesselField(u,wp,bed,wind,compression,bloom);
    const light=glints(u,wp,eye,dist,bed,wind,wake,compression);
    // Look through just the surface near a swimming animal. In deep
    // water the background under it is the floor of the sky cube. Cancel
    // that same light so the water beside a flipper keeps its colour.
    If(wind.swimmer.greaterThan(0).and(light.sheet.greaterThan(1.4),dist.lessThan(36)),()=>{
      const amount=wind.swimmer.mul(smoothstep(.18,.83,eye.y),fall(21,36,dist),
        light.transmission.oneMinus(),u.clarity.mul(.32).add(.81)).toVar();
      light.transmission.addAssign(amount);
      light.color.subAssign(skyFloor(u.night).mul(amount));
    });
    tracks?.(wp,eye,dist,wind,light.color);
    bowLight(u,p,wind,light);
    const froth=bubbles(u,p,wind,wake,light,wp,bloom?.push),{foam}=froth;
    incidents(u,wp,wind,light);
    light.color.assign(lamplit(light.color,wp,vec3(.61,.66,.5).mul(wind.e.b.mul(.16).add(.05,foam.mul(.9)))));
    bloom?.light(u,p,dist,wind,wake,froth,light.color);
    baitSpot(u,p,bed.metres,wind.jitter,foam,light.color);
    const rain=smoothstep(.04,.7,u.frontStrength).mul(fall(.43,.94,u.cloudCover));
    const away=airLight(eye.negate()),haze=sheeted()?away:mix(away,light.mirror,rain.mul(.94));
    let seen;
    if(sheeted())seen=shoreSight(eye.negate(),dist);
    else if(fullHaze){
      // Rain closes in on open water sooner than it hides the taller shore.
      const storm=smoothstep(68,526,dist).mul(.94).oneMinus().div(marshDepth(wp.y,dist).add(1));
      seen=mix(shoreSight(eye.negate(),dist),storm,u.cloudCover);
    }else{
      const fade=mix(smoothstep(300,970,dist).mul(.76),smoothstep(68,526,dist).mul(.94),u.cloudCover);
      seen=fade.oneMinus().div(marshDepth(wp.y,dist).add(1));
    }
    const opacity=max(.015,light.transmission.oneMinus());
    return vec4(mix(haze,light.color,seen).div(opacity),opacity);
  })();
  return {mat,sync(){
    u.fluid.value=slots.fluid.value;
    u.momentum.value=slots.momentum.value;
    u.shadows.value=slots.shadows.value;
  }};
}

export const ocean={...trailPort,sheets,makeFluid,material};
