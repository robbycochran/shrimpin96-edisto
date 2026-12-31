import * as T from 'three';
import {batch,finish,mesh,pipe,rod,surface} from '../shapes.js';
import {flightMaterial} from '../wildlife/pelicans.js';

// Figures face down -Z with their toes at the origin. Folded and airborne
// plumage share the same shoulder. The flying feathers use the same beat
// and glide program as the whimbrels on Deveaux Bank.
const tau=2*Math.PI;
const ivory=0xfff9e9,black=0x171a21,slate=0x84909c,coal=0x242931;
const ochre=0xf6a320,cardinal=0x972d21;
const prototypes=new Map();

function birdModel(diver,{plumage}){
  if(prototypes.has(diver))return prototypes.get(diver);
  const skin=finish(0xffffff,.82,0,{side:T.DoubleSide,vertexColors:true});
  const body=new T.Group(),legs=new T.Group(),head=new T.Group(),mantle=new T.Group();
  const tint=(o,ink)=>{
    const attr=o.geometry.attributes,base=new T.Color(ink);
    const rgb=new Float32Array(attr.position.count*3);
    const shade=new T.Color();
    for(let i=0;i<attr.position.count;i++){
      const n=attr.normal?.getY(i)??0;
      shade.copy(base).multiplyScalar(.92+.18*n+.035*Math.sin(i*11.336)).toArray(rgb,i*3);
    }
    o.geometry.setAttribute('color',new T.BufferAttribute(rgb,3));
    return o;
  };
  function egg(parent,color,x,y,z,w,h,l,tilt=0){
    const o=tint(mesh(parent,new T.SphereGeometry(1,14,9),skin,x,y,z),color);
    o.scale.set(w,h,l);o.rotation.x=tilt;
    return o;
  }
  function stem(parent,ink,a,b,r,s){tint(rod(parent,skin,a,b,r,s,7),ink)}
  function web(parent,ink,row){tint(surface(parent,skin,row),ink)}
  // A keel, high at the shoulders and tapering into a fan of tail feathers.
  const underside=diver?coal:ivory,back=diver?0x362f29:slate;
  const ribs=[[-.145,.031,.034,.053],[-.098,.074,.080,.022],[-.024,.094,.09,0],
    [.071,.084,.074,.007],[.137,.06,.047,.021],[.213,.028,.019,.039]];
  const hull=ribs.map(([z,w,h,up])=>Array.from({length:17},(_,i)=>{
    const a=i*tau/16;
    return [w*Math.sin(a),up+h*Math.cos(a),z];
  }));
  web(body,underside,hull);
  for(let i=-4;i<=4;i++){
    const t=i/4,len=(diver?.357:.262)-.024*t*t;
    web(body,i%2?underside:diver?0x17191f:0xe5e1d6,[
      [[t*.04-.013,.035,.135],[t*.04+.013,.035,.135]],
      [[t*.067-.011,.046-.01*t*t,len],[t*.067+.011,.046-.01*t*t,len-.003]]
    ]);
  }
  egg(body,back,0,.051,.043,.084,.049,.156,.085);
  // An S-neck and the bare orange throat distinguish a double-crested
  // cormorant from a black summer hood on a laughing gull.
  const neck=diver?[[0,.014,-.064],[0,.126,-.13],[0,.232,-.116],[0,.315,-.163]]:
    [[0,.014,-.068],[0,.091,-.117],[0,.139,-.135]];
  tint(pipe(body,skin,neck,diver?.044:.056,9,false,10),underside);
  // Round shoulders disappear into the neck when the bird tucks its chin.
  egg(body,underside,0,.048,-.094,.07,.08,.078,-.27);
  const tip=diver?-.183:-.151;
  egg(head,diver?0x1e2426:0x24252c,0,.008,-.003,.061,.065,.077,-.14);
  if(diver)egg(head,ochre,0,-.019,-.054,.049,.034,.049);
  else egg(head,0x312b29,0,.022,.008,.059,.048,.064);
  const beak=diver?0x968874:cardinal;
  const bill=diver?-.006:-.001;
  stem(head,beak,[0,.002,-.054],[0,bill,tip+.014],.018,.009);
  stem(head,diver?0xc3a673:0xb94735,[0,bill,tip+.015],[0,bill-.007,tip],.009,.006);
  stem(head,diver?ochre:0x6b1614,[0,-.012,-.047],[0,-.017,tip+.007],.014,.004);
  stem(head,diver?0xcab68c:cardinal,[0,bill-.006,tip],[0,diver?-.029:-.018,tip-.004],.006,.002);
  for(const s of [-1,1]){
    if(!diver){
      for(const up of [-1,1])tint(pipe(head,skin,[[s*.053,.020+up*.011,-.04],
        [s*.058,.021+up*.014,-.026],[s*.059,.022+up*.009,-.014]],.0027,5,false,5),ivory);
    }
    egg(head,diver?0x4baca0:black,s*.055,.022,-.028,.007,.009,.011);
    egg(head,0x08080a,s*.061,.022,-.029,.003,.006,.006);
    egg(head,ivory,s*.064,.025,-.03,.0021,.0021,.0021);
    // Slightly staggered feet grip the cross timber. The ankle folds
    // back, leaving the web between three toes stretched over the edge.
    const x=.035*s,z=.012*s;
    const foot=diver?black:0x552e28;
    stem(legs,foot,[x,.096,-.014],[x,.055,.026],.009,.005);
    stem(legs,foot,[x,.055,.026],[x,-.009,z-.008],.005,.004);
    for(const i of [-1,0,1]){
      const toe=[x+.024*i,-.017,z-(i?.049:.064)];
      stem(legs,foot,[x,-.009,z-.008],toe,.005,.0025);
      if(i)web(legs,foot,[[[x,-.009,z],[x+i*.002,-.009,z]],[[x,-.015,z-.053],toe]]);
    }
    // Shoulder, elbow and trailing edge fold down the flank.
    // The last two outer primaries cross above the tail.
    const folds=[
      [-.094,.056,.026,.027,.031],[-.076,.071,.035,.048,.029],
      [-.044,.078,.038,.061,.033],[.016,.082,.037,.064,.036],
      [.077,.083,.027,.058,.027],[.137,.064,.021,.046,.017],
      [.196,.039,.013,.029,.014],[.241,.025,.008,.017,.012],
      [.29,.019,.001,.003,.006]
    ];
    const layers=Array.from({length:11},(_,i)=>folds.map(([along,w,bulge,h,y],j)=>{
      const a=(i/10-.5)*Math.PI;
      return [s*(w+bulge*Math.cos(a)-.025*Math.sin(a)**2),y+h*Math.sin(a)+.027*(j/8)**4,along];
    }));
    const feathers=surface(mantle,skin,layers,s<0);
    tint(feathers,diver?0xf0e9e0:0xfffeff);
    feathers.material=plumage(feathers.geometry,diver);
    // Three overlapping primaries, with little flashes of white just
    // before the tips of a gull's outside feathers.
    for(let j=0;j<3;j++){
      const end=.253+.018*j,low=.014+.009*j;
      const quill=[[s*(.081-j*.002),low-.01,.085],[s*.072,low+.014,.112],
        [s*(.025-.002*j),.031,end],[s*.01,.041,end+.017]];
      const tipFeather=tint(surface(mantle,skin,[quill.slice(0,2),quill.slice(2)]),diver?0x383633:0x21242b);
      tipFeather.material=plumage(tipFeather.geometry,diver,true);
      if(!diver){
        const edge=tint(surface(mantle,skin,[quill.slice(2),[[s*.018,.032,end+.011],[s*.009,.04,end+.019]]]),ivory);
        edge.material=plumage(edge.geometry,false,true);
      }
    }
  }
  // A broad arm, pointed gull hand or fingered cormorant primaries.
  // Each feather extends separately behind the wrist, leaving daylight.
  const wing=new T.Group();
  for(const s of [-1,1]){
    const span=diver?.788:.707;
    const point=(u,v,raise=0)=>[s*(.035+u*span),.032+Math.sin(u*3.41)*.058+raise,
      -.046-.108*Math.sin(u*3.85)+.117*u*u+(.196+.064*Math.sin(4*u)-.166*u*u)*v];
    const leading=Array.from({length:14},(_,j)=>Array.from({length:4},(v,k)=>point(j/14,k*.232,.012*Math.sin(k*.94))));
    web(wing,diver?0x393633:0x9aa6b1,leading);
    for(let j=0;j<17;j++){
      const u=j/17,hand=j>=10;
      const long=u+(hand?.086:.039);
      const f=Math.sin(2.92*u)*.15;
      const color=hand?(j%2?black:0x30343c):diver?(j%2?0x2f2b27:0x222222):(j%2?slate:0x94a1ad);
      const top=point(long,.72+f),bottom=point(long+.048,.76+f);
      const last=point(long+(hand?.026:.006),1+f+(hand?.09:0));
      const edge=point(long+.044,1.035+f);
      web(wing,color,[[point(u,.29,.001),point(u+.065,.3,.001)],[top,bottom],[last,edge]]);
      if(!diver&&!hand)web(wing,ivory,[[last,edge],[point(long+.007,1.085+f),point(long+.04,1.08+f)]]);
    }
  }
  for(const group of [body,head,legs,mantle,wing]){
    batch(group);
    group.children[0].castShadow=false;
  }
  const shape={body,head,legs,mantle,wing:wing.children[0].geometry};
  prototypes.set(diver,shape);
  return shape;
}

export function wingBeat(){
  const beat={value:0};
  return {beat,material:flightMaterial(beat)};
}

export function shorebird(diver,gear,{beat,material}=wingBeat()){
  const model=birdModel(diver,gear);
  const root=new T.Group(),body=model.body.clone(),head=model.head.clone();
  const feet=model.legs.clone(),folded=model.mantle.clone();
  const wings=new T.InstancedMesh(model.wing,material,1);
  body.add(head,folded,wings);
  root.add(body,feet);
  if(diver){body.scale.setScalar(1.12);feet.scale.setScalar(1.12)}
  root.userData.species=diver?'Double-crested cormorant':'Laughing gull';
  head.position.set(0,diver?.314:.137,diver?-.178:-.149);
  // Keep the long-necked birds balanced over their feet.
  function pose(time,seed,age){
    const away=age!==undefined&&age>=0;
    const lead=away?T.MathUtils.smoothstep(age,0,.29):0;
    const look=time*1.38+seed*4.32;
    const glance=Math.sin(look)*.41+.42*Math.sin(look*.71)**11;
    const bob=Math.sin(look*1.49)*.09+.41*Math.sin(look*.47)**16;
    head.rotation.set(away?.056:bob,away?0:glance,away?0:.13*Math.sin(look),'YXZ');
    feet.rotation.x=-1.46*lead;
    feet.position.set(0,.017+.077*lead,.132*lead);
    folded.visible=!away;wings.visible=away;
    if(away)beat.value=1.02+age*(diver?.97:1.15)+(seed%5)*.31;
    body.rotation.x=(diver?.36:.022)*(1-lead)-(diver?.49:.06)*lead;
    body.position.y=(diver?.173:.148)+(away?.036*Math.sin(age*12.1)*lead:.003*Math.sin(look));
  }
  root.userData.pose=pose;
  pose(0,1);
  return root;
}
