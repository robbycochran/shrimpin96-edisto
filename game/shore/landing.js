import {creekDetail} from './creek-detail.js';
import {look} from '../governor.js';
import {pilingGrowth,shellDetail} from './piling-growth.js';
import {staff} from '../pennant.js';
import {windows,windowGlass} from './windows.js';
import {worn} from '../finishes.js';
import {harbor} from './harbor.js';
import {buildFishHouse} from './fish-house.js';
import {buildWaterfront} from './waterfront.js';
import {UNIT} from '../channel.js';
import * as T from 'three';
import {fixedPlacement,fixedParts,setElevation} from '../placement.js';
import {lighting} from '../sky.js';
import {docks,randomSeed} from '../basin.js';
import {finish,box,rod,pipe,batch,paint,mesh,ditherFade} from '../shapes.js';

export function buildLandings(scene,basin,mobile=false,groupLots,introduce) {
  const rand=randomSeed(455);
  const grain=paint(128,512,(c,w,h)=>{
    c.fillStyle='#a69980';c.fillRect(0,0,w,h);
    for(let i=0;i<2900;i++) {
      c.globalAlpha=rand()*.53;
      c.fillStyle=rand()<.6?'#433c2e':'#e5dac3';
      c.fillRect(rand()*w,rand()*h,rand()*2,rand()*215);
    }
  });
  const noise=randomSeed(321);
  const patina=paint(512,512,(c,w,h)=>{
    c.fillStyle='#d5d7cb';c.fillRect(0,0,w,h);
    for(let i=0;i<12500;i++){
      c.globalAlpha=noise()*.31;
      c.fillStyle=noise()<.5?'#44382b':'#ffffff';
      c.fillRect(noise()*w,noise()*h,noise()*3,noise()*102);
    }
    c.globalAlpha=.5;
    for(let i=0;i<16;i++){
      c.fillStyle='#807560';c.fillRect(i*32,0,1,512);
      c.fillStyle='#f2efda';c.fillRect(i*32+1,0,1,512);
    }
  });
  // Average color of each map in linear light, for finishes drawn without it.
  if(grain)grain.userData.mean=[.355,.31,.23];
  if(patina)patina.userData.mean=[.61,.62,.57];
  const timber=worn(finish(0xb8ae98,.94,0,{map:grain,bumpMap:grain,bumpScale:.088}),'timber');
  const dark=worn(finish(0x4d4234),'timber'), cream=worn(finish(0xe3d7bd),'trim'),windowPane=windowGlass(0x223439,.27,.18);
  const aged=worn(finish(0x909388,.74,0,{map:patina,bumpMap:patina,bumpScale:.066}),'board'),iron=worn(finish(0x728383,.56,.25,{map:patina,bumpMap:patina,bumpScale:.066}),'tin'),rust=worn(finish(0xa46047,.65,.12,{map:patina,bumpMap:patina,bumpScale:.066}),'rusty');
  const rope=finish(0x988362),oxide=finish(0xb64522),float=finish(0xefeaca);
  const siding=worn(finish(0xc4bda9,.87,0,{map:patina,bumpMap:patina,bumpScale:.066}),'siding');
  const {pane,light}=windows();
  const materials={timber,dark,cream,windowPane,iron,rust,aged,patina,siding,pane};
  const houses=buildWaterfront(scene,basin.shore,materials,mobile,groupLots),marina=harbor(scene,materials);
  // Fidelity adds the small fittings. ?creek=on or off compares them.
  const yards=creekDetail(scene,basin,look('creek'));
  const bennetts=buildFishHouse(scene,materials);
  const sheds=[],cap=worn(finish(0xd8c8a6),'trim');
  function roof(g,x,y,z,w,l,m){
    for(const s of [-1,1]){
      const roof=box(g,m,x,y+.148*l,z+s*l*.252,w,.112,l*.586);
      roof.rotation.x=s*.51;
      box(g,cream,x,y,z+s*l*.511,w,.174,.151);
      for(let i=0;i<=w/.48;i++){
        const ridge=box(g,m,x-w*.5+.48*i,y+.214+.148*l-.14,z+s*l*.252,.04,.062,l*.586);
        ridge.rotation.x=s*.51;
      }
      for(const side of [-1,1]) {
        const xx=x+side*(w*.5);
        rod(g,cream,[xx,y,z+s*.51*l],[xx,y+.29*l,z],.106);
        rod(g,cream,[xx,y,z+s*.51*l],[xx,y,z],.076);
        for(let j=0;j<11;j++){
          const h=(1-j/11)*.28*l;
          box(g,aged,xx,h*.5+y,z+s*(j+.5)*l/22,.062,h,l/22);
          box(g,timber,xx+side*.031,h*.5+y,z+s*j*l/22,.038,h,.034);
        }
        const vent=side*(w*.5+.05)+x;
        box(g,cream,vent,y+.103*l,z,.061,.099*l,.156*l);
        for(let i=0;i<6;i++)box(g,dark,vent+.038*side,y+(.069+.014*i)*l,z,.024,l*.009,.136*l);
      }
    }
  }
  const flags=[],dockList=basin.docks??docks;
  for(const [a,b,z,cover,colour] of dockList){
    const g=new T.Group(),side=Math.sign(b-a),length=Math.abs(b-a);
    g.position.set(b,0,z);
    const tx=-length*side,growth=pilingGrowth();
    box(g,timber,tx/2,1.095,0,length,.239,1.643);
    function piling(x,z,h){
      rod(g,timber,[x,-1.15,z],[x,h,z],.181,.148);
      growth.add(x,z,.177,0,.33+rand()*.13);
      rod(g,cap,[x,h,z],[x,h+.068,z],.154,.152);
      rod(g,dark,[x,h-.132,z],[x,h-.101,z],.158);
      if(h>2.28){
        for(let i=0;i<4;i++)rod(g,rope,[x,h-.343+.033*i,z],[x,h-.314+.033*i,z],.166);
      }
    }
    const count=Math.ceil(length/3.67);
    for(let i=1;i<=count;i++){
      const x=tx*i/count;
      for(const s of [-1,1]){
        piling(x,s*.83,2.12+rand()*.22);
        rod(g,timber,[x,s<0?1.973:1.952,s*.83],[x-tx/count,1.953,s*.83],.046);
      }
    }
    box(g,dark,0,1,0,4.1,.316,8.89);
    for(let i=0;i<28;i++)box(g,i%4===0?aged:timber,0,1.187,(i-13.5)*.319,4.18,.071,.303);
    for(const s of [-1,1]){
      for(let n=-1;n<=1;n++) {
        const h=2.144+rand()*.52;
        piling(s*2.013,n*4.392,h);
        if(s===side&&n===-1)flags.push(staff(g,s*2.013,h+.067,-4.392,cover?3.07:2.43));
        if(cover)box(g,timber,s*1.722,2.751,n*3.898,.173,3.117,.173);
      }
      if(cover){
        box(g,cream,s*1.74,4.144,0,.209,.26,8.077);
        for(const n of [-1,1])rod(g,timber,[s*1.724,3.14,n*3.881],[s*1.724,4.18,n*2.89],.088);
      }
      pipe(g,dark,[[2.036*side,1.975,4.4*s],[2.135*side,1.483,2.2*s],[2.036*side,1.975,0]],.033,12);
    }
    if(cover){
      roof(g,0,4.23,0,4.689,8.73,colour?rust:iron);
      box(g,timber,0,4.126,0,4.45,.181,8.502);
      for(const n of [-1,1]) {
        box(g,timber,0,3.957,n*3.895,3.596,.173,.121);
        rod(g,timber,[side*1.71,3.17,n*3.89],[side*.855,4.065,n*3.89],.088);
      }
      const ring=mesh(g,new T.TorusGeometry(.329,.089,10,36),oxide,side*1.982,2.697,0);
      ring.rotation.y=1.57;
      for(let i=0;i<4;i++){
        const part=mesh(g,new T.TorusGeometry(.329,.096,8,4,.36),float,side*1.982,2.697,0);
        part.rotation.y=1.57;part.rotation.z=i*1.571+.536;
      }
    }
    // Boarding ladder, mooring lines and a pair of white fenders.
    for(const zz of [1.48,2.01]){
      pipe(g,aged,[[side*1.956,1.224,zz],[side*1.956,1.637,zz],[side*2.34,1.637,zz],[side*2.34,-.285,zz]],.035,14);
    }
    for(let i=0;i<6;i++)box(g,aged,side*2.34,.045+i*.216,1.745,.076,.041,.596);
    for(const zz of [-3.551,3.541]){
      rod(g,rope,[side*2.02,1.832,Math.sign(zz)*4.39],[side*2.253,.995,zz],.022);
      box(g,float,side*2.259,.669,zz,.257,.682,.257,.125);
      rod(g,iron,[side*2.259,.811,zz],[side*2.259,.867,zz],.144);
    }
    const x=tx-6.33*side;
    box(g,timber,x,2.39,0,12.251,.32,14.2);
    for(const s of [-1,1])for(let i=0;i<5;i++)piling(x+5.761*s,(i-2)*3.298,2.484);
    box(g,colour?aged:siding,x,4.473,0,9.7,4.093,12);
    for(let i=0;i<19;i++)box(g,aged,x+4.864*side,2.681+i*.21,0,.04,.021,12);
    for(const s of [-1,0,1]){
      box(g,cream,x+side*4.972,4.238,s*3.251,.145,2.197,1.62);
      box(g,windowPane,x+side*5.053,4.231,s*3.251,.033,1.901,1.379);
      box(g,cream,x+side*5.089,4.231,s*3.251,.032,.055,1.379);
      box(g,cream,x+side*5.089,4.231,s*3.251,.032,1.901,.049);
      for(const turn of [-1,1])box(g,iron,x+side*4.97,4.231,s*3.251+turn*1.123,.153,2.144,.51);
      for(const n of [-1,1])box(g,windowPane,x+3*s,4.219,n*6.087,1.828,1.749,.043);
    }
    roof(g,x,6.39,0,11.364,13.1,colour?iron:rust);
    box(g,iron,x-1.618,9.55,2.647,.745,2.288,.76);
    batch(g);
    for(const part of g.children) part.castShadow=false;
    g.userData.urgent=3;scene.add(g);sheds.push({g,shells:growth.attach(g)});
  }
  // White gulls bank gently in loose groups.
  const gulls=[];
  const white=new T.MeshBasicMaterial({color:0xfaede0,side:T.DoubleSide});
  const tip=new T.MeshBasicMaterial({color:0x353a40,side:T.DoubleSide});
  for(let i=0;i<13;i++){
    const bird=new T.Group();scene.add(bird);
    mesh(bird,new T.SphereGeometry(1,8,6),white).scale.set(.082,.089,.312);
    for(const s of [-1,1]){
      const wing=new T.Group();bird.add(wing);
      for(const [v,m] of [
        [[0,0,-.117,.45,.174,-.126,.4,.198,.155,0,0,.153],white],
        [[.45,.174,-.126,.77,.079,.113,.713,.081,.23,.4,.198,.155],white],
        [[.77,.079,.113,.891,.027,.31,.713,.081,.23],tip]]){
        const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(v,3));
        if(v.length===12)geom.setIndex([0,1,2,0,2,3]);mesh(wing,geom,m);
      }
      wing.scale.x=s;
    }
    gulls.push(bird);
  }
  for(const {g} of sheds){
    fixedPlacement(g);
    fixedParts(g);
    ditherFade(g,460,560);
  }
  // The boat can get here before the background queue does. An iPhone 13 mini
  // then froze for up to 5.7 seconds as the wharf came into view, and again at
  // the first shells on the creek's piers. Have both ready on the way.
  let asked=!introduce;
  function approach(boat){
    if(asked||!bennetts.within(boat,1500))return;
    asked=true;
    introduce([...bennetts.parts,...houses.shells].filter(o=>o.isMesh))
      .catch(error=>console.warn("Bennett's Point will compile on demand",error));
  }
  function update(boat,t,tide,camera){
    for(const [i,fly] of flags.entries()){
      const [,x,z]=dockList[i];
      fly(t+i*.61,0,0,(x-boat.x)**2+(z-boat.z)**2<230**2);
    }
    light(lighting.night.value,lighting.warmth.value);
    houses(boat,tide,t,camera);yards(boat,tide);marina(boat,t,tide,camera);bennetts(boat,t,tide);
    for(const {g,shells} of sheds){
      const d=(g.position.x-boat.x)**2+(g.position.z-boat.z)**2;
      g.visible=d<600**2;
      if(g.visible){setElevation(g,tide);shellDetail(shells,d<165**2&&boat)}
    }
    white.color.set(lighting.night.value?0x1a2738:0xe1d4c0);
    gulls.forEach((bird,i)=>{
      const a=i*34.617+t*(.064+.012*Math.sin(i));
      bird.position.set(Math.cos(a)*(21+i*4)+425*UNIT,8+i*.84+2.75*Math.cos(a*1.85),Math.sin(a)*31-33*UNIT-i*8);
      bird.rotation.y=a+Math.PI;
      const bank=.38*Math.sin(t*4.7+i)*Math.max(0,Math.sin(a*6))+.018;
      bird.children[1].rotation.z=bank;bird.children[2].rotation.z=-bank;
      bird.rotation.z=.257*Math.cos(a);
    });
  }
  update.prepare=stage=>stage(gulls[0]);
  update.approach=approach;
  // A replacement graphics context starts without any of it.
  update.restart=()=>{asked=!introduce};
  return update;
}
