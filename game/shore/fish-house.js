import {pilingGrowth,shellDetail} from './piling-growth.js';
import {ageFrom,describe,worn} from '../finishes.js';
import {aggregate,rampFinish} from './slipway.js';
import {parked} from './parked.js';
import {staff} from '../pennant.js';
import * as T from 'three';
import {pointAngle,atPoint,jetties,tiedUp,rampLevel,parking} from './point.js';
import {batch,box,finish,mesh,paint,pipe,rod,surface,ditherFade,plainPaint,unworn} from '../shapes.js';
import {dockedTrawler} from './harbor.js';
import {contactsAt} from '../water-contacts.js';
import {look} from '../governor.js';
import {randomSeed} from '../math.js';
import {lighting} from '../sky.js';

// Reuse the launch-ramp grain. The apron darkens around the footings,
// carries wheel marks off the slip and falls away into a broken mud edge.
function apron(group){
  const g=new T.PlaneGeometry(103,45,62,28).rotateX(-Math.PI/2).translate(26.5,0,-9.5);
  const p=g.attributes.position,r=randomSeed(1231);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i);
    const d=Math.min(12-z+.48*Math.sin(x*.67),x+23,77-x,z+31);
    p.setY(i,.895-Math.max(0,Math.min(.87,(2.6-d+r()-.3)*.317)));
  }
  g.computeVertexNormals();
  const m=finish(0xb6ac9b,.94);
  const along=new T.Vector2(Math.cos(pointAngle),-Math.sin(pointAngle));
  const gravel=aggregate();
  describe(m,{apron:{gravel,along}});
  mesh(group,g,m);
}

// One small material per finish. Shade from the eave down, with white
// salt residue on the flats and a little rust under individual fasteners.
function siding(){
  const r=randomSeed(781);
  const tin=paint(1024,256,(c,w,h)=>{
    const shade=c.createLinearGradient(0,0,0,h);
    for(const [k,v] of [[0,'#615f55'],[.053,'#b5b6aa'],[.21,'#e2e0d9'],[.64,'#f7f7f6'],[1,'#908874']])shade.addColorStop(k,v);
    c.fillStyle=shade;c.fillRect(0,0,w,h);
    for(let x=0;x<w;x+=16){
      c.fillStyle='#3429212b';c.fillRect(x,0,3,h);
      c.fillStyle='#ffffffb0';c.fillRect(x+3,0,1.52,h);
      if(x%48!==0)continue;
      for(let y=8;y<h;y+=55){
        c.fillStyle='#463829a8';c.fillRect(x,y,2.3,2);
        for(let j=0;j<3;j++){
          c.fillStyle='#9c532418';c.fillRect(x+r()*2,y+1,r()*3+1,r()**3*24);
        }
      }
    }
    for(let i=0;i<2700;i++){
      c.fillStyle=r()<.62?'#69523612':'#ffffef42';
      c.fillRect(w*r(),h*r(),r()*2+.4,1+r()**3*73);
    }
  });
  return finish(0xecece6,.76,.15,{map:tin,bumpMap:tin,bumpScale:.034,side:T.DoubleSide});
}

function planked(){
  const r=randomSeed(129);
  const grain=paint(256,512,(c,w,h)=>{
    for(let i=0;i<16;i++){
      c.fillStyle=['#917e69','#a68d77','#8a7a67','#90806b','#95836f'][Math.floor(5*r())];
      c.fillRect(0,i*32,w,32);
      for(let j=0;j<110;j++){
        c.fillStyle=r()>.49?'#34241239':'#ffffff33';
        c.fillRect(w*r()-22,32*(i+r()),r()**3*133+12,r()*1.45);
      }
      for(const x of [12,24,w-12,w-24]){c.fillStyle='#46392d';c.fillRect(x,i*32+11,2.1,2.8)}
      c.fillStyle='#453526';c.fillRect(0,i*32,w,1.7);
      c.fillStyle='#cfbaa9';c.fillRect(0,i*32+2,w,1.33);
    }
  });
  grain.wrapS=grain.wrapT=T.RepeatWrapping;
  return finish(0xf0ece4,.88,0,{map:grain,bumpMap:grain,bumpScale:.034});
}

function boards(group,m,x,y,z,w,len){
  const along=w>len;
  const g=box(group,m,x,y,z,w,.128,len).geometry;
  const uv=g.attributes.uv,p=g.attributes.position;
  for(let i=0;i<uv.count;i++){
    const a=p.getX(i),b=p.getZ(i);
    uv.setXY(i,(along?b:a)/2.36,(along?a:b)/2.94);
  }
}

// Shore end follows the fixed landing through the tide. The apron end
// rests on rollers on the floating dock. Use the chart's centerline.
function gangway(root,wood,timber,iron,dark){
  const [u,v,,end,w]=jetties[0],walk=new T.Group();
  const length=end-v,side=w/2-.113;
  walk.name='B&B gangway';root.add(walk);
  boards(walk,wood,0,-.071,length*.5,w,length);
  for(const s of [-1,1]){
    const x=side*s;
    box(walk,dark,x,-.158,length*.5,.152,.275,length);
    for(let j=0;j<=9;j++){
      const z=length*j/9;
      rod(walk,timber,[x,-.162,z],[x,.97,z],.068,.068,7);
      if(j<9)rod(walk,iron,[x,0,z],[x,.872,z+length/9],.024,.024,5);
    }
    for(const h of [.503,.951])box(walk,timber,x,h,length*.5,.123,.098,length+.143);
  }
  ageFrom(batch(walk,{palette:true}),1.284);
  return tide=>{
    const start=1.284+tide,dh=start-.923;
    walk.position.set(u,start,v);
    walk.rotation.x=Math.atan2(dh,length);
    walk.scale.z=Math.hypot(length,dh)/length;
  };
}

// The unloading board and empty scale share one texture and batch.
// Mipmaps filter the fine ticks as the boat pulls away.
function paintScale(c){
  c.save();c.translate(512,72);c.scale(.9,.9);
  c.fillStyle='#f4e3bc';c.beginPath();c.arc(0,0,63,0,Math.PI*2);c.fill();
  c.fillStyle=c.strokeStyle='#263343';c.lineWidth=2;
  c.beginPath();c.arc(0,0,56,0,Math.PI*2);c.stroke();
  c.font='bold 10px Arial';c.textAlign='center';c.textBaseline='middle';
  for(let i=0;i<=50;i++){
    const angle=(i-25)*Math.PI/30;
    c.save();c.rotate(angle);
    c.fillRect(-1,-54,2,i%5?4:9);c.restore();
    if(i%5===0)c.fillText(String(i),38*Math.sin(angle),-38*Math.cos(angle));
  }
  c.font='bold 13px Georgia';c.fillText('B&B',0,-16);
  c.font='bold 9px Arial';c.fillText('LB',0,22);
  c.fillStyle='#a7321b';c.beginPath();c.moveTo(-3,3);
  c.lineTo(-15,26);c.lineTo(3,1);c.fill();
  c.fillStyle='#283032';c.beginPath();c.arc(0,0,5,0,Math.PI*2);c.fill();
  c.restore();
}

// Low white packing shed with a blue skirt and canopy, metal gable roof,
// shore ramp and the commercial berth just downcreek of the public landing.
export function buildFishHouse(scene,m){
  const {cream,dark,iron,patina,timber,windowPane,rust}=m;
  const [ox,oz]=atPoint(0,0),root=new T.Group(),bank=new T.Group(),floating=new T.Group();
  root.name='Bennett’s Point · Mosquito Creek';
  root.position.set(ox,0,oz);root.rotation.y=pointAngle;root.add(bank,floating);scene.add(root);
  const rand=randomSeed(36312),rich=look('creek');
  const white=worn(finish(0xf6f6ee,.84,.02,{map:patina,bumpMap:patina,bumpScale:.065,side:T.DoubleSide}),'trim');
  const blue=worn(finish(0x23518a,.68,.1,{map:patina}),'siding');
  const corrugated=worn(siding(),'siding'),deck=worn(planked(),'board');
  const sign=paint(896,288,(c,w,h)=>{
    c.fillStyle='#ede7d7';c.fillRect(0,0,w,h);
    c.strokeStyle='#1a3752';c.lineWidth=12;c.strokeRect(7,7,w-14,h-14);
    c.lineWidth=3;c.strokeRect(20,20,w-40,h-40);
    c.fillStyle='#172f4c';c.textAlign='center';c.font='bold 111px Georgia';
    c.fillText('B&B SEAFOOD',448,131,804);
    c.fillStyle='#963b27';c.font='bold 38px Georgia';
    c.fillText('B E N N E T T ’ S   P O I N T ,   S . C .',448,188,782);
    c.fillStyle='#223746';c.font='bold 33px Helvetica';
    c.fillText('FRESH SHRIMP      •      ICE      •      BAIT',448,245,779);
    for(let i=0;i<920;i++){
      c.fillStyle=rand()<.54?'#916f4d32':'#dbc9ac29';
      c.fillRect(rand()*w,rand()*h,1+rand()*2,1+rand()**2*36);
    }
    for(const x of [31,865])for(const y of [31,255]){
      c.fillStyle='#6a6453';c.beginPath();c.arc(x,y,4,0,7);c.fill();
    }
  });
  const letters=finish(0xffffff,.7,0,{map:sign,emissiveMap:sign,emissive:0xffdc95});
  const panes=paint(384,136,(c,w,h)=>{
    const wash=c.createLinearGradient(0,0,0,h);
    wash.addColorStop(0,'#132433');wash.addColorStop(.45,'#486577');wash.addColorStop(.62,'#637679');wash.addColorStop(1,'#1a2428');
    c.fillStyle=wash;c.fillRect(0,0,w,h);
    for(let i=0;i<5;i++){
      c.fillStyle='#0f151dc9';c.fillRect(i*88,116-rand()*24,46,61);
      c.fillStyle='#fbe6b8';c.fillRect(i*92+8,16,44,3);
    }
    c.fillStyle='#191a21b2';c.fillRect(0,96,w,7);
    c.fillStyle='#151827';c.fillRect(0,117,w,19);
  });
  const counter=finish(0xb9c5c1,.32,.14,{map:panes,emissiveMap:panes,emissive:0xffc580});
  bank.userData.lampCenters=[];floating.userData.lampCenters=[];
  const bulb=finish(0xf4dfb2,.22,0,{emissive:0xffc07b});
  const tin=worn(finish(0xb2bbbd,.55,.3,{map:patina,bumpMap:patina,bumpScale:.08}),'tin');
  const cable=finish(0x36332b,.96);
  function shed(u,v,w,l,h,main=false){
    const y=1.14,top=y+h;
    box(bank,dark,u,.72,v,w,.81,l);
    box(bank,corrugated,u,y+h*.5,v,w,h,l);
    box(bank,blue,u,y+.446,v,w+.05,.926,l+.034);
    for(const side of [-1,1]){
      const half=w/2+.76,roof=Math.hypot(half,half*.195),z=v+side*(l/2+.016);
      box(bank,tin,u+side*half/2,top+.092*half,v,roof,.147,l+1.41).rotation.z=-side*.193;
      for(let i=0;i<l+1;i+=.74){
        box(bank,iron,u+side*half/2,top+.106*half,v-l/2-.53+i,roof,.048,.057).rotation.z=-side*.193;
      }
      const ridge=[u,top+w*.097,z];
      surface(bank,corrugated,[[[u-w/2,top,z],[u,top,z],[u+w/2,top,z]],[ridge,ridge,ridge]]);
      box(bank,white,u,top-.029,z,w,.154,.112);
      for(const edge of [-1,1]){
        rod(bank,white,[u,top+.19*half,z+side*.66],[u+edge*half,top,z+side*.66],.115,.115,6);
        const a=u+edge*(w*.5+.022);
        box(bank,windowPane,a,top-1.31,v+side*l*.21,.08,1.31,l*.218);
        box(bank,white,a,top-1.305,v+side*l*.21,.12,.075,l*.219);
      }
      if(!main)continue;
      const face=z+side*.037;
      const apron=side>0?9.881:face,level=side>0?4.43:3.61;
      box(bank,cable,u,level,apron,6.56,2.15,.136);
      const name=mesh(bank,new T.PlaneGeometry(6.531,2.1),letters,u,level,apron+.08*side);
      if(side<0)name.rotation.y=Math.PI;
      box(bank,blue,u+5.01,top-.39,z+side*.98,3.2,.183,2.23).rotation.x=side*.31;
      box(bank,blue,u+5.01,top-.78,z+side*2,3.23,.27,.11);
      box(bank,windowPane,u+5,y+1.28,face,1.85,2.54,.151);
      box(bank,iron,u-5.22,y+1.46,face,3.38,2.92,.17);
      for(let j=1;j<14;j++)box(bank,cream,u-5.22,y+.203*j,face+side*.094,3.34,.039,.037);
      for(const a of [-1,1])box(bank,iron,u+1.73*a,top+.29,z+side*.07,.53,.53,.114);
    }
  }
  shed(0,0,15.8,14.48,3.64,true);
  shed(18.3,1.42,7.61,12.6,3);
  shed(-18.98,1,8.37,11.7,3.09);
  shed(66,4,9.83,13.46,3.54);
  box(bank,dark,.18,1.057,8.274,18.3,.268,3.17);
  boards(bank,deck,.18,1.218,8.274,18.56,3.24);
  for(const u of [-8.665,-3.576,3.582,6.831,9.213]){
    rod(bank,timber,[u,-.5,9.53],[u,1.496,9.53],.128,.117,8);
    if(u<-5||u>7)continue;
    rod(bank,timber,[u,1.435,9.53],[u,4.046,9.53],.073);
    rod(bank,timber,[u,3.334,9.53],[u,4.146,8.777],.061,.064,7);
  }
  // An ice hatch and a counter underneath the sign, with the painted
  // fascia in front of the columns so the lettering reads from both sides.
  box(bank,cable,0,3.558,8.482,7.281,.196,2.811);
  box(bank,blue,0,3.721,8.472,7.442,.176,2.845).rotation.x=.067;
  for(let i=0;i<19;i++)box(bank,tin,-3.617+i*.402,3.83,8.472,.036,.061,2.84).rotation.x=.067;
  box(bank,counter,0,2.33,7.328,5.902,1.911,.152);
  box(bank,dark,0,1.614,7.683,6.164,.581,.89);
  box(bank,cream,0,1.924,7.732,6.266,.108,.963);
  for(let i=-3;i<=3;i++){
    box(bank,cream,i*.909,2.63,7.426,.055,1.208,.057);
  }
  for(const y of [2.811,3.167])box(bank,cream,0,y,7.433,5.555,.041,.067);
  for(const s of [-1,1]){
    box(bank,white,5+s*.951,2.51,7.476,.107,2.473,.121);
    box(bank,blue,5+s*.824,2.51,7.471,.078,2.361,.091);
    box(bank,white,5+s*.419,2.677,7.488,.761,.066,.093);
    box(bank,iron,s*1.778,3.269,9.41,.723,.105,.239);
    box(bank,bulb,s*1.778,3.203,9.41,.645,.069,.21);
    bank.userData.lampCenters.push([s*1.778,3.203,9.41,3.45]);
    box(bank,timber,s*2.838,4.021,9.813,.104,2.081,.115);
    rod(bank,dark,[s*2.84,4.827,9.84],[s*2.84,3.746,8.43],.043,.043,6);
    box(bank,iron,s*2.99,2.472,7.433,.209,1.981,.231);
  }
  rod(bank,cream,[5.69,2.092,7.511],[5.69,2.508,7.511],.026,.026,7);
  for(const u of [-7.818,7.818]){
    rod(bank,iron,[u,.878,7.412],[u,4.681,7.412],.074,.074,7);
    rod(bank,iron,[u,.927,7.412],[u,.727,7.809],.083,.078,7);
  }
  for(const z of [7.821,9.681]){
    box(bank,timber,.056,1.084,z,18.295,.21,.232);
    for(let j=0;j<10;j++)box(bank,timber,j*1.975-8.65,.689,z,.233,.918,.24);
  }
  for(let j=0;j<3;j++)box(bank,timber,-5.511,1.194-j*.157,9.999+j*.339,2.682,.146,.35);
  // The bench casts a soft contact shadow across the front of the apron.
  box(bank,dark,-.12,1.293,7.56,6.17,.016,1.003);
  for(let i=0;i<3;i++){
    box(bank,white,15.52+i*1.61,1.684,8.66,1.54,1.49,1.36);
    box(bank,blue,15.52+i*1.61,2.43,8.66,1.58,.182,1.42);
  }
  // Ice bins, bait drums and coiled hoses line the loading apron.
  for(let j=0;j<4;j++){
    const u=j<2?-7.593+j*.726:1.603+(j-2)*.739;
    rod(bank,j===2||j===1?rust:blue,[u,1.25,8.79],[u,2.11,8.79],.322,.322,15);
    for(const h of [1.352,1.723,2.03])rod(bank,iron,[u,h,8.79],[u,h+.029,8.79],.334,.334,15);
    rod(bank,cream,[u,2.05,8.79],[u,2.14,8.79],.337);
  }
  for(let j=0;j<5;j++)mesh(bank,new T.TorusGeometry(.476+.009*j,.039,6,19),cable,-7.433,2.835,7.42+.06*j);
  pipe(bank,cable,[[-7.9,2.816,7.71],[-7.96,1.451,7.964],[-8.274,1.34,8.839],[-8.379,1.32,9.836],[-8.149,.754,10.23]],.038,16,false,6);
  box(bank,iron,-9.2,3.01,4,4.36,.142,7.61).rotation.z=.078;
  for(const v of [1,7])rod(bank,timber,[-11,0,v],[-11,3.02,v],.105);
  for(const u of [-12,23,56]){
    rod(bank,timber,[u,0,-4],[u,10.3,-4],.197,.111);
    rod(bank,timber,[u,9.84,-5.64],[u,9.84,-2.36],.083);
    const b=u===-12?23:56;
    if(u!==b)for(const v of [-5.49,-2.57])pipe(bank,cable,[[u,9.89,v],[(u+b)*.5,8.36,v],[b,9.89,v]],.026,12,false,4);
  }
  // Fixed pilings, black mud bands, white caps and a floating work platform.
  const walk=gangway(root,deck,timber,rich?iron:unworn(iron),dark),growth=pilingGrowth();
  bank.name='B&B fixed wharf';floating.name='B&B floating docks';
  bank.userData.urgent=floating.userData.urgent=3;
  // Keep the wharf and floating dock together for cold shader preparation.
  bank.userData.waterfront=floating.userData.waterfront=true;
  let hoist;
  for(const [u,v,a,b,w] of jetties.slice(1)){
    const x=(u+a)/2,z=(v+b)/2,du=Math.abs(a-u)||w,dv=Math.abs(b-v)||w;
    box(floating,dark,x,.579,z,du,.325,dv);
    boards(floating,deck,x,.792,z,du+.06,dv+.06);
    const n=Math.ceil(Math.max(du,dv)/5.5);
    for(let i=0;i<=n;i++)for(const side of [-1,1]){
      const p=u+(a-u)*i/n+(du>dv?0:side*w*.5),q=v+(b-v)*i/n+(du>dv?side*w*.5:0);
      const top=1.81+rand()*.93;
      rod(bank,timber,[p,-1.24,q],[p,top,q],.214,.146,8);
      growth.add(p,q,.204,0,.21+rand()*.23);
      rod(bank,cream,[p,top,q],[p,top+.067,q],.151,.145,8);
      if(u===47&&i===n&&side===-1)hoist=[p,top+.066,q];
      if(du>dv&&side===1&&i%2===0){
        mesh(floating,new T.TorusGeometry(.382,.116,7,19),cable,p,.576,q+.268);
      }
    }
  }
  // Out at the buyer’s end of the float, the hook, spring dial and
  // sling rock with the basin while the guide piles stay on the bottom.
  rod(floating,iron,[-14.01,.792,27.51],[-14.01,3.863,27.51],.093,.087,10);
  rod(floating,iron,[-14,3.84,27.51],[-14,3.84,29.641],.086,.086,8);
  rod(floating,iron,[-14,2.53,27.51],[-14,3.807,28.846],.057,.057,7);
  rod(floating,cable,[-14,3.78,29.17],[-14,2.47,29.17],.016,.016,6);
  rod(floating,iron,[-14,2.824,29.083],[-14,2.824,29.253],.246,.246,20);
  for(const s of [-1,1])rod(floating,cable,[-14,2.529,29.17],[-14+s*.282,1.891,29.17],.012,.012,5);
  rod(floating,rust,[-14,1.438,29.17],[-14,1.908,29.17],.217,.327,12);
  rod(floating,cable,[-14,1.907,29.17],[-14,1.921,29.17],.294,.296,12);
  const board=paint(576,144,(c,width,h)=>{
    const w=width-128;
    c.fillStyle='#133458';c.fillRect(0,0,width,h);
    c.fillStyle='#f8ebc8';c.font='bold 55px Georgia';c.textAlign='center';
    c.fillText('B&B SEAFOOD',w/2,61,w-38);
    c.font='bold 39px Arial';c.fillText('UNLOAD HERE',w/2,114);
    c.strokeStyle='#f6e8cb';c.lineWidth=4;c.strokeRect(7,7,w-14,h-14);
    paintScale(c);
  });
  const marker=finish(0xffffff,.58,0,{map:board,emissiveMap:board,emissive:0xfedba8});
  const unload=-18.317;
  box(floating,dark,unload,1.823,28.839,3.38,1.106,.171);
  // Keep the original 448 × 144 sign at left. At right, leave seven
  // pixels of navy around the dial for filtering the edge of the sign.
  const placard=new T.PlaneGeometry(3.36,1.08),dial=new T.CircleGeometry(.213,32);
  placard.attributes.uv.applyMatrix3(new T.Matrix3().makeScale(448/576,1));
  dial.attributes.uv.applyMatrix3(new T.Matrix3().setUvTransform(458/576,18/144,108/576,108/144,0,0,0));
  mesh(floating,placard,marker,unload,1.823,28.931);
  mesh(floating,dial,marker,-14,2.824,29.266);
  for(const s of [-1,1]){
    rod(floating,timber,[unload+s*1.361,.74,28.84],[unload+s*1.361,1.33,28.84],.075);
    rod(floating,iron,[unload+s*.818,2.37,28.86],[unload+s*.818,2.52,29.083],.035);
    box(floating,bulb,unload+s*.818,2.5,29.083,.245,.07,.158);
    floating.userData.lampCenters.push([unload+s*.818,2.5,29.083,2.4]);
  }
  for(const u of [-20.176,-22.862]){
    box(floating,white,u,1.254,28.026,1.67,.798,1.15);
    box(floating,blue,u,1.683,28.026,1.708,.117,1.18);
    box(floating,cable,u,1.429,28.609,.22,.057,.039);
  }
  const concrete=rampFinish(finish(0xb4ae9e,.92,0,{map:patina,bumpMap:patina,bumpScale:.095}));
  const curb=rampFinish(finish(0xe3d7bd));
  for(const [a,b] of [[-8,14],[14,39]]){
    const z=(a+b)*.5,y=rampLevel(z);
    const slope=Math.atan2(rampLevel(a)-rampLevel(b),b-a);
    const length=(b-a)/Math.cos(slope);
    box(bank,concrete,40,y-.32,z,9.5,.64,length+.08).rotation.x=slope;
    for(const u of [35.26,44.74])box(bank,curb,u,y+.035,z,.32,.216,length+.08).rotation.x=slope;
  }
  // Follow the same four-metre lane as Live Oak. Keep the reflectors
  // outside a crooked trailer's sweep and visible above the wet concrete.
  const yellow=finish(0xf7bc36,.82,0,{emissive:0x462300});
  const orange=finish(0xf16820,.68,0,{emissive:0x6a1700});
  for(const side of [-1,1]){
    for(const v of [9,12,15.5,18.5,21.5,24.5,27.5,30.5,33.5]){
      const dash=box(bank,yellow,40+side*2.14,rampLevel(v)+.012,v,.17,.019,2.18);
      if(v>14)dash.rotation.x=Math.atan(.09);
    }
    const markerX=40+side*2.55;
    for(const v of [15,20.5,26,31.5]){
      const y=rampLevel(v);
      rod(bank,timber,[markerX,y-.15,v],[markerX,y+1.12,v],.086,.078,10);
      rod(bank,white,[markerX,y+.72,v],[markerX,y+1.10,v],.088,.086,10);
      rod(bank,orange,[markerX,y+.83,v],[markerX,y+1,v],.09,.09,10);
    }
  }
  // Gravel pull-offs flank the public ramp. Keep the trucks, boat
  // trailers, tyres and their contact shadows in the fixed shore batches.
  apron(bank);
  parked(bank,parking,.895,{blue,white,rust,tin,dark,cable,windowPane,iron,cream});
  const notice=paint(256,288,(c,w,h)=>{
    c.fillStyle='#e9e4d7';c.fillRect(0,0,w,h);c.textAlign='center';
    c.fillStyle='#983725';c.font='bold 76px Arial';c.fillText('SLOW',128,91,231);
    c.fillStyle='#20201d';c.font='bold 56px Arial';c.fillText('NO',128,164);c.fillText('WAKE',128,232);
  });
  rod(bank,timber,[-31,-1.1,29.4],[-31,3.03,29.4],.128);
  mesh(bank,new T.PlaneGeometry(1.2,1.35),finish(0xf7f5eb,.73,0,{map:notice}),-31,2.44,29.57);
  const contacts=contactsAt(scene);
  const hulls=contacts&&tiedUp.map(({u,v,len,heading})=>{
    const [x,z]=atPoint(u,v);
    return {x,z,yaw:heading*Math.PI/2-pointAngle,half:.475*len,radius:.128*len};
  });
  const boats=tiedUp.map(({u,v,len,heading})=>{
    const boat=dockedTrawler();
    if(heading>0){
      const transom=paint(512,96,(c,w,h)=>{
        c.fillStyle='#e5ddce';c.fillRect(0,0,w,h);c.fillStyle='#182d40';
        c.textAlign='center';c.font='italic bold 57px Georgia';c.fillText('BILLI B',256,51);
        c.font='bold 29px Georgia';c.fillText('GREEN POND, S.C.',256,86);
      });
      mesh(boat,new T.PlaneGeometry(2.27,.43),finish(0xfcf3df,.7,0,{map:transom}),0,.708,7.662);
    }
    boat.position.set(u,0,v);boat.rotation.y=-heading*Math.PI/2;
    boat.scale.setScalar(len/16);root.add(boat);
    for(const side of [-1,1])pipe(floating,dark,[[u+side*len*.43,1.72,v-1.97],[u+side*len*.53,1.04,v-2.79],[u+side*len*.63,1.33,v-3.82]],.027,9,false,5);
    return boat;
  });
  // The scale, skids and ice boxes use the same salt-streaked paint.
  // Bake their different pigments into one batch on the floating dock.
  // Performance leaves out the streaks and draws all the plain paint at once.
  if(!rich)for(const g of [bank,floating])plainPaint(g,[patina]);
  const enamel=worn(finish(0xffffff,.67,.17,{map:patina,bumpMap:patina,bumpScale:.066,vertexColors:true}),'trim');
  for(const item of floating.children){
    if(item.material.map!==patina)continue;
    const g=item.geometry,n=g.attributes.position.count;
    const shades=new T.BufferAttribute(new Float32Array(n*3),3);
    const {r,g:green,b}=item.material.color;
    for(let i=0;i<n;i++)shades.setXYZ(i,r,green,b);
    g.setAttribute('color',shades);item.material=enamel;
  }
  batch(bank,{palette:!rich});batch(floating,{palette:!rich});
  ageFrom(floating);
  const shells=growth.attach(bank);
  const pennant=staff(bank,...hoist,2.8);
  root.traverse(p=>{p.castShadow=false});
  // Nothing at Live Oak shares these two shaders. Prepare them ahead of a jump.
  shells.userData.soon=true;
  for(const part of floating.children)part.userData.soon=true;
  // The fixed wharf and the trawlers tied up there have more. Built on the way
  // in, they froze an iPhone 13 mini for over three seconds, so they take a turn
  // after the first houses.
  for(const group of [bank,...boats])for(const part of group.children)part.userData.turn=-1.4;
  ditherFade(root,680,820);
  const within=(b,reach)=>Math.abs(ox-b.x)<reach&&Math.abs(oz-b.z)<reach;
  function update(b,t,tide){
    root.visible=within(b,865);
    if(!root.visible)return;
    bank.position.y=tide;walk(tide);
    shellDetail(shells,(ox-b.x)**2+(oz-b.z)**2<185**2&&b);
    pennant(t,-pointAngle,0,Math.hypot(b.x-ox,b.z-oz)<245);
    const dusk=lighting.night.value;
    marker.emissiveIntensity=letters.emissiveIntensity=.064+.52*dusk;
    counter.emissiveIntensity=.028+1.44*dusk;
    bulb.emissiveIntensity=.062+2.65*dusk;
    boats.forEach((boat,i)=>{
      if(contacts)contacts.vessel(hulls[i]);
      boat.position.y=.048*Math.sin(t*1.41+i);
      boat.rotation.z=.011*Math.sin(t*1.12+2*i);
      boat.rotation.x=.004*Math.cos(t*1.31-3*i);
    });
  }
  return Object.assign(update,{within,parts:[...bank.children,...boats.flatMap(boat=>boat.children)]});
}
