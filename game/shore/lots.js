import {oceanFront,strandLength} from '../strand.js';
import {UNIT} from '../channel.js';
import {eastBank} from '../big-bay.js';
import {creekDocks,creekHouses} from './creekside.js';
import {pointHomes} from './point.js';
import {oakDocks} from './oak-shore.js';
import {westDocks,westHouses} from './marina-shore.js';
import {firstPointDock,pointDocks} from './point-shore.js';
import {nearSlips} from './marina.js';
import {randomSeed} from '../math.js';

// Generator state where the beach rows have always begun.
const strandSeed=2449789740;

// Sample the developed shore from water toward land. Lot fronts follow
// the aerial, while the individual houses, docks and slips are fictional.
export function waterfront(distance,rand){
  const lots=[],piers=[];
  // The number picks a dock's boat and fittings, so new rows never change old ones.
  function traced([u,v,a,b,span,roof],k){
    const reach=Math.hypot(a-u,b-v)*UNIT,dx=(a-u)*UNIT/reach,dz=(b-v)*UNIT/reach;
    const x=u*UNIT,z=v*UNIT;
    // Find the bank under the walkway. The float stays where it was traced.
    let d=0;
    while(d<reach&&distance(x+dx*d,z+dz*d)>0)d+=.5;
    const length=Math.max(9,d);
    piers.push({x:x+dx*length,z:z+dz*length,dx,dz,creek:true,slip:true,moored:k%6!==2,length,
      back:Math.max(6,reach-length),k,span,roof,style:(k*3+1)%8});
  }
  creekDocks.forEach((row,i)=>traced(row,i+5));
  westDocks.forEach((row,i)=>traced(row,i+60));
  pointDocks.forEach((row,i)=>traced(row,i+firstPointDock));
  // The aerial has a big white sport boat along most of the long floats.
  for(const p of piers)if(p.span>=24){
    p.yacht=(p.x/UNIT|0)%2?1:-1;
    if(p.span<30)p.moored=false;
  }
  // Boats hang on lifts behind the floats where the next dock leaves room.
  for(const p of piers){
    const i=p.k;
    if(!p.span||p.length<13||p.span>22||i%3===1)continue;
    const side=i%2?1:-1;
    // Local +x runs along the float, as in buildWaterfront().
    p.lift=[side,-side].find(s=>{
      const a=s*4.9,out=p.length-5.2,x=p.x-p.dz*a-p.dx*out,z=p.z+p.dx*a-p.dz*out;
      return distance(x,z)>2&&!piers.some(q=>q!==p&&q.span&&Math.abs((x-q.x)*q.dz-(z-q.z)*q.dx)<4.6&&Math.hypot(x-q.x,z-q.z)<q.length+6);
    });
  }
  for(const [u,v,style] of [...westHouses,...creekHouses]){
    const x=u*UNIT,z=v*UNIT;
    // Face the nearest dock's float, like the porches in the aerial.
    let near,best=Infinity;
    for(const p of piers){
      const d=(p.x-x)**2+(p.z-z)**2;
      if(d<best){best=d;near=p}
    }
    if(distance(x,z)>-9)continue;
    const setback=17,{dx,dz}=near;
    lots.push({x:x-dx*setback,z:z-dz*setback,dx,dz,creek:true,slip:false,length:0,style,setback,scale:.8});
  }
  let east=3;
  for(const [u,v,a,length] of eastBank){
    const dx=Math.sin(a),dz=Math.cos(a);
    let x=u*UNIT,z=v*UNIT;
    // Project each aerial front onto the coast used by the physics.
    for(let step=0;step<3;step++){
      const d=distance(x,z);
      x+=dx*d;z+=dz*d;
    }
    const setback=18.7;
    if(distance(x+dx*setback,z+dz*setback)>-12)continue;
    if(lots.some(l=>(l.x-x)**2+(l.z-z)**2<20**2))continue;
    const style=(east++*3+1)%8;
    const lot={x,z,dx,dz,creek:true,slip:true,moored:style!==4,length,style,setback,scale:.86+.03*(style%4)};
    lots.push(lot);piers.push(lot);
  }
  oakDocks.forEach((row,i)=>traced(row,i+57));
  // The yard clutter draws its dice in this order. Newer rows go last.
  piers.push(...piers.splice(creekDocks.length,westDocks.length+pointDocks.length));
  // The creek no longer draws a fixed count of random numbers. Resume the
  // beach from the state it always had, so no oceanfront house moves.
  rand=randomSeed(strandSeed);
  // Edisto's oceanfront houses face the tangent of the shore. Leave
  // openings for access paths and stagger a second row beyond the road.
  for(let s=85;s<strandLength;s+=21.5+rand()*8.9){
    const front=oceanFront(s);
    if(front.x>822*UNIT)break;
    if(rand()<.046)continue;
    const west=front.x<183*UNIT;
    for(const rear of [false,true]){
      if(rear&&rand()<.23)continue;
      const {x,z,dx,dz}=rear?oceanFront(s+11.73):front;
      const setback=(rear?98:west?63:47)+rand()*13;
      const u=x+dx*setback,v=z+dz*setback;
      if(distance(u,v)>-16||nearSlips(u,v))continue;
      if(lots.some(l=>(u-l.x-l.setback*l.dx)**2+(v-l.z-l.setback*l.dz)**2<19.6**2))continue;
      let style=Math.floor(rand()*8);
      if(lots.slice(-3).some(l=>l.style===style))style=(style+3)%8;
      lots.push({x,z,dx,dz,setback,rear,style,creek:false,slip:false,length:0,scale:.84+.28*rand()});
    }
  }
  lots.push(...pointHomes.map(home=>({...home})));
  function clearance(x,z){
    let min=Infinity;
    for(const p of piers){
      const X=x-p.x,Z=z-p.z;
      if(Math.abs(X)>47||Math.abs(Z)>47)continue;
      const along=-(X*p.dx+Z*p.dz),across=X*p.dz-Z*p.dx;
      const tip=along-p.length;
      min=Math.min(min,Math.hypot(Math.max(0,Math.abs(across)-1.1),Math.max(0,tip)),
        Math.hypot(Math.max(0,Math.abs(across)-(p.span??10)*.5-.2),Math.max(0,Math.abs(tip)-1.5)));
      if(p.lift)min=Math.min(min,Math.hypot(Math.max(0,Math.abs(across+p.lift*4.9)-1.8),Math.max(0,Math.abs(tip+5.2)-3.3)));
      if(p.yacht)min=Math.min(min,Math.hypot(Math.max(0,Math.abs(across+p.yacht*(p.span*.5-5.8))-5.8),Math.max(0,Math.abs(tip-3.7)-1.9)));
      if(p.moored)min=Math.min(min,Math.hypot(Math.max(0,Math.abs(across)-3.2),tip-3.57)-1.42);
    }
    return min;
  }
  return {lots,piers,clearance};
}

// Bin the footpaths once so streaming a dune tile only samples cottages
// next to it. Offset the sandy cut through the grass from the stairs
// and flare its mouth where it reaches the open beach.
export function beachTrails(lots,tile){
  const tiles=new Map();
  for(const l of lots){
    if(l.creek||l.rear)continue;
    const {x,z,dx,dz,setback}=l;
    const u=x+dx*setback,v=z+dz*setback;
    for(let i=Math.floor((Math.min(x,u)-13)/tile);i<=Math.floor((Math.max(x,u)+13)/tile);i++){
      for(let j=Math.floor((Math.min(z,v)-13)/tile);j<=Math.floor((Math.max(z,v)+13)/tile);j++){
        const id=i*512+j;
        if(!tiles.has(id))tiles.set(id,[]);
        tiles.get(id).push(l);
      }
    }
  }
  return tiles;
}

// About half the oceanfront houses have a timber walkover in the 2003 aerial.
export const hasWalkover=l=>!l.creek&&!l.rear&&l.setback>40&&l.style%2===0&&l.style!==4;

export function pathEdge(paths,x,z){
  let gap=Infinity;
  for(const l of paths){
    const u=x-l.x,v=z-l.z;
    const s=u*l.dx+v*l.dz;
    if(s<11||s>l.setback-5)continue;
    const t=(s-11)/(l.setback-16);
    const width=(l.style===4?1.58:.91)+.68*(1-t)**3;
    // Under a walkover the cut runs straight below the deck.
    const bend=hasWalkover(l)?0:(1-t)*Math.sin(l.x*.52)*6+.76*Math.sin(t*6.28+l.style);
    gap=Math.min(gap,Math.abs(u*l.dz-v*l.dx-bend)-width);
  }
  return gap;
}
