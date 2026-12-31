import {describe} from '../finishes.js';
import * as T from 'three';
import {coat} from './fauna.js';
import {sculpt,egg,relief,pigment} from '../sculpt.js';
import {smoothUnion} from '../isofield.js';
import {finish,rod,mesh,surface,batch,seamless,pipe} from '../shapes.js';
import {clamp,randomSeed} from '../math.js';
import {grounds,places} from '../pilot.js';
import {excursions} from '../sites.js';
import {surfaceAt} from '../swell.js';
import {gatorAt,raptorAt} from './wildlife-motion.js';

export {gatorAt,raptorAt};

const dawhoo=excursions.find(p=>p.name==='Dawhoo Bridge');
// A small number of shared home ranges, independent of each camera.
// Keep the gators in sheltered inland reaches and away from the surf.
export const pools=[places[3],grounds[4],grounds[3],dawhoo,grounds[2]];
export const thermals=[...pools,places[0],places[4],places[5],excursions[0],grounds[0]];
const tau=Math.PI*2;

function oval(g,m,x,y,z,w,h,l){
  const o=mesh(g,new T.SphereGeometry(1,11,7),m,x,y,z);
  o.scale.set(w,h,l);
  return o;
}

function hide(){
  const n=256,data=new Uint8Array(n*n*4);
  // Same Numerical Recipes LCG as math.js randomSeed(613), kept in a register.
  let s=613>>>0;
  // Convex, slightly irregular scale beds with recessed wet seams. The
  // same relief texture catches highlights on the flatter shields.
  for(let j=0,p=0;j<n;j++){
    const b=tau*j/n;
    const sin4b=1.73*Math.sin(4*b),b2=2*b,b4=4*b,sin6b=Math.sin(6*b),b8=b*8;
    for(let i=0;i<n;i++,p+=4){
      const a=tau*i/n;
      const xx=i+sin4b+1.9*Math.sin(8*a+b);
      const yy=j+2.1*Math.cos(3*a-b2)+.82*Math.sin(9*a+b4);
      const y16=yy/16,row=Math.floor(y16),u=xx+7.3*Math.sin(row*1.571);
      const u16=u/16,col=Math.floor(u16);
      const x=u16-col-.5,y=y16-row-.5;
      // Signed distance to a rounded scute and the inset wet seam.
      const dx=Math.abs(x)-.321,dy=Math.abs(y)-.299;
      const px=dx>0?dx:0,py=dy>0?dy:0,m=dx>dy?dx:dy;
      const sd=Math.sqrt(px*px+py*py)+(m<0?m:0)-.141;
      const sr=.22-sd*9;
      const scale=(sr<0?0:sr>1?1:sr)*(.89+.11*Math.cos(sd*7));
      const mottling=18*Math.sin(a*2+sin6b)+11*Math.cos(a*13-b8);
      s=(Math.imul(1664525,s)+1013904223)>>>0;
      const gr=67+scale*(115+s*(1/4294967296)*41+13*Math.cos(3.6*row+col*6.1))+mottling;
      const gray=gr<30?30:gr>242?242:gr;
      data[p]=gray+10*mottling/40;
      data[p+1]=gray+6;
      data[p+2]=gray*.88;
      data[p+3]=255;
    }
  }
  const map=new T.DataTexture(data,n,n);
  map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(2.7,5);
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

// Broad snout, raised orbits, nuchal plates, paired ridges merging down
// the tail and a lateral wave whose amplitude increases toward the tip.
export function alligator(){
  const root=new T.Group(),map=hide();
  const beat={value:0},skin=new T.Color(0x4a503c);
  const dark=finish(0x26281f,.43),amber=finish(0xd19330,.28),eye=finish(0x15160e,.14);
  const shape=[[-1.284,.026,.001,.001],[-1.28,.026,.031,.026],[-1.255,.031,.093,.043],[-1.18,.028,.116,.056],
    [-1.07,.024,.131,.061],[-.92,.031,.137,.074],[-.78,.03,.178,.108],[-.622,.004,.182,.119],
    [-.55,-.018,.161,.12],[-.42,-.039,.195,.152],[-.22,-.077,.25,.201],
    [.06,-.098,.244,.207],[.271,-.075,.178,.177],[.386,-.055,.145,.153],
    [.682,-.051,.12,.132],[.96,-.041,.073,.106],[1.21,-.053,.047,.09],
    [1.5,-.071,.023,.061],[1.83,-.089,.007,.008]];
  // Lengthwise sections are cut into the hide itself, including the bony
  // brows, the shallow channel between them and the nostrils.
  const detail=[];
  const weight=(x,w)=>Math.exp(-x*x/(w*w));
  for(let j=1;j<shape.length;j++){
    const a=shape[j-1],b=shape[j],n=Math.ceil((b[0]-a[0])/(j<10?.023:.063));
    for(let i=0;i<n;i++)detail.push(a.map((p,k)=>p+(b[k]-p)*i/n));
  }
  detail.push(shape.at(-1));
  const hideMat=describe(finish(0xffffff,.38,0,{map,bumpMap:map,bumpScale:.007,
    roughnessMap:map,vertexColors:true,side:T.DoubleSide}),{flesh:'wildlife',beat});
  // The brows, limbs and toes bend with the hide. Scale the UVs here
  // so they can share its texture, material and one animated draw.
  function patch(part,tint=skin){
    const uv=part.geometry.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*.62/map.repeat.x,uv.getY(i)*.74/map.repeat.y);
    return pigment(part,color=>{color.copy(tint);return .042});
  }
  const body=seamless(surface(root,hideMat,detail.map(([z,y,w,h])=>Array.from({length:49},(_,i)=>{
    const a=i*tau/48,s=Math.sin(a),c=Math.cos(a);
    const x=w*Math.sign(s)*Math.abs(s)**.79;
    // Raised paired orbital and nasal rims share the skull's vertices.
    // A shallow trough separates the eyes and continues along the snout.
    const dx=Math.abs(x);
    const brow=Math.hypot((z+.784)*.48,dx-.093)-.061;
    const nose=Math.hypot((z+1.194)*.56,dx-.059)-.032;
    const ridges=smoothUnion(brow,nose,.012);
    const rim=-smoothUnion(0,ridges,.02);
    const skull=weight(z+.94,.31);
    const m=rim*(z< -1?1.15:.91)+.01*skull*(Math.abs(s)-.68)-.007*skull*weight(x,.052);
    return [x,y+h*c+Math.max(0,c)*m,z];
  })),true));
  const sand=new T.Color(0xc3aa72),olive=new T.Color(0x5f6848),charcoal=new T.Color(0x292e29);
  pigment(body,(color,u,v,x,y,z)=>{
    const flank=Math.sin(tau*u)**2;
    const bars=.5+.5*Math.sin(22*z+5*y+Math.sin(48*x+17*z));
    const stain=.23*Math.cos(38*z+Math.sin(x*32))+.13*Math.cos(71*x-14*z);
    const belly=clamp((-Math.cos(tau*u)-.23)*2.7);
    color.copy(olive).lerp(charcoal,clamp(.42+stain+.47*flank*bars))
      .lerp(sand,belly*.83+.14*bars*flank);
    return .03+.12*belly+.19*clamp((z-1.18)*2);
  });
  const geo=body.geometry,uv=geo.attributes.uv;
  for(let i=0;i<uv.count;i++){
    const z=geo.attributes.position.getZ(i),a=uv.getX(i)*tau;
    const skull=weight(z+1.03,.32);
    uv.setXY(i,uv.getX(i)+skull*.019*Math.sin(4*a+z*31),
      (z+1.28+Math.min(z+1.28,.67)*1.06+skull*.026*Math.sin(7*a+z*16))/3.11);
  }
  // Tapered lower jaw with a continuous chin, independent of the eyes.
  const jawMap=map.clone();jawMap.repeat.set(7,7);
  mesh(root,sculpt([egg(0,-.032,-1.084,.13,.042,.187),
    egg(0,-.044,-.904,.137,.056,.211,.032),egg(0,-.052,-.732,.151,.068,.145,.036)],.012),
    finish(0xa29676,.46,0,{map:jawMap,bumpMap:jawMap,bumpScale:.002}));
  const ivory=finish(0xc4b386,.43);
  for(const s of [-1,1]){
    const lip=[[0,.01,-1.279],[.092,.007,-1.249],[.115,.002,-1.18],
      [.13,-.002,-1.07],[.136,.009,-.92],[.157,.001,-.838],[.169,-.009,-.764],[.151,-.01,-.707]];
    pipe(root,dark,lip.map(([x,y,z])=>[s*x,y,z]),.0032,36,false,6);
    for(let j=0;j<12;j++){
      const z=-1.225+.029*j;
      const x=.106+.036*Math.sin((z+1.225)*4.31);
      const y=.004-.004*Math.sin(j*.68);
      rod(root,ivory,[s*(x-.003),y+.007,z],[s*(x+.001),y-.009-.009*Math.cos(j*1.7)**4,z+.002],.006,.001,6);
    }

    oval(root,dark,s*.059,.099,-1.196,.009,.004,.012);
    const lid=patch(oval(root,hideMat,s*.098,.118,-.778,.044,.043,.087));
    lid.rotation.y=s*.016;
    oval(root,dark,s*.124,.13,-.821,.023,.019,.028);
    oval(root,amber,s*.134,.134,-.833,.014,.012,.017);
    oval(root,eye,s*.146,.134,-.841,.003,.011,.004);
    oval(root,ivory,s*.147,.14,-.84,.0016,.0016,.0016);
    patch(oval(root,hideMat,s*.114,.147,-.784,.028,.012,.066)).rotation.x=-.104;
    for(let j=0;j<2;j++){
      const z=j*.65-.38;
      patch(oval(root,hideMat,s*.21,-.135,z,.086,.066,.156)).rotation.y=s*.45;
      patch(rod(root,hideMat,[s*.238,-.14,z],[s*.24,-.168,z+.215],.047,.028));
      for(let toe=-1;toe<=2;toe++)
        patch(rod(root,hideMat,[s*.246,-.162,z+.196],[s*(.234+.026*toe),-.165,z+.286],.013,.003,6),dark.color);
    }
  }
  // Low keels grown from a shield-shaped base. Broad paired plates
  // on the neck merge into one flexible row near the tail tip.
  // Fuse the plates to the body for the first shot. Bake their darker
  // tint into the skin and keep the bony crests opaque to backlight.
  const roll=randomSeed(528),shield=new T.Color(0x5e624b);
  for(let i=0;i<26;i++){
    const z=-.592+.089*i;
    let j=1;
    while(shape[j][0]<z)j++;
    const a=shape[j-1],b=shape[j],k=(z-a[0])/(b[0]-a[0]);
    const [,base,w,h]=a.map((x,l)=>x+k*(b[l]-x));
    const taper=clamp((z-.11)/.88);
    const rows=z>=.98?[0]:z>=.51?[-1,1]:[-2,-1,1,2];
    for(const r of rows){
      const offset=r===0?0:Math.sign(r)*(Math.abs(r)===1?.26-.14*taper:.609)*w;
      const half=Math.min(w*.23+(r===0?.013:0),.039)*(.91+.16*roll());
      const ridge=(Math.abs(r)===1?.021+.018*taper:r===0?.04:.011)*(.8+.32*roll());
      const keel=surface(root,hideMat,Array.from({length:6},(_,v)=>{
        const f=v/5,wide=.84+.16*Math.sin(f*3.14159);
        return Array.from({length:7},(_,u)=>{
          const d=(u-3)/3,x=offset+half*d*wide;
          const y=base+h*Math.sqrt(Math.max(0,1-Math.abs(x/w)**2.53));
          const lip=Math.min(1,5.7*f,(1-f)*7)*Math.sqrt(Math.max(0,1-d*d));
          const raised=ridge*weight(d,.32)*(.3+.86*f);
          return [x,y+lip*(.023+raised)-.009,z+(f-.51)*.092+.009*(1-d*d)];
        });
      }),true).geometry;
      const tones=[];
      for(let k=0;k<42;k++){
        const edge=Math.min(k%7,6-k%7,k/7,(41-k)/7);
        const v=(.32+.48*clamp(edge)+roll()*.14)*(.89+.26*Math.cos(i*2.1+r*3));
        tones.push(v*1.08*shield.r,v*shield.g,v*.87*shield.b);
      }
      keel.setAttribute('color',new T.Float32BufferAttribute(tones,3));
      keel.setAttribute('thin',new T.BufferAttribute(new Float32Array(keel.attributes.position.count),1));
      const coords=keel.attributes.uv;
      for(let n=0;n<coords.count;n++)coords.setXY(n,.058*coords.getX(n)+i*.032,.02*coords.getY(n)+r*.034);
    }
  }
  batch(root,{palette:true});
  // The rigid jaw and eyes keep the same shaders as other animals.
  for(const o of root.children)o.castShadow=false;
  root.name='American alligator';
  // A mission can need them any time. See gpu/warm.js.
  for(const part of root.children)part.userData.early=true;
  root.userData={focus:[0,.06,-.226],height:.93,span:3.33};
  return {root,beat};
}

let vanes;
function plumage(){
  const rng=randomSeed(936);
  vanes??=relief(128,1,(u,v)=>{
    const d=Math.abs(2*u-1),shaft=clamp(1-17*d);
    const barb=tau*(41*v-7*d+2*d*d+Math.sin(18*v)*.19);
    return .76+.095*Math.sin(barb)+.075*Math.cos(barb*2)+.24*shaft+.16*(rng()-.5);
  });
  return describe(finish(0xffffff,.73,0,{map:vanes,bumpMap:vanes,bumpScale:.00058,
    vertexColors:true,side:T.DoubleSide}),{flesh:'wildlife'});
}

// One bowed shaft with asymmetric vanes, a split near the trailing edge
// and a lighter fringe. Each feather carries its own aligned barb texture.
function quill(group,m,start,end,width,tint,arch,bend=0,roll=0){
  const [x,y,z]=start,dx=end[0]-x,dy=end[1]-y,dz=end[2]-z;
  const span=Math.hypot(dx,dz),nx=dz/span,nz=-dx/span;
  const long=span>.24;
  const stations=long?[0,.18,.41,.65,.78,.82,.87,.946,.985,1]:[0,.36,.65,.84,.96,1];
  const rows=stations.map((v,j)=>{
    const fan=Math.sin(Math.PI*v),reach=.008+Math.pow(fan,.49)*(.76+.48*v);
    return [-1,-.76,-.34,0,.36,.73,1].map(u=>{
      const notch=long&&j===5&&u>.75?.49:1;
      const spread=width*reach*u*(1+.14*u)*notch;
      const d=bend*fan+spread*Math.cos(roll);
      return [x+dx*v+nx*d,y+dy*v+arch*fan-spread*Math.sin(roll)-width*.21*u*u*reach,z+dz*v+nz*d];
    });
  });
  pigment(surface(group,m,rows),(c,u,v)=>{
    const edge=Math.abs(2*u-1);
    c.setHex(tint).multiplyScalar((.49+.54*v)*(1+.39*edge**6+.22*clamp(1-9*edge)));
    return .11+.39*edge**3+.34*v**3;
  });
}

// Below about a tenth of the picture height the separate rows of barbs
// cover the same pixels. Keep the slotted outline, using the hull's paint
// shader. A long lens brings the feathers back even across the creek.
function distantEagle(){
  const body=new T.Group(),wings=[];
  const brown=finish(0x6a4a37,.78),white=finish(0xfff9ee,.77),tips=finish(0x453329,.86);
  oval(body,brown,0,.004,0,.136,.127,.333);
  oval(body,white,0,.031,-.301,.099,.094,.148);
  oval(body,white,0,.016,-.212,.12,.118,.106);
  oval(body,white,0,0,.349,.157,.024,.177);
  rod(body,finish(0xe8a623,.56),[0,.046,-.39],[0,.024,-.534],.047,.009,6);
  batch(body,{palette:true});
  return {body,wings,brown,tips};
}

// The white mantle ends in separated tapered feathers. Offset inner and
// outer primaries give the wing a shallow dihedral even between strokes.
export function eagle(){
  const root=new T.Group(),far=distantEagle();
  const feather=coat(true),detail={map:feather,bumpMap:feather,bumpScale:.0015};
  const cream=finish(0xfaf7ea,.74,0,detail),sepia=finish(0x5c4531,.84,0,detail),black=finish(0x2f241e,.8,0,detail);
  // Dark underwings retain a little open-sky fill when backlit.
  sepia.emissive.setHex(0x1b1009);black.emissive.setHex(0x130f0c);
  const beak=finish(0xe8a623,.56),eye=finish(0x201509,.21);
  const wings=[],flight=plumage();

  mesh(root,sculpt([egg(0,.012,.006,.137,.129,.31),
    egg(0,-.024,-.084,.126,.114,.182,.036),
    egg(0,.011,.206,.094,.071,.135,.028)],.016),sepia);
  function loft(m,list,ruff=0){
    seamless(surface(root,m,list.map(([z,y,w,h],j)=>Array.from({length:33},(_,i)=>{
      const a=tau*i/32;
      const p=j===list.length-1&&ruff?ruff*(i%2-.44+.35*Math.sin(a*5)):0;
      return [w*Math.sin(a),y+h*Math.cos(a),z+p];
    })),true));
  }
  loft(cream,[[-.445,.047,.014,.011],[-.428,.049,.05,.047],[-.405,.048,.069,.063],
    [-.361,.047,.08,.077],[-.302,.038,.088,.087],[-.239,.023,.097,.097],
    [-.196,.019,.106,.103],[-.162,.013,.113,.108]],.056);
  // A down-curved maxilla extends beyond the shorter mandible.
  loft(beak,[[-.535,-.012,.003,.003],[-.526,.014,.009,.036],[-.514,.033,.015,.036],
    [-.489,.056,.027,.029],[-.464,.062,.037,.032],[-.425,.057,.045,.03],[-.399,.056,.047,.027]]);
  loft(black,[[-.515,.026,.004,.002],[-.46,.03,.037,.004],[-.408,.034,.055,.003]]);
  loft(beak,[[-.507,.022,.004,.001],[-.465,.016,.03,.011],[-.421,.011,.045,.02],[-.408,.007,.048,.021]]);
  for(let j=-5;j<=5;j++){
    quill(root,flight,[j*.009,0,.182],[j*.032,-.014,.526-.003*j*j],.033,0xfdf7e7,.019);
  }
  for(let j=0;j<27;j++){
    const a=tau*j/27,x=Math.sin(a),y=Math.cos(a),l=.025*Math.sin(j*3.73);
    quill(root,flight,[.069*x,.037+.068*y,-.361],[.14*x,.007+.139*y,-.103+l],
      .025,0xfff8e6,.014*y,.014*x,a);
  }
  for(const s of [-1,1]){
    oval(root,eye,s*.073,.064,-.386,.009,.012,.012);
    oval(root,beak,s*.079,.065,-.386,.006,.009,.009);
    oval(root,eye,s*.083,.065,-.389,.003,.005,.005);
    oval(root,cream,s*.071,.078,-.383,.013,.009,.036).rotation.x=-.21;
    oval(root,black,s*.036,.073,-.461,.004,.004,.009);
    for(let j=-2;j<=2;j++){
      quill(root,flight,[s*.069,.033+.014*j,-.392],[s*(.108-.004*j*j),.021+.034*j,-.18+.012*j],
        .018,0xfff9ec,.003,s*.012,s*1.42);
    }
    oval(root,beak,s*.061,-.082,.168,.028,.021,.065);
    for(let j=-1;j<=1;j++){
      const x=s*(.06+j*.012);
      rod(root,beak,[x,-.095,.179],[x,-.101,.246],.008,.005,6);
      rod(root,eye,[x,-.101,.246],[x,-.086,.263],.005,.001,6);
    }
    const wing=new T.Group(),outer=new T.Group();
    root.add(wing);wings.push(wing);
    far.body.add(outer);far.wings.push(outer);
    const stations=[[.064,0,-.147,.16],[.3,.049,-.167,.151],[.51,.01,-.169,.131],
      [.705,.04,-.243,.083],[.815,.046,-.21,.036],[.905,.052,-.15,-.061]];
    for(const [part,m] of [[wing,sepia],[outer,far.brown]]){
      surface(part,m,stations.map(([x,y,lead,z])=>{
        const trail=z+(part===outer?.15:0);
        return [[s*x,y,lead],[s*x,y+.032,(lead+trail)*.5],[s*x,y,trail],
          [s*x,y-.034,(lead+trail)*.5],[s*x,y,lead]];
      }),s<0);
    }
    // Broad secondaries overlap all the way back to the shoulder.
    const level=x=>.026-.021*Math.cos(12*x);
    for(let j=0;j<12;j++){
      const x=.095+j*.048,f=j/11;
      quill(wing,flight,[s*x,level(x),-.062],[s*(x+.044+.085*f),level(x)-.011,
        .294-.052*f+.012*Math.sin(j*1.62)],.049,j%3?0x44332b:0x503a2b,.017,s*.016);
    }
    // Separate fingers turn up and spread out beyond the wrist.
    const tips=[[.84,.258],[.955,.225],[1.063,.17],[1.137,.096],[1.171,.012],
      [1.161,-.075],[1.12,-.156],[1.016,-.22]];
    tips.forEach(([x,z],j)=>{
      const a=.52+.034*j;
      const from=[s*a,level(a),-.04-.016*j],to=[s*x,.069+.013*j,z];
      quill(wing,flight,from,to,.052-.0016*j,j%2?0x302824:0x3d3128,.008,s*.029);
      rod(outer,far.tips,from,to,.043,.009,5);
    });
    batch(outer,{palette:true});
    // Both surfaces are visible in flight. Shorter rows cover the roots
    // of longer feathers and follow the changing sweep of the leading edge.
    for(const face of [-1,1])for(let row=0;row<2;row++)for(let j=0;j<17;j++){
      const x=.09+j*.044+row*.014,f=j/16;
      const y=level(x)+face*(.022+.009*row),lead=-.118-.042*f**3;
      const reach=.31-.115*row-.083*f**3;
      quill(wing,flight,[s*x,level(x),lead],[s*(x+.024+.142*f*f),y+.016*f,
        lead+reach+.008*Math.sin(j*3.8)],.043,
      [0x523932,0x604333,0x493429,0x684a36][(j+row)%4],face*.028,s*.015);
    }
    batch(wing);
  }
  batch(root,{palette:true});
  const target=new T.Group(),lod=new T.LOD();
  target.name='Bald eagle';
  target.userData={focus:[0,.01,0],height:.85,span:2.43};
  target.add(lod);
  lod.addLevel(root,0).addLevel(far.body,12,.08);
  const bird={root:target,detail:root,wings,distant:far.wings,range:12};
  lod.update=function(camera){
    // LOD accounts for zoom. The viewfinder instead changes field of view.
    this.levels[1].distance=bird.range*camera.projectionMatrix.elements[5]/camera.zoom;
    T.LOD.prototype.update.call(this,camera);
  };
  target.traverse(o=>{o.castShadow=false});
  return bird;
}

function nearest(home,b,range){
  for(const p of home)if((p.x-b.x)**2+(p.z-b.z)**2<range*range)return p;
}

export function backwater(scene,basin,trail,introduce,models={}){
  const reptile=alligator(),bird=eagle();
  const g=reptile.root,e=bird.root;
  g.visible=e.visible=false;scene.add(g,e);
  // Share the existing skin, geometry and animated tail across the four
  // course animals. Their swims follow the run clock, waves follow the sea.
  // A dock can first appear after the free swimmer has changed skins.
  // Build its fallback from the original parts, never a live skeleton.
  const swimmers=[],parts=g.children.slice();
  // In free boating every gator stays under until the shaders are ready, so
  // the first look at one doesn't hold up a frame.
  let ready=!introduce,asked=false;
  function prepare(){
    asked=true;
    if(models.gator){ready=true;return}
    introduce(g.children.filter(o=>o.isMesh))
      .catch(error=>console.warn('The gators will compile on demand',error)).finally(()=>{ready=true});
  }
  function showDock(dock,b,t,storm,depthAt){
    if(!ready&&!asked)prepare();
    // A mission needs them at once.
    const shown=ready||!!dock.course;
    let closest=180;
    reptile.beat.value=3.27*t;
    for(const p of dock.gators){
      let body=swimmers[p.slot];
      if(!body){
        body=swimmers[p.slot]=g.clone(false);
        for(const part of parts)body.add(part.clone());
        body.name='Dock gator '+(p.slot+1);
        body.userData.label=g.name;body.userData.urgent=1;
        scene.add(body);
      }
      const {x,z,yaw}=p,d=Math.hypot(b.x-x,b.z-z);
      const dive=p.divedAt===undefined?0:clamp((dock.elapsed-p.divedAt)*2);
      body.visible=shown&&d<200&&dive<1&&!p.away;
      if(!body.visible)continue;
      const gap=(b.bed?.clearance??basin.clearance)(x,z);
      const y=surfaceAt(x,z,t,gap,storm,depthAt);
      body.position.set(x,y+.02-.64*dive,z);
      body.rotation.set(-.28*Math.sin(dive*Math.PI),-yaw,.024*Math.sin(t*1.8+p.slot),'YXZ');
      models.gator?.(body,t,p.slot+1,y);
      if(d<closest){
        closest=d;
        trail.set(x,z,.48+.52*Math.sin(dive*Math.PI),yaw);
      }
    }
  }
  function reset(){
    g.visible=e.visible=false;trail.z=0;
    for(const body of swimmers)body.visible=false;
  }
  function nearby(b,request,dock){
    // The pool opens at 119 m. Give the hide a head start. An eagle
    // can be in sight for hundreds of metres as a small silhouette.
    if((dock&&nearest(dock.gators,b,240))||nearest(pools,b,190))request('gator');
    if(e.visible&&(e.position.x-b.x)**2+(e.position.z-b.z)**2<100**2)request('eagle');
  }
  function visit(fn,request){
    if(g.visible&&trail.z>.402)fn(g);
    for(const body of swimmers)if(body.visible)fn(body);
    // The viewfinder can fill the frame with an eagle across the creek.
    if(e.visible){request?.('eagle');fn(e)}
  }
  return {nearby,visit,reset,update(b,t,storm,depthAt,dock,film){
    // The four at the dock stand in for that pool's own gator, not for the
    // next pool's.
    const pool=nearest(dock?pools.filter(p=>Math.hypot(p.x-dock.gators[0].x,p.z-dock.gators[0].z)>300):pools,b,119);
    g.visible=false;trail.z=0;
    for(let i=dock?.gators.length??0;i<swimmers.length;i++)swimmers[i].visible=false;
    if(dock)showDock(dock,b,t,storm,depthAt);
    // Well before the first pool comes into view. The film can't wait.
    else if(!ready&&!asked&&!film&&nearest(pools,b,450))prepare();
    if(pool&&(ready||film)){
      const {x,z,yaw}=gatorAt(pool,t);
      const gap=(b.bed?.clearance??basin.clearance)(x,z);
      const d=Math.hypot(b.x-x,b.z-z);
      const approach=clamp((4.6+Math.min(9,Math.abs(b.speed)*.62)-d)/3.9);
      const dive=clamp(approach+
        1.12*clamp((Math.sin(.191*t+.38)-.76)*4.16)+clamp(storm*2-.68));
      if(gap>2&&dive<.99){
        const wave=surfaceAt(x,z,t,gap,storm,depthAt);
        g.visible=true;
        g.position.set(x,wave-.006-.47*dive+.011*Math.cos(t*1.5),z);
        g.rotation.set(-.094*dive,-yaw+.034*Math.sin(t*3.29),.021*Math.sin(t*1.39),'YXZ');
        reptile.beat.value=3.27*t;
        models.gator?.(g,t,0,wave);
        trail.set(x+.434*Math.sin(yaw),z-.434*Math.cos(yaw),.48*(1-dive),yaw);
      }
    }
    const home=nearest(thermals,b,257);
    e.visible=!!home;
    if(home){
      const {x,y,z,yaw}=raptorAt(home,t);
      const flap=clamp(.49+1.54*Math.sin(t*1.28));
      const stroke=flap*Math.sin(t*11.42);
      e.position.set(x,y+storm*12+.13*stroke,z);
      e.rotation.set(.204*Math.sin(.267*t),-yaw,.16+.231*Math.cos(.534*t),'YXZ');
      // Keep the far level when replacing the close model. The feather
      // rig comes into view above about 5% of the frame's height.
      bird.range=models.eagle?24:12;
      models.eagle?.(bird.detail,t);
      for(let i=0;i<2;i++){
        const w=bird.distant[i];
        w.rotation.z=(i?1:-1)*(.024+.039*Math.cos(3.25*t)+.433*stroke);
        w.rotation.x=.093*flap*Math.cos(t*16.17);
        if(!models.eagle)bird.wings[i].rotation.copy(w.rotation);
      }
    }
  }};
}
