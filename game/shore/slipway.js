import {pilingGrowth,shellDetail} from './piling-growth.js';
import {ageFrom,describe,worn} from '../finishes.js';
import * as T from 'three';
import {box,mesh,rod,paint,finish,batch,pipe} from '../shapes.js';
import {randomSeed} from '../math.js';
import {landingPier} from './live-oak.js';
import {yardAtOak} from './oak-yard.js';
import {MAIN_DETAIL,DECK_DETAIL,REFLECTED_DETAIL} from '../mirror.js';

let stoneTexture;
export function aggregate(){
  if(stoneTexture)return stoneTexture;
  const tex=paint(512,512,c=>{
    const rand=randomSeed(917);
    c.fillStyle='#b4aea2';c.fillRect(0,0,512,512);
    // Several grades of aggregate plus fine pits. The larger stains are
    // evaluated directly in ramp coordinates, so they don't tile.
    for(let j=0;j<52000;j++){
      const r=j<240?2+rand()*5:.48+rand()*1.5;
      c.fillStyle=j<240?'#52372215':rand()>.55?'#170e085e':'#fffff46c';
      c.fillRect(rand()*512,rand()*512,r*1.2,r);
    }
    for(let i=0;i<14;i++){
      let x=rand()*512,y=rand()*512;
      c.beginPath();c.moveTo(x,y);
      for(let k=0;k<14;k++){
        x+=rand()*8-3;y+=rand()*7-1.6;c.lineTo(x,y);
      }
      c.lineWidth=rand()*1.5;c.strokeStyle='#51494255';c.stroke();
    }
  });
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  stoneTexture=tex;
  return tex;
}
// Live Oak uses coordinates on the slab. The Point is batched into the
// shore, so its hitch and tire contact shadows use world coordinates.
export const pointTrack={value:new T.Vector4()};
export function rampFinish(material,slab){
  describe(material,slab?{slab}:{ramp:pointTrack});
  return material;
}
function concrete(){
  const base={value:aggregate()},track={value:new T.Vector4()};
  const material=rampFinish(finish(0xf6f6ee,.89,.03),{base,track});
  return {material,track,base};
}

// Use the same aggregate at two different scales for the granite riprap.
// Project in ramp space to keep the faces continuous across an individual
// stone, including when two instances meet at different angles.
function granite(base){
  const m=finish(0xffffff,.91);
  describe(m,{riprap:base});
  return m;
}

// The L pier leaves the south corner of the concrete, follows the creek
// then turns onto the float. Fixed pilings pass through sliding collars.
function courtesyDock(ramp,aggregate){
  const pier=new T.Group();ramp.add(pier);
  pier.name='Live Oak courtesy pier';
  pier.rotation.x=-ramp.rotation.x;
  const posts=new T.Group(),float=new T.Group(),bridge=new T.Group(),link=new T.Group();
  const growth=pilingGrowth();
  posts.name='Live Oak fixed pilings';float.name='Live Oak float';
  bridge.name='Live Oak gangway';link.name='Live Oak ramp link';
  pier.add(posts,float,bridge,link);
  const wood=aggregate.value.clone();wood.repeat.set(.4,2.1);wood.needsUpdate=true;
  const oak=worn(finish(0xbba888,.87,0,{map:wood,bumpMap:wood,bumpScale:.033}),'board');
  const creosote=worn(finish(0x534034,.89),'pile'),cap=worn(finish(0xd2d3c5,.65),'trim'),steel=worn(finish(0x818b8a,.39,.54),'tin');
  const waterline=worn(finish(0x383530,.9),'timber'),red=finish(0x9c311c);
  const base=.796;
  for(let i=0;i<landingPier.length;i++){
    const [x,z,to,end,w]=landingPier[i];
    const along=z===end,len=Math.hypot(to-x,end-z),floating=i===3,hinged=i===2;
    const joint=hinged||i===0,root=floating?float:hinged?bridge:i===0?link:posts;
    const u=joint?0:x,v=joint?0:z,y=floating||joint?0:base;
    const step=(f,t,dy)=>[u+(along?f:t),y+dy,v+(along?t:f)];
    const plank=(m,f,t,dy,l,width,h)=>box(root,m,...step(f,t,dy),along?l:width,h,along?width:l);
    if(joint)root.position.set(x,base,z);
    if(floating)plank(waterline,len/2,0,-.43,len-.04,w-.22,.58);
    const boards=Math.round(len/.232),span=len/boards;
    for(let j=0;j<boards;j++){
      plank(floating?cap:oak,(j+.5)*span,0,0,span-.009,w,.082);
    }
    for(const side of [-1,1]){
      const t=(w*.5-.061)*side;
      plank(hinged?steel:creosote,len/2,t,-.133,len,.117,.25);
      if(!floating){
        const count=Math.ceil(len/2.65);
        for(let j=0;j<=count;j++)plank(hinged?steel:oak,len*j/count,t,.531,.091,.091,1.03);
        for(const dy of [.46,.995])plank(hinged?steel:oak,len*.5,t,dy,len,.109,.073);
      }
      if(hinged)continue;
      const n=Math.ceil(len/5);
      for(let j=0;j<=n;j++){
        const f=.32+(len-.64)*j/n;
        const xx=x+(along?f:t+.14*side),zz=z+(along?t+.14*side:f);
        rod(posts,creosote,[xx,-3,zz],[xx,1.27,zz],.132,.112,10);
        growth.add(xx,zz,.125,-ramp.position.y);
        rod(posts,cap,[xx,1.14,zz],[xx,1.29,zz],.119,.099,10);
        if(floating){
          plank(steel,f,t+.085*side,-.049,.26,.24,.166);
          plank(steel,f,t,.099,.281,.041,.055);
        }
      }
      if(floating)plank(cap,len*.5,t+.06*side,-.088,len,.075,.13);
    }
  }
  const ring=mesh(posts,new T.TorusGeometry(.27,.067,8,28),red,17.88,1.49,26.81);
  ring.rotation.y=1.57;
  batch(posts,{palette:true});batch(bridge,{palette:true});batch(float,{palette:true});batch(link,{palette:true});
  ageFrom(bridge,base);ageFrom(link,base);ageFrom(float);
  const shells=growth.attach(posts);
  ageFrom(posts,ramp.position.y);
  function incline(deck,segment,rise){
    const run=segment[2]-segment[0];
    deck.rotation.z=Math.atan2(rise,run);
    deck.scale.x=Math.hypot(run,rise)/run;
  }
  function update(t,tide,near){
    // Live Oak's playable slab stays put. Hinge the short entry walk
    // between that slab and the timber pier as well as the outer float.
    posts.position.y=tide;
    incline(link,landingPier[0],tide);
    float.position.y=-ramp.position.y+.47+Math.sin(t*1.41)*.022;
    bridge.position.y=base+tide;
    incline(bridge,landingPier[2],float.position.y-bridge.position.y);
    // The launch has no boat on the chart yet. It all happens at the ramp.
    shellDetail(shells,near===true?ramp.position:near);
  }
  update.prepare=stage=>stage(bridge);
  return update;
}

export function pave(ramp,shore){
  const slab=concrete();
  const lot=yardAtOak(ramp,slab.base);
  const pier=courtesyDock(ramp,slab.base);
  const strip=box(ramp,slab.material,0,-.31,0,8.7,.621,37);strip.geometry.translate(2.14,0,0);strip.receiveShadow=true;
  const g=new T.Group();ramp.add(g);
  const stone=worn(finish(0x827c72,.94),'concrete'),bumper=finish(0x343333,.84),
    stripe=finish(0xf5e7c3,.4),metal=worn(finish(0x9a9e95,.49,.48),'tin'),timber=worn(finish(0x76624c,.88),'pile');
  box(g,stone,2.14,-1.7,-3.8,8.69,2.36,28);
  const rand=randomSeed(921);
  const v=new T.Vector3();
  const boulder=detail=>{
    const geo=new T.IcosahedronGeometry(1,detail),vertices=geo.attributes.position;
    for(let i=0;i<vertices.count;i++){
      v.fromBufferAttribute(vertices,i);
      const r=.94+Math.sin(8*v.x-5*v.y+3*v.z)*.124+.097*Math.cos(4*v.x+8*v.z);
      v.multiplyScalar(r);vertices.setXYZ(i,v.x,v.y,v.z);
    }
    geo.computeVertexNormals();
    const normals=geo.attributes.normal;
    for(let i=0;i<vertices.count;i++){
      v.fromBufferAttribute(vertices,i).normalize().multiplyScalar(.69);
      v.x+=normals.getX(i);v.y+=normals.getY(i);v.z+=normals.getZ(i);v.normalize();
      normals.setXYZ(i,v.x,v.y,v.z);
    }
    return geo;
  };
  // Irregular rock fill conceals the straight edge of the slab.
  const n=820,rocks=new T.InstancedMesh(boulder(1),granite(slab.base),n);
  rocks.receiveShadow=true;
  const dummy=new T.Object3D(),shade=new T.Color();
  for(let i=0;i<n;i++){
    const a=rand()*1.69;
    dummy.scale.set(.22+rand()*.43,.17+rand()*.25,.21+rand()*.46);
    dummy.rotation.set(2*rand(),5*rand(),rand());
    dummy.position.set(2.14+(i%2?1:-1)*(4.57+a),-.26-a*1.06+rand()*.13,rand()*25-18);
    dummy.updateMatrix();rocks.setMatrixAt(i,dummy.matrix);
    rocks.setColorAt(i,shade.setHex([0x9b8f78,0x766f5d,0x82766b,0x555348,0xaba28b][i%5]).multiplyScalar(1.12-.32*a));
  }
  // Up close the rocks need their rounded shape. The reflection, the
  // shadow and the view from the creek get by with a quarter of the faces.
  const rubble=new T.InstancedMesh(boulder(0),rocks.material,n);
  rubble.instanceMatrix=rocks.instanceMatrix;rubble.instanceColor=rocks.instanceColor;
  rubble.castShadow=rubble.receiveShadow=true;
  rocks.layers.set(MAIN_DETAIL);rocks.layers.enable(DECK_DETAIL);
  ramp.add(rocks,rubble);
  const signal=finish(0xf16c27,.63,0,{emissive:0x721900});
  for(const s of [-1,1]){
    const edge=s<0?-2.17:6.43;
    box(g,stone,edge,.044,0,.174,.138,36,.026);
    for(const z of [-6,-.2,5.3]){
      box(g,bumper,s*2.02,.024,z,.336,.046,.336,.018);
      for(const [y,h,r] of [[.045,.186,.137],[.231,.088,.094],[.319,.12,.074],[.439,.08,.046]]){
        rod(g,y===.231||y===.439?stripe:signal,[s*2.02,y,z],[s*2.02,y+h,z],r,r-h*.222,18);
      }
    }
    // Short timber guides along the outside of the two lanes.
    for(let j=0;j<6;j++){
      const z=j*3.01-10.82;
      if(s>0&&z< -4)continue;
      rod(g,timber,[edge,-.86,z],[edge,1.09,z],.101,.106,12);
      rod(g,stripe,[edge,.921,z],[edge,1.024,z],.112,.112,12);
      if(j&&(s<0||z>0))pipe(g,metal,[[edge,.777,z],[edge,.56,z-1.5],[edge,.777,z-3.01]],.012,12);
    }
  }
  ageFrom(batch(g,{palette:true}),ramp.position.y);
  function clearTrack(){slab.track.value.set(1100,1100,0,0)}
  const spot=new T.Vector3();
  function ground(state,parked,time,near){
    ramp.getWorldPosition(spot);
    lot.anchor.visible=!!near;
    // A rock is under a dozen pixels across beyond this on a phone.
    const close=near===true||!!near&&Math.hypot(near.x-spot.x,near.z-spot.z)<48;
    rocks.visible=close;
    if(close)rubble.layers.set(REFLECTED_DETAIL);
    else rubble.layers.set(0);
    if(near)lot.gravel(parked);
    pier(time,shore.y,near);
    if(!state||parked)clearTrack();
    else slab.track.value.set(state.x,state.z,state.heading,state.trailer);
    signal.emissive.setHex(state?.failed?0xcb1403:0x721900);
  }
  return {ground,clearTrack,prepare(stage){stage(strip);stage(rocks);stage(rubble);pier.prepare(stage)}};
}
