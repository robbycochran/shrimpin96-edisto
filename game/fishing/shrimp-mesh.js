import * as T from 'three';
import {describe,finish,traitsOf} from '../finishes.js';
import {whiteShell,finRays,shellInside} from './shell-field.js';
import {shrimpGeometry} from './shrimp-geometry.js';

export function instances(scene,geo,mat,count){
  const result=new T.InstancedMesh(geo,mat,count);
  result.frustumCulled=false;result.receiveShadow=result.castShadow=true;
  scene.add(result);return result;
}

// The title pour and cooler share a detailed catch. At the scale of the
// cast net the same UVs and materials can use a much smaller silhouette.
// Cache the two geometries but keep transforms and counts local to each rig.
let materials,full,net,iced,plain;
// A catch on ice passes its height map so shrimp shade each other.
export function shrimpMeshes(scene,limit,level='catch',bed=null){
  const wet={vertexColors:true,side:T.DoubleSide};
  materials??=[
    describe(finish(0xffffff,.13,.02,{...wet,...whiteShell()}),{flesh:'shell',inside:shellInside()}),
    describe(finish(0xffffff,.24,.02,{...wet,map:finRays()}),{flesh:'legs'}),
    finish(0xffffff,.146,.177,wet)
  ];
  const parts=level==='net'?(net??=shrimpGeometry(true)):level==='plain'?(plain??=shrimpGeometry(true,false)):
    // On ice the long feelers are separate. See feelers.js.
    bed?(iced??=shrimpGeometry(false,false)):(full??=shrimpGeometry(false));
  const paint=bed?materials.map((m,i)=>i<2?describe(m.clone(),{...traitsOf(m),bed}):m):materials;
  return parts.map((geo,i)=>instances(scene,geo,paint[i],limit));
}
