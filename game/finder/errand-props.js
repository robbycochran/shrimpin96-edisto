import * as T from 'three';
import {randomSeed} from '../math.js';
import {batch,box,finish,mesh,paint,pipe,rod,surface} from '../shapes.js';
import {creekBoat} from '../creek-boat.js';
import {contour} from '../crew/anatomy.js';
import {portrait,skipperSkin} from '../crew/crew.js';

// All the fixed pieces of a prop travel together. The signs, the lowering
// pennants and the towline move independently of their moorings.
export const gold=0xffbc19,pink=0xff5077,navy=0x102640,mint=0x00cf87,cream=0xfff7d4,red=0xf23b28;
const enamel=color=>finish(color,.49,0,{emissive:color,emissiveIntensity:.29});
const cylinder=(g,m,x,y,z,r,h,top=r)=>mesh(g,new T.CylinderGeometry(top,r,h,18),m,x,y,z);
function oval(g,m,x,y,z,w,h,l){
  const o=mesh(g,new T.SphereGeometry(1,12,8),m,x,y,z);
  o.scale.set(w,h,l);return o;
}

// Use the same rings, birds and weathering as the original courses.
export function outfit(gear){
  return {...gear,gold,cream,mint,splash,couple,party,skiff,tater,sundayStack,radioAerial,newspaper,
    buoy:color=>buoy(color,gear),marker:kind=>marker(kind,gear),tower:open=>tower(open,gear),
    drawLine:()=>drawLine(gear),floatRing:()=>floatRing(gear)};
}

// One shared spray cloud, with short jets and fine ballistic drops. The
// same noisy alpha stamp breaks up the foam at the edge of the spreading wake.
export function splash(){
  const seed=randomSeed(374);
  function flecks(ripple){
    return paint(192,192,c=>{
      c.fillStyle='#eefeff';c.translate(96,96);
      for(let i=0;i<1300;i++){
        const a=seed()*Math.PI*2,r=ripple?65+14*seed()+6*Math.sin(a*7):76*seed();
        c.globalAlpha=ripple?.27:.52*(1-r/80);
        c.beginPath();c.arc(r*Math.sin(a),r*Math.cos(a),.52+seed()*3.81,0,Math.PI*2);c.fill();
      }
    });
  }
  const mat=wash=>new T.MeshBasicMaterial({map:flecks(wash),transparent:true,depthWrite:false});
  const g=new T.Group(),drop=new T.Object3D(),geometry=new T.PlaneGeometry(1,1);
  const spray=new T.InstancedMesh(geometry,mat(false),92),wash=new T.Mesh(geometry,mat(true));
  wash.rotation.x=-Math.PI/2;
  spray.frustumCulled=false;
  g.add(spray,wash);
  const paths=Array.from({length:spray.count},(_,i)=>{
    const angle=i*2.4,v=1.37+seed()*3.81;
    return {x:Math.sin(angle),z:Math.cos(angle),v,up:1.97+seed()*4.54,size:i%3?.12+seed()*.16:.4+seed()*.54};
  });
  g.userData.spread=(age,camera)=>{
    let count=0;
    for(const p of paths){
      const h=.09+age*(p.up-4.91*age);
      if(h<0)continue;
      const r=1.59+p.v*age;
      drop.position.set(p.x*r,h,p.z*r);
      drop.quaternion.copy(camera.quaternion);
      drop.scale.set(p.size,p.size*(1.12+Math.abs(p.up-9.81*age)*.28),1);
      drop.updateMatrix();spray.setMatrixAt(count++,drop.matrix);
    }
    spray.count=count;
    spray.visible=count>0;
    spray.instanceMatrix.needsUpdate=true;
    wash.scale.setScalar(4.7+8.3*age);
    wash.material.opacity=.81*(1-age/1.85)**2;
  };
  return g;
}

// Straps of black rubber, rolled seams, and the rim of a bell buoy.
function rim(g,m,y,r,tube){
  mesh(g,new T.TorusGeometry(r,tube,6,28),m,0,y,0).rotation.x=Math.PI/2;
}

function sign(g,text,height,print,card=false){
  const texture=print(512,512,(c,w,h)=>{
    c.scale(2,2);w/=2;h/=2;
    c.fillStyle=card?'#ffdf7c':'#0e3650';c.fillRect(0,0,w,h);
    const ink=card?'#11354a':'#fff4cd';
    c.textAlign='center';c.textBaseline='middle';c.strokeStyle=ink;
    c.lineWidth=5;
    if(card){
      c.strokeRect(8,8,240,240);
      c.fillStyle='#a23219';c.fillRect(12,12,232,48);
      c.fillStyle='#fff6d5';c.font='900 31px Arial';c.fillText(text==='?'?'TICKET':'BOAT',128,39);
    }else{
      c.beginPath();c.arc(128,128,116,0,Math.PI*2);c.stroke();
      c.fillStyle='#f08739';
      for(const x of [35,221]){c.beginPath();c.arc(x,128,8,0,Math.PI*2);c.fill()}
    }
    c.fillStyle=ink;
    c.font=card?'900 175px Arial':'900 201px Arial';
    c.fillText(text,127,card?168:142,card?211:137);
    // Tiny dry-brush skips in the ink. Deterministic across context restores.
    for(let i=0;i<210;i++){
      c.fillStyle=i%2?'#e9dbad44':'#63210e47';
      c.fillRect((i*47)%253,(i*i*29)%251,i%6+1,1.1);
    }
  });
  const face=finish(0xffffff,.63,.08,{map:texture,emissive:0x888888,emissiveMap:texture});
  const rivets=finish(0xb38b5a,.4,.54);
  for(const s of [-1,1]){
    const x=s*(card?.94:.658),z=card?.061:.097;
    rod(g,rivets,[x,height,z],[x,height,z+.031],.052,.046,6);
    rod(g,finish(0x543c2e),[x,height,z+.031],[x,height,z+.043],.021,.017,6);
  }
  if(card){
    box(g,finish(navy),0,height,-.016,2.18,1.82,.138,.06);
    mesh(g,new T.PlaneGeometry(2.11,1.76),face,0,height,.059);
    box(g,finish(0xc5b89b,.4,.34),0,height+.91,0,.56,.127,.27,.036);
  }else{
    rod(g,finish(0xd8b05f,.41,.6),[0,height,-.12],[0,height,.089],.948,.948,42);
    mesh(g,new T.CircleGeometry(.905,42),face,0,height,.093);
  }
}

function bumper(g,index,{crust,print}){
  const stripe=enamel([red,mint,pink,gold,0x419bea][index-1]);
  const rope=finish(0xd9b887,.94),rubber=finish(0x1f2526),metal=finish(0x515e5e,.36,.64);
  // A sprung skirt with a broad rubber rail catches the bow.
  cylinder(g,rubber,0,.102,0,1.29,.59,1.42);
  cylinder(g,stripe,0,.55,0,1.49,.44,1.27);
  crust(g,1.446,.171,11);
  rim(g,rubber,.35,1.433,.126);
  rim(g,rubber,.43,1.479,.051);
  rim(g,rubber,.281,1.478,.045);
  rim(g,rope,.57,1.402,.046);
  rim(g,metal,.765,1.263,.067);
  cylinder(g,stripe,0,.811,0,1.23,.105,1.1);
  for(let i=0;i<12;i++){
    const x=Math.cos(i*Math.PI/6),z=Math.sin(i*Math.PI/6);
    rod(g,rope,[1.36*x,.614,1.36*z],[1.23*x,.818,1.23*z],.082,.078,6);
    cylinder(g,metal,1.02*x,.871,1.02*z,.049,.069);
    // Scalloped grab line through welded eyes, with the slack in the water.
    const loop=[];
    for(let j=0;j<=6;j++){
      const u=j/6,a=(i+u)*Math.PI/6,r=1.36+Math.sin(u*Math.PI)*.233;
      loop.push([r*Math.cos(a),.657-.39*Math.sin(u*Math.PI),r*Math.sin(a)]);
    }
    pipe(g,rope,loop,.036,9,false,6);
  }
  for(const s of [-1,1]){
    for(const z of [-1,1])rod(g,stripe,[s*.89,.82,z*.47],[s*.6,2.65,0],.064,.047);
    rod(g,metal,[s*.62,2.48,0],[s*.97,2.74,0],.041,.044);
  }
  for(const s of [-1,1])for(const z of [-1,1]){
    const a=[s*.9,.891,z*.48];
    cylinder(g,metal,a[0],a[1],a[2],.119,.108);
    rod(g,metal,a,[s*.28,1.32,z*.08],.035,.035,7);
    rod(g,rubber,[s*.476,1.557,z*.247],[s*.63,1.96,z*.163],.041,.044,7);
  }
  sign(g,String(index),1.753,print);
  box(g,metal,0,2.706,0,2.18,.112,.42,.046);
  box(g,rope,0,2.781,0,2.13,.059,.394);
}

function fishBox(g,kind,{print}){
  const plank=[0xc1783b,0x9c5425,0xd99554].map(c=>finish(c,.9));
  const dark=finish(0x36281e),silver=finish(0x92b3b6,.32,.56),rope=finish(0x3e877f);
  const ice=finish(0xbde7e8),white=finish(cream),shrimp=finish(0xe8784d);
  box(g,dark,0,.32,0,2.41,.71,1.48);
  for(const s of [-1,1]){
    for(let i=0;i<4;i++){
      const y=.257+i*.182;
      box(g,plank[i%3],0,y,s*.737,2.61,.162,.109);
      box(g,plank[(i+1)%3],1.246*s,y,0,.118,.162,1.39);
      for(const x of [-1.136,1.136])
        rod(g,silver,[x,y,.792*s],[x,y,.81*s],.029,.026,6);
    }
    for(const z of [-.75,.75])box(g,plank[2],s*.98,.557,z,.153,.853,.155);
    pipe(g,rope,[[s*.79,1.04,.07],[s*.79,.949,.829],[s*.79,.11,.874],[s*.79,.086,-.788],[s*.79,.909,-.785],[s*.79,1,.07]],.032,18);
    oval(g,white,s*1.33,.39,.23,.177,.191,.448);
    box(g,plank[1],s*.55,1.56,-.18,.106,1.73,.13);
  }
  box(g,white,0,.835,0,2.31,.125,1.38);
  for(let i=0;i<19;i++){
    const x=Math.sin(i*1.7)*1.013,z=Math.cos(i*.9)*.531;
    const chip=mesh(g,new T.IcosahedronGeometry(.129),i%2?ice:white,x,.919,z);
    chip.rotation.z=i;
    if(i%3===0)oval(g,shrimp,x,.996,z,.088,.102,.223).rotation.y=i;
  }
  sign(g,kind==='ticket'?'?':kind,1.978,print,true);
}

function flower(g,x,y,z,size){
  const bloom=enamel(pink),light=finish(0xff99ae),green=finish(0x3b865b);
  for(const s of [-1,1])
    oval(g,green,x+s*size*.856,y,z,size*.732,size*.17,size*.325).rotation.z=.39*s;
  for(let i=0;i<7;i++){
    const a=i*2.4,r=size*(.245+i*.08);
    const petal=oval(g,i<3?bloom:light,x+Math.sin(a)*r,y+size*(.64-.064*i),z+Math.cos(a)*r,
      size*.514,size*.577,size*.241);
    petal.rotation.set(.21+i*.077,a,0,'YXZ');
  }
}

function weddingCake(g){
  const icing=finish(0xfff2d3),pearl=finish(0xfffded),ribbon=enamel(pink);
  cylinder(g,finish(navy),0,.145,0,1.33,.45,1.21);
  rim(g,ribbon,.27,1.274,.109);
  cylinder(g,pearl,0,.448,0,1.249,.119);
  for(let i=0;i<3;i++){
    const r=1.07-i*.279,y=.759+i*.51;
    cylinder(g,icing,0,y,0,r,.521);
    cylinder(g,ribbon,0,y-.142,0,r+.022,.105);
    rim(g,pearl,y-.206,r+.012,.032);
    rim(g,pearl,y+.224,r,.052);
    for(let j=0;j<12;j++){
      const point=(k,h)=>[Math.sin(k*Math.PI/6)*r,h,Math.cos(k*Math.PI/6)*r];
      pipe(g,pearl,[point(j,y+.213),point(j+.5,y+.046),point(j+1,y+.213)],.028,5,false,5);
    }
  }
  const buds=[[-.289,2.074,.113],[.297,2.074,.108],[-.064,2.165,-.246]];
  const roses=buds.map(([x,y,z],i)=>{
    const rose=new T.Group();
    flower(rose,0,0,0,.247);
    rose.position.set(x,y,z);
    rose.name='Sugar rose '+(i+1);
    g.add(batch(rose,{palette:true}));
    return rose;
  });
  g.userData.decorate=(lost,age=2)=>{
    for(const [i,rose] of roses.entries()){
      const falling=i===lost-1&&age<1.23;
      rose.visible=i>=lost||falling;
      if(!rose.visible)continue;
      const a=falling?age:0,side=i===1?-1:1;
      rose.position.fromArray(buds[i]);
      rose.position.x+=a*side*7;
      rose.position.y+=a*(12-19*a);
      rose.position.z+=a*4.9;
      rose.rotation.z=side*a*8;
    }
  };
}

function pennants(g,a,b,y,sag,n,size){
  const rope=finish(cream,.94),flags=[pink,gold,cream,mint].map(c=>finish(c,.75,0,{side:T.DoubleSide,emissive:c,emissiveIntensity:.21}));
  const at=u=>[a+(b-a)*u,y-sag*4*u*(1-u),0];
  for(let i=0;i<n;i++){
    const left=at(i/n),right=at((i+1)/n),[x,h]=at((i+.5)/n);
    rod(g,rope,left,right,size*.022,size*.022,6);
    const rows=[];
    for(let r=0;r<=7;r++){
      const v=r/7,row=[];
      for(let j=0;j<=5;j++){
        const u=j/5,across=(u-.5)*(1-.96*v);
        const xr=x+across*(right[0]-left[0])-.14*size*v;
        const yr=h+(right[1]-left[1])*across-v*size+.04*size*v*Math.sin(j+i);
        row.push([xr,yr,size*v*(.29+.19*Math.sin(7*v+i+2*u))]);
      }
      rows.push(row);
    }
    surface(g,flags[i%4],rows);
  }
}

function drawLine({weather}){
  const g=new T.Group();
  pennants(g,-14,14,0,.62,21,1.02);
  return weather(g);
}

function buoy(color,{crust,weather}){
  const g=new T.Group(),bright=enamel(color),white=finish(cream),dark=finish(navy),cap=finish(0x495f63,.31,.57);
  cylinder(g,bright,0,.29,0,.72,.98,.53);
  cylinder(g,white,0,.51,0,.62,.18,.59);
  crust(g,.684,.074,7);
  rim(g,dark,.166,.661,.088);rim(g,cap,.779,.53,.052);
  rim(g,white,.715,.56,.026);
  rim(g,cap,1.419,.348,.031);
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2,x=Math.cos(a),z=Math.sin(a);
    cylinder(g,cap,x*.445,.801,z*.445,.067,.093);
    rod(g,cap,[x*.448,.81,z*.448],[x*.27,1.72,z*.27],.039,.032);
    rod(g,cap,[x*.448,.81,z*.448],[-z*.269,1.69,x*.269],.017,.017,7);
    rod(g,white,[x*.311,1.76,z*.311],[x*.311,2.94,z*.311],.029,.024);
  }
  cylinder(g,dark,0,1.746,0,.36,.137);
  cylinder(g,white,0,2.035,0,.298,.451);
  cylinder(g,bright,0,2.593,0,.303,.684);
  for(let j=0;j<4;j++)rim(g,bright,2.32+j*.156,.303,.029);
  cylinder(g,dark,0,2.968,0,.437,.133,.409);
  cylinder(g,bright,0,3.05,0,.398,.061);
  rim(g,cap,3.069,.394,.027);
  return weather(g);
}

function marker(kind,gear){
  const {crust,burgee,weather}=gear;
  const g=new T.Group(),white=enamel(cream),coral=enamel(pink);
  if(kind==='ticket'||kind==='17'||kind==='71')fishBox(g,kind,gear);
  else if(kind==='cake')weddingCake(g);
  else if(kind==='rose'){
    cylinder(g,coral,0,.25,0,.57,.7,.38);
    rod(g,white,[0,.4,0],[0,3.08,0],.061,.048);
    crust(g,.557,.095,5);
    rim(g,white,.34,.484,.055);
    rim(g,finish(navy),.08,.565,.067);
    flower(g,0,3.036,0,.265);
  }else bumper(g,Number(kind),gear);
  if(kind==='cake')return batch(g,{palette:true});
  weather(g);
  if(kind==='rose')burgee(g,'rose',2.96,1.93,1.08);
  return g;
}

// Two temporary piles, a winch and a signal head for the old draw drill.
// The hoist has to reach the full lift even on a tall screen.
function tower(open,{crust,weather}){
  const g=new T.Group(),wood=finish(0x74503c),iron=finish(0x233440,.51,.4);
  const paintwork=finish(0xf4e4c1),stripe=finish(0xcd3a1f);
  for(const x of [-.57,.57]){
    rod(g,wood,[x,-.72,0],[x,9.33,0],.266,.19);
    for(let j=0;j<3;j++)cylinder(g,iron,x,.23+j*.22,0,.304,.125);
    cylinder(g,paintwork,x,9.39,0,.222,.157);
  }
  for(const h of [1.42,4.79,8.78])box(g,iron,0,h,0,2.09,.189,.224);
  for(let j=0;j<7;j++)box(g,wood,0,.62+j*.567,-.183,1.37,.076,.086);
  rod(g,iron,[-.63,1.53,.22],[.63,4.68,.22],.081);
  box(g,paintwork,0,2.69,.34,1.65,1.65,.24,.047).rotation.z=Math.PI/4;
  for(const y of [-.52,0,.52])box(g,stripe,0,2.69+y,.472,1.57-Math.abs(y)*1.66,.206,.058);
  box(g,iron,0,6.63,0,1.88,3.533,.717,.18);
  for(const s of [-1,1]){
    const h=6.63+s*.792;
    const lit=(s<0)===open,col=s<0?mint:red;
    const lens=lit?finish(col,.19,0,{emissive:col,emissiveIntensity:1.61}):finish(0x161e2b,.33);
    rod(g,finish(0x6f7471),[0,h,.36],[0,h,.542],.744,.684,24);
    oval(g,lens,0,h,.565,.62,.62,.135);
    box(g,iron,0,h+.741,.57,1.48,.11,.614);
  }
  for(const x of [-.57,.57]){
    const collar=new T.Group();
    crust(collar,.32,.134,4);collar.position.x=x;
    g.add(collar);
  }
  return weather(g);
}

function floatRing({weather}){
  const g=new T.Group(),rescue=enamel(0xff5529),white=finish(cream),rope=finish(gold,.94);
  rim(g,rescue,.157,.686,.171);
  rim(g,rope,.104,.934,.047);
  for(let j=0;j<4;j++){
    const a=j*Math.PI/2,x=Math.sin(a),z=Math.cos(a);
    rod(g,white,[.686*x-.119*z,.157,.686*z+.119*x],[.686*x+.119*z,.157,.686*z-.119*x],.178,.178);
    rod(g,rope,[.57*x,.197,.57*z],[.963*x,.104,.963*z],.048);
  }
  return weather(g);
}

export function radioAerial(){
  const g=new T.Group(),white=finish(cream),rubber=finish(navy),label=enamel(0xff6c24);
  rod(g,white,[-.91,.775,.8],[-.91,4.268,.995],.03,.015);
  rod(g,rubber,[-.91,1.332,.83],[-.91,1.847,.856],.063,.063);
  rod(g,label,[-.91,3.77,.965],[-.91,4.07,.986],.042,.042);
  // A pair of deck horns and a caged transmit lamp.
  for(const s of [-1,1]){
    rod(g,rubber,[.284*s,2.481,0],[.284*s,2.567,.366],.062,.179);
    rod(g,white,[.284*s,2.566,.361],[.284*s,2.576,.38],.195,.196);
    rod(g,rubber,[.284*s,2.576,.38],[.284*s,2.582,.39],.159,.149);
  }
  cylinder(g,rubber,0,2.49,-.21,.204,.166);
  const bulb=finish(red,.23,.08,{emissive:red,emissiveIntensity:1});
  cylinder(g,bulb,0,2.693,-.21,.167,.329);
  oval(g,bulb,0,2.839,-.21,.166,.081,.166);
  g.userData.keyed=on=>{bulb.emissiveIntensity=on?2.1:.17};
  return batch(g);
}

export function newspaper(){
  const g=new T.Group();
  const map=paint(320,384,(c,w,h)=>{
    c.fillStyle='#faf4dc';c.fillRect(0,0,w,h);
    c.fillStyle='#142b35';c.font='900 59px Georgia';c.fillText('EDISTO',22,62,w-44);
    c.fillRect(18,73,284,5);
    c.font='bold 20px Arial';c.fillText('SUNDAY     •     1996     •     50¢',24,103,w-52);
    c.fillRect(18,112,284,2);
    c.fillStyle='#b6311a';c.font='900 46px Georgia';c.fillText('RUTHIE!',22,163,w-44);
    c.fillStyle='#688b8c';c.fillRect(19,177,162,114);
    c.fillStyle='#153044';
    c.beginPath();c.moveTo(29,252);c.lineTo(171,244);c.lineTo(145,276);c.lineTo(56,276);c.fill();
    c.fillRect(91,216,40,32);c.fillRect(83,211,61,6);c.fillRect(69,186,4,68);
    c.fillStyle='#e1dac0';c.fillRect(96,221,14,12);c.fillRect(114,221,14,12);
    c.fillStyle='#4a4842';
    for(let i=0;i<16;i++){
      c.fillRect(194,178+11*i,102-(i*11%29),5);
      if(i>10)c.fillRect(20,178+11*i,156-i%3*9,5);
    }
  });
  const paper=finish(0xffffff,.94,0,{map,emissiveMap:map,emissive:0x525252,side:T.DoubleSide});
  // The front page bows around the fold and catches the breeze by one corner.
  const grid=[[0,1],[0,0]].map(([,v])=>[-1,0,1].map(x=>[x*.68,(v-.5)*1.585,.087*Math.abs(x)+.07*v*x]));
  const page=surface(g,paper,grid);
  const uv=page.geometry.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setY(i,1-uv.getY(i));
  return g;
}

export function sundayStack(){
  const g=new T.Group(),twine=finish(0xb16324),news=finish(0xf2e7d4);
  for(let i=0;i<8;i++){
    box(g,news,0,.894+i*.092,2.208,.851,.083,.562).rotation.y=.104*Math.sin(i);
  }
  for(const s of [-1,1])box(g,twine,.244*s,1.198,2.208,.043,.831,.637);
  return batch(g,{palette:true});
}

// The Saturday boat has its own history. Paint both sides, transom, bimini
// and cooler once, on the existing surfaces. Nothing floats above the hull.
function skiffWear(g,outer,shade,lid){
  const roll=randomSeed(1976);
  const map=paint(512,512,c=>{
    function patch(x,y,w,h,ink){
      c.fillStyle=ink;c.fillRect(x,y,w,h);
    }
    // 80 pixels per metre. Tea stains below the cleats, rubber transfers
    // where the pilings rub and a broken tide line under the wet sheen.
    function panel(x,y,w,stern){
      c.save();c.translate(x,y);
      patch(0,0,w,128,'#e5e1cf');
      const tide=c.createLinearGradient(0,53,0,81);
      tide.addColorStop(0,'#bb8d4b00');tide.addColorStop(.7,'#a87d4760');tide.addColorStop(1,'#796e47a0');
      patch(0,53,w,75,tide);
      for(let i=0;i<w;i++){
        const h=72+Math.sin(i*.071)*1.5+Math.sin(i*.29)+roll()*2;
        patch(i,h,1,1+roll()*3,'#77603985');
        patch(i,h-roll()*5,1,roll()*2,'#865b3259');
      }
      for(const [u,v] of stern?[[46,26],[96,26],[160,26],[210,26]]:[[59,15],[370,25],[475,26]]){
        const reach=14+roll()*24;
        for(let j=0;j<16;j++){
          const d=roll()-.5;
          patch(u+d*14,v,1+roll()*2,(1-Math.abs(d)*1.7)*(6+roll()*reach),'#9848192c');
        }
      }
      for(const u of stern?[29,227]:[80,153,355,466]){
        const v=29+roll()*13,slope=roll()*.29-.13;
        for(let j=0;j<31;j++){
          const d=(roll()-.5)*48;
          patch(u+d,v+d*slope+roll()*5,1+roll()*9,roll()*1.5,j%3?'#493e355e':'#fffbeab0');
        }
      }
      c.restore();
    }
    panel(0,0,512,false);panel(0,128,512,false);panel(256,256,256,true);

    // Sun-bleached red between the ribs. One darker repair, hand sewn.
    patch(0,256,256,256,'#8b4235');
    for(const y of [264,320,456,504]){
      for(let j=1;j<16;j++)patch(0,y-j,256,2*j,'#411a1810');
      patch(0,y,256,1,'#ffdbad99');
    }
    for(let i=0;i<1800;i++)patch(roll()*252,256+roll()*252,roll()*5,1,'#ffe6c02c');
    c.save();c.translate(47,406);c.rotate(-.14);
    patch(-2,-1,48,34,'#501f1c');patch(0,0,45,31,'#642929');
    c.strokeStyle='#e5c692';c.setLineDash([3,2]);c.strokeRect(2,2,41,27);c.restore();

    // The lid has chalked around the rim. The old drink rings overlap.
    patch(256,384,256,128,'#b16c55');patch(304,399,160,98,'#853933');
    c.lineWidth=2;c.strokeStyle='#f9da9b80';
    for(const x of [336,343]){
      c.beginPath();c.arc(x,431,12,0,5.8);c.stroke();
    }
  });
  function project({geometry},point){
    const {position:p,uv}=geometry.attributes;
    for(let i=0;i<p.count;i++){
      const [u,v]=point(p.getX(i),p.getY(i),p.getZ(i));
      uv.setXY(i,u/512,1-v/512);
    }
  }
  // Retain the waterline and reflection finish. The stem and transom
  // span both halves of the boat and need a projection across the beam.
  outer.color.set(0xffffff);outer.map=map;
  for(const o of g.children)if(o.material===outer){
    o.geometry.computeBoundingBox();
    const {min,max}=o.geometry.boundingBox;
    if(min.x<0&&max.x>0)project(o,(x,y)=>[384+80*x,336-80*y]);
    else project(o,(x,y,z)=>[270+80*z,(min.x<0?80:208)-80*y]);
  }
  shade.material=lid.material=finish(0xffffff,.79,0,{map,side:T.DoubleSide});
  project(shade,(x,y,z)=>[128+x*133,384+(z-.105)*128]);
  project(lid,(x,y,z)=>[384+x*232,448+z*232]);
}

export function skiff(){
  const g=new T.Group();
  creekBoat(g,2,finish(navy),skiffWear);
  // Two stripes across the stern so the newspaper boat stands out.
  const stripe=enamel(gold);
  for(const s of [-1,1])box(g,stripe,s*.76,.63,2.89,.12,.53,.042);
  return batch(g,{palette:true});
}

// Tater braces his front paws against the foredeck and watches the towline.
export function tater(){
  const g=new T.Group(),head=new T.Group(),tail=new T.Group();
  const honey=finish(0xd99041),ear=finish(0x8a4725),soot=finish(0x20161a);
  const white=finish(0xffebc4),leather=enamel(0xec3822),brass=finish(gold,.4,.5);
  oval(g,honey,0,.285,.016,.197,.225,.329);
  oval(g,honey,0,.408,-.172,.177,.222,.196);
  oval(g,white,0,.336,-.282,.125,.185,.103);
  cylinder(g,leather,0,.527,-.225,.177,.079,.149);
  oval(g,brass,0,.478,-.401,.044,.049,.02);
  head.position.set(0,.671,-.25);g.add(head);
  oval(head,honey,0,0,0,.174,.183,.195);
  oval(head,white,0,-.05,-.182,.108,.079,.115);
  oval(head,soot,0,-.021,-.282,.062,.046,.038);
  oval(head,soot,0,-.096,-.21,.073,.035,.079);
  oval(head,finish(0xfa8882),0,-.137,-.247,.052,.071,.026).rotation.x=.4;
  for(const s of [-1,1]){
    oval(head,ear,s*.169,-.014,.018,.063,.154,.122).rotation.z=s*.23;
    oval(head,soot,s*.086,.026,-.154,.028,.029,.026);
    oval(head,white,s*.08,.036,-.177,.008,.009,.008);
    rod(g,honey,[s*.105,.046,-.243],[s*.113,.363,-.208],.049,.075);
    oval(g,honey,s*.144,.152,.179,.099,.164,.149);
    for(const z of [-.296,.053])oval(g,white,s*.124,.047,z,.07,.044,.099);
  }
  tail.position.set(0,.249,.284);g.add(tail);
  pipe(tail,honey,[[0,0,0],[0,.056,.205],[0,.289,.351],[0,.456,.35]],.047,9);
  rod(tail,white,[0,.441,.35],[0,.536,.293],.054,.012);
  for(const part of [head,tail,g])batch(part,{palette:true});
  g.userData.wag=(t,pulling)=>{
    tail.rotation.y=Math.sin(t*(pulling?13:5))*(pulling?1:.44);
    head.rotation.y=.52*Math.sin(t*1.56);
    head.rotation.z=.17*Math.cos(t*2.2);
    head.rotation.x=pulling?-.175:.147;
  };
  return g;
}

function sunHat(head){
  const straw=finish(0xf1d090);
  cylinder(head,straw,0,.18,0,.247,.018,.26);
  cylinder(head,straw,0,.232,0,.148,.096,.122);
  cylinder(head,enamel(0xc43d43),0,.201,0,.152,.03,.149);
  rim(head,finish(0xad743e),.179,.254,.008);
  flower(head,.138,.216,-.049,.041);
}

function sunglasses(head,skin,hair,long){
  const frames=finish(0xb68543,.38,.4),lens=finish(0x172536,.15,.15);
  oval(head,skin,0,.085,-.01,.103,.134,.108);
  oval(head,hair,0,.121,.044,.112,.121,.099);
  if(long)oval(head,hair,0,.055,.13,.083,.074,.072);
  oval(head,skin,0,.063,-.113,.014,.019,.017);
  pipe(head,finish(0x8b4041),[[-.026,.039,-.099],[0,.031,-.107],[.026,.039,-.099]],.0039,7,false,5);
  rod(head,frames,[-.046,.094,-.126],[.046,.094,-.126],.006);
  for(const d of [-1,1]){
    oval(head,hair,d*.087,.13,.019,.033,.071,.063);
    oval(head,skin,d*.104,.074,0,.019,.033,.017);
    oval(head,frames,d*.049,.09,-.109,.05,.038,.015).rotation.z=d*.13;
    oval(head,lens,d*.049,.09,-.114,.044,.033,.014).rotation.z=d*.13;
    rod(head,frames,[.091*d,.102,-.099],[.107*d,.084,.009],.005);
    if(long)oval(head,frames,.11*d,.042,-.003,.01,.014,.011);
  }
}

// The two poses share a forward bench. Earl reaches across only once June
// has the picture lined up. The newlyweds start with their hands together.
export function couple(wedding){
  const g=new T.Group(),pair=[];
  const linen=finish(0xfff5d8),denim=finish(0x34516b),buttons=finish(0xf8e6af);
  const seat=finish(0x974d33),hair=finish(wedding?0x402b28:0xc6b9a4);
  box(g,seat,0,.687,-1.649,1.853,.136,.618,.037);
  box(g,linen,0,.776,-1.681,1.811,.097,.605,.044);
  for(const s of [-1,1]){
    const lady=s<0;
    const skin=!wedding&&!lady?skipperSkin:finish(wedding?0x9e6141:0xd89570);
    const cloth=finish(wedding?lady?0xfffcf1:0x233342:lady?0xc83d40:0x7faac2);
    const pants=wedding?cloth:denim;
    const x=s*.318,z=-1.679,shirt=y=>[x,y,z];
    contour(g,cloth,[[...shirt(.826),.206,.154],[...shirt(.907),.22,.164],
      [...shirt(1.101),.202,.158],[...shirt(1.293),.236,.147],[...shirt(1.381),.197,.113],
      [...shirt(1.421),.084,.093]],16);
    rod(g,skin,shirt(1.358),shirt(1.506),.069,.063);
    for(const d of [-1,1]){
      const knee=x+d*.102;
      contour(g,pants,[[knee,.899,z,.107],[knee,.911,z-.323,.103],
        [knee,.88,z-.413,.093],[knee,.82,z-.456,.091],[knee,.401,z-.433,.072]],10);
      oval(g,finish(0x5c351e),knee,.388,z-.482,.085,.068,.14);
      const elbow=[x+d*.262,1.119,z-.164];
      contour(g,cloth,[[x+d*.136,1.326,z,.089],[x+d*.225,1.277,z-.043,.083],
        [x+d*.244,1.177,z-.123,.081],[...elbow,.075]],10);
      if(d===s){
        rod(g,skin,elbow,[x+d*.136,.987,z-.398],.061,.036);
        oval(g,skin,x+d*.128,.985,z-.401,.055,.043,.076);
      }
    }
    for(let j=0;j<4;j++)oval(g,buttons,x,1.105+j*.058,z-.154,.012,.013,.015);
    if(wedding&&lady){
      cylinder(g,linen,x,.701,z-.303,.302,.537,.215);
      flower(g,x-.118,1.31,z-.141,.049);
    }else if(lady){
      for(let j=-5;j<=5;j++)oval(g,linen,x+.022*j,1.326+.0026*j*j,z-.135,.013,.013,.016);
    }else{
      for(const dx of [-1,1])box(g,linen,x+dx*.065,1.38,z-.096,.062,.019,.132).rotation.z=dx*.52;
      if(wedding)for(const dx of [-1,1])oval(g,finish(pink),x+dx*.024,1.357,z-.132,.032,.022,.023);
    }
    const head=new T.Group(),arm=new T.Group();
    head.position.set(x,1.411,z-.024);
    if(!wedding&&!lady)portrait(head,false);
    else{
      sunglasses(head,skin,hair,lady);
      if(wedding!==lady)sunHat(head);
      if(wedding&&lady)for(let j=-1;j<2;j++)flower(head,j*.064,.207,-.036,.042);
      batch(head,{palette:true});
    }
    arm.position.set(s*.056,1.119,z-.164);
    if(!wedding)arm.name=lady?'Dot’s hand':'Earl’s hand';
    // Her palm turns up. His settles over it from a little way above.
    contour(arm,skin,[[0,0,0,.062],[s*.023,-.035,-.11,.052],[-s*.01,-.056,-.213,.036]],10);
    oval(arm,skin,-s*.035,-.065,-.252,.055,.029,.062);
    oval(arm,skin,-s*.073,-.058,-.242,.019,.019,.039);
    if(lady)cylinder(arm,buttons,0,-.052,-.191,.046,.021).rotation.x=Math.PI/2;
    batch(arm,{palette:true});
    g.add(head,arm);pair.push({head,arm,s});
  }
  g.userData.pose=hold=>{
    const close=wedding?1:T.MathUtils.smoothstep(hold,.81,1.73);
    for(const {head,arm,s} of pair){
      head.rotation.y=s*(.063+.51*close);
      head.rotation.z=s*.102*close;
      const reach=s>0?.189*close+.31*Math.sin(close*Math.PI):0;
      arm.rotation.set(reach,-s*.838*(1-close),0,'YXZ');
    }
  };
  return batch(g,{palette:true});
}

export function party(){
  const g=new T.Group(),poles=finish(cream);
  for(const s of [-1,1])rod(g,poles,[s*.89,.86,0],[s*2.02,3.37,0],.026,.017);
  pennants(g,-2,2,3.33,.44,12,.33);
  const garland=finish(0x286c46);
  pipe(g,garland,[[-.9,1,-2.43],[0,.74,-3.19],[.9,1,-2.43]],.053,13);
  for(let i=-3;i<=3;i++)flower(g,i*.236,.827+.068*Math.abs(i),-3.22+.074*i*i,.141);
  for(const s of [-1,1])for(let i=0;i<3;i++){
    const x=s*(1.13+.19*i),h=2.21+.39*(i%2);
    rod(g,poles,[s*.88,.83,1.31],[x,h,1.32],.005);
    oval(g,enamel([gold,cream,pink][i]),x,h,1.32,.209,.278,.216);
  }
  return batch(g,{palette:true});
}
