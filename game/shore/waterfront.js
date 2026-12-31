import {topsides,fadedHull} from '../workboat.js';
import {pilingGrowth} from './piling-growth.js';
import {waterfrontView,waterfrontRow} from './waterfront-view.js';
import {cottage,cottageMaterials} from './cottages.js';
import * as T from 'three';
import {MAIN_DETAIL,DECK_DETAIL} from '../mirror.js';
import {look} from '../governor.js';
import {fixedPlacement,setElevation} from '../placement.js';
import {ageFrom,unmarked,worn} from '../finishes.js';
import {box,mesh,rod,finish,batch,surface,shoreBatch,footless,trimBox,unworn} from '../shapes.js';

// Low-cost moored craft for the creek. From a distance it's the sheer,
// the roof height, the number of engines and the mast that separate them.
function creekBoat(style,m,slate,rubber,coat){
  const {cream,windowPane,iron}=m;
  const g=new T.Group(),flats=style===0,cuddy=style===2,bimini=style===3;
  const h=flats?.53:cuddy?1.04:.84,w=flats?.97:1.16;
  const stations=[[-3.61,0,h*1.34],[-3.25,.48,h*1.29],[-2.35,.84,h*1.18],[-1.3,1,h*1.07],[.55,1,h],[2.76,.96,h*.96]];
  const section=(s,[x,b,t])=>[[x+(x<2?.68:0),-.41,0],[x+(x<2?.23:0),.062,s*b*w*.84],
    [x,t,s*b*w],[x,t-.015,s*b*w*.87],[x,t-.15,s*b*w*.849],[x,t-.15,0]];
  for(const s of [-1,1]){
    const flank=surface(g,coat,stations.map(p=>section(s,p)));
    const last=section(s,stations.at(-1)).slice(0,3);
    const stern=surface(g,coat,[last,last.map(([x,y])=>[x,y,0])]);
    if(coat.map){
      topsides(flank,0,h,6.6,-.42,s<0);topsides(stern,2,h,6.6);
    }else{
      fadedHull(flank,h);fadedHull(stern,h);
    }
    for(let j=1;j<stations.length;j++){
      const p=section(s,stations[j])[2],q=section(s,stations[j-1])[2];
      rod(g,rubber,p,q,.041,.041,5);
      if(!flats&&j<5){
        const top=([x,y,z])=>[x,y+.31,z];
        rod(g,iron,top(q),top(p),.019,.019,4);
        rod(g,iron,p,top(p),.019,.019,4);
      }
    }
    for(const x of [-1.23,1.89]){
      rod(g,cream,[x,h,s*(w+.057)],[x+.04,h-.421,s*(w+.1)],.08,.091,6);
    }
    if(flats){
      for(const x of [2.04,2.58])rod(g,iron,[x,.5,s*.57],[x+.12,1.39,s*.57],.028,.028,5);
    }else if(cuddy){
      for(const x of [-1.56,-.73,.11])box(g,windowPane,x,1.65,s*.972,.72,.531,.047);
      rod(g,cream,[.24,2.23,s*.35],[1.27,4.78,s*.61],.027,.014,5);
    }else{
      for(const x of [-1,1]){
        const b=bimini?x*1.11:x*.52;
        rod(g,iron,[b*.52,h,s*(bimini?.95:.59)],[b,2.48,s*(bimini?.94:.59)],.032,.032,5);
      }
    }
  }
  if(flats){
    box(g,cream,2.42,1.42,0,.88,.103,1.53);
    box(g,cream,-1.98,.58,0,1.4,.176,1.5);
  }
  if(cuddy){
    box(g,cream,-.82,1.44,0,2.68,1.16,1.91);
    box(g,windowPane,-2.18,1.76,0,.064,.54,1.88).rotation.z=-.27;
    box(g,cream,-.71,2.07,0,3.06,.17,2.18);
    box(g,cream,-.02,2.27,0,.39,.27,.62);
  }else{
    box(g,cream,-.13,h+.27,0,.92,.81,bimini?1.8:1.18);
    box(g,slate,.35,h+.47,0,.041,.31,bimini?1.3:.84).rotation.z=.14;
    box(g,iron,-.41,h+.654,0,.108,.069,bimini?1.87:1.13);
    box(g,windowPane,-.51,h+.82,0,.079,.441,bimini?1.81:1.09).rotation.z=-.28;
    box(g,cream,1.07,h+.17,0,.58,.49,1.34);
    box(g,slate,1.07,h+.38,0,.61,.054,1.35);
    box(g,cream,1.32,h+.57,0,.16,.39,1.39).rotation.z=-.21;
    if(!flats)rod(g,iron,[.68,h,.24],[.87,3.33,.41],.013,.007,5);
    if(bimini)for(const s of [-1,1]){
      box(g,slate,.22+s*.833,2.494,0,1.71,.093,2.21).rotation.z=-s*.18;
    }
    else if(!flats){
      box(g,cream,0,2.51,0,2.28,.127,1.59);
      rod(g,iron,[.41,2.46,-.56],[.72,3.76,-.56],.022,.012,4);
    }
  }
  for(const dz of cuddy?[-.38,.38]:[0]){
    const x=3.13;
    rod(g,rubber,[x,-.41,dz],[x+.01,.89,dz],.135,.21,7);
    rod(g,rubber,[x+.01,.57,dz],[x,.98+(h-.54)*.76,dz],.372,.31,8);
    rod(g,iron,[x,.83,dz],[x,.904,dz],.373,.365,8);
  }
  return g;
}

// Square, hip-roofed shelter where the fixed walkway ends. The 2003 aerial
// shows one on most of the private docks along Big Bay Creek.
function pierHead({timber,aged},tin){
  const g=new T.Group(),w=2.35,deck=1.32,eave=3.72,rise=1.12;
  box(g,aged,0,deck-.2,0,2*w,.22,2*w);
  box(g,timber,0,deck-.03,0,2*w+.1,.12,2*w+.1);
  for(const s of [-1,1])for(const t of [-1,1]){
    footless(rod(g,timber,[s*w*.9,-1.25,t*w*.9],[s*w*.9,eave,t*w*.9],.115,.1,6));
    rod(g,aged,[s*w*.9,eave-.62,t*w*.9],[s*w*.55,eave-.04,t*w*.9],.05,.05,4);
  }
  for(const s of [-1,1]){
    // Rails and a bench along the two sides. Both ends stay open.
    for(const y of [.5,.98])box(g,aged,s*w*.93,deck+y,0,.09,.1,1.8*w);
    for(let i=-4;i<=4;i++)trimBox(box(g,aged,s*w*.93,deck+.5,i*w*.2,.05,.94,.06),2,3);
    box(g,timber,s*w*.74,deck+.45,0,.5,.07,1.6*w);
    box(g,aged,0,eave-.02,s*w*.9,1.94*w,.2,.12);
    box(g,aged,s*w*.9,eave-.02,0,.12,.2,1.94*w);
  }
  const roof=new T.ConeGeometry((w+.5)*Math.SQRT2,rise,4,1,true).toNonIndexed();
  roof.rotateY(Math.PI/4);roof.computeVertexNormals();
  // The combined cottage draw only takes indexed shapes.
  roof.setIndex(Array.from({length:roof.attributes.position.count},(_,i)=>i));
  mesh(g,roof,tin,0,eave+.08+rise*.5,0);
  box(g,aged,0,eave+.05,0,2*w+.9,.07,2*w+.9);
  return g;
}

// A fixed set of front elevations keeps draw calls independent of house count.
// Local +Z is toward the water, +X along the face of the pier.
export function buildWaterfront(scene,shore,m,mobile=false,groupLots){
  const {timber,dark,cream,patina}=m;
  const slate=worn(finish(0x495159,.76,.13,{map:patina,bumpMap:patina,bumpScale:.065}),'tin');
  const fender=finish(0x232426,.53);
  const finishes=cottageMaterials();
  const sets=[],rich=look('creek');
  const trim=rich?m:{...m,timber:unworn(timber),aged:unworn(m.aged)};
  function repeat(g,lots,offset,range,kind='float',mirrored=true){
    if(!lots.length)return;
    batch(g,{palette:true});
    const items=g.children.map(part=>{
      const obj=shoreBatch(part.geometry,part.material,lots.length);
      if(kind!=='skiff')fixedPlacement(obj);
      if(kind==='pier'||kind==='float'||kind==='ramp')ageFrom(obj);
      if(kind!=='house')obj.userData.urgent=3;
      obj.receiveShadow=true;scene.add(obj);
      // Performance leaves small fittings out of the water's reflection.
      if(!mirrored&&!rich){obj.layers.set(MAIN_DETAIL);obj.layers.enable(DECK_DETAIL)}
      return obj;
    });
    const matrix=new T.Matrix4();
    const copies=lots.map(lot=>{
      const {x,z,dx,dz,side=0}=lot;
      const d=offset(lot);
      matrix.makeRotationY(Math.atan2(-dx,-dz)).setPosition(x-d*dx-side*dz,0,z-d*dz+side*dx);
      if(lot.wide)matrix.scale(new T.Vector3(lot.wide,1,1));
      if(kind==='skiff'){
        matrix.multiply(new T.Matrix4().makeRotationY(.044*Math.sin(x+z)+(Math.sin(x-z)<0?Math.PI:0)));
        const scale=.87+.16*Math.abs(Math.cos(x));
        matrix.scale(new T.Vector3(scale,scale,scale));
      }
      if(kind==='house'&&lot.scale)matrix.scale(new T.Vector3(lot.scale,.71+.29*lot.scale,1));
      return {x:matrix.elements[12],z:matrix.elements[14],m:matrix.clone(),range:lot.range??range,level:lot.level};
    });
    sets.push({items,lots:copies,kind,row:waterfrontRow(items)});
  }
  for(let style=0;style<8;style++){
    const {g,detail}=cottage(style,trim,finishes);
    const lots=shore.lots.filter(l=>l.style===style);
    repeat(g,lots,l=>-l.setback,784,'house');
    repeat(detail,lots,l=>-l.setback,mobile?185:276,'house');
  }
  // Long timber walkways and floating cross-docks. Each part keeps to as few
  // finishes as it can, which pays for the roofed pier heads.
  const landing=new T.Group(),hardware=new T.Group();
  // Two plain finishes. A stain in the vertices saves a draw, but its shader
  // is one more to build before the first frame.
  trimBox(box(landing,dark,0,.56,0,10,.39,2.71),2);
  // The sides of a plank face its neighbours and its underside faces the frame.
  for(let i=-16;i<=16;i++)trimBox(box(landing,timber,i*.306,.82,0,.29,.128,2.82),i===16?-1:0,i===-16?-1:1,3);
  for(const sign of [-1,1]){
    for(let i=-1;i<=1;i++)mesh(hardware,new T.TorusGeometry(.34,.107,5,9),fender,sign*3.57,.56,.77*i);
  }
  // Butt sections together along the longer floats.
  const floats=shore.piers.flatMap(l=>{
    const span=l.span??10,n=Math.max(1,Math.round(span/11));
    return Array.from({length:n},(_,i)=>({...l,side:(i-(n-1)*.5)*span/n,wide:span/n/10}));
  });
  repeat(landing,floats,l=>l.length,750,'pier');
  repeat(hardware,floats,l=>l.length,mobile?127:214,'float',false);
  const path=new T.Group();
  box(path,timber,0,1.23,0,2,.21,1);
  for(const sign of [-1,1]){
    box(path,timber,sign*.89,2.16,0,.106,.08,1);
    box(path,timber,sign*.79,1.03,0,.167,.2,1);
  }
  // A roofed pier head stands on fixed piles at the end of a level
  // walkway. Only the last stretch slopes down to the float.
  const roofed=shore.piers.filter(l=>l.roof),head=l=>l.length-7.4;
  const spans=[...shore.piers.map(l=>({...l,from:l.roof?head(l)+2.1:-(l.back??10),to:l.length}))];
  // Level walkways share the draw of the sloping ones.
  spans.push(...roofed.map(l=>({...l,from:-l.back,to:head(l)-2.1,level:true})));
  repeat(path,spans,l=>(l.from+l.to)*.5,750,'ramp');
  sets.at(-1).lots.forEach((lot,i)=>lot.m.scale(new T.Vector3(1,1,spans[i].to-spans[i].from)));
  // Pier heads share the cottages' finishes and join their combined draw.
  for(let i=1;i<=3;i++)
    repeat(pierHead(trim,finishes.roofs[3+i]),roofed.filter(l=>l.roof===i).map(l=>({...l,scale:0})),head,520,'house');
  const posts=new T.Group();
  const stems=pilingGrowth(),line=new T.Group();
  for(const s of [-1,1]){
    footless(rod(posts,timber,[s*.89,-1.25,0],[s*.89,2.29,0],.128,.112,6));
    stems.add(s*.89,0,.127);
  }
  stems.attach(line);
  const supports=shore.piers.flatMap(l=>Array.from({length:Math.ceil((l.length+(l.back??10)-1)/3.5)},(_,i)=>({...l,at:l.length-2-i*3.5})));
  // The guide piles at each end of a float are the same pair of posts,
  // turned a quarter and thicker. They stay in view from farther away.
  // Their white caps and the mooring lines are drawn with the creek yards.
  const guides=floats.flatMap(l=>[-1,1].map(sign=>({...l,guide:sign*4.82*l.wide})));
  const pairs=(group,walk,range,far,mirrored)=>{
    repeat(group,[...walk,...guides.map(l=>({...l,at:l.length,wide:0,range:far}))],l=>l.at,range,'pile',mirrored);
    sets.at(-1).lots.slice(walk.length).forEach((lot,i)=>{
      const at=lot.m;
      at.multiply(new T.Matrix4().makeTranslation(guides[i].guide,0,0));
      at.multiply(new T.Matrix4().makeRotationY(Math.PI/2)).scale(new T.Vector3(1.39,1,1.33));
      lot.x=at.elements[12];lot.z=at.elements[14];
    });
  };
  pairs(posts,supports,mobile?322:498,750,true);
  pairs(line,supports.filter(p=>p.at>0),mobile?77:114,mobile?103:154,false);
  const shells=sets.at(-1).items;
  finishes.hulls=[0xdadac6,0x8cb7bf,0x32506a,0xe5e3d7].map(color=>
    finish(color,.32,.08,{side:T.DoubleSide,map:patina}));
  const both=q=>unworn(q,T.DoubleSide);
  const plain=unmarked({...m,slate}),boat=rich?[plain,plain.slate,fender]:[{...m,cream:both(cream),iron:both(m.iron),windowPane:both(m.windowPane)},both(slate),both(fender)];
  for(const [style,paint] of finishes.hulls.entries()){
    const coat=rich?paint:both(paint);
    const moored=shore.piers.filter(l=>l.moored&&l.style%4===style);
    repeat(creekBoat(style,...boat,coat),moored,l=>l.length+3.57,mobile?445:628,'skiff');
  }
  const refresh=groupLots?.(scene,sets,finishes);
  const afloat=sets.filter(s=>s.kind==='skiff');
  const view=waterfrontView();
  let ox,oz,last;
  function draw(b,tide,time,camera){
    for(const [i,{items}] of afloat.entries()){
      const bob=.035*Math.sin(time*(1.38+i*.15)+i*3.1)+.014*Math.cos(time*3.89-i);
      for(const item of items)item.position.y=bob;
    }
    const moved=!(Math.hypot(ox-b.x,oz-b.z)<42);
    const update=moved||Math.abs(last-tide)>=.012;
    if(moved){ox=b.x;oz=b.z}
    if(update)last=tide;
    const sides=view(camera);
    let changed=update;
    for(const {items,lots,kind,row} of sets){
      if(update&&(kind==='house'||kind==='pile'))for(const item of items)setElevation(item,tide);
      // Fixed houses follow the bank. Sloped ramps join the changing
      // bank height to the floating decks, which stay at water level.
      if(moved||update&&kind==='ramp'){
        if(kind==='ramp')for(const item of items)setElevation(item,.5*(tide-.36));
        row.reset();
        for(const lot of lots)if((lot.x-ox)**2+(lot.z-oz)**2<lot.range**2){
          if(kind==='ramp'){
            // A level walkway rides the bank at both ends.
            lot.m.elements[9]=lot.level?0:-.36-tide;
            if(lot.level)lot.m.elements[13]=.5*(tide+.36);
          }
          row.add(lot);
        }
      }
      if(row.show(sides)&&(kind==='house'||kind==='skiff'))changed=true;
    }
    refresh?.(changed);
  }
  return Object.assign(draw,{shells});
}
