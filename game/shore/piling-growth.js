import * as T from 'three';
import {randomSeed} from '../math.js';
import {uploadRange} from '../placement.js';
import {worn} from '../finishes.js';
import {finish,mesh} from '../shapes.js';
import {look} from '../governor.js';

// A whole pier shares a single opaque mesh. Keep the stained wood first
// in the index. The shells of nearby piles follow it as the boat moves.
const mud=new T.Color(0x322e28),white=new T.Color(0xffffff);
let paint;
// One repeating swatch for all the piles. Strands follow the grain,
// broken up by silt and flecks of pale shell. The top is reserved for
// untinted shell geometry so it can share the stained timber draw.
function patina(){
  const size=128,bytes=new Uint8Array(size*size*4),rand=randomSeed(219);
  for(let x=0;x<size;x++){
    const grain=rand();
    let streak=grain;
    for(let y=0;y<size;y++){
      const k=4*(x+y*size);
      streak=.83*streak+.17*rand();
      const grit=rand(),v=y+5*Math.sin(.25*x)+2*Math.sin(.82*x)+streak*15+grit*9;
      const olive=v>67&&v<100;
      const tone=22*grain+71*streak+36*grit-40;
      const salt=grit>.91&&v<94&&v>42?(grit-.91)*1360:0;
      bytes[k]=Math.max(8,tone+(olive?61:53)+salt);
      bytes[k+1]=Math.max(9,tone+(olive?72:46)+salt*.94);
      bytes[k+2]=Math.max(6,tone+29+salt*.88);
      bytes[k+3]=255;
    }
  }
  bytes.fill(255,4*size*116);
  const map=new T.DataTexture(bytes,size,size);
  map.colorSpace=T.SRGBColorSpace;
  map.wrapS=T.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return worn(finish(0xffffff,.73,0,{map,vertexColors:true}),'skin');
}
const chalk=new T.Color(0xe5d6b5),slate=new T.Color(0x635d52),lip=new T.Color(0xafa28b);
const turn=2*Math.PI;
// An oyster is up to 19 cm long and a barnacle rim 6 cm across. Both are
// down to a few pixels here. Refresh well before the boat can close in.
// Performance stops where an oyster is under four pixels on a phone.
const fullRange=[50,22],shortRange=[30,13],step=5;

// Performance grows fewer shells on each pile. Keep both counts of indices
// even, since WebGPU uploads whole words.
export function pilingGrowth(rich=look('creek')){
  const clusters=rich?8:5,rims=rich?12:4;
  const positions=[],colors=[],uv=[],bands=[],shells=[],piles=[];
  function vertex(x,y,z,color,light,u=0,v=1){
    uv.push(u,v);
    colors.push(color.r*light,color.g*light,color.b*light);
    return positions.push(x,y,z)/3-1;
  }
  // All heights are local to the fixed timber, including the old high
  // water mark. A tide change only moves the parent. Never reseed it.
  function add(x,z,r,zero=0,high=.32){
    const rand=randomSeed(Math.imul(Math.round(x*100),7919)^Math.round(z*100));
    const sides=10,base=positions.length/3,first=shells.length;
    const phase=rand()*turn,green=.025+.107*rand();
    for(let j=0;j<sides;j++){
      const a=turn*j/sides,c=Math.cos(a),s=Math.sin(a);
      const edge=.052*Math.sin(3*a+phase)+rand()*.041;
      const stripe=.76+rand()*.41;
      const line=(y,dr,v)=>vertex(x+c*(r+dr),zero+y,z+s*(r+dr),white,stripe,j/sides+phase,v);
      line(-1.08,.008,0);
      line(-.53+edge,.02,.27);
      line(-.21+edge,.016,.5);
      line(green+edge,.008,.73);
      line(high+edge,.004,.85);
      for(let k=0;k<4;k++){
        const i=base+5*j+k,n=i+5;
        bands.push(i,i+1,n,n,i+1,n+1);
      }
    }

    // Close the texture seam without interpolating back across the image.
    for(let j=base;j<base+5;j++){
      const i=3*j;
      vertex(positions[i],positions[i+1],positions[i+2],white,colors[i],1+phase,uv[2*j+1]);
    }

    // Irregular fans growing out and up from a shared hinge. The pale
    // ridge catches the light above the darker cup of the next oyster.
    for(let cluster=0;cluster<clusters;cluster++){
      const angle=phase+cluster*2.4+rand()*.53,h=-.68+rand()*.53;
      for(let j=0;j<5;j++){
        const a=angle+rand()*1.17,c=Math.cos(a),s=Math.sin(a);
        const y=zero+h+rand()*.22,len=.073+rand()*.113,w=len*(.22+.13*rand());
        const out=.052+.073*rand(),tilt=(rand()-.5)*w;
        const point=(u,v,d,color)=>vertex(x+c*(r+d)-s*u,y+v,z+s*(r+d)+c*u,color,.64+.42*rand());
        const foot=point(0,0,.006,mud);
        const left=point(-w,len*.74,out*.64,slate);
        const ridge=point(tilt,len*.72,out,lip);
        const right=point(w,len*.85,out*.65,slate);
        const rim=rand()<.6?chalk:lip;
        const l=point(-.8*w,len*.94,out*.84,rim);
        const tip=point(tilt,len,out*1.06,chalk);
        const end=point(.77*w,len*.98,out*.86,rim);
        shells.push(foot,left,ridge,foot,ridge,right,left,l,ridge,l,tip,ridge,ridge,tip,end,ridge,end,right);
      }
    }
    const middle=shells.length;
    // Chalky barnacle rims with recessed, dark centers above the oysters.
    for(let j=0;j<rims;j++){
      const a=rand()*turn,c=Math.cos(a),s=Math.sin(a);
      const y=zero-.24+rand()*.46,w=.012+.019*rand();
      const center=vertex(x+c*(r+.016),y,z+s*(r+.016),mud,.62);
      for(let k=0;k<5;k++){
        const u=w*Math.cos(k*turn/5),v=w*Math.sin(k*turn/5);
        vertex(x+c*r-s*u,y+v,z+s*r+c*u,slate,.8);
        const d=r+.013+w*.71;
        vertex(x+c*d-s*u*.51,y+v*.51,z+s*d+c*u*.51,chalk,.7+.43*rand());
        const i=center+1+2*k,n=center+1+2*((k+1)%5);
        shells.push(i,i+1,n,n,i+1,n+1,center,n+1,i+1);
      }
    }
    piles.push({x,z,r,first,middle,last:shells.length});
  }
  function attach(parent){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(bands.concat(shells));
    g.computeVertexNormals();
    paint??=patina();
    const growth=mesh(parent,g,paint);
    growth.name='Intertidal shells and algae';
    growth.castShadow=false;
    growth.userData.bandCount=bands.length;
    growth.userData.shells={piles,range:rich?fullRange:shortRange,index:new g.index.array.constructor(shells),x:NaN,z:NaN,count:0};
    return growth;
  }
  return {add,attach};
}

// The tide only lifts a pier, so its place on the chart never changes.
// Compose it here. Three's own world update would clear the flags that
// the other parts of the pier still need on the next draw.
function chart(growth){
  const place=new T.Matrix4();
  for(let o=growth;o;o=o.parent){
    if(o.matrixAutoUpdate)o.updateMatrix();
    place.premultiply(o.matrix);
  }
  return place.invert();
}

// Every pier the boat has come near, for the wakes that slap its piles.
export const stands=[];

// Pass the boat's world position, or nothing once the whole pier is far off.
const spot=new T.Vector3();
export function shellDetail(growth,boat){
  const {geometry:g,userData:{bandCount,shells}}=growth;
  if(!boat)return g.setDrawRange(0,bandCount);
  if(!shells.inverse){shells.inverse=chart(growth);stands.push(shells)}
  spot.set(boat.x,0,boat.z).applyMatrix4(shells.inverse);
  // The negated test also catches the first visit, before there is a spot.
  if(!(Math.hypot(spot.x-shells.x,spot.z-shells.z)<step)){
    shells.x=spot.x;shells.z=spot.z;
    let n=bandCount;
    const [shellRange,barnacleRange]=shells.range;
    for(const {x,z,first,middle,last} of shells.piles){
      const d=Math.hypot(x-spot.x,z-spot.z);
      if(d>=shellRange)continue;
      const part=shells.index.subarray(first,d<barnacleRange?last:middle);
      g.index.array.set(part,n);n+=part.length;
    }
    shells.count=n-bandCount;
    if(shells.count)uploadRange(g.index,shells.count,bandCount);
  }
  g.setDrawRange(0,bandCount+shells.count);
}
