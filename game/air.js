import * as T from 'three';

// The coast's shared aerial perspective. Terrain, trees, the horizon and
// water already blend toward this air; props built with finish() use it
// too, so a shed and the pines beside it haze, warm toward a low sun and
// thicken in rain together. No imports beyond three, so any module can use
// it at load time.
export const sunshine=new T.Vector3();
export const air={
  sun:{value:sunshine},warmth:{value:1},night:{value:0},
  cloudCover:{value:0},rain:{value:0},propScatter:{value:0},
  hazeColor:{value:new T.Color()},lightColor:{value:new T.Color()}
};
// Props built with finish() ask for this air. The shared materials read
// the mark and blend toward the same haze as the trees beside them. It is
// stored per object: a dissolve fork made with Object.create inherits it.
const mark=Symbol('hazed');
export const isHazed=material=>mark in material;
export function hazed(material){
  material[mark]=true;
  return material;
}
// True for a material that asked for the air itself, not through a fork.
export const ownAir=material=>Object.hasOwn(material,mark);
