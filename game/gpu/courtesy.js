// The strips under the inwales, read back from their bake. The cockpit and
// whoever stands in it share one lookup, so no lamp is added to the scene.
import * as T from 'three/webgpu';
import {abs,clamp,diffuseColor,dot,faceDirection,length,max,mat3,normalize,normalLocal,normalWorld,positionGeometry,positionLocal,
  positionWorld,smoothstep,step,texture3D,uniform,vec3,vec4} from 'three/tsl';
import {stripBake,stripPeak} from '../deck-strips.js';
import {hullOf} from '../boats.js';
import {deckStrips,grid,layers,stripColor} from '../courtesy.js';
import {traitsOf} from '../finishes.js';
import {lighting} from '../sky.js';
import {fall} from './shore.js';
import {link} from './air.js';

const [nx,ny,nz]=grid.size;
const cells=new T.Data3DTexture(Uint8Array.from(atob(stripBake),c=>c.charCodeAt(0)),nx,ny,nz*layers.length);
cells.minFilter=cells.magFilter=T.LinearFilter;
cells.needsUpdate=true;

// The crew and loose gear move on their own, so take them from the world to
// the player's boat. A deck is already in boat coordinates.
let ours;
const aboard=uniform(new T.Matrix4()).onRenderUpdate(()=>ours&&aboard.value.copy(ours.matrixWorld).invert());
const place=id=>Math.max(0,layers.indexOf(id))*nz;
const own=uniform(0).onRenderUpdate(()=>ours?place(hullOf(ours)):0);
const theirs=uniform(0).setName('deckLayer').onObjectUpdate(({material,object})=>
  place((traitsOf(material)??traitsOf(object.material))?.covered?.hull?.id??'190'));
// The glow, the strips and the overhead lamp in sky.js all follow the night of
// the picture being drawn, which the title film changes from shot to shot.
const level=smoothstep(.02,.4,link(lighting.night)).mul(link(lighting.deckStrips)),tint=uniform(stripColor).mul(level);

function stripLight(mounted){
  // Some mouldings are wound inward and drawn from both sides.
  const n=normalize(mounted?normalLocal.mul(faceDirection):mat3(aboard).mul(normalWorld));
  const p=mounted?positionGeometry:aboard.mul(vec4(positionWorld,1)).xyz;
  // Read half a cell off the surface, clear of the dark inside it.
  const q=p.add(n.mul(.05)),d=abs(p.x);
  const at=clamp(q.sub(vec3(...grid.from)).div(vec3(...grid.step)),0,vec3(nx-1,ny-1,nz-1));
  const cell=texture3D(cells,at.add(vec3(.5,.5,(mounted?theirs:own).add(.5))).div(vec3(nx,ny,nz*layers.length)));
  const way=cell.yzw.mul(2).sub(1);
  // The part with a clear direction shades like a lamp. The rest is bounce.
  const lit=max(0,dot(way,n)).add(length(way).oneMinus().mul(.3));
  const inside=fall(1.06,1.17,d).mul(fall(1.5,2.1,p.y),smoothstep(-2.9,-2.4,p.z),fall(2.75,2.95,p.z));
  return tint.mul(cell.x.mul(cell.x).mul(stripPeak,lit,inside,.085));
}

// Deck, crew and cooler. The rest keeps what is left of the overhead lamp.
export function courtesy(m,info,source){
  const mounted=source.userData.deck&&info?.covered,gear=source.name===chest;
  if(!mounted&&!gear&&!info?.clothBounce&&!info?.print&&info?.skin!=='face')return;
  const build=m.setupLightingModel,strips=stripLight(!!mounted).mul(gear?.25:1);
  m.setupLightingModel=function(shader){
    const model=build.call(this,shader),fill=model.indirect.bind(model);
    model.indirect=builder=>{
      fill(builder);
      builder.context.reflectedLight.indirectDiffuse.addAssign(diffuseColor.rgb.mul(strips));
    };
    return model;
  };
}
export const chest='Port cooler';

// The strips themselves, on the player's boat and on every copy of it. By day
// they shrink to nothing. A hidden material would miss the warm-up and build
// its program in the first frame after sunset.
const paint=new T.MeshBasicNodeMaterial({name:'Deck strips',toneMapped:false});
paint.colorNode=tint;
paint.positionNode=positionLocal.mul(step(.001,level));
export function fitStrips(model){
  ours=model;
  lighting.deckStrips.value=1;
  for(const lamp of deckStrips(paint)){
    lamp.visible=lamp.userData.only===hullOf(model);
    model.add(lamp);
  }
}
