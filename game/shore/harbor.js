import {pilingGrowth,shellDetail} from './piling-growth.js';
import {otherWear,topsides,cleanPaint} from '../workboat.js';
import {contactsAt} from '../water-contacts.js';
import * as T from 'three';
import {fixedPlacement,setElevation} from '../placement.js';
import {atMarina,berths,quayAngle,restaurant,shrimpDocks,shrimpSheds,trawlers,walkways,wings} from './marina.js';
import {blue,trawler,white,wood,yellow} from './marine-gear.js';
import {randomSeed} from '../math.js';
import {batch,box,compactParts,finish,footless,paint,rod,surface,ditherFade,shoreBatch,trimBox} from '../shapes.js';
import {look} from '../governor.js';
import {ageFrom,unmarked,worn} from '../finishes.js';
import {lighting} from '../sky.js';
import {waterfrontRow,waterfrontView} from './waterfront-view.js';

// Hulls at the fuel dock range from open skiffs to overnight fishing boats.
// Reuse each fitted hull across its berths rather than drawing separate rails.
// Boats of one kind share their finishes. Draw only those in view.
function flotilla(parent,g,poses,place,rows,half,radius,shrimpBoat=false){
  const items=g.children.map(part=>{
    const row=shoreBatch(part.geometry,part.material,poses.length);
    parent.add(row);
    return row;
  });
  const row=waterfrontRow(items,place);
  const contacts=contactsAt(parent),hulls=[];
  for(const m of poses){
    const lot={m};
    row.add(lot);
    if(!contacts)continue;
    // Static berths only need one conversion to chart coordinates. The
    // sport boats face local -X and the trawlers face local -Z.
    const a=place.clone().multiply(m).elements,k=shrimpBoat?8:0;
    const scale=Math.hypot(a[k],a[k+2]);
    hulls.push({lot,x:a[12],z:a[14],yaw:Math.atan2(-a[k],a[k+2]),half:half*scale,radius:radius*scale});
  }
  // Start with the whole fleet, for anything drawn before a camera moves.
  row.show(null);
  rows.push(contacts?{show(view){
    row.show(view);
    for(const hull of hulls)if(hull.lot.visible)contacts.vessel(hull);
  }}:row);
}

function moorings(parent,m,place,rows){
  const {cream,windowPane,dark,iron,patina}=m;
  const graphite=finish(0x1b232c,.24,.24);
  const hulls=[0xefeee5,0x7ca0a3,0xced9df,0x274459,0xe5deca];
  for(let style=0;style<hulls.length;style++){
    // Empty styles have no instance matrices. WebGPU cannot bind an
    // empty transform buffer and this hull is never visible anyway.
    const boats=berths.filter(b=>b.style===style);
    if(!boats.length)continue;
    const g=new T.Group(),fly=style===3||style===4,open=style===1;
    const enamel=finish(hulls[style],.29,.09,{side:T.DoubleSide,bumpMap:otherWear?null:patina,bumpScale:.027});
    const h=fly?1.48:.94,w=fly?1.52:1.24;
    const curve=[[-4.54,0,1.23],[-4.21,.31,1.19],[-3.48,.73,1.12],[-2.91,.92,1.07],[-2.05,1,1.02],[.08,1,1],[2.68,.96,.95],[3.61,.89,.95]];
    for(const sign of [-1,1]){
      const path=curve.map(([x,y,z])=>[x,z*h,sign*w*y]);
      const section=([x,y,z])=>{
        const r=Math.min(1,3.61-x);
        return [[x+.57*r,-.66,0],[x+.34*r,.016,z*.77],[x+.24*r,.22,z*.86],[x+.05*r,.74*y,z*.98],[x,y,z]];
      };
      topsides(surface(g,enamel,path.map(section)),0,h,8.4,-.46,sign<0);
      topsides(surface(g,enamel,[section(path.at(-1)),section(path.at(-1)).map(([x,y])=>[x,y,0])]),2,h,7);
      const deck=surface(g,enamel,path.map(([x,y,z])=>[[x,y,z],[x,y-.017,z*.896],[x,y-.187,z*.86],[x,y-.187,0]]));
      cleanPaint(deck);
      for(const x of [-1.31,2.34]){
        const y=x<1?h: h*.942,z=sign*w*(x<1?1:.97);
        rod(g,dark,[x+.09,y+.043,z*.9],[x,y-.12,z+sign*.13],.017,.018,5);
        rod(g,cream,[x,y-.129,z+sign*.13],[x+.037,y-.67,z+sign*.155],.118,.092,8);
        rod(g,graphite,[x,y-.151,z+sign*.13],[x,y-.191,z+sign*.13],.124,.124,8);
      }
      for(let i=1;i<path.length;i++){
        const [x,y,z]=path[i],p=path[i-1];
        rod(g,graphite,p,path[i],.04,.04,6);
        if(i<6){
          rod(g,iron,path[i],[x,y+.42,z],.025,.025,5);
          rod(g,iron,[p[0],p[1]+.42,p[2]],[x,y+.42,z],.028,.028,5);
        }
      }
      if(fly){
        for(let j=0;j<3;j++)box(g,windowPane,-2.01+j*.84,h+.83,sign*1.096,.73,.5,.049);
        rod(g,cream,[.34,3.12,sign*.66],[3.67,8.28,sign*1.33],.032,.019,6);
      }
      for(const x of [-.79,.84])rod(g,cream,[x,h,sign*.84],[x,h+1.9,sign*.84],.042,.039,6);
      box(g,graphite,3.84,.81,sign*.42,.69,1.21,.53,.124);
    }
    box(g,cream,2.69,h+.166,0,.63,.493,w*1.45,.107);
    box(g,cream,1.04,h+.17,0,.71,.617,1.46,.11);
    box(g,graphite,1.04,h+.077,0,.719,.09,1.471);
    box(g,cream,-.63,h+.42,0,fly?3.56:.89,fly?1.47:.9,fly?2.16:1.19);
    box(g,windowPane,fly?-2.42:-1.13,h+1.01,0,.1,.63,fly?2.14:1.08).rotation.z=-.22;
    if(!open)box(g,style%2?graphite:cream,0,h+1.91,0,2.85,.129,2.13,.053);
    if(fly){
      box(g,cream,-.79,h+2.23,0,1.15,.56,1.69,.07);
      box(g,windowPane,-1.211,h+2.673,0,.084,.526,1.67).rotation.z=-.38;
      for(const sign of [-1,1]){
        rod(g,iron,[1.82,h,sign*.99],[.64,h+1.86,sign*.99],.035,.035,6);
        rod(g,iron,[.74,h+1.862,sign*1.04],[.74,h+2.441,sign*1.04],.026,.026,6);
        rod(g,iron,[-1.31,h+2.441,sign*1.04],[.74,h+2.441,sign*1.04],.026,.026,6);
        rod(g,iron,[.71,h+1.89,sign*.74],[.56,h+3.11,sign*.74],.046,.046,6);
        for(let j=0;j<5;j++)rod(g,iron,[1.66-j*.215,h+.28+j*.34,sign*.82],[1.66-j*.215,h+.28+j*.34,sign*1.143],.033,.033,6);
      }
      rod(g,iron,[-.56,h+2.69,0],[-.6,h+3.32,0],.052);
      rod(g,cream,[-.61,h+3.25,0],[-.61,h+3.55,0],.31);
      rod(g,graphite,[-.8,h+2.5,.6],[-.54,h+5.26,.62],.023,.01);
    }
    for(const sign of [-1,1]){
      rod(g,iron,[.05,h+1.36,sign*.59],[.05,h+1.88,sign*.97],.054,.054,6);
      box(g,iron,3.74,1.09,sign*.418,.19,.036,.56);
    }
    compactParts(batch(g,{palette:true}));
    const tr=new T.Object3D();
    flotilla(parent,g,boats.map(({u,v,side})=>{
      tr.position.set(u,0,-v);
      tr.rotation.y=(side>0?Math.PI:0)+.029*Math.sin(u+v);
      tr.rotation.z=.017*Math.cos(u-v);
      tr.scale.setScalar(fly?1.08:open?.79:.94);
      tr.updateMatrix();
      return tr.matrix.clone();
    }),place,rows,3.72,w*.77);
  }
}

// Fixed timber wharves and the low sheds behind them. Three finishes, so
// the whole yard is three draws whichever way the creek is seen.
function shrimpYard({timber,dark,siding}){
  const g=new T.Group();
  g.name='Shrimp docks';g.userData.urgent=3;
  for(const [u,v,a,b,w] of shrimpDocks){
    const x=(u+a)*.5,z=-(v+b)*.5,l=Math.abs(a-u)||w,d=Math.abs(b-v)||w;
    trimBox(box(g,dark,x,1.03,z,l,.3,d),2);
    box(g,timber,x,1.25,z,l+.1,.15,d+.1);
    const long=Math.max(l,d),n=Math.ceil(long/4.6);
    for(let i=0;i<=n;i++)for(const s of [-1,1]){
      const t=(i/n-.5)*(long-.4),off=s*w*.5,top=i%2?1.2:2.5+.35*Math.sin(u+i*2.4);
      const px=l>d?x+t:x+off,pz=l>d?z+off:z+t;
      footless(rod(g,timber,[px,-1.25,pz],[px,top,pz],.19,.16,6));
    }
  }
  for(const [u,v,w,d,h] of shrimpSheds){
    const z=-v,open=d<9,rise=w*.17;
    if(open)for(const a of [-1,1])for(const b of [-1,1])
      rod(g,timber,[u+a*w*.46,-1.25,z+b*d*.46],[u+a*w*.46,h+1.2,z+b*d*.46],.14,.14,7);
    else{
      box(g,siding,u,h*.5+.3,z,w,h+1.8,d);
      box(g,dark,u,1.75,z-d*.5-.03,w*.34,2.5,.08);
      for(const a of [-1,1])box(g,dark,u+a*w*.33,2.2,z-d*.5-.05,1.2,1,.09);
      box(g,siding,u,h+1.2+rise*.3,z,w*.4,rise*.6,d*.98);
    }
    for(const a of [-1,1])
      box(g,siding,u+a*w*.265,h+1.2+rise*.5,z,Math.hypot(w*.53,rise),.14,d+1).rotation.z=-a*Math.atan2(rise,w*.53);
  }
  batch(g);
  // Have its shader ready before a jump to the docks.
  g.traverse(p=>{p.castShadow=false;p.userData.soon=true});
  return g;
}

// Redraw the round parts of a finished boat with fewer sides. Every rope,
// tire and rail keeps its place, size and color. Fittings too small to see
// from the next boat are left off.
function plainer(group){
  const between=(n,low,high)=>Math.max(low,Math.min(high,n));
  for(const part of [...group.children]){
    const g=part.geometry,p=g.parameters;
    let next;
    g.computeBoundingSphere();
    if(g.boundingSphere.radius<.14&&g.type!=='SphereGeometry'||g.type==='CylinderGeometry'&&p.height<.06){
      group.remove(part);continue;
    }
    if(g.type==='CylinderGeometry'){
      const thin=Math.max(p.radiusTop,p.radiusBottom)<.1;
      next=new T.CylinderGeometry(p.radiusTop,p.radiusBottom,p.height,thin?3:5,1,thin);
    }else if(g.type==='TubeGeometry')
      next=new T.TubeGeometry(p.path,between(Math.round(p.tubularSegments*.4),5,12),p.radius,3,p.closed);
    else if(g.type==='TorusGeometry')next=new T.TorusGeometry(p.radius,p.tube,4,9);
    else if(g.type==='SphereGeometry')next=new T.SphereGeometry(p.radius,4,2);
    else if(g.type==='RoundedBoxGeometry'){
      const {x,y,z}=g.parameters.size??new T.Box3().setFromBufferAttribute(g.attributes.position).getSize(new T.Vector3());
      next=new T.BoxGeometry(x,y,z);
    }else if(part.material.alphaTest)next=halfNet(g);
    if(next)part.geometry=next;
  }
}
// The hanging net is a 25 by 25 grid. Every other row and column will do.
function halfNet(g){
  const at=[],next=g.clone();
  for(let j=2;j<=24;j+=2)for(let i=2;i<=24;i+=2){
    const d=j*25+i,c=d-2,b=d-50,a=b-2;
    at.push(a,b,d,d,c,a);
  }
  next.setIndex(at);
  return next;
}

// Three trawlers share one hull and its raised rig. The boats at the docks
// in the 2003 aerial run from about 15 to 20 metres.
function shrimpFleet(parent,place,rows){
  const g=dockedTrawler(),tr=new T.Object3D();
  flotilla(parent,g,trawlers.map(({u,v,heading,len},i)=>{
    tr.position.set(u,0,-v);
    tr.rotation.set(0,-heading*Math.PI/2+.02*(i-1),.008*(i-1));
    tr.scale.setScalar(len/16);
    tr.updateMatrix();
    return tr.matrix.clone();
  }),place,rows,7.6,2.04,true);
}

// Also tied up at Bennett's Point. Build it once and share its shapes.
let docked;
export function dockedTrawler(){
  return (docked??=buildTrawler()).clone();
}
function buildTrawler(){
  const g=new T.Group();
  trawler(g,true);
  // Only Fidelity pays for the smooth ropes and rails. ?rig=on or off compares.
  if(!look('rig'))plainer(g);
  // One salt-dulled gloss lets every plain color share a draw. Performance
  // also drops the fine wear on the paint, but keeps the hull and windows.
  const kept=look('rig')?[]:[white,blue,wood,yellow];
  const plain=new Map();
  for(const part of g.children){
    const {material:q}=part;
    if(q.transparent||q.map&&!kept.includes(q))continue;
    if(!plain.has(q))plain.set(q,finish(q.color.getHex(),.62,0,{side:T.DoubleSide}));
    part.material=plain.get(q);
  }
  return compactParts(batch(g,{palette:true}));
}

// South Carolina 2023 RGB aerial for the five finger docks, Pressley's
// own dock photos for the upstairs dining room, fascia and festoon lights.
export function harbor(scene,m){
  const {cream,timber,dark,iron,siding,windowPane,patina}=m,rand=randomSeed(186);
  const g=new T.Group(),[ox,oz]=atMarina(0,0);
  g.position.set(ox,0,oz);g.rotation.y=-quayAngle;scene.add(g);g.name='Edisto Marina';g.userData.urgent=3;
  const fascia=worn(finish(0x293f50,.56,.21,{map:patina}),'siding');
  const lamp=finish(0xffe1a6,.36,0,{emissive:0xffad59});
  const board=paint(1024,240,c=>{
    c.fillStyle='#153044';c.fillRect(0,0,1024,240);
    c.lineWidth=5;c.strokeStyle='#eddeac';c.strokeRect(9,9,1006,222);
    c.fillStyle='#fbebba';c.textAlign='center';c.font='bold 147px Georgia';
    c.fillText('PRESSLEY’S',512,143,945);
    c.font='bold 55px Georgia';c.fillText('A T   T H E   M A R I N A',512,209);
  });
  const name=finish(0xffffff,.65,0,{map:board,emissiveMap:board,emissive:0xffdfa7});
  const piers=new T.Group(),land=new T.Group(),guides=new T.Group(),growth=pilingGrowth();
  piers.name='Marina floats';guides.name='Marina guide piles';
  g.add(piers,land,guides);
  const bumper=finish(0x284c99,.39,.03);
  const shorePower=finish(0xfff1d3,.35,0,{emissive:0xffca76});
  const cap=worn(finish(0x28292d,.39,.18),'trim');
  // Pilings and villa walls take their color plain. A white picture gives them
  // the shader the dock sheds have already made. With one of their own, the
  // villas' windows and railings hung in the air on a phone until it came.
  const blank=paint(4,4,(c,w,h)=>{c.fillStyle='#ffffff';c.fillRect(0,0,w,h)});
  const piling=worn(finish(0xb7af9e,.86,0,{map:blank,bumpMap:patina,bumpScale:.092}),'pile');
  for(const {u,v,style,outside} of berths){
    const side=outside?-1:1;
    const h=style>=3?1.52:style===1?.681:.82,beam=style>=3?1.42:style===1?.91:1.11;
    for(const sign of [-1,1]){
      rod(piers,dark,[u+sign*2.39,h,-v-side*beam],[u+sign*3.82,.79,-v-side*3.36],.024,.025,5);
      rod(piers,iron,[u+sign*3.51,.825,-v-side*3.36],[u+sign*4.12,.825,-v-side*3.36],.043,.043,6);
    }
  }
  for(const [u,v,a,b,w] of walkways){
    const cx=(u+a)*.5,cz=-(v+b)*.5,l=Math.abs(a-u)||w,d=Math.abs(v-b)||w;
    box(piers,dark,cx,.45,cz,l,.34,d);
    box(piers,timber,cx,.68,cz,l+.08,.133,d+.08);
    const long=Math.max(l,d),n=Math.ceil(long/8.5);
    if(w<1.5){
      for(let i=-1;i<=1;i++){
        const x=cx+i*3.5;
        rod(piers,bumper,[x-.72,.456,cz+.685],[x+.72,.456,cz+.685],.179,.179,8);
        for(const p of [-1,1])rod(piers,cap,[x+p*.69,.456,cz+.685],[x+p*.75,.456,cz+.685],.18,.167,7);
      }
    }
    for(let i=0;i<=n;i++){
      const x=u+(a-u)*i/n+(l>d?0:.5*w),z=-v+(v-b)*i/n+(l>d?.5*w:0);
      if(w<1.5&&i<n)continue;
      const top=rand()*.43+(w>1.5?2.77:2.16);
      rod(guides,piling,[x,-1.25,z],[x,top,z],.164,.147,9);
      growth.add(x,z,.162);
      rod(guides,cap,[x,top-.121,z],[x,top+.17,z],.161,.044,9);
      if(w>1.5&&i%2){
        box(piers,cream,x-.36,1.16,z-.21,.28,.83,.252);
        box(piers,cream,x-.36,1.615,z-.21,.374,.124,.329);
        box(piers,bumper,x-.36,1.521,z-.21,.312,.069,.286);
        box(piers,cap,x-.36,1.32,z-.076,.16,.193,.038);
        box(piers,shorePower,x-.36,1.625,z-.21,.39,.086,.356);
      }
    }
  }
  land.position.set(restaurant.u-172,0,-restaurant.v-31);
  // Wharf deck and a covered two-storey dining room on its seaward end.
  box(land,dark,172,1.07,26,20,.54,30);
  box(land,timber,172,1.39,26,20,.14,30);
  for(let u=162;u<=182;u+=4){
    for(let v=11;v<=31;v+=5){
      rod(land,timber,[u,-1.25,v],[u,1.46,v],.21);
      growth.add(u+land.position.x,v+land.position.z,.21);
    }
  }
  // Pivot at the restaurant wharf and let the low end rest on the float.
  const gangway=box(g,timber,restaurant.u,1,land.position.z+9.93,2.83,.32,3.4);
  gangway.castShadow=false;
  for(const side of [-1,1]){
    const x=172+side*8.6;
    box(land,cream,x,2.31,18,.12,.099,13.7);
    for(let i=0;i<27;i++)box(land,timber,x,1.89,11.43+i*.502,.102,.94,.09);
  }
  box(land,siding,172,4.83,31.1,16.7,7.05,14.96);
  box(land,fascia,172,8.55,30.91,17.58,1.34,15.86);
  box(land,iron,172,9.21,30.92,17.81,.24,16.14);
  box(land,siding,173.5,10,30.91,5.5,1.72,4.58);
  for(let i=0;i<8;i++){
    const u=164.8+2.06*i;
    m.pane(land,u,6.84,23.583,1.91,2.08,.103,[4,5,3,7][i%4]);
    box(land,windowPane,u,2.88,23.565,1.83,2.69,.12);
    box(land,cream,u-1.014,3.12,21.03,.137,3.48,.149);
    for(const sign of [-1,1])m.pane(land,172+sign*8.383,6.84,24.8+i*1.74,.112,2.09,1.56,i%3+3);
  }
  box(land,iron,172,4.64,22.24,17.51,.182,3.68).rotation.x=-.19;
  box(land,name,172,5.13,23.33,6.53,1.53,.18);
  box(land,name,180.46,4.98,29.3,.16,1.5,6.4);
  // Bay Creek Villas. Three residential floors, deep green angled
  // awnings and balconies above the shaded open parking level.
  const green=worn(finish(0x27504f,.71,.09,{map:patina}),'siding');
  const stucco=worn(finish(0xeee5cf,.82,0,{map:blank,bumpMap:patina,bumpScale:.043}),'siding');
  function gallery(gx,gz,len,angle){
    const row=new T.Group();land.add(row);row.position.set(gx-land.position.x,0,gz-land.position.z);row.rotation.y=angle;
    const bays=Math.round(len/8.04),w=len/bays;
    box(row,green,0,1.46,3.19,len-.39,3.03,4.51);
    box(row,stucco,0,7.37,1.16,len,8.95,11.88);
    box(row,iron,0,11.91,.04,len+.25,.24,14.59);
    box(row,stucco,0,12.44,.06,len,1.1,14.22);
    box(row,green,0,13.04,.06,len+.22,.15,14.44);
    for(let i=0;i<bays;i++){
      const u=(i-(bays-1)*.5)*w;
      box(row,stucco,u-w*.405,1.57,-5.07,.413,3.79,.422);
      box(row,stucco,u+3.05,7.36,-5.78,2.08,8.99,2.34);
      box(row,stucco,u-2.97,7.36,-5.78,2.08,8.99,2.34);
      box(row,green,u,12.21,-7.25,5.87,1.58,.163).rotation.x=-.282;
      for(let j=0;j<11;j++)box(row,green,u-2.78+j*.55,12.21,-7.34,.041,1.58,.144).rotation.x=-.282;
      box(row,green,u,11.43,-7.46,5.97,.27,.19);
      for(let j=0;j<3;j++){
        const y=2.92+j*2.99;
        box(row,cream,u,y,-6.01,w+.013,.19,2.57);
        m.pane(row,u,y+1.22,-4.832,3.462,2.26,.145,i%2||j===0?Math.floor(rand()*6):Math.floor(rand()*8));
        box(row,cream,u,y+1.22,-4.934,.081,2.26,.122);
        box(row,cream,u,y+.99,-7.14,4.03,.1,.108);
        for(let r=-6;r<=6;r++)box(row,cream,u+r*.306,y+.511,-7.14,.044,.908,.061);
        if((i+j)%3===0){
          box(row,windowPane,u-1.32,y+.58,-5.45,.382,1.08,.478);
          box(row,green,u-.93,y+.48,-5.94,.87,.09,.663);
        }
        const a=u+(i%2?-2.95:2.95);
        box(row,cream,a,y+1.44,-6.99,1.13,1.45,.081);
        m.pane(row,a,y+1.44,-7.05,.99,1.27,.065);
        if(i%3===1)box(row,green,a,y+1.78,-7.45,1.31,.118,1.2).rotation.x=-.58;
      }
    }
    for(const sign of [-1,1]){
      const x=sign*(len*.5+.02);
      for(let i=-1;i<=1;i++)for(let j=0;j<3;j++){
        const y=4.4+j*2.99,z=i*4.21+.68;
        m.pane(row,x,y,z,.112,1.48,1.89);
        box(row,green,x+sign*.4,y+.51,z,.14,1.47,2.23).rotation.z=sign*.44;
      }
    }
    batch(row);
  }
  for(const wing of wings)gallery(...wing);
  land.userData.lampCenters=[];
  for(let i=0;i<3;i++){
    const z=12+i*4.15;
    let prev;
    for(let j=0;j<=12;j++){
      const x=163.2+j*1.47,y=4.58-.85*Math.sin(j*Math.PI/12);
      if(j===0||j===12)rod(land,timber,[x,1.4,z],[x,4.64,z],.071);
      if(prev)rod(land,dark,prev,[x,y,z],.023,.023,5);
      rod(land,lamp,[x,y-.19,z],[x,y-.045,z],.083,.071,6);
      land.userData.lampCenters.push([x,y-.117,z,1.82]);
      prev=[x,y,z];
    }
  }
  for(let i=0;i<6;i++){
    const x=166+(i%3)*5,z=i<3?15.06:19.64;
    box(land,timber,x,2.24,z,2.53,.123,1.02);
    for(const side of [-1,1]){
      box(land,timber,x,1.93,z+side*.916,2.53,.117,.36);
      box(land,dark,x+side*.773,1.85,z,.146,.771,.85);
    }
  }
  batch(land);ageFrom(batch(piers));batch(guides);ageFrom(gangway);
  const shells=growth.attach(guides);
  for(const parent of [land,piers,guides])parent.traverse(p=>{p.castShadow=false});
  const yard=shrimpYard(m);g.add(yard);
  compactParts(g);
  // Decks, shore power, mooring lines and boats stay at water level.
  g.traverse(fixedPlacement);
  const boats=new T.Group();g.add(boats);
  g.updateMatrixWorld(true);
  const fleet=[],view=waterfrontView();
  moorings(boats,unmarked(m),g.matrixWorld,fleet);shrimpFleet(boats,g.matrixWorld,fleet);
  for(const row of boats.children)fixedPlacement(row);
  // The cutoff is measured from the marina's middle, not the group origin.
  ditherFade(g,520,640);
  let lastTide;
  return (b,t,tide,camera)=>{
    g.visible=(b.x-ox-82)**2+(b.z-oz-44)**2<780**2;
    if(!g.visible)return;
    shellDetail(shells,(b.x-ox-82)**2+(b.z-oz-44)**2<215**2&&b);
    if(lastTide!==tide){
      lastTide=tide;
      setElevation(land,tide);setElevation(yard,tide);setElevation(guides,tide);
      const rise=.72+tide;
      gangway.position.y=.59+rise*.5;
      gangway.rotation.x=-Math.atan2(rise,3.4);
      gangway.scale.z=Math.hypot(3.4,rise)/3.4;
      gangway.updateMatrix();
    }
    const night=lighting.night.value;
    lamp.emissiveIntensity=.35+night*4;
    shorePower.emissiveIntensity=.08+night*2.21;
    name.emissiveIntensity=.21+night*.62;
    boats.position.y=.036*Math.sin(t*1.12);
    const sides=view(camera);
    for(const row of fleet)row.show(sides);
  };
}
