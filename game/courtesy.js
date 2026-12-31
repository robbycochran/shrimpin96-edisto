import * as T from 'three';
import {moulds,hullProfile} from './hull.js';
import {hulls} from './boats.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// A lit strip under each inwale, for as long as the cockpit is wide. The bake
// in scripts/bake-strips.mjs starts its rays on this same line, so the glow
// and the lamp cannot drift apart.
export function stripOn(id){
  const {stations}=moulds[id],wide=Math.max(...stations.map(row=>row[6])),stern=Math.max(...stations.map(row=>row[0]));
  return stations.filter(([z,,,,,,opening])=>opening>.6*wide&&z<stern-.6)
    .map(row=>hullProfile(row,moulds[id]).inside[1]).map(([x,y,z])=>[x-.016,y-.012,z]);
}
export const stripColor=new T.Color(1,.62,.3);
// The bakes are stacked in this order.
export const layers=hulls;
// Boat coordinates of the first cell, the spacing and the number of cells.
export const grid={from:[-1.05,.306,-2.52],step:[.1,.1,.117],size:[22,14,47]};

// One pair for each hull. fitBoat shows the pair that belongs.
export function deckStrips(material){
  return layers.map(id=>{
    const line=stripOn(id);
    const sides=[-1,1].map(s=>new T.TubeGeometry(new T.CatmullRomCurve3(line.map(([x,y,z])=>new T.Vector3(x*s,y,z))),48,.007,5));
    const lamp=new T.Mesh(mergeGeometries(sides),material);
    lamp.name='Deck strips';lamp.userData.only=id;
    return lamp;
  });
}
