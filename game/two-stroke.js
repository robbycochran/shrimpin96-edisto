import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {engineRing as ring} from './outboard-profile.js';
import {finish,box,rod,surface,seamless,mesh,paint} from './shapes.js';

// Two-strokes of the mid nineties, drawn as the big V6. The cowl is a tall black box with
// flat sides and a square shoulder, pinned to a deeper pan. Rows are height,
// beam radius, fore-aft radius, setback and corner exponent.
const pan=[[.156,.121,.163,.174,.91],[.209,.135,.207,.18,.8],[.27,.19,.3,.2,.6],
  [.33,.236,.352,.205,.46],[.4,.263,.376,.205,.39],[.468,.272,.383,.205,.36]];
const hood=[[.486,.275,.387,.205,.36],[.8,.271,.381,.205,.36],[1.02,.26,.366,.202,.36],
  [1.1,.247,.35,.198,.38],[1.135,.227,.327,.195,.42],[1.152,.196,.292,.192,.5],
  [1.157,.1,.15,.19,.6],[1.158,0,0,.19]];
// The lid falls away toward the stern.
const slope=(y,z)=>y-.13*(z-.19)*Math.max(0,(y-.62)/.54);
const lid=([x,y,z])=>[x,slope(y,z),z];

function at(y){
  const i=Math.max(1,hood.findIndex(r=>r[0]>=y)),a=hood[i-1],b=hood[i],t=(y-a[0])/(b[0]-a[0]);
  return a.map((v,k)=>v+(b[k]-v)*t);
}
// A point on the skin, measured fore and aft on a side or across the back.
const beside=(y,u,s)=>{
  const [,w,l,z,r]=at(y);
  return lid([s*(w*(1-Math.abs(u/l)**(2/r))**(r/2)+.003),y,z+u]);
};
const behind=(y,x)=>{
  const [,w,l,z,r]=at(y);
  return lid([x,y,z+l*(1-Math.abs(x/w)**(2/r))**(r/2)+.003]);
};
const grid=(low,high,point)=>[low,(low+high)/2,high].map(y=>Array.from({length:15},(_,i)=>point(y,i/14)));

// Panels that show one part of the badge texture: left, top, width, height.
function print(panels){
  const group=new T.Group();
  const parts=panels.map(([rows,[x,y,w,h]])=>{
    const {geometry}=surface(group,{},rows),uv=geometry.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,x+uv.getX(i)*w,1-y-h+uv.getY(i)*h);
    return geometry;
  });
  return mergeGeometries(parts);
}
const decal={transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true};

// How each block's cowl departs from the V6 before boats.js scales the whole
// motor: beam, height above the pan seam and length. The 75 and 90 stand
// three cylinders in line, so theirs is narrow and low. Decals are placed on
// the drawn cowl: the name, the side rating and the back plate, each as
// height range and width.
const seat=.486,middle=.205;
const blocks={
  v6:{size:[1,1,1],word:[.86,.945,.58],side:[.625,.815,.29],back:[.65,.97,.34]},
  inline:{size:[.9,.72,1.05],word:[.878,.977,.5],side:[.61,.828,.24],back:[.63,.985,.28]}
};
function reshape(g,[wide,tall,long]){
  if(wide===1&&tall===1&&long===1)return;
  for(const part of g.children){
    part.updateMatrix();
    const geometry=part.geometry.applyMatrix4(part.matrix),{position:p,normal:n}=geometry.attributes,turn=new T.Vector3();
    part.position.set(0,0,0);part.rotation.set(0,0,0);part.scale.set(1,1,1);
    for(let i=0;i<p.count;i++){
      const y=p.getY(i),high=y>seat;
      p.setXYZ(i,p.getX(i)*wide,high?seat+(y-seat)*tall:y,middle+(p.getZ(i)-middle)*long);
      turn.set(n.getX(i)/wide,n.getY(i)/(high?tall:1),n.getZ(i)/long).normalize();
      n.setXYZ(i,...turn);
    }
  }
}

export function twoStroke(into,{cowling,black,rubber,steel},kind='v6'){
  const {size,word:name,side,back}=blocks[kind],g=new T.Group();
  const red=finish(0xc62f2c,.32,.2,{side:T.DoubleSide}),silver=finish(0xc3cad2,.28,.4,{side:T.DoubleSide});
  seamless(surface(g,cowling,pan.map(r=>ring(...r))));
  surface(g,rubber,[[.462,.275,.387,.205,.36],[.492,.277,.389,.205,.36]].map(r=>ring(...r)));
  seamless(surface(g,cowling,hood.map(r=>ring(...r).map(lid))));
  // Two pinstripes run right around the hood above the seam.
  for(const [m,y,h] of [[red,.553,.013],[silver,.576,.007]])
    surface(g,m,[y,y+h].map(v=>{
      const [,w,l,z,r]=at(v);
      return ring(v,w+.0015,l+.0015,z,r).map(lid);
    }));
  // Air enters through a slotted hump at the back of the lid.
  box(g,black,0,slope(1.15,.4),.4,.27,.066,.19,.022).rotation.x=.12;
  for(let j=0;j<5;j++)box(g,rubber,0,slope(1.187,.34+j*.03),.34+j*.03,.21,.008,.012);
  // Hood latch aft, tell-tale to starboard, tilt switch to port.
  box(g,steel,0,.478,.594,.085,.034,.016,.006);
  rod(g,black,[.262,.375,.36],[.275,.375,.36],.013);
  box(g,black,-.263,.38,.02,.012,.034,.055,.005);
  const word=paint(1024,160,c=>{
    c.fillStyle='#eef2f6';c.textAlign='center';c.font='italic 900 128px Arial';
    c.fillText('MERCURY',512,124,960);
  });
  const mark=new T.MeshBasicMaterial({map:word,...decal});
  for(const s of [-1,1])surface(g,mark,grid(name[0],name[1],(y,t)=>beside(y,s*(.5-t)*name[2],s)));
  // The rating repeats on both sides and in tall figures on the back.
  const sides=[-1,1].map(s=>[grid(side[0],side[1],(y,t)=>beside(y,s*(.5-t)*side[2],s)),[0,0,1,.4]]);
  const plate=print([...sides,[grid(back[0],back[1],(y,t)=>behind(y,(t-.5)*back[2])),[0,.4,1,.6]]]);
  mesh(g,plate,new T.MeshBasicMaterial(decal)).name='HP plate';
  reshape(g,size);
  for(const part of [...g.children])into.add(part);
}
// Paint the figures into a 384 by 576 canvas laid out as above.
export function ratingPlate(c,hp){
  c.textAlign='center';c.fillStyle='#eef2f6';
  c.font='italic 900 196px Arial';c.fillText(String(hp),192,186,360);
  c.font='italic 900 62px Arial';c.fillText('MERCURY',192,312,330);
  c.fillStyle='#c62f2c';c.fillRect(34,334,316,9);
  c.fillStyle='#c3cad2';c.fillRect(34,350,316,5);
  c.fillStyle='#eef2f6';c.font='900 186px Arial';c.fillText(String(hp),192,520,330);
}
