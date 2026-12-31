import {ageFrom,describe,worn} from '../finishes.js';
import * as T from 'three';
import {box,finish,batch,paint,mesh} from '../shapes.js';
import {oakVerge,staging,crest} from './live-oak.js';
import {randomSeed} from '../math.js';
import {parked} from './parked.js';

// Grade this clearing by the same edge field that keeps the trees back.
// The gravel breaks up and slopes away beyond the edge, covering any
// gaps with the vertically moving bank at low water.
function shellLot(yard,aggregate){
  const material=finish(0xbcb2a0,.98,.01);
  const rand=randomSeed(18423);
  const hitch={value:new T.Vector2(1100,1100)};
  const vertices=[],verges=[],cells=[],indices=new Map();
  function corner(x,k){
    const id=x+k*160;
    if(indices.has(id))return indices.get(id);
    const next=vertices.length/3;
    indices.set(id,next);
    const d=oakVerge(x,k)+.47*rand()-.28;
    const y=d<0?-.002-.009*rand():-.01-Math.min(7,d*d*1.26);
    vertices.push(x,y,-k);
    verges.push(-d,rand(),rand());
    return next;
  }
  for(let x=-54;x<22;x++)for(let k=18;k<111;k++){
    if(oakVerge(x+.5,k+.5)>2.42)continue;
    const a=corner(x,k),b=corner(x+1,k),c=corner(x,k+1),d=corner(x+1,k+1);
    cells.push(a,b,d,a,d,c);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('verge',new T.Float32BufferAttribute(verges,3));
  g.setIndex(cells);g.computeVertexNormals();
  describe(material,{parking:{aggregate,hitch}});
  const lot=mesh(yard,g,material);lot.name='Crushed shell drive';lot.receiveShadow=true;
  return on=>hitch.value.set(on?staging.x:1100,on?staging.z:1100);
}

export function yardAtOak(ramp,aggregate){
  const anchor=new T.Group();ramp.add(anchor);
  anchor.name='Live Oak turnout';anchor.position.z=-crest;anchor.rotation.x=-ramp.rotation.x;
  const yard=new T.Group();anchor.add(yard);yard.position.z=crest;
  const timber=worn(finish(0x675139,.88),'timber'),iron=worn(finish(0x8f9b9c,.45,.57),'tin');
  const cream=worn(finish(0xf4e7c4),'trim'),dark=finish(0x241f1d),green=worn(finish(0x254636),'trim');
  const windowPane=finish(0x263039,.27,.52);
  const sign=paint(768,320,c=>{
    c.fillStyle='#39281b';c.fillRect(0,0,768,320);
    c.fillStyle='#214539';c.fillRect(11,11,746,298);
    c.strokeStyle=c.fillStyle='#ffeab9';c.lineWidth=5;c.strokeRect(21,21,726,278);
    c.textAlign='center';c.font='bold 52px Georgia';c.fillText('EDISTO BEACH STATE PARK',384,91,664);
    c.font='bold 75px Arial';c.fillText('LIVE OAK LANDING',384,193,679);
    c.font='bold 36px Arial';c.fillText('BOAT RAMP   •   NO WAKE',384,266);
  });
  const board=finish(0xffffff,.72,0,{map:sign});
  const props=new T.Group();yard.add(props);
  function notice(x,z,yaw){
    const face=box(props,board,x,1.74,z,2.731,1.136,.078);
    face.rotation.y=yaw;
    for(const s of [-1,1])box(props,timber,x+.97*s*Math.cos(yaw),.96,z-.97*s*Math.sin(yaw)-.13*Math.cos(yaw),.149,2.31,.159);
  }
  notice(-5.53,-19.66,.1);notice(14.5,-64.9,-1.31);
  for(const s of [-1,1]){
    const x=2.11+s*6.25;
    for(let j=0;j<6;j++){
      box(props,timber,x,.35,-19.4-j*2.8,.21,.83,.19);
      box(props,cream,x,.65,-19.4-j*2.8,.218,.078,.196);
    }
    box(props,timber,x,.531,-26.41,.09,.181,14.18);
    for(let i=0;i<8;i++){
      box(props,timber,2.1+s*13.9,.241,-53-i*4.47,.198,.57,.186);
    }
  }
  // Picnic tables, trash barrels, a map board and a yard light by the ramp.
  for(const [x,z,yaw] of [[11.6,-22.5,.2],[13.2,-29,-.35],[-8.6,-26.5,1.4]]){
    const c=Math.cos(yaw),s=Math.sin(yaw);
    for(const [a,y,w] of [[0,.76,.74],[-.72,.45,.26],[.72,.45,.26]])box(props,timber,x+a*c,y,z-a*s,w,.05,1.83).rotation.y=yaw;
    for(const b of [-.6,.6])box(props,timber,x+b*s,.38,z+b*c,1.5,.72,.09).rotation.y=yaw;
  }
  for(const [x,z] of [[9.5,-19.6],[10.2,-19.9],[-6.9,-22.2]]){
    box(props,green,x,.44,z,.5,.86,.5);box(props,dark,x,.89,z,.54,.05,.54);
  }
  for(const a of [-.6,.6])box(props,timber,-6.9+a,1,-24.4,.1,2,.1);
  box(props,cream,-6.9,1.45,-24.4,1.1,.8,.05);box(props,timber,-6.9,1.95,-24.4,1.5,.08,.4);
  box(props,timber,9.3,3.4,-25.5,.2,6.8,.2);box(props,iron,8.7,6.6,-25.5,1.2,.08,.08);box(props,cream,8.1,6.5,-25.5,.4,.14,.24);
  // Small green self-pay post just off the access lane.
  box(props,green,-7,.85,-69,.22,1.73,.21);
  box(props,green,-7,1.5,-69,.35,.64,.52);
  box(props,cream,-6.82,1.58,-69,.022,.31,.29);
  box(props,green,-6.8,1.69,-69,.05,.042,.24);
  for(const x of [-8,-4,0,4,8,12])box(props,timber,x,.053,-83.8,2.31,.139,.16);
  parked(props,[
    [-8.5,-75.2,-.09,0],[-4.6,-81,.027,1],[7.7,-75.8,.051,0],
    [11.3,-80.7,.02,2],[12.3,-56.6,-1.32,1],[-9.3,-55.4,1.17,2]
  ],.016,{blue:finish(0x355069,.43,.21),white:finish(0xd0cec2,.48,.23),rust:finish(0x713b29,.46,.18),
    tin:iron,dark,cable:dark,windowPane,iron,cream});
  ageFrom(batch(props,{palette:true}),3);
  const gravel=shellLot(yard,aggregate);
  return {yard,anchor,gravel};
}
