import * as T from 'three';
import {fixedPlacement} from './placement.js';
import {finish,mesh,paint,pipe,rod,box,batch} from './shapes.js';
import {randomSeed} from './math.js';
import {boats,fits,original} from './boats.js';

// Ten bait poles outboard to starboard, shared by both hulls.
export function poleRack(parent){
  // Stagger the ferrules for a tucked-outboard bundle with ten individually removable poles.
  const shaft=paint(64,1024,c=>{
    const rng=randomSeed(316);
    c.fillStyle='#eaa12c';c.fillRect(0,0,64,1024);
    for(const s of [0,33,61,946,967,1012]){
      c.fillStyle=s===33||s===967?'#211f21':'#f8eabe';c.fillRect(0,s,64,s===33?14:11);
    }
    for(let i=0;i<1700;i++){
      c.fillStyle=rng()<.45?'#31231733':'#ffe6b836';
      c.fillRect(rng()*64,rng()*1024,rng()*3,1+rng()*6);
    }
  });
  const stick=new T.CylinderGeometry(.017,.019,4.27,10).rotateX(Math.PI/2);
  const poles=new T.InstancedMesh(stick,finish(0xffffff,.53,0,{map:shaft}),10);
  poles.name='Outboard poles';poles.castShadow=poles.receiveShadow=true;
  const m=new T.Matrix4();
  for(let i=0;i<10;i++){
    const u=i%3,v=Math.floor(i/3);
    m.makeRotationX(.028);
    m.setPosition(1.247+u*.035+(v%2)*.017,.862+v*.033,.335+(i%4)*.043);
    poles.setMatrixAt(i,m);
    poles.setColorAt(i,new T.Color().setHSL(.125,.46,.78+.067*(i%4)));
  }
  poles.userData.fit=fits('poles');
  // A full bound is shared even when the first view of a friend is empty.
  poles.computeBoundingSphere();parent.add(poles);
  return poles;
}

// Loose gear from the reference trip. Handy to the bow angler but clear
// of the center casting lane and the forward passenger.
// Each hull has its own buckets and pole saddles.
export function deckGear(parent,id=original){
  const g=new T.Group();g.name='Deck gear';parent.add(g);
  const {gear:{basket:tub,bait:port,saddles},poles:{at:[sx,sy,sz]}}=boats[id];
  const red=finish(0xcc3216,.6),white=finish(0xefe9d9,.62),chrome=finish(0xbac1b9,.25,.65);
  function rim(m,x,y,z,r,t){
    mesh(g,new T.TorusGeometry(r,t,6,40),m,x,y,z).rotation.x=Math.PI/2;
  }
  if(tub)bucket();
  mesh(g,new T.CylinderGeometry(.154,.128,.314,36,1,true),finish(0xecead8,.5,0,{side:T.DoubleSide}),port,.476,-1.11);
  rim(white,port,.633,-1.11,.154,.008);
  mesh(g,new T.CylinderGeometry(.141,.141,.04,32),finish(0x352c1f),port,.521,-1.11);
  for(let i=0;i<7;i++)rim(i%2?white:chrome,port,.543+i*.009,-1.11,.096,.008);
  function bucket(){
    const basket=paint(768,240,c=>{
      c.fillStyle='#d93414';c.fillRect(0,0,768,240);
      c.globalCompositeOperation='destination-out';
      for(let j=0;j<10;j++)for(let i=0;i<38;i++){
        c.beginPath();c.arc((i+.5)*768/38,32+j*20,6.4,0,Math.PI*2);c.fill();
      }
    });
    basket.colorSpace=T.SRGBColorSpace;
    const perforated=finish(0xffffff,.53,0,{map:basket,alphaTest:.5,side:T.DoubleSide});
    const x=.69,z=-1.19;
    mesh(g,new T.CylinderGeometry(.194,.139,.33,40,1,true),perforated,x,.48,z);
    mesh(g,new T.CylinderGeometry(.142,.14,.012,32),red,x,.317,z);
    rim(red,x,.646,z,.194,.015);
    for(const a of [-1,1]){
      const u=x+a*.176;
      pipe(g,white,[[u,.63,z-.07],[u,.689,z-.064],[u,.694,z],[u,.689,z+.064],[u,.63,z+.07]],.012,16);
    }
  }
  // Three saddles sit beyond the starboard rail.
  const braid=finish(0x303335,.78);
  for(const [i,k] of [-1.12,.31,1.86].entries()){
    const y=.872-.028*(k-sz)+sy,out=saddles[i];
    rod(g,chrome,[out,y-.045,k],[1.368+sx,y-.045,k],.015);
    rod(g,chrome,[1.366+sx,y-.045,k],[1.366+sx,y+.06,k],.012);
    box(g,braid,1.288+sx,y-.029,k,.158,.02,.086,.007);
    for(const a of [-1,1]){
      pipe(g,braid,[[out,y-.045,k+a*.02],[1.211+sx,y-.047,k+a*.022],[1.235+sx,y+.089,k+a*.016],
        [1.277+sx,y+.117,k-a*.009],[1.348+sx,y+.07,k-a*.026],[1.355+sx,y-.046,k-a*.036],[1.242+sx,y-.058,k-a*.025]],.009,23);
    }
    rod(g,white,[1.318+sx,y+.075,k-.024],[1.318+sx,y+.075,k+.024],.016);
  }
  const cord=finish(0xb52b21,.75);
  const [dx,,dz]=boats[id].helm.at;
  const loop=[[-.35,1.02,.25],[-.415,.84,.327],[-.366,.707,.361],[-.231,.663,.399],[-.16,.79,.416]];
  pipe(g,cord,loop.map(([x,y,z])=>[x+dx,y,z+dz]),.0039,24);
  batch(g,{palette:true}).traverse(o=>{
    fixedPlacement(o);
    // The holes give the basket's shadow a shader of its own, and the film
    // never shows it. See shade() in gpu/warm.js.
    if(o.material?.alphaTest)o.userData.shade=-1.8;
  });
  return g;
}

export function mealCake(scene){
  const geo=new T.SphereGeometry(1,48,32),pts=geo.attributes.position,rng=randomSeed(171);
  const colors=[];
  for(let i=0;i<pts.count;i++){
    const x=pts.getX(i),y=pts.getY(i),z=pts.getZ(i);
    const seam=Math.abs(x+.19*z-.094*Math.sin(8*z)-.18);
    const fissure=Math.exp(-seam*27)*Math.max(0,y);
    const r=1+.024*Math.sin(x*32+y*23+z*9)-.17*fissure;
    pts.setXYZ(i,x*.075*r,y*.04*r,z*.095*r);
    const k=(.67+.49*rng())*(1-.89*fissure);
    colors.push(k,.89*k,.76*k);
  }
  geo.computeVertexNormals();
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return mesh(scene,geo,finish(0x926437,.97,0,{vertexColors:true}));
}
