import * as T from 'three';
import {mesh,batch,finish} from '../shapes.js';
import {artSampler} from '../finishes.js';
import {flavors as beans,tin} from './tins.js';

// Keep the first nine IDs stable. Bean Run still uses the tins-only catalogue.
export const firstSnack=beans.length;
// In atlas order. The builder is only called the first time a package appears.
const packages=[
  ['Pemmican Beef Jerky','Still chewing last Saturday’s.',g=>pouch(g,0,.68,.84,.107)],
  ['Earl’s Jerky','He labeled the second batch.',g=>pouch(g,1,.81,.715,.114)],
  ['Big Daddy Pork Rinds','Open downwind of the pelicans.',g=>pouch(g,2,.742,.91,.193)],
  ['Pringles','Save the tube. That’s our dry box.',tube],
  ['Gatorade','Lemon-lime. Cold on one side.',bottle]
];
export const flavors=beans.concat(packages.map(([name])=>name));
export const snackNote=id=>packages[id-firstSnack]?.[1];

const stock=[];
let wrapper;
// The three pouches occupy the top row. Both labels and four material
// swatches share the bottom. Stay inside each cell through the first mips.
function print(uv,i,tile,u,v){
  uv.setXY(i,(tile%3+.016+.968*u)/3,(tile<3?.5:0)+(.016+.968*v)/2);
}

function pouch(group,tile,width,height,depth){
  // Pin the two skins together around the edges. Carry a little more
  // slack low in Earl's bag and crimp the factory seams at both ends.
  for(const side of [1,-1]){
    const g=new T.PlaneGeometry(1,1,16,14);
    const {position,uv}=g.attributes;
    for(let i=0;i<uv.count;i++){
      const u=uv.getX(i),v=uv.getY(i),x=side*(2*u-1),y=2*v-1;
      const across=Math.max(0,1-x*x),end=Math.max(0,1-y*y);
      const puff=across**.46*end**.68;
      const fold=Math.sin(13*x+4*y)*.008+Math.cos(21*x-13*y)*.006;
      const seam=tile===1?.008*x:.003*Math.cos(25*x)*y;
      const sag=tile===1?.034*x*y-.024*across:.007*Math.cos(9*x+y);
      const z=fold*(1-.6*puff)+side*puff*(depth+.008*Math.sin(11*x+7*y)-(tile===1?.032*y:0));
      position.setXYZ(i,x*(width/2-.027*end+.007*Math.sin(12*y+tile)),y*height/2+sag+seam,z);
      print(uv,i,tile,u,v);
    }
    g.computeVertexNormals();
    mesh(group,g,wrapper);
  }
}

// Each profile runs up the outside, radius first. Print on both halves
// with a separate seam, projecting the ink forward across the cylinder.
const lime=.875,orange=.625,ivory=.375,silver=.125;
const tubePrint=3,bottlePrint=4;
function turn(group,swatch,profile,segments=14){
  const points=profile.map(([r,y])=>new T.Vector2(r,y));
  const g=new T.LatheGeometry(points,segments,-Math.PI/2,Math.PI);
  const {position,uv}=g.attributes;
  for(let i=0;i<uv.count;i++){
    const u=uv.getX(i),v=uv.getY(i);
    if(swatch===orange&&Math.round(u*segments)%2){
      position.setX(i,position.getX(i)*.966);
      position.setZ(i,position.getZ(i)*.966);
    }
    // The tube has unprinted red ends. Sample a clean patch below the chips.
    if(swatch==='red')print(uv,i,tubePrint,.73+.1*u,.064+.044*v);
    else if(swatch<1)print(uv,i,5,.5,swatch);
    else print(uv,i,swatch,.5+.5*Math.sin((u-.5)*Math.PI),v);
  }
  if(swatch===orange)g.computeVertexNormals();
  // A lathe emits two triangles per step even where the lid or base
  // closes to a point. Drop the collapsed one without touching normals.
  if(!points[0].x||!points.at(-1).x){
    const faces=[],ids=g.index.array;
    const atAxis=i=>points[i%points.length].x===0;
    for(let i=0;i<ids.length;i+=3){
      const a=ids[i],b=ids[i+1],c=ids[i+2];
      if(atAxis(a)+atAxis(b)+atAxis(c)<2)faces.push(a,b,c);
    }
    g.setIndex(faces);
  }
  for(const a of [0,Math.PI])mesh(group,g,wrapper).rotation.y=a;
}
function tube(group){
  turn(group,silver,[[0,-.54],[.19,-.54],[.207,-.548],[.215,-.54],[.215,-.519],[.206,-.51]]);
  turn(group,'red',[[.206,-.51],[.206,-.305]]);
  turn(group,tubePrint,[[.206,-.305],[.206,.352]]);
  turn(group,'red',[[.206,.352],[.206,.5]]);
  turn(group,ivory,[[.206,.5],[.219,.501],[.221,.514],[.22,.55],[.213,.558],[.199,.558],
    [.196,.547],[.188,.543],[0,.543]]);
}
function bottle(group){
  turn(group,lime,[[0,-.48],[.168,-.48],[.212,-.503],[.236,-.493],[.25,-.457],[.25,-.41],
    [.24,-.397],[.25,-.376],[.25,-.34],[.24,-.328],[.25,-.31],[.25,-.266],[.24,-.25]]);
  turn(group,bottlePrint,[[.24,-.25],[.24,.154]]);
  turn(group,lime,[[.24,.154],[.253,.167],[.253,.2],[.244,.212],[.247,.23],[.228,.274],
    [.186,.314],[.123,.351],[.113,.368],[.113,.402]]);
  turn(group,ivory,[[.113,.402],[.126,.402],[.126,.422],[.114,.422]]);
  turn(group,orange,[[.114,.422],[.13,.424],[.13,.513],[.122,.522],[0,.522]],36);
}

export function snack(id){
  if(id<firstSnack)return tin(id);
  const tile=id-firstSnack;
  if(!stock[tile]){
    if(!wrapper){
      const map=Object.assign(new T.TextureLoader().load('labels/snacks.webp'),artSampler);
      wrapper=finish(0xffffff,.36,.04,{map});
    }
    const group=new T.Group();
    const [name,,build]=packages[tile];
    group.name=name;
    build(group);
    stock[tile]=batch(group);
  }
  return stock[tile].clone();
}
