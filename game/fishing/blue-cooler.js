import {Group,MeshStandardMaterial} from 'three';
import {batch,box,finish,pipe,rod} from '../shapes.js';

// Batch once, on approach. The two scenes share the same geometry.
let model;
export function blueCooler(closeUp=false){
  model??=buildCooler();
  const copy=model.clone();
  // At the pickup camera's 900 m distance, the world's atmospheric
  // haze would bleach out the blue plastic and the empty screw holes.
  if(closeUp)copy.children[0].material=new MeshStandardMaterial({vertexColors:true,roughness:.64});
  return copy;
}

function buildCooler(){
  const body=new Group(),blue=finish(0x0656dc),white=finish(0xfff9e6);
  const dark=finish(0x11263d),steel=finish(0xa9bdc5);
  body.name='Blue cooler';
  box(body,blue,0,.17,0,2.4,1.12,1.29,.12);
  box(body,white,0,.69,0,2.43,.11,1.32,.047);
  box(body,dark,0,.75,0,2.25,.04,1.16);
  for(const side of [-1,1]){
    const x=side*1.24;
    box(body,blue,x,.52,0,.13,.2,.74,.04);
    pipe(body,white,[[x,.54,-.28],[x*1.075,.23,-.29],[x*1.075,.23,.29],[x,.54,.28]],.054,10);
  }
  // The left hinge still holds. A lifted corner, torn strap and bare
  // screw holes on the approaching side show where its mate pulled out.
  box(body,white,0,.986,-.04,2.5,.25,1.38,.085).rotation.z=.142;
  box(body,dark,-.81,.66,.666,.32,.43,.066);
  rod(body,steel,[-1.01,.77,.709],[-.61,.77,.709],.066);
  box(body,dark,.81,1.056,.63,.25,.14,.07).rotation.z=.142;
  for(const x of [.71,.91])rod(body,dark,[x,.53,.64],[x,.53,.66],.055);
  box(body,white,0,.43,-.65,.43,.21,.04,.016);
  return batch(body,{palette:true});
}
