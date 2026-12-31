// The lamps, lit windows and wheelhouses that throw light on the scenery.
// Fidelity reads them off the finished docks, so the builders and Performance
// carry nothing for them. This also picks the few that matter and packs them
// for game/gpu/docklight.js.
import {walkways} from './marina.js';
import {routes} from '../traffic.js';


// at: x, y, z beside the fixture. half: half the length of a row along x.
// aim: up and forward (z). A short aim leaves some of a bare bulb in it.
// deck: height, then x0, x1, z0, z1 of the boards that shade what is below.
const wharf=[1.282,-9.1,9.46,6.65,9.89],terrace=[1.46,162,182,11,41];
const working=new Set(routes.map(route=>route[3]).filter(Boolean));

// A box is 36 corners of 12 triangles in a merged batch, and stays that way
// when matching corners are joined.
export function boxes(root,wanted){
  const found=[];
  for(const o of root.isMesh?[root]:root.children){
    if(!o.isMesh||!wanted(o.material))continue;
    const {index,attributes:{position,uv}}=o.geometry;
    for(let i=0;i+36<=index.count;i+=36){
      const low=[Infinity,Infinity,Infinity],high=low.map(v=>-v);
      let u=0,v=0;
      for(let j=i;j<i+36;j++){
        const k=index.getX(j);
        [position.getX(k),position.getY(k),position.getZ(k)].forEach((n,a)=>{low[a]=Math.min(low[a],n);high[a]=Math.max(high[a],n)});
        u+=uv.getX(k)/36;v+=uv.getY(k)/36;
      }
      const at=low.map((n,a)=>(n+high[a])/2);
      found.push({at,size:low.map((n,a)=>high[a]-n),room:Math.floor(u*4)+4*(1-Math.floor(v*2))});
    }
  }
  return found;
}
// The atlas in windows.js, and how much warm and cool light each of its rooms
// throws outside.
const glazed=m=>!!m.emissiveMap&&m.color.getHex()===0x495d6c;
const rooms=[[0,0],[.1,0],[0,0],[.7,0],[.35,0],[.85,0],[0,.4],[.5,0]];
const powered=m=>m.emissive?.getHex()===0xffca76;

// One row in place of several lit panes on a wall that faces z * face.
// It hangs a little way out, so the wall gets back what the porch bounces.
const warm=[1,.6,.27],cool=[.42,.72,.92];
export function windowRow(panes,z,face,power,deck){
  let sum=0,x=0,y=0,chill=0,spread=0;
  for(const {at:[u,v],size:[w],room} of panes){
    const [a,b]=rooms[room],n=(a+b)*w;
    sum+=n;x+=n*u;y+=n*v;chill+=b*w;
  }
  if(sum<.4)return [];
  x/=sum;y/=sum;z+=1.1*face;
  for(const {at:[u],size:[w],room} of panes)spread+=(rooms[room][0]+rooms[room][1])*w*(u-x)**2;
  return [{at:[x,y,z],half:Math.sqrt(3*spread/sum),power:power*sum,aim:[-.1,.35*face],deck,
    color:warm.map((v,i)=>v+(cool[i]-v)*chill/sum)}];
}
const on=(panes,z)=>panes.filter(p=>Math.abs(p.at[2]-z)<.01);
const side=panes=>Math.max(...panes.map(p=>Math.abs(p.at[0])));

// A cottage stands on stilts with a porch at the front of each floor.
export function porches(row){
  const panes=boxes(row,glazed),front=on(panes,5.264),floors=[[],[]];
  if(!front.length)return [];
  for(const pane of front)floors[Math.round((pane.at[1]-5.4)/3.02)].push(pane);
  const half=side(panes)+.11;
  return floors.flatMap((lit,level)=>windowRow(lit,5.3,1,1.1,[3.837+3.02*level,-half,half,-5.41,7.69]));
}
// Three floors of balconies along each wing of the villas.
function balconies(row){
  const panes=boxes(row,glazed),front=on(panes,-4.832),half=side(panes)-.02;
  return [0,1,2].flatMap(j=>windowRow(front.filter(p=>Math.abs(p.at[1]-4.14-2.99*j)<.01),-4.9,-1,.8,[3.015+2.99*j,-half,half,-7.3,7]));
}
function pressleys(land){
  const strings=new Map();
  for(const [,y,z] of land.userData.lampCenters)strings.set(z,Math.min(y,strings.get(z)??y));
  // Thirteen bulbs on a sagging cord,lit as one row.
  return [...strings].map(([z,y])=>({at:[172,y+.39,z],half:8.8,power:5,color:[1,.68,.38],aim:[0,0],deck:terrace}))
    .concat(windowRow(on(boxes(land,glazed),23.583),23.5,-1,.5,terrace));
}
function powerPosts(piers){
  return boxes(piers,powered).map(({at:[x,y,z]})=>{
    const planks=walkways.filter(([,,,,w])=>w>1.5).map(([u,v,a,b,w])=>{
      const l=(Math.abs(a-u)||w)/2+.04,d=(Math.abs(v-b)||w)/2+.04;
      return [.747,(u+a)/2-l,(u+a)/2+l,-(v+b)/2-d,-(v+b)/2+d];
    });
    const deck=planks.find(([,x0,x1,z0,z1])=>x>x0-.2&&x<x1+.2&&z>z0-.2&&z<z1+.2);
    return {at:[x,y+.035,z],half:0,power:1.1,color:[1,.66,.34],aim:[-.45,0],deck:deck??[.747,x-1,x+1,z-1,z+1]};
  });
}
function fixtures(object){
  if(object.name==='Marina floats')return powerPosts(object);
  if(object.parent?.name==='Edisto Marina'&&object.userData.lampCenters)return pressleys(object);
  if(object.parent?.parent?.name==='Edisto Marina'&&object.parent.userData.lampCenters&&object.children.length)return balconies(object);
  if(object.name==='B&B fixed wharf')return [
    {at:[0,2.6,7.45],half:2.6,power:2.2,color:[1,.62,.3],aim:[-.1,.88],deck:wharf},
    ...object.userData.lampCenters.map(([x,y,z])=>({at:[x,y-.043,z],half:.3,power:3.4,color:[1,.58,.25],aim:[-.8,0],deck:wharf}))];
  if(object.name==='B&B floating docks'){
    // The board below the pair of lamps shades the water behind it.
    const [[a,y,z],[b]]=object.userData.lampCenters;
    return [{at:[(a+b)/2,y,z],half:.95,power:5.5,color:[1,.62,.3],aim:[-.3,.35],deck:[.856,-37.03,11.03,26.76,29.24]}];
  }
  // The cabin roof keeps the light of the wheelhouse off the deck beside it.
  if(working.has(object.name))return [{at:[0,4.6,-2.37],half:.6,power:3,color:[1,.62,.3],aim:[-.6,0],deck:[3.585,-2.13,2.13,-5.72,.36]}];
  return [];
}

function place(out,lamp,e){
  const [x,y,z]=lamp.at,size=Math.hypot(e[0],e[2]);
  out.x=e[0]*x+e[4]*y+e[8]*z+e[12];
  out.y=e[1]*x+e[5]*y+e[9]*z+e[13];
  out.z=e[2]*x+e[6]*y+e[10]*z+e[14];
  out.cos=e[0]/size;out.sin=-e[2]/size;out.size=size;out.tall=e[5];
}
// Houses never move, so they are placed once. A row of them shares one height,
// since the bank rises and falls with the tide.
export function findLamps(coast,sets=[]){
  const found=[];
  coast.updateMatrixWorld(true);
  coast.traverse(object=>{for(const lamp of fixtures(object))found.push({object,lamp,row:null})});
  for(const {kind,items,lots} of sets)if(kind==='house')for(const object of items)for(const lamp of porches(object))for(const row of lots){
    const entry={object,lamp,row};
    place(entry,lamp,row.m.elements);
    found.push(entry);
  }
  return found;
}

// Where a lamp is now, in the frame its light is worked out in.
export function lampRow(source){
  const {x,y,z,cos,sin,size,tall,object,row,lamp:{at,half,power,color,aim,deck}}=source;
  return {source,x,y:y+(row?object.position.y:0),z,half:half*size,power,color,drop:(at[1]-deck[0])*tall,cos,sin,up:aim[0],out:aim[1],
    x0:(deck[1]-at[0])*size,x1:(deck[2]-at[0])*size,z0:deck[3]-at[2],z1:deck[4]-at[2]};
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ramp=(a,b,v)=>{v=clamp((v-a)/(b-a),0,1);return v*v*(3-2*v)};
export const RANGE=14;
// How much light one lamp sends to a point, and the way back to the lamp.
export function throwLight(l,px,py,pz,way){
  const a=px-l.x,down=l.y-py,b=pz-l.z,x=a*l.cos-b*l.sin,z=a*l.sin+b*l.cos,c=clamp(x,-l.half,l.half);
  const r=(c-x)**2+down*down+z*z+.12;
  if(r>=RANGE*RANGE)return 0;
  const n=1/Math.sqrt(r),u=(c-x)*n,v=down*n,w=-z*n,thrown=clamp(1-Math.hypot(l.up,l.out)-v*l.up-w*l.out,0,1);
  // Follow the ray up to the level of the deck. If it passes through the
  // boards, this spot is in their shadow. The edge softens with distance.
  const cross=clamp(l.drop/Math.max(.01,down),0,1),qx=c+(x-c)*cross,qz=z*cross,blur=.05+.7*(1-cross);
  const edge=Math.min(qx-l.x0,l.x1-qx,qz-l.z0,l.z1-qz),shade=ramp(-blur,blur,edge)*ramp(.03,.2,down-l.drop);
  way[0]=u*l.cos+w*l.sin;way[1]=v;way[2]=w*l.cos-u*l.sin;
  // A point falls off with the square of distance, a long row more slowly.
  return l.power*thrown*(1-shade)*(1-ramp(36,RANGE*RANGE,r))/Math.sqrt(r*(r+l.half*l.half));
}

// The light of every lamp around the boat, worked out once into two boxes of
// cells: a fine one close by and a coarse one down the creek. A pixel then
// reads one cell however many lamps reach it.
export const WIDE=96,TALL=16,PEAK=6;
export const boxesOfLight=[{size:.75,tall:.7},{size:3,tall:.8}],floorAt=-.6;
const CELLS=WIDE*WIDE*TALL;
export function lampField(found){
  const data=new Uint8Array(CELLS*8),tint=[1,.64,.32];
  const levels=boxesOfLight.map((box,k)=>({...box,k,x:NaN,z:NaN,lamps:[]}));
  const sums=new Float32Array(CELLS*4),next=new Uint8Array(CELLS*4),way=[0,0,0];
  let job=null,ready=false;
  function* fill(level,boat){
    level.old=false;
    const {size,tall,k}=level,x0=(Math.round(boat.x/size)-WIDE/2)*size,z0=(Math.round(boat.z/size)-WIDE/2)*size,span=WIDE*size;
    const lamps=burning(found,boat,span/2+RANGE+60).filter(l=>l.x+l.half+RANGE>x0&&l.x-l.half-RANGE<x0+span&&l.z+l.half+RANGE>z0&&l.z-l.half-RANGE<z0+span);
    // Open water has nothing to add up.
    if(!lamps.length&&!level.lamps.length){Object.assign(level,{x:x0,z:z0});return false}
    sums.fill(0);
    const hue=[0,0,0];
    for(const l of lamps){
      const dx=Math.abs(l.half*l.cos)+RANGE,dz=Math.abs(l.half*l.sin)+RANGE;
      const from=Math.max(0,Math.floor((l.x-dx-x0)/size)),to=Math.min(WIDE-1,Math.ceil((l.x+dx-x0)/size));
      const first=Math.max(0,Math.floor((l.z-dz-z0)/size)),last=Math.min(WIDE-1,Math.ceil((l.z+dz-z0)/size));
      if(from<=to&&first<=last)l.color.forEach((c,i)=>{hue[i]+=c*l.power});
      for(let w=first;w<=last;w++){
        for(let v=0;v<TALL;v++)for(let u=from;u<=to;u++){
          const e=throwLight(l,x0+(u+.5)*size,floorAt+(v+.5)*tall,z0+(w+.5)*size,way);
          if(!e)continue;
          const at=4*((w*TALL+v)*WIDE+u);
          sums[at]+=e;sums[at+1]+=e*way[0];sums[at+2]+=e*way[1];sums[at+3]+=e*way[2];
        }
        yield;
      }
    }
    for(let at=0;at<sums.length;at+=4){
      const e=sums[at];
      if(e>0){
        next[at]=Math.round(255*Math.min(1,Math.sqrt(e/PEAK)));
        for(let i=1;i<4;i++)next[at+i]=Math.round(127.5+127.5*sums[at+i]/e);
      }else{next[at]=0;next[at+1]=next[at+2]=next[at+3]=128}
      if(at%16384===0)yield;
    }
    // One color for the box, since every lamp here is nearly the same.
    if(k===0&&hue[0])hue.forEach((v,i)=>{tint[i]=v/hue[0]});
    data.set(next,k*CELLS*4);
    Object.assign(level,{x:x0,z:z0,lamps});
    return true;
  }
  const stale=(level,boat)=>{
    const half=WIDE*level.size/2,off=Math.max(Math.abs(level.x+half-boat.x),Math.abs(level.z+half-boat.z));
    return level.old||!(off<6*level.size);
  };
  return {data,levels,tint,get ready(){return ready},get lit(){return levels.some(level=>level.lamps.length)},
    // Work for a moment at a time. True when a box has new light in it.
    step(boat,budget=1.5,clock=()=>performance.now()){
      if(!job){
        const due=levels.find(level=>stale(level,boat));
        if(!due)return false;
        job=fill(due,{x:boat.x,z:boat.z});
      }
      const until=clock()+budget;
      do{
        const {done,value}=job.next();
        if(done){job=null;ready=levels.every(level=>!Number.isNaN(level.x));return !!value}
      }while(clock()<until);
      return false;
    },
    // Look now and then for lamps that moved or went out. The tide lifts the floating
    // docks, and a box follows. A trawler under way goes without its light,
    // which would trail behind it, and gets it back when it stops.
    check(){
      let moved=false,sailed=false;
      for(const entry of found){
        if(entry.row)continue;
        const e=entry.object.matrixWorld.elements,dark=!shown(entry.object)||entry.sat!==undefined&&Math.hypot(e[12]-entry.sat,e[14]-entry.sits)>.3;
        entry.sat=e[12];entry.sits=e[14];
        if(dark===!entry.dark)sailed=true;
        entry.dark=dark;
      }
      for(const level of levels){
        if(!sailed&&!level.lamps.some(l=>Math.abs(heightOf(l.source)-l.y)>.05))continue;
        level.old=moved=true;
      }
      return moved;
    }
  };
}
function heightOf(entry){
  if(entry.row)return entry.y+entry.object.position.y;
  place(entry,entry.lamp,entry.object.matrixWorld.elements);
  return entry.y;
}
// Every lamp that is lit and near enough to matter.
function burning(found,boat,reach){
  const rows=[];
  for(const entry of found){
    const {object,lamp,row}=entry;
    if(entry.dark)continue;
    if(!row){
      const e=object.matrixWorld.elements;
      if((e[12]-boat.x)**2+(e[14]-boat.z)**2>900**2||!shown(object))continue;
      place(entry,lamp,e);
    }
    if(Math.hypot(entry.x-boat.x,entry.z-boat.z)<reach*1.5)rows.push(lampRow(entry));
  }
  return rows;
}
function shown(o){
  for(;o;o=o.parent)if(!o.visible)return false;
  return true;
}
