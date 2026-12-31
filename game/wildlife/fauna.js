import * as T from 'three';
import {clamp,randomSeed} from '../math.js';
import {egg,limb,sculpt,relief} from '../sculpt.js';
import {finish,mesh,batch,rod} from '../shapes.js';

const tau=Math.PI*2;
const cream=new T.Color(0xeee2c8),soot=new T.Color(0x211b19);
const hair=new T.Color(0xbda079),blush=new T.Color(0xc98068);
const templates=new Map(),coats=new Map();
const ease=(v,a,b)=>{const k=clamp((v-a)/(b-a));return k*k*(3-2*k)};
function fibers(plume){
  const rng=randomSeed(70142),grain=Float32Array.from({length:65536},()=>rng()-.5);
  const n=(i,j)=>grain[(i&255)+((j&255)<<8)];
  if(!plume)return relief(256,2,(u,v)=>{
    // Groomed guard hairs. Stagger both ends and let the direction drift
    // across a tuft without tiling stripes over the whole animal.
    const i=u*256,j=v*256;
    const turn=.66*Math.sin(tau*(u+.7*Math.cos(tau*v)))+.41*Math.sin(3*tau*v);
    let fur=0;
    for(let k=-4;k<=4;k++){
      const q=j+k*turn,low=Math.floor(q);
      fur+=(n(i+k,low)*(1-q+low)+n(i+k,low+1)*(q-low))*(5-Math.abs(k));
    }
    return .80+.084*fur+.23*n(i,j)+.09*n(i>>3,j>>2);
  });
  return relief(256,2,(u,v)=>{
    const curve=Math.sin(tau*u)*.14+.17*Math.sin(tau*(v+u));
    const long=tau*(v*13+curve);
    const tuft=.13*Math.sin(long*2+.7*Math.sin(26*u))+.067*Math.cos(7*long);
    const shaft=.5+.5*Math.cos(long);
    const striation=Math.sin(tau*(44*u+v*22)+6*shaft);
    return .8+.12*striation+tuft*.59+(rng()-.5)*.31+.13*shaft**11;
  });
}
export function coat(plume=false){
  if(!coats.has(plume))coats.set(plume,fibers(plume));
  return coats.get(plume);
}
function fleece(){
  const map=coat();
  return finish(0xffffff,.82,0,{map,bumpMap:map,bumpScale:.00094,vertexColors:true});
}
function dot(parent,m,x,y,z,w,h,l){
  const o=mesh(parent,new T.SphereGeometry(1,14,10),m,x,y,z);
  o.scale.set(w,h,l);
  return o;
}
function join(parent,name,x,y,z){
  const g=new T.Group();g.name=name;
  parent.add(g);g.position.set(x,y,z);return g;
}
function taper(parent,m,points){
  for(let j=1;j<points.length;j++){
    const a=points[j-1],b=points[j];
    rod(parent,m,a.slice(0,3),b.slice(0,3),a[3],b[3],9);
    if(j!==points.length-1)dot(parent,m,...b.slice(0,3),b[3],b[3],b[3]);
  }
}
function finishActor(root,name,focus,height,span){
  root.name=name;root.userData={focus,height,span};
  root.traverse(o=>{o.castShadow=false});
  return root;
}

function antlers(head,s,base,tips){
  // A main beam sweeps out and forward. Brow tine and two uprights per side.
  const beam=[[.061,.077,.029,.021],[.11,.145,.063,.02],[.19,.217,.071,.017],
    [.261,.232,.004,.014],[.272,.246,-.097,.011],[.249,.269,-.214,.008],[.171,.303,-.31,.0015]];
  const paths=[beam,[beam[1],[.099,.235,-.019,.009],[.097,.268,-.078,.001]],
    [beam[3],[.27,.346,-.024,.01],[.255,.427,-.042,.002]],
    [beam[4],[.291,.332,-.137,.008],[.283,.382,-.157,.001]]];
  for(const path of paths)taper(head,path===beam?base:tips,path.map(([x,y,z,r])=>[s*x,y*(s===1?1:.974),z,r]));
  for(let i=0;i<4;i++)dot(head,base,s*(.077+.006*i),.105+i*.008,.043+i*.004,.024,.006,.024);
}
function whitetail(buck){
  const root=new T.Group(),hide=fleece();
  const dark=finish(0x281f1b,.5),black=finish(0x0c0c0c,.17),ivory=finish(0xece3d0,.9);
  const tawny=finish(buck?0x886243:0xb17647,.8),horn=finish(0x795d42,.77),tip=finish(0xbca377,.74);
  const chest=buck?.206:.183;
  const parts=[
    egg(0,.772,-.038,.187,.225,.518,.045,.019),
    egg(0,.804,.343,.186,.198,.229,.095),
    egg(0,.758,-.34,chest,.244,.231,.073,-.09),
    limb([0,.81,-.36],[0,1.201,-.573],chest*.82,.087,.081),
    egg(0,.967,-.43,.122,.236,.142,.063,-.545)
  ];
  for(const s of [-1,1]){
    const a=s*.126,b=s*.138,k=s*.111;
    // Rear knees point toward the brisket, the hock points aft.
    parts.push(egg(a,.69,.345,.096,.238,.149,.061,.282),
      limb([a,.604,.291],[b,.366,.465+k],.074,.033,.037),
      limb([b,.38,.465+k],[a,.107,.427+k],.03,.022,.019),
      limb([a,.115,.427+k],[a,.051,.446+k],.024,.026,.018),
      egg(a,.697,-.362,.086,.22,.124,.031,-.19),
      limb([a,.553,-.313],[b,.315,-.386-k],.055,.029,.045),
      limb([b,.335,-.386-k],[b,.092,-.371-k],.029,.019,.017),
      limb([b,.103,-.371-k],[b,.044,-.352-k],.021,.023,.01));
    for(const [x,z] of [[a,.431+k],[b,-.366-k]]){
      for(const toe of [-1,1])dot(root,dark,x+toe*.012,.026,z-.004,.0155,.026,.046).rotation.x=-.19;
    }
  }
  mesh(root,sculpt(parts,.016,(c,x,y,z)=>{
    const flank=clamp((.723-y)*8)*ease(.45-Math.abs(z),0,.25);
    const white=clamp((.652-y)*11)*clamp((.395-Math.abs(z))*8)*clamp((.189-Math.abs(x))*21);
    const throat=clamp((y-1.038)*8)*clamp((-z-.521)*25);
    const rump=clamp((z-.482)*18)*clamp((.909-y)*19)*clamp((.16-Math.abs(x))*19);
    const dorsal=clamp((y-.818)*6)*clamp((.167-Math.abs(x))*7);
    const guard=.034*Math.sin(89*x+63*y+14*z)+.032*Math.cos(112*z-163*x);
    c.setHex(buck?0x826c55:0x957355).lerp(hair,.08+.42*flank+guard)
      .lerp(soot,dorsal*.32).lerp(cream,clamp(white+throat+rump))
      .multiplyScalar(.65+.43*clamp(y)+guard);
    if(y<.45)c.lerp(soot,.18*clamp((.3-y)*8));
  }),hide);
  const head=join(root,'face',0,1.206,-.588);
  mesh(head,sculpt([egg(0,0,0,.101,.111,.146),egg(0,-.033,-.096,.072,.083,.139,.031,-.32),
    egg(0,-.077,-.192,.054,.054,.088,.03,-.26),limb([0,-.08,-.12],[0,-.116,-.211],.044,.037,.013)
  ],.0075,(c,x,y,z)=>{
    const eye=Math.hypot(y-.024,(z+.052)*.84);
    const muzzle=clamp((-z-.164)*23)*clamp((-y-.044)*43);
    c.setHex(0x80644c).lerp(cream,clamp(.86*clamp((.054-eye)*57)+.96*clamp((-.096-y)*42)+.46*muzzle))
      .lerp(soot,clamp((.031-eye)*73)*.78+.66*clamp((-z-.222)*27));
  }),hide);
  dot(head,black,0,-.083,-.252,.053,.036,.032).rotation.x=-.3;
  dot(head,dark,0,-.122,-.215,.049,.0041,.047).rotation.x=-.15;
  for(const s of [-1,1]){
    dot(head,dark,s*.087,.02,-.057,.013,.022,.027);
    dot(head,black,s*.096,.023,-.061,.009,.016,.018);
    dot(head,ivory,s*.103,.03,-.068,.002,.003,.003);
    const ear=join(head,s===1?'ear1':'ear2',s*.064,.055,.041);
    dot(ear,tawny,0,.086,0,.048,.119,.032).rotation.x=.18;
    dot(ear,ivory,0,.082,-.018,.036,.101,.021).rotation.x=.18;
    dot(ear,horn,0,.066,-.036,.019,.078,.006).rotation.x=.18;
    batch(ear);
    if(buck)antlers(head,s,horn,tip);
  }
  const tail=join(root,'tail',0,.831,.561);
  dot(tail,tawny,0,-.065,.019,.048,.129,.03).rotation.x=-.43;
  dot(tail,ivory,0,-.084,.042,.042,.124,.03).rotation.x=-.43;
  batch(tail);batch(head);batch(root);
  return finishActor(root,buck?'White-tailed buck':'White-tailed doe',[0,.807,-.086],buck?1.75:1.49,1.57);
}

function macaque(){
  const root=new T.Group(),hide=fleece();
  const skin=finish(0xb47a68,.72),eye=finish(0x251815,.2);
  const warm=finish(0x68412f,.68),glint=finish(0xead4ad,.29);
  const torso=[
    egg(0,.254,.014,.109,.205,.113,.041,.262),
    egg(0,.122,.065,.12,.107,.126,.041),
    egg(0,.349,-.031,.133,.11,.091,.048,.21),
    limb([0,.34,-.05],[0,.457,-.098],.086,.069,.025)
  ];
  for(const s of [-1,1]){
    // A seated crouch, knees folded up and the long forearms bracing.
    const foot=s*.121,fore=s*.09;
    torso.push(limb([s*.086,.103,.064],[s*.143,.178,-.086],.073,.047,.032),
      limb([s*.143,.17,-.091],[foot,.042,-.047],.046,.032,.026),
      limb([foot,.04,-.044],[foot,.024,-.145],.035,.023,.011),
      limb([fore,.358,-.037],[s*.131,.223,-.082],.051,.035,.022),
      limb([s*.131,.223,-.082],[s*.065,.076,-.192],.037,.022,.013));
    dot(root,skin,s*.061,.061,-.211,.023,.026,.029);
    for(let i=0;i<4;i++){
      const x=s*(.041+.012*i);
      rod(root,warm,[x,.068,-.218],[x*.97,.028,-.224-.009*Math.sin(i)],.006,.004,6);
      dot(root,warm,s*(.103+i*.011),.02,-.161,.006,.009,.019);
    }
  }
  mesh(root,sculpt(torso,.009,(c,x,y,z)=>{
    const stomach=clamp((.088-Math.abs(x))*25)*clamp((-z-.04)*13)*clamp((y-.086)*11);
    const streak=.039*Math.sin(x*335+y*131+z*58)+.047*Math.sin(42*z-109*x);
    c.setHex(0x746958).lerp(cream,.87*stomach).lerp(hair,clamp((.22-y)*6)*.58+streak)
      .lerp(soot,.29*clamp((y-.29)*9)*clamp((z+.06)*11));
  }),hide);
  const head=join(root,'face',0,.481,-.105);
  mesh(head,sculpt([egg(0,.019,.018,.093,.104,.094),
    egg(0,.004,-.043,.076,.084,.066,.018),egg(0,-.035,-.094,.048,.048,.044,.011),
    egg(0,-.065,-.081,.041,.032,.05,.011),
    ...[-1,1].flatMap(s=>[egg(.072*s,-.01,-.024,.028,.062,.045,.014),
      egg(.034*s,.036,-.086,.039,.017,.023,.011)])
  ],.0048,(c,x,y,z)=>{
    const a=Math.abs(x),q=clamp((-.046-z)*38)*clamp((.082-y)*42);
    const socket=Math.hypot(a-.033,y-.014);
    c.setHex(0x887b60).lerp(soot,clamp((y-.057)*17)*.32).lerp(cream,clamp((a-.05)*30)*.74)
      .lerp(blush,q).lerp(soot,.67*q*clamp((.035-socket)*41));
  }),hide);
  for(const s of [-1,1]){
    dot(head,skin,s*.09,.021,.003,.017,.03,.021);
    dot(head,warm,s*.102,.021,-.004,.009,.019,.014);
    dot(head,eye,s*.033,.013,-.102,.013,.012,.009);
    dot(head,glint,s*.033-.003,.017,-.11,.002,.002,.0015);
    dot(head,warm,s*.01,-.025,-.136,.006,.003,.003).rotation.z=s*.36;
  }
  dot(head,warm,0,-.057,-.129,.025,.002,.005);
  taper(root,warm,[[0,.121,.141,.021],[.035,.071,.238,.021],[.141,.027,.289,.016],[.24,.016,.267,.013],[.31,.017,.211,.009]]);
  batch(root);batch(head);
  return finishActor(root,'Rhesus macaque',[0,.298,-.034],.64,.49);
}


function egret(){
  const root=new T.Group(),white=finish(0xfffdf7,.73);
  const feathers=coat(true),cloak=finish(0xf1f3ec,.73,0,{map:feathers,bumpMap:feathers,bumpScale:.001});
  const black=finish(0x252522,.43),gold=finish(0xffb534,.38),sage=finish(0x9aa652,.45);
  mesh(root,sculpt([egg(0,.454,.026,.091,.113,.245,.027,-.118),
    egg(0,.477,-.102,.079,.13,.09,.031,.23),limb([0,.532,-.14],[0,.62,-.168],.053,.036,.034),
    limb([0,.618,-.168],[0,.78,-.073],.035,.025,.029),
    limb([0,.777,-.073],[0,.862,-.101],.025,.025,.021),
    limb([0,.842,-.093],[0,.873,-.153],.025,.031,.026)],.0098),white);
  for(const s of [-1,1]){
    const leg=s*.032;
    taper(root,black,[[leg,.409,.047,.012],[leg,.218,.065+leg,.008],[leg,.022,-.005+leg*2,.006]]);
    for(let i=-1;i<3;i++)rod(root,black,[leg,.018,-.006+leg*2],
      [leg+(i===2?0:i*.043),.006,leg*2+(i===2?.036:-.089+.014*Math.abs(i))],.004,.002,5);
    dot(root,cloak,s*.051,.48,.094,.054,.101,.227).rotation.x=.061;
    for(let i=0;i<9;i++)dot(root,i%3?white:cloak,s*(.034+.008*i),.506-.014*i,.184-i*.011,
      .012,.024,.171+.016*Math.cos(i)).rotation.x=.186+.021*i;
  }
  const head=join(root,'face',0,.873,-.149);
  dot(head,white,0,0,-.015,.041,.043,.073);
  dot(head,sage,0,-.006,-.064,.032,.026,.039);
  taper(head,gold,[[0,-.007,-.062,.022],[0,-.01,-.123,.015],[0,-.024,-.249,.001]]);
  for(const s of [-1,1]){
    dot(head,gold,.034*s,.004,-.045,.007,.01,.01);
    dot(head,black,.039*s,.004,-.048,.005,.006,.006);
    rod(head,black,[.019*s,-.008,-.091],[.002*s,-.024,-.243],.0013,.0006,5);
  }
  batch(head);batch(root);
  return finishActor(root,'Great egret',[0,.48,-.03],.98,.76);
}

export function animal(kind){
  if(!templates.has(kind)){
    const build=kind==='egret'?egret:kind==='monkey'?macaque:()=>whitetail(kind==='buck');
    const source=build();templates.set(kind,source);
  }
  const group=templates.get(kind).clone(),head=group.getObjectByName('face');
  const left=group.getObjectByName('ear1'),right=group.getObjectByName('ear2');
  const tail=group.getObjectByName('tail');
  return {group,animate(t,wary){
    const glance=Math.sin(t*.71+.63*Math.sin(t*.81));
    head.rotation.y=(kind==='monkey'?.59:.45)*glance;
    head.rotation.x=.085*Math.sin(1.54*t)-.11+(kind==='egret'?-.64*clamp(Math.sin(.53*t)*4-3):.09*wary);
    head.rotation.z=.048*Math.cos(t*1.93);
    if(tail){
      left.rotation.z=-.82+.22*wary+.18*clamp(5*Math.cos(t*2.41)-4);
      right.rotation.z=.96-.27*wary+.17*clamp(6*Math.sin(t*3.13)-5);
      tail.rotation.x=-1.36*wary-.68*clamp(8*Math.sin(t*.84)-7);
      tail.rotation.z=.18*Math.sin(t*4.11);
    }
  }};
}
