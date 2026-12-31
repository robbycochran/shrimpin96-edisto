import {crossings} from './crossings.js';
import {makeSchool} from './school.js';
import {islandLife} from './island-life.js';
import {backwater} from './backwater.js';
import * as T from 'three';
import {mesh,finish,surface,seamless,batch,pipe} from '../shapes.js';
import {describe} from '../finishes.js';
import {relief,pigment} from '../sculpt.js';
import {clamp,mix,randomSeed} from '../math.js';

const tau=2*Math.PI;
function oval(root,m,x,y,z,w,h,l){
  const shape=mesh(root,new T.SphereGeometry(1,16,10),m,x,y,z);
  shape.scale.set(w,h,l);
  return shape;
}

function skin(map,roughness,bumpScale){
  return describe(finish(0xffffff,roughness,0,{map,bumpMap:map,bumpScale,vertexColors:true,
    side:T.DoubleSide}),{flesh:'wildlife'});
}

function roundSections(sections,steps){
  const rows=[];
  for(let j=0;j<sections.length-1;j++){
    const a=sections[j],b=sections[j+1],p=sections[Math.max(0,j-1)],q=sections[j+2]||b;
    for(let k=0;k<steps;k++){
      const t=k/steps;
      rows.push(a.map((v,i)=>mix(v,b[i],t*t*(3-2*t))+.5*t*(1-t)*((1-t)*(b[i]-p[i])-t*(q[i]-v))));
    }
  }
  rows.push(sections.at(-1));
  return rows;
}

// A hydrofoil with a rounded leading edge, rolled shoulders and a fine
// trailing edge. The same sections run outboard on flippers and up the dorsal.
function foil(root,m,side,sections,top,bottom){
  const dark=new T.Color(top),pale=new T.Color(bottom);
  const rows=roundSections(sections,2).map(([span,y,front,back,rise])=>Array.from({length:17},(_,i)=>{
    const a=tau*i/16,u=(1-Math.cos(a))*.5;
    const h=y+rise*Math.sin(a)*(1.36-u),z=mix(front,back,u);
    return side?[side*span,h,z]:[h,span,z];
  }));
  pigment(seamless(surface(root,m,rows,side>0)),(c,u,v)=>{
    c.copy(dark).lerp(pale,clamp(.5-2*Math.sin(tau*u))).multiplyScalar(.69+.31*Math.sin(v*2.7));
    return .09+.56*v**3+.29*Math.sin(Math.PI*u)**8;
  });
}

let pores,scales,rings;
function porpoise(){
  const roll=randomSeed(407);
  pores??=relief(128,2,(u,v)=>.89+.045*Math.sin(tau*(u*6+v*3)+Math.cos(tau*v*9))+
    .032*Math.sin(tau*(u*17-v*4))+.13*(roll()-.5));
  const body=new T.Group(),m=skin(pores,.245,.00065);
  // Smooth the melon into a pinched beak. Keep the belly in this same
  // surface all the way through the flattened tail stock.
  const sections=[[-1.19,-.04,.001,.001],[-1.17,-.04,.055,.037],[-1.09,-.037,.079,.048],
    [-.974,-.037,.102,.065],[-.933,-.023,.123,.089],[-.875,.014,.14,.14],
    [-.79,.033,.162,.178],[-.67,.04,.183,.197],[-.47,.04,.215,.222],[-.19,.035,.229,.228],
    [.13,.029,.21,.2],[.49,.003,.147,.15],[.87,-.04,.058,.109],[1.06,-.06,.042,.051],[1.18,-.07,.002,.002]];
  const rows=roundSections(sections,3);
  const flank=new T.Color(0x8498a4),back=new T.Color(0x273945),milk=new T.Color(0xe2e1cf);
  const torso=seamless(surface(body,m,rows.map(([z,y,w,h])=>Array.from({length:41},(_,i)=>{
    const a=tau*i/40;
    return [Math.sin(a)*w,y+Math.cos(a)*h,z];
  })),true));
  pigment(torso,(c,u,v,x,y,z)=>{
    const high=Math.cos(u*tau),cheek=Math.exp(-(((z+.73)*3.6)**2));
    const cape=clamp((high-.1+.19*Math.sin(z*5)+.23*cheek)*2);
    const belly=clamp((-high-.53+.16*Math.cos(z*3)+.21*cheek)*4);
    const stripe=cheek*Math.exp(-(((y+.017+.19*(z+.75))*24)**2));
    c.copy(flank).lerp(back,cape*.95).lerp(milk,belly).multiplyScalar(1-.68*stripe);
    return .035+.24*clamp((Math.abs(z)-.85)*3);
  });
  // A narrow breathing slit at the crest of the melon.
  const eye=finish(0x0e1113,.14),lip=finish(0x293337,.35);
  oval(body,lip,0,.238,-.633,.032,.005,.019);
  oval(body,eye,0,.242,-.634,.023,.002,.009);
  foil(body,m,0,[[.115,0,-.26,.49,.049],[.186,0,-.202,.387,.045],[.266,0,-.135,.332,.037],[.33,0,-.051,.232,.03],
    [.409,0,.058,.215,.018],[.465,0,.163,.246,.009],[.49,0,.268,.273,.001]],0x425465,0x506370);
  for(const s of [-1,1]){
    oval(body,lip,s*.169,.006,-.725,.012,.024,.042).rotation.y=s*.22;
    oval(body,eye,s*.178,.007,-.733,.009,.014,.019);
    pipe(body,lip,[[0,-.049,-1.19],[s*.055,-.05,-1.17],[s*.079,-.054,-1.09],
      [s*.101,-.051,-.974],[s*.121,-.037,-.933],[s*.139,-.019,-.874],
      [s*.151,-.012,-.826],[s*.15,-.015,-.801]],.0032,24,false,5);
    foil(body,m,s,[[.125,-.065,-.53,-.222,.039],[.22,-.111,-.49,-.249,.033],
      [.32,-.171,-.394,-.196,.023],[.403,-.212,-.268,-.133,.011],[.457,-.224,-.086,-.082,.002]],
    0x465666,0x96a7ac);
    foil(body,m,s,[[0,-.064,.905,1.149,.038],[.063,-.064,.934,1.205,.036],
      [.177,-.07,.966,1.182,.024],[.302,-.078,1.033,1.184,.016],
      [.405,-.069,1.141,1.215,.008],[.45,-.051,1.237,1.24,.001]],0x465767,0xafbaba);
  }
  return batch(body,{palette:true});
}

// Jittered scale centres wrap on both axes. A pale border separates each
// pair of neighbouring shields on the neck and flippers.
function scaleMap(){
  const roll=randomSeed(616),points=Array.from({length:64},()=>[roll()*.68,roll()*.68,roll()]);
  return relief(128,1,(u,v)=>{
    const x=u*8,y=v*8;
    let first=9,second=9,shade=0;
    for(let j=(y|0)-1;j<=(y|0)+1;j++)for(let i=(x|0)-1;i<=(x|0)+1;i++){
      const [a,b,value]=points[(i&7)+8*(j&7)];
      const d=(x-i-.16-a)**2+(y-j-.16-b)**2;
      if(d<first){second=first;first=d;shade=value}
      else if(d<second)second=d;
    }
    return .26+.24*shade+.1*roll()+.58*clamp(1-(second-first)*6);
  });
}

function carapace(body){
  const rng=randomSeed(71);
  rings??=relief(128,1,(u,v)=>{
    const ray=Math.sin(tau*(u*13+.22*Math.sin(17*v+tau*u*3)));
    const band=v*9+.18*ray+.23*Math.cos(tau*u*4);
    return .65+.16*ray+.12*Math.cos(band*tau)+.17*(rng()-.5)+.13*Math.sin(tau*(u*33+.23*v));
  });
  const horn=finish(0xffffff,.36,0,{side:T.DoubleSide,map:rings,bumpMap:rings,bumpScale:.0017,vertexColors:true});
  const edge=new T.Color(0xffc574),seam=new T.Color(0x311e13);
  // Lay interlocking polygon rings over one continuous dome. The middle
  // row zigzags between five pairs of costal plates and a narrow rim.
  function plate(points,tint){
    const base=new T.Color(tint);
    const center=[0,1].map(i=>points.reduce((sum,p)=>sum+p[i],0)/points.length);
    const border=[];
    points.forEach((p,i)=>{
      const q=points[(i+1)%points.length];
      for(let k=0;k<4;k++)border.push(p.map((n,j)=>mix(n,q[j],k/4)));
    });
    border.push(border[0]);
    const radii=[0,.3,.59,.81,.91,.966,1];
    const rows=radii.map(r=>border.map(([x,z])=>{
      const a=mix(center[0],x,r),b=mix(center[1],z,r),angle=b*1.54;
      const across=a*Math.PI/2;
      return [.37*Math.sin(across)*Math.cos(angle)*(1-.14*b),
        .163*Math.cos(angle)*Math.cos(across)+.013*clamp((1-r)*14)+.008*(1-r),
        .47*Math.sin(angle)];
    }));
    const clockwise=points.reduce((area,[x,z],i)=>{
      const [a,b]=points[(i+1)%points.length];
      return area+x*b-z*a;
    },0)>0;
    const scute=surface(body,horn,rows,!clockwise);
    // Join the normals either side of the texture seam. The central
    // pole has a single tangent plane regardless of ray direction.
    const {normal}=scute.geometry.attributes;
    const axis=new T.Vector3(),sample=new T.Vector3(),n=border.length;
    for(let i=n;i<2*n-1;i++)axis.add(sample.fromBufferAttribute(normal,i));
    axis.normalize();
    for(let i=0;i<n;i++)normal.setXYZ(i,...axis);
    seamless(scute);
    pigment(scute,(c,u,v)=>{
      c.copy(base).lerp(edge,.11*v+.15*Math.sin(u*tau*7)**4).lerp(seam,clamp((v-.84)*6));
      return 0;
    });
  }
  for(let j=0;j<5;j++){
    const a=-1+j*.4,b=a+.4,k=(a+b)*.5;
    plate([[-.18,a],[.18,a],[.32,k],[.18,b],[-.18,b],[-.32,k]],j%2?0x95532c:0x814728);
    for(const s of [-1,1]){
      plate([[s*.18,a],[s*.32,k],[s*.18,b],[s*.77,b],[s*.77,a]],j%2?0x763c21:0xa15c2a);
      for(const start of [a,k])plate([[s*.77,start],[s,start],[s,start+.2],[s*.77,start+.2]],0x98542a);
    }
  }
}

function turtle(){
  const body=new T.Group(),bone=finish(0xd9b67e,.53),eye=finish(0x100e0b,.16),lip=finish(0x3e2717,.46);
  const m=skin(scales??=scaleMap(),.42,.0013);
  const buff=new T.Color(0xffe5ad);
  const speckle=(obj,tint)=>pigment(obj,(c,u,v,x,y)=>{
    c.setHex(tint).lerp(buff,clamp(-y*2));
    return .07+.18*Math.abs(x);
  });
  oval(body,bone,0,-.008,0,.363,.079,.466);
  carapace(body);
  speckle(oval(body,m,0,.018,-.441,.089,.081,.19),0xb7854c).rotation.x=.41;
  // The hooked upper bill overlaps the chin. Flatten the cheeks behind
  // it to carry the eye, with a folded rim that shades the upper lid.
  const skull=[[-.736,.062,.001,.002],[-.725,.087,.04,.031],[-.701,.098,.067,.048],
    [-.665,.102,.088,.066],[-.604,.1,.105,.09],[-.553,.093,.112,.1],
    [-.496,.08,.102,.09],[-.422,.05,.06,.055]];
  const head=seamless(surface(body,m,roundSections(skull,2).map(([z,y,w,h])=>
    Array.from({length:25},(_,i)=>{
      const a=tau*i/24;
      return [w*Math.sin(a),y+h*Math.cos(a),z];
    })),true));
  pigment(head,(c,u,v,x,y,z)=>{
    c.setHex(0x986235).lerp(buff,clamp((-z-.663)*16+(.09-y)*7));
    return .07+.28*(1-v)**3;
  });
  oval(body,bone,0,.046,-.628,.086,.044,.089);
  for(const s of [-1,1]){
    pipe(body,lip,[[0,.062,-.733],[s*.04,.065,-.719],[s*.064,.063,-.693],
      [s*.081,.063,-.66],[s*.095,.069,-.614],[s*.093,.076,-.589]],.0036,18,false,5);
    oval(body,lip,s*.022,.124,-.71,.005,.004,.006);
    oval(body,lip,s*.091,.119,-.635,.014,.023,.023);
    oval(body,eye,s*.099,.119,-.64,.012,.016,.017);
    speckle(oval(body,m,s*.09,.135,-.634,.014,.009,.029),0x895329).rotation.y=s*.32;
    speckle(oval(body,m,s*.209,-.044,.342,.092,.031,.18),0xb78e54).rotation.y=s*.39;
  }
  batch(body,{palette:true});
  for(const s of [-1,1]){
    const pivot=new T.Group();pivot.position.set(s*.21,-.044,-.193);body.add(pivot);
    foil(pivot,m,s,[[0,0,-.084,.06,.039],[.104,.009,-.099,.081,.04],
      [.214,.014,-.078,.112,.028],[.35,.005,-.024,.126,.021],[.468,-.011,.067,.151,.012],
      [.526,-.036,.148,.158,.003]],0xc48a4b,0xffdc9c);
  }
  return body;
}

// On a small touch screen the movie and the scenery need the room first.
// Stream one animal at a time on the water. Use game time so stopping to
// take a photograph cannot evict the subject.
function closeUps(scene,introduce,particles){
  const wish=new URLSearchParams(globalThis.location?.search).get('specimens');
  const touch=globalThis.matchMedia?.('(pointer:coarse)').matches;
  const {screen}=globalThis;
  const small=touch&&screen&&Math.min(screen.width,screen.height)<=390;
  const size=small?'small':touch?'mobile':'';
  const enabled=introduce&&typeof document!=='undefined'&&wish!=='off';
  const models={},seen=new Map();
  let clock=0,sweep=0,playing=0,loading;
  function release(kind){
    if(!seen.has(kind))return;
    if(loading===seen.get(kind))loading=null;
    seen.delete(kind);
    models[kind]?.dispose();
    delete models[kind];
    if(kind==='dolphin')models.spray?.();
  }
  function request(kind){
    if(!enabled)return;
    const current=seen.get(kind);
    if(current){current.last=clock;return}
    if(small){
      // Crossings never overlap, even on a restart.
      if(kind==='turtle')release('dolphin');
      if(kind==='dolphin')release('turtle');
      if(loading)return;
    }
    const ticket={last:clock};
    seen.set(kind,ticket);
    if(small)loading=ticket;
    const wanted=()=>seen.get(kind)===ticket;
    import('../specimens.js').then(async m=>{
      if(!wanted())return;
      const pose=await m.specimen(kind,parts=>wanted()&&introduce(parts),m.pictures(size));
      if(!wanted()){pose.dispose();return}
      models[kind]=pose;
      if(kind==='dolphin'&&!models.spray&&particles?.breath)models.spray=m.spray(scene,introduce,particles);
    }).catch(error=>console.warn('Keeping the original '+kind,error))
      .finally(()=>{if(loading===ticket)loading=null});
  }
  function update(step,film,crossing,estuary,boat,dock){
    if(!enabled||step<=0||(!small&&seen.size===4))return;
    clock+=step;
    if(!film){
      if(crossing)request(crossing);
      estuary.nearby(boat,request,dock);
    }else if(!small||wish==='on'){
      playing+=step;
      if(playing>1)request('gator');
      if(playing>8)request('eagle');
    }
    // Keep brief dives and turns warm. A late download must not put
    // a departed animal back into the scene.
    if(small&&clock>=sweep){
      for(const [kind,ticket] of seen)if(clock-ticket.last>6)release(kind);
      sweep=clock+1;
    }
  }
  return {models,request,update};
}

export function makeWildlife(scene,basin,random=Math.random,jump,introduce,particles){
  const pod=crossings(basin,random);
  const school=basin.cover?makeSchool(scene,basin,jump):null;
  const island=basin.cover?islandLife(scene,basin):null;
  const lead=porpoise(),animals=[lead,lead.clone(),lead.clone(),turtle()];
  const ripples=Array.from({length:4},()=>new T.Vector4());
  for(const [i,a] of animals.entries()){
    a.visible=false;scene.add(a);
    a.name=i===3?'Loggerhead turtle':'Bottlenose dolphin';
    a.userData={focus:[0,i===3?.105:.172,-.13],height:i===3?.78:1.1,span:i===3?1.11:2.64};
  }
  const {models,request,update}=closeUps(scene,introduce,particles);
  let crossing;
  const estuary=backwater(scene,basin,ripples[3],introduce,models);
  const fins=animals[3].children.slice(-2);
  function advance(boat,t,bearing,storm,depthAt,seaTime=t){
    school?.advance(boat,t,storm||0,depthAt);
    const strike=pod.advance(boat,t,bearing,storm,depthAt,seaTime);
    crossing=pod.approaching(t,7);
    return strike;
  }
  function display(boat,seaTime,storm,depthAt,level=0,dock,film,step=0){
    island?.update(boat,seaTime,level);
    estuary.update(boat,seaTime,storm||0,depthAt,dock,film);
    update(step,film,crossing,estuary,boat,dock);
    school?.display();
    if(models.dolphin)models.spray?.(pod.poses);
    for(const a of animals)a.visible=false;
    for(let i=0;i<pod.poses.length;i++){
      const p=pod.poses[i];
      ripples[i].z=0;
      if(!p.visible)continue;
      const model=animals[p.turtle?3:i];
      model.visible=true;
      model.position.set(p.x,p.y,p.z);
      model.rotation.set(p.pitch,-p.yaw,p.roll,'YXZ');
      const pose=p.turtle?models.turtle:models.dolphin;
      if(pose)pose(model,p.age,i);
      else if(p.turtle){
        for(let k=0;k<2;k++){
          const side=k*2-1;
          fins[k].rotation.z=side*.41*Math.sin(p.age*2.8);
          fins[k].rotation.y=side*(.39*Math.cos(p.age*2.8)-.3);
        }
      }
      ripples[i].set(p.x,p.z,p.ripple,p.yaw);
    }
  }
  // Other visitors, such as the water looking for swimmers, need positions only.
  function visit(fn,viewfinder=false){
    island?.visit(fn);estuary.visit(fn,viewfinder?request:undefined);school?.visit(fn);
    for(let i=0;i<animals.length;i++){
      if(animals[i].visible&&ripples[i===3?0:i].z>.04)fn(animals[i]);
    }
  }
  return {advance,display,ripples,visit,impact:school?.impact,
    prepare(stage){school?.prepare(stage)},
    // Desktop WebGPU can start these before the usual staggered requests.
    prepareFilm(flats){
      request('gator');request('eagle');
      if(flats)island?.prepare(flats);
    },
    bite(x,z){return school?.bite(x,z)||0},
    reset(t){
      pod.reset(t);crossing=undefined;
      models.spray?.();
      island?.reset();
      school?.reset(t);
      estuary.reset();
      for(const a of animals)a.visible=false;
      for(const r of ripples)r.z=0;
    }
  };
}
