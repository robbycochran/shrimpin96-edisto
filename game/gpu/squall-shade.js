// The storm's shadow for Fidelity. The rain band already has a place on the
// chart. Slide its outline away from the sun, break up its rim into cloud
// shadows a few hundred metres across, and the water, marsh, trees and hull
// all read the same patches. They ride with the storm, so the shade crosses
// the Sound ahead of the rain and the openings between travel with it.
import {Fn,If,dot,length,max,min,positionWorld,sin,smoothstep,vec2,vertexStage} from 'three/tsl';
import {Vector2,Vector3,Vector4} from 'three';
import {along,across,smooth} from '../squall.js';
import {link} from './air.js';

// Metres and storm radii. solid is where the cover starts to break up, and
// edge where the last patch ends. Rain falls inside about one radius.
export const shape={ceiling:308,reach:400,solid:.6,edge:1.9,soft:.2};
// What the overcast at the boat already takes from every surface's sun.
const overcast=.76,hullOvercast=.94,blocked=.8;
// A bank still in the sun, seen from under the rain, gets some light back.
const regain=.9;

// Center and radii. Then the strength, the sun a patch takes, and the share
// of the sun the overcast has left. Last, the light a building has here at the
// boat and the share of its patch the water shows.
const slots={band:{value:new Vector4(0,0,1,1)},shade:{value:new Vector3(0,0,1)},here:{value:new Vector2(1,0)}};
const band=link(slots.band),shade=link(slots.shade),here=link(slots.here);

// How much cloud stands over a point, zero to one. u runs along the front and
// v the way it travels, both in metres from its center.
export const cloudAt=Fn(([p])=>{
  const d=p.sub(band.xy),u=dot(d,vec2(along,across)),v=dot(d,vec2(across,-along));
  const cover=smoothstep(shape.solid,shape.edge,length(vec2(u,v).div(band.zw))).oneMinus();
  const bank=sin(v.mul(.019).add(sin(u.mul(.0085)).mul(1.3))).mul(.27)
    .add(sin(u.mul(.0173).add(sin(v.mul(.0137).add(2)).mul(1.1))).mul(.17),sin(dot(vec2(u,v),vec2(.041,.057))).mul(.06),.5);
  return smoothstep(0,shape.soft,cover.mul(1+shape.soft).sub(bank));
});
export function cloudOver(x,z,{x:cx,y:cz,z:width,w:depth}){
  const dx=x-cx,dz=z-cz,u=dx*along+dz*across,v=dx*across-dz*along;
  const cover=1-smooth(shape.solid,shape.edge,Math.hypot(u/width,v/depth));
  const bank=.5+.27*Math.sin(.019*v+1.3*Math.sin(.0085*u))+.17*Math.sin(.0173*u+1.1*Math.sin(.0137*v+2))+.06*Math.sin(.041*u+.057*v);
  return smooth(0,shape.soft,cover*(1+shape.soft)-bank);
}

// x is the shade to add to the direct sun, below zero for a sunny bank seen
// from under the storm. y is the cloud itself. A clear day skips all of it.
export const squallShade=p=>Fn(()=>{
  const out=vec2(0).toVar();
  If(shade.x.greaterThan(.001),()=>{
    const cloud=cloudAt(p).mul(shade.x).toVar();
    out.assign(vec2(max(-regain,cloud.mul(shade.y).oneMinus().div(shade.z).oneMinus()),cloud));
  });
  return out;
})().toVar();
// Cloud ahead of the boat takes skylight too. Under it, the overcast has.
export const skylight=over=>max(0,over.x).mul(.16).oneMinus();
// The water has no overcast of its own, so it stays dark through the rain.
export const waterShade=over=>over.y.mul(here.y);
// Houses and docks take their sun from the boat's. Correct it for where they
// stand. A shadow this wide needs no more than their corners.
const wall=.62;
export const buildingLight=color=>color.mul(vertexStage(squallShade(positionWorld.xz).x.mul(-wall).add(1).mul(here.x)));
// The sun's track goes out under each patch, whatever the sky at the boat does.
export const sunTrack=(over,cover)=>min(1,cover.oneMinus().mul(shade.x.oneMinus()).add(shade.x.sub(over.y)));

// Set the storm for this frame and give back the shade on the hull. Moving
// shade is left out for reduced motion, as the drifting clouds are.
export function followSquall({cell,cover},boat,sun,still){
  const strength=cell&&!still?smooth(0,.69,cell.power)*smooth(-.05,.09,sun.y):0;
  if(strength<.001){slots.shade.value.set(0,0,1);slots.here.value.set(1,0);return 0}
  const flat=Math.hypot(sun.x,sun.z),slide=Math.min(shape.reach,shape.ceiling*flat/Math.max(.025,sun.y))/Math.max(.001,flat);
  slots.band.value.set(cell.x-sun.x*slide,cell.z-sun.z*slide,cell.width,cell.depth);
  // Hand over to the overcast as it reaches the boat. Taking the light twice
  // would leave everything too dark, and too little would flash halfway in.
  const taken=blocked+(overcast-blocked)*cover;
  slots.shade.value.set(strength,taken,1-overcast*cover);
  const light=1-blocked*strength*cloudOver(boat.x,boat.z,slots.band.value);
  const over=Math.max(0,1-light/(1-hullOvercast*cover));
  slots.here.value.set(1/(1-wall*over),.6-.1*cover);
  return over;
}
export const squall={shade:squallShade,skylight,water:waterShade,building:buildingLight,track:sunTrack};
