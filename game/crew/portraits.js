import {describe} from '../finishes.js';
import {crewFacesDeferred,requestCrewFaces} from './crew-art.js';
import {MAIN_DETAIL,REFLECTED_DETAIL} from '../mirror.js';
import {windCloth} from '../fabric.js';
import * as T from 'three';
import {artTexture,finish,mesh,rod,box,pipe,surface,batch} from '../shapes.js';
import {randomSeed} from '../math.js';

const portraits=artTexture('crew/crew-faces',4,crewFacesDeferred()?'#bc825e':null);
const black=finish(0x171718,.38,.1),brass=finish(0xc09353,.3,.65);
const samples=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n));
const bell=x=>Math.exp(-x*x);
function form(parent,mat,x,y,z,a,b,c){
  const item=mesh(parent,new T.SphereGeometry(1,b>.05?16:10,b>.05?10:7),mat,x,y,z);
  item.scale.set(a,b,c);
  return item;
}

// Horizontal anatomical sections in mm, from under the chin to the crown.
// Columns are height, half breadth, front depth, back depth, image row.
// Keep the facial landmarks fixed in UV space when changing the jaw shape.
const skull=[
  [-10,12,78,-55,853],[-5,33,92,-24,832],[4,46,101,11,797],
  [15,56,104,38,747],[25,63,100,55,700],[36,68,103,69,651],
  [43,69,106,72,613],[49,69,108,78,587],[60,70,108,84,543],
  [67,71,104,88,510],[71,72,103,91,492],[78,74,102,94,462],
  [86,75,100,97,425],[98,76,99,101,382],[109,76,96,104,341],
  [119,75,100,105,303],[128,74,103,104,264],[140,74,102,101,203],
  [161,73,98,97,123],[180,70,86,87,58],[199,58,68,71,11],[217,24,20,35,1]
];

// Widen the lower face without moving pupils, teeth or sideburns on
// the portrait sheet. The hat and sunglass arms sit on the old temple.
function fullness(y,caster){
  return 1+(caster?.104:.158)*bell((y-47)/47)+.026*bell((y-75)/23);
}

function face(head,caster){
  const skin=finish(portraits?0xffffff:0xbc825e,.72,0,{map:portraits,side:T.DoubleSide});
  describe(skin,{skin:'face'});
  const rows=skull.map(([y,w,front,back])=>samples(84,f=>{
    const a=(f-.5)*Math.PI*2, c=Math.cos(a);
    const jaw=(caster?.944:1)-(caster?.063:0)*bell((y-21)/36);
    const x=w*Math.sin(a)*jaw*fullness(y,caster),d=Math.abs(x);
    const center=12*bell((y-105)/67)-39*bell((y+8)/24);
    let z=center+(c>0?-(front+center)*Math.pow(c,.68):(back-center)*-c);
    if(c>0){
      const nose=(12*bell((y-92)/28)+18*bell((y-77)/10))*bell(x/10.8)
        +10*bell((d-12)/6)*bell((y-72)/7);
      const sockets=8*bell((d-31)/21)*bell((y-108)/9);
      const cheeks=6*bell((d-43)/20)*bell((y-87)/21)
        +(caster?4:7)*bell((d-48)/20)*bell((y-63)/23);
      const mouth=4*bell(x/28)*bell((y-43)/4);
      const beard=(caster?1:6)*bell((y-55+.011*x*x)/10)*bell(x/51);
      z+=(sockets+mouth-nose-cheeks-beard)*Math.min(1,c*4);
    }
    return [x*.001,y*.001,z*.001];
  }));
  const item=surface(head,skin,rows,true);
  const uv=item.geometry.attributes.uv;
  for(let j=0;j<rows.length;j++)rows[j].forEach(([x],i)=>{
    const a=(i/84-.5)*Math.PI*2;
    const ear=Math.abs(a)>1.48;
    const center=caster?1342:463;
    const u=x/fullness(skull[j][0],caster);
    // Slick's portrait narrows to about 250 pixels either side of
    // center at the neck. Keep the sides of the jaw on skin, with a
    // margin for mip filtering, instead of wrapping the gray backdrop.
    const edge=caster?221+52*T.MathUtils.smoothstep(skull[j][0],10,45):273;
    const px=ear?Math.sign(a)*edge:T.MathUtils.clamp(u*(caster?3970:3860),-edge,edge);
    uv.setXY(j*85+i,(center-px)/1774,1-skull[j][4]/887);
  });
}

// Horizontal sweeps in head-local millimetres. The middle hugs the
// upper lip and the roots tuck into the cheek. Earl's left side lifts
// over the cigar. Slick wears a shorter, swept pair above the goatee.
function whiskers(head,caster,hair,highlights){
  const guides=caster?
    [[0,55,-106,4,4],[7,57,-109,7,6],[16,56,-108,8,6],
      [26,53,-105,8,7],[34,47,-101,7,7],[40,39,-97,6,6],
      [46,35,-92,5,5],[51,35,-88,3,3],[54,39,-85,.4,.5]]:
    [[0,55,-108,5,4],[8,58,-112,9,7],[17,56,-112,10,9],
      [25,53,-110,10,9],[34,48,-106,10,9],[42,39,-100,9,9],
      [46,29,-95,8,7],[48,17,-90,6,6],[46,9,-87,4,4],[45,7,-85,.4,.5]];
  for(const s of [-1,1]){
    const path=guides.map(([x,y,z,w,d],i)=>{
      const a=guides[Math.max(i-1,0)],b=guides[Math.min(i+1,guides.length-1)];
      const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
      const crook=caster?s*1.9*bell((x-44)/11):s<0?6*bell((x-29)/12):0;
      return {x,y:y+crook,z,w,d,nx:-Math.sin(angle),ny:Math.cos(angle)};
    });
    function tuft(j,u,v,r){
      const {x,y,z,w,d,nx,ny}=path[j];
      return samples(6,t=>{
        const a=2*Math.PI*t,du=w*(u+r*Math.cos(a)),dv=d*(v+r*Math.sin(a));
        return [s*(x+du*nx)*.001,(y+du*ny)*.001,(z+dv)*.001];
      });
    }
    surface(head,hair,path.map((_,j)=>tuft(j,0,0,1)),s<0);
    // Fine sun-bleached streaks in the same two batches as the mullet.
    for(let k=0;k<4;k++){
      const start=k%3,end=path.length-(k%2);
      const strand=[];
      for(let j=start;j<end;j++){
        const u=.77-k*.38-.13*Math.sin(1.8*j+k);
        const f=(j-start)/(end-start-1),r=.025+.104*Math.sin(Math.PI*f);
        strand.push(tuft(j,u,-Math.sqrt(1-u*u),r));
      }
      surface(head,k%2?hair:highlights,strand,s<0);
    }
  }
}

function shades(head,caster){
  const lens=finish(caster?0x543825:0x223336,.115,.62,{envMapIntensity:2.4,side:T.DoubleSide});
  for(const s of [-1,1]){
    const lensPoint=(a,r)=>{
      const x=.036+r*.0315*Math.sign(Math.cos(a))*Math.abs(Math.cos(a))**.73;
      const y=.108+r*.020*Math.sign(Math.sin(a))*Math.abs(Math.sin(a))**.8+.052*(x-.034);
      return [s*x,y,-.123+7.6*x*x+.003*r*r];
    };
    surface(head,lens,samples(5,t=>samples(36,u=>lensPoint(6.283185*u,t+.001))));
    pipe(head,black,Array.from({length:40},(_,i)=>lensPoint(i*Math.PI/20,1)),.0029,40,true,6);
    pipe(head,black,[[s*.066,.117,-.086],[s*.077,.117,-.054],[s*.082,.119,.005],[s*.082,.103,.027]],.0036,10,false,5);
    rod(head,brass,[s*.071,.117,-.07],[s*.074,.117,-.062],.004);
  }
  pipe(head,black,[[-.009,.113,-.118],[0,.115,-.12],[.009,.113,-.118]],.0036,8,false,5);
}

// Elliptical bundles taper from the pinned hairline to free tips.
// The long axis follows the skull instead of radiating outwards.
function lock(head,material,angle,path,n=5){
  const c=Math.cos(angle),s=Math.sin(angle);
  surface(head,material,path.map(([x,y,z,w,d])=>samples(n,f=>{
    const a=f*Math.PI*2,u=w*Math.cos(a),v=d*Math.sin(a);
    return [x+c*u+s*v,y,z-s*u+c*v];
  })));
}

// At the size of a handful of pixels use the existing reflection
// silhouette for both passes. Hysteresis keeps the cap from oscillating.
export function portraitDistance(head){
  const coarse=head.getObjectByName('Reflected cap and face');
  // A posted officer can be in detail range behind the camera. Only the
  // full face needs the sheet, and a warm-up copy must not request it.
  if(crewFacesDeferred()){
    const skin=head.children.find(o=>o.material?.map===portraits);
    if(skin)skin.onBeforeRender=function(){
      delete this.onBeforeRender;
      requestCrewFaces();
    };
  }
  let small=false;
  return distance=>{
    if(small?distance>39:distance<47)return;
    small=!small;
    for(const o of head.children)if(o!==coarse)o.visible=!small;
    for(const o of coarse.children)o.layers.set(small?0:REFLECTED_DETAIL);
  };
}

export function makePortrait(head,caster,skin,hatFabric){
  face(head,caster);
  const hair=finish(caster?0x271b14:0x584337,.95);
  const strands=finish(caster?0x463123:0x857163,.92);
  windCloth(hair,'hair');windCloth(strands,'hair');
  hatFabric=windCloth(hatFabric.clone(),'cap');
  const rng=randomSeed(caster?186:305);
  form(head,hair,0,.114,.048,.079,.099,.069);
  for(const s of [-1,1]){
    form(head,skin,.076*s,.089,-.001,.012,.029,.016).rotation.z=-s*.18;
    pipe(head,skin,[[.079*s,.072,-.01],[.085*s,.081,.012],[.087*s,.108,.007],[.082*s,.111,-.009],[.08*s,.102,-.014]],.004,13,false,6);
    form(head,hair,.07*s,.133,.009,.014,.051,.05);
  }
  const length=caster?.104:.078;
  for(let i=0;i<53;i++){
    const a=((i+.5+.67*(rng()-.5))/53-.5)*3.68,c=Math.cos(a),s=Math.sin(a);
    const r=.076+rng()*.004,fall=length*(.59+.41*rng());
    const x=s*r,z=.007+.105*c;
    const sweep=(rng()-.49)*.022+s*.007,spread=.008+rng()*.007;
    const end=.066-fall+.037*(1-c),curl=.018+rng()*.024;
    lock(head,i%7?hair:strands,a,[
      [x,.159,z,spread*.67,.004],
      [x+s*.002,.126,z+c*.011,spread,.006],
      [x+s*.002,.089,z+c*.014,spread,.006],
      [x+s*.004+sweep*.29,.073-(.073-end)*.36,z+c*.013+.008,spread*.87,.0045],
      [x+s*.007+sweep*.55,.073-(.073-end)*.74,z+c*.009+curl*.61,spread*.76,.0036],
      [x+s*.012+sweep,end,z+curl,.00026,.00019]
    ]);
  }
  whiskers(head,caster,hair,strands);
  if(caster)mesh(head,new T.TorusGeometry(.009,.0012,6,18),brass,-.082,.059,-.004);
  shades(head,caster);
  const cap=new T.Group();head.add(cap);
  cap.rotation.y=caster?Math.PI-.16:.033;
  const point=(t,a)=>{
    const r=Math.pow(Math.cos(t*1.57),.73);
    return [.089*r*Math.sin(a),.147+.092*Math.sin(t*1.57)-.006*Math.cos(a),.002-.116*r*Math.cos(a)];
  };
  surface(cap,hatFabric,samples(13,t=>samples(42,f=>point(t,f*6.283185))),true);
  const thread=finish(caster?0x5a5040:0x68634c,.95);
  windCloth(thread,'cap');
  for(let i=0;i<6;i++)pipe(cap,thread,samples(10,t=>point(t,(i+.5)*Math.PI/3)),.0012,12,false,4);
  form(cap,thread,0,.239,0,.008,.005,.008);
  const brim=(u,t)=>[.092*u*(1-.14*t*t),.145-.022*u*u-.021*t,-.06-.05*(1-u*u)-t*(.084-.033*u*u)];
  surface(cap,hatFabric,samples(6,t=>samples(28,f=>brim(f*2-1,t))));
  pipe(cap,thread,samples(25,f=>brim(2*f-1,1)),.0026,32);
  for(const s of [-1,1])pipe(cap,thread,samples(8,t=>brim(s,t)),.0023,10);
  box(cap,thread,0,.18,-.113,.055,.025,.005);
  box(cap,black,0,.18,-.116,.049,.019,.003);
  rod(cap,brass,[-.017,.18,-.118],[.017,.18,-.118],.0018);
  box(cap,thread,0,.155,.117,.079,.012,.006);
  // Stitched sweatband, inset bill stitch and brass ventilation eyelets.
  pipe(cap,thread,samples(54,t=>point(.054,6.283185*t)),.0016,46,false,5);
  pipe(cap,thread,samples(29,f=>{const p=brim(f*1.86-.93,.88);p[1]+=.001;return p}),.00091,28,false,4);
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3,p=point(.54,a);
    const eyelet=mesh(cap,new T.TorusGeometry(.003,.00086,4,10),brass,...p);
    eyelet.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),new T.Vector3(Math.sin(a),.91,-Math.cos(a)).normalize());
  }
  // Rigid cap hardware has no cloth wind; fold it into the head's palette
  // batch while keeping bill fabric and stitching in cap space for windCloth.
  cap.updateMatrix();
  for(const part of [...cap.children]){
    if(part.material!==black&&part.material!==brass)continue;
    part.updateMatrix();
    part.matrix.premultiply(cap.matrix);
    part.matrix.decompose(part.position,part.quaternion,part.scale);
    head.add(part);
  }
  batch(cap,{palette:true});batch(head,{palette:true});
  // The reflection of the cap occupies a few pixels. Keep its silhouette
  // and motion there, without drawing each moustache hair a second time.
  head.traverse(part=>{if(part.isMesh)part.layers.set(MAIN_DETAIL)});
  const reflected=new T.Group();
  const skinColor=finish(caster?0xab7758:0xc48c6e,.85),felt=finish(0x393a2c,.97);
  const egg=(m,y,z,w,h,d)=>{
    const part=mesh(reflected,new T.SphereGeometry(1,10,6),m,0,y,z);
    part.scale.set(w,h,d);
  };
  egg(skinColor,.09,-.012,caster?.081:.087,.112,.098);
  egg(felt,.104,.068,.083,caster?.127:.119,.07);
  egg(felt,.17,0,.096,.07,.119);
  egg(felt,.151,caster?.117:-.117,.081,.013,.066);
  batch(reflected,{palette:true});
  // The sun and the mirror share this silhouette. Both renderers honor
  // the light's explicit layers so only one head casts a shadow.
  for(const part of reflected.children)part.layers.set(REFLECTED_DETAIL);
  reflected.name='Reflected cap and face';head.add(reflected);
}
