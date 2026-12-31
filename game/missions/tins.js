import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {mesh,paint,batch,finish} from '../shapes.js';

// These are the untouched package fronts. Map the ink area directly onto
// two half-cylinders, compensating for the original camera's downward angle.
// Columns: texture, half-width, top, bottom and perspective bow at the edge.
const labels=[
  ['original',.366,.212,.925,.052],['baked',.38,.202,.94,.052],
  ['barbeque',.367,.212,.925,.052],['chilee',.377,.189,.946,.046],
  ['hickory',.379,.202,.94,.051]
];
export const flavors=['Original','Baked','Barbeque','Chilee','Smoked Hickory','Zestee',
  'Carolina Gold','Ghost Pepper','Lowcountry Boil'];
export const vintage=flavors.indexOf('Zestee'),specials=vintage+1;
const wrappers=[],bands=[],printed=finish(0xffffff,.46,.04);
let shell,band;
const metal=finish(0xc6c8c4,.28,.72),rim=finish(0xf3ede0,.2,.78);
const patina=finish(0x67615a,.45,.56);

function wrap(g){
  return mergeGeometries([g,g.clone().rotateY(Math.PI)]);
}
function label(i){
  const map=new T.TextureLoader().load('labels/'+labels[i][0]+'.jpg');
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const [,width,top,bottom,bow]=labels[i];
  const geometry=new T.CylinderGeometry(.35,.35,.69,32,4,true,-Math.PI/2,Math.PI);
  const attr=geometry.attributes.uv;
  for(let j=0;j<attr.count;j++){
    const u=attr.getX(j),v=attr.getY(j);
    // Use two open halves so the seam does not interpolate across the logo.
    const theta=(u-.5)*Math.PI;
    attr.setXY(j,.5+width*Math.sin(theta),1-(bottom+(top-bottom)*v-bow*(1-Math.cos(theta))));
  }
  const material=printed.clone();material.map=map;
  return {geometry:wrap(geometry),material};
}

function specialBand(id){
  // Game-only dock specials have a second paper label over the Original tin.
  const color=id===vintage?'#8e1427':['#d49515','#7f2126','#13696a'][id-specials];
  const map=paint(512,136,c=>{
    c.fillStyle='#ffe8b8';c.fillRect(0,0,512,136);
    c.fillStyle=color;c.fillRect(0,6,512,124);
    c.fillStyle='#221d19';c.fillRect(0,10,512,35);
    c.fillStyle='#fff0cb';c.textAlign='center';
    c.font='bold 25px Arial';c.fillText(id===vintage?'★   SPICY  •  ’96   ★':'★   EDISTO  SPECIAL   ★',256,36);
    c.fillStyle=id===specials?'#301c0c':'#ffedc2';
    c.font='italic 900 64px Georgia';c.fillText(flavors[id],256,108,458);
  });
  return finish(0xffffff,.51,0,{map,side:T.DoubleSide});
}
function bandShape(){
  const g=new T.CylinderGeometry(.354,.354,.187,32,1,true,-1.26,2.52);
  // Match the slope of the printed pennant below the brand.
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++)p.setY(i,p.getY(i)+.176*p.getX(i));
  return wrap(g.translate(0,-.162,0));
}

function hardware(){
  const body=new T.Group();
  mesh(body,new T.CylinderGeometry(.344,.344,.706,40),metal);
  for(const y of [-.35,.35]){
    mesh(body,new T.TorusGeometry(.351,.013,6,42),rim,0,y*1.007).rotation.x=Math.PI/2;
    // The rolled edge stays round. Each inner rib has three exposed
    // rows and three buried in the solid lid. Keep the exposed normals.
    for(const r of [.301,.27,.242]){
      const rib=new T.TorusGeometry(r,.004,3,42,Math.PI*2,y>0?Math.PI:0,Math.PI);
      mesh(body,rib,r>.3?rim:patina,0,y*1.007).rotation.x=Math.PI/2;
    }
  }
  const tab=mesh(body,new T.TorusGeometry(.057,.015,8,22),rim,0,.376,.103);
  tab.rotation.x=Math.PI/2;tab.scale.y=1.43;
  mesh(body,new T.CylinderGeometry(.031,.035,.021,14),rim,0,.366,.014);
  return batch(body,{palette:true});
}

export function tin(id){
  // All flavors share the metal, and the specials reuse Original's paper.
  shell??=hardware();
  const can=shell.clone(),i=id<labels.length?id:0;
  wrappers[i]??=label(i);
  const {geometry,material}=wrappers[i];
  mesh(can,geometry,material);
  if(id>=labels.length){
    band??=bandShape();
    bands[id]??=specialBand(id);
    mesh(can,band,bands[id]);
  }
  can.name=flavors[id];
  return can;
}
