import * as T from 'three';
import {artTexture,finish,mesh,rod,box} from './shapes.js';
import {hinge,grabRail,railBase} from './whaler-fittings.js';
import {randomSeed} from './math.js';

// Classic Whaler joinery: louvred console doors, the slatted back of the
// Reversible Pilot Seat and an outboard's swim platform. The shapes follow
// photos of a restored 1993 Montauk. By 1996 Whaler had stopped fitting
// wood, so on these boats it is an owner's addition.
//
// One oiled finish serves every piece. The texture's grain runs along U and
// each board is cut from its own part of it. Tone, the soiled edges and the
// darker end grain are in the vertices. gpu/finishes.js adds the pores,
// the satin sheen and the wet look.
export const teak=finish(0xffffff,.5,0,{map:artTexture('teak',8,'#b08255'),vertexColors:true});
teak.name='Oiled teak';
if(teak.map)teak.map.wrapS=teak.map.wrapT=T.RepeatWrapping;

const tile=.36,end=.5,edge=.8;
const vec=p=>new T.Vector3(...p);
let roll;
// Start each boat at the same board, whichever one is built first.
export function freshTimber(){roll=randomSeed(1976)}
freshTimber();
function cut(){
  const tone=.88+.2*roll(),warm=(roll()-.5)*.07;
  return {u:roll(),v:roll(),tint:[tone*(1+warm),tone,tone*(1-warm)]};
}

// A workshop bench: pieces are cut in local axes, x across the face, y up
// it and z out of it, then set in the boat by one placement.
export function bench(g,at,out=[0,0,1],up=[0,1,0]){
  const face=vec(out).normalize(),rise=vec(up),place=new T.Matrix4();
  rise.addScaledVector(face,-rise.dot(face)).normalize();
  place.makeBasis(new T.Vector3().crossVectors(rise,face),rise,face).setPosition(...at);
  const point=p=>vec(p).applyMatrix4(place).toArray();
  const turn=p=>vec(p).transformDirection(place).toArray();
  const fix=part=>{part.updateMatrix();part.applyMatrix4(place);return part};

  // A straight board from a to b. `face` is its broad side. Eased edges take
  // `arc` steps. Hidden ends can be left off.
  function board(a,b,width,thick,{face:broad=[0,0,1],ease=.003,arc=2,ends=true,shade:depth=1}={}){
    const from=vec(a),along=vec(b).sub(from),length=along.length();along.divideScalar(length);
    const n=vec(broad);n.addScaledVector(along,-n.dot(along)).normalize();
    const w=new T.Vector3().crossVectors(n,along),{u,v,tint}=cut();
    const ring=[],pos=[],nor=[],uv=[],color=[],index=[];
    let travel=0;
    for(const [i,sx,sy] of [[0,1,1],[1,-1,1],[2,-1,-1],[3,1,-1]])for(let k=0;k<=arc;k++){
      const t=(i+k/arc)*Math.PI/2,c=Math.cos(t),s=Math.sin(t);
      const p=[sx*(width/2-ease)+ease*c,sy*(thick/2-ease)+ease*s];
      if(ring.length)travel+=Math.hypot(p[0]-ring.at(-1).p[0],p[1]-ring.at(-1).p[1]);
      ring.push({p,d:[c,s],travel,soft:k>0&&k<arc});
    }
    ring.push({...ring[0],travel:travel+thick-2*ease});
    const put=([x,y],l,d,st,shade)=>{
      pos.push(...from.clone().addScaledVector(w,x).addScaledVector(n,y).addScaledVector(along,l).toArray());
      nor.push(...d);uv.push(u+st[0]/tile,v+st[1]/tile);color.push(...tint.map(q=>q*shade*depth));
    };
    const side=([c,s])=>w.clone().multiplyScalar(c).addScaledVector(n,s).toArray();
    for(const l of [0,length])for(const r of ring)put(r.p,l,side(r.d),[l,r.travel],r.soft?edge:1);
    const m=ring.length;
    for(let i=1;i<m;i++)index.push(i-1,i,m+i,m+i,m+i-1,i-1);
    if(ends)for(const [l,s] of [[0,-1],[length,1]]){
      const base=pos.length/3;
      for(let i=0;i<m-1;i++)put(ring[i].p,l,along.clone().multiplyScalar(s).toArray(),[ring[i].p[1],ring[i].p[0]*3],end);
      for(let i=1;i<m-2;i++)index.push(base,...(s>0?[base+i,base+i+1]:[base+i+1,base+i]));
    }
    const geometry=new T.BufferGeometry();
    for(const [name,data,size] of [['position',pos,3],['normal',nor,3],['uv',uv,2],['color',color,3]])
      geometry.setAttribute(name,new T.Float32BufferAttribute(data,size));
    geometry.setIndex(index);
    return fix(mesh(g,geometry,teak));
  }

  // A board with a sawn outline or a slot. Its face is z, from `back`
  // forward, and its grain follows x or y.
  function sawn(shape,back,thick,{grain='x',ease=.003,curve=5}={}){
    const geometry=new T.ExtrudeGeometry(shape,{depth:thick-ease*2,bevelSize:ease,bevelOffset:-ease,bevelThickness:ease,
      bevelSegments:1,curveSegments:curve}).translate(0,0,back+ease);
    const {position:p,normal:n,uv}=geometry.attributes,color=[],{u,v,tint}=cut();
    const [l,w]=grain==='x'?['X','Y']:['Y','X'];
    for(let i=0;i<p.count;i++){
      const across=Math.abs(n['get'+l](i))>.8,flat=Math.abs(n.getZ(i));
      const x=p['get'+l](i),y=flat>.6?p['get'+w](i):p.getZ(i);
      uv.setXY(i,u+(across?p.getZ(i):x)/tile,v+(across?p['get'+w](i)*3:y)/tile);
      const shade=across?end:flat>.1&&flat<.95?edge:1;
      color.push(...tint.map(q=>q*shade));
    }
    geometry.setAttribute('color',new T.Float32BufferAttribute(color,3));
    return fix(mesh(g,geometry,teak));
  }
  return {g,point,turn,fix,board,sawn};
}

// Rounded outlines, centred on (x,y).
function rounded(path,x,y,w,h,r){
  const a=w/2-r,b=h/2-r;
  for(const [cx,cy,q] of [[a,b,0],[-a,b,1],[-a,-b,2],[a,-b,3]])path.absarc(x+cx,y+cy,r,q*Math.PI/2,(q+1)*Math.PI/2);
  return path;
}
const panel=(x,y,w,h,r,slot)=>{
  const shape=rounded(new T.Shape(),x,y,w,h,r);
  if(slot)shape.holes.push(rounded(new T.Path(),...slot,Math.min(slot[2],slot[3])/2-.0002));
  return shape;
};

// A framed door stands in a teak surround whose cap laps the two stiles.
// The hinged stile is plain. The other has a finger slot, with a round lock
// at its foot. A door that drops down has the slot in its top rail instead.
// `latch` puts the lock on +x or -x.
export function louvreDoor(g,m,{at,out,width,height,latch=1,drop=false,hinged=.066}){
  const b=bench(g,at,out),{board,sawn}=b,w=width/2,h=height/2,trim=.036,gap=.0035;
  const {black,steel}=m;
  b.fix(box(g,black,0,0,0,width-.02,height-.02,.006));
  for(const s of [-1,1])board([s*(w-trim/2),-h,.008],[s*(w-trim/2),h-trim,.008],trim,.017);
  board([-w-.004,h-trim/2,.0105],[w+.004,h-trim/2,.0105],trim,.022);
  board([-w+trim,-h+trim/2,.008],[w-trim,-h+trim/2,.008],trim,.017,{ends:false});
  // The leaf.
  const x=w-trim-gap,top=h-trim-gap,foot=-h+trim+gap,rail=.076,z=.0025,thick=.02;
  const pull=drop?hinged:.078,plain=s=>s*(x-(s===latch?pull:hinged)/2);
  const inner=[-x+(latch<0?pull:hinged),x-(latch>0?pull:hinged)];
  const stile=s=>board([plain(s),foot,z+thick/2],[plain(s),top,z+thick/2],s===latch?pull:hinged,thick);
  stile(-latch);
  const slotAt=drop?[0,top-rail/2]:[plain(latch),top-rail-.075];
  if(drop){
    stile(latch);
    sawn(panel(0,top-rail/2,inner[1]-inner[0],rail,.0035,[...slotAt,.082,.024]),z,thick);
  }else{
    sawn(panel(plain(latch),(top+foot)/2,pull,top-foot,.0035,[...slotAt,.025,.092]),z,thick,{grain:'y'});
    board([inner[0],top-rail/2,z+thick/2],[inner[1],top-rail/2,z+thick/2],rail,thick,{ends:false});
  }
  board([inner[0],foot+rail/2,z+thick/2],[inner[1],foot+rail/2,z+thick/2],rail,thick,{ends:false});
  // Louvres shed water outward, one to the inch. Each laps the next.
  const low=foot+rail,high=top-rail,n=Math.round((high-low)/.0255),pitch=(high-low)/n;
  for(let i=0;i<n;i++){
    const y=low+pitch*(i+.5);
    board([inner[0],y,z+.009],[inner[1],y,z+.009],.033,.006,{face:[0,.6,.8],ease:.0018,arc:1,ends:false});
  }
  // Wood behind the slot, so it reads as a recess.
  board([slotAt[0]-(drop?.05:0),slotAt[1]-(drop?0:.054),.005],[slotAt[0]+(drop?.05:0),slotAt[1]+(drop?0:.054),.005],.034,.004,{ease:.001,arc:1,ends:false,shade:.3});
  const lock=drop?[.028,slotAt[1]]:[slotAt[0],slotAt[1]-.031];
  const bar=(material,p,q,...size)=>b.fix(rod(g,material,p,q,...size));
  bar(steel,[...lock,.004],[...lock,.0245],.0105,.0098,16);
  bar(black,[...lock,.0245],[...lock,.0248],.003,.003,8);
  // Butt hinges with their pins on the joint, and screws in the cap.
  for(const s of [-1,1]){
    const p=drop?[s*(x-.07),foot-gap/2]:[-latch*(x+gap/2),s*(top-foot)*.31];
    hinge(g,m,b.point([...p,.0205]),{up:b.turn([0,0,1]),ahead:b.turn(drop?[0,1,0]:[1,0,0]),width:.052,length:.026});
    bar(steel,[s*w*.62,h-trim/2,.021],[s*w*.62,h-trim/2,.0224],.0042,.003,8);
  }
}

// The back of the pilot seat is a shallow box of three boards a side under
// a wide cap. The side away from the cushion has one long slot, half in
// each of the upper boards, that opens the box for charts. `at` is the
// middle of its foot and `lean` tips it aft.
export function teakBack(g,m,{at,width,height,depth=.084,lean=0}){
  const b=bench(g,at,[0,-Math.sin(lean),Math.cos(lean)]),{board,sawn}=b;
  const w=width/2,cap=.021,gap=.011,thick=.017,row=(height-cap-2*gap)/3,d=depth/2;
  const mid=i=>row/2+i*(row+gap),slot=[0,row*2+gap*1.5,width*.64,row*1.04];
  for(let i=0;i<3;i++){
    board([-w,mid(i),-d+thick/2],[w,mid(i),-d+thick/2],row,thick,{face:[0,0,-1]});
    if(!i){board([-w,mid(0),d-thick/2],[w,mid(0),d-thick/2],row,thick);continue}
    // Half of the slot, open at the edge it shares with the other board.
    const s=i===1?1:-1,y=mid(i)+s*row/2,r=slot[3]/2,half=slot[2]/2,shape=new T.Shape();
    const bite=r-gap/2;
    shape.moveTo(-w,mid(i)-s*row/2);shape.lineTo(w,mid(i)-s*row/2);shape.lineTo(w,y);
    shape.lineTo(half,y);
    for(let k=1;k<=6;k++){const a=k/6*Math.PI/2;shape.lineTo(half-r+r*Math.cos(a),y-s*bite*Math.sin(a))}
    for(let k=6;k>=0;k--){const a=k/6*Math.PI/2;shape.lineTo(-half+r-r*Math.cos(a),y-s*bite*Math.sin(a))}
    shape.lineTo(-w,y);
    sawn(shape,d-thick,thick,{curve:3});
  }
  for(const s of [-1,1])board([s*(w-.013),.003,0],[s*(w-.013),height-cap,0],depth-2*thick,.019,{face:[s,0,0],ends:false});
  board([-w+.03,.012,0],[w-.03,.012,0],depth-2*thick,.012,{face:[0,1,0],ends:false});
  board([-w-.013,height-cap/2,0],[w+.013,height-cap/2,0],depth+.034,cap,{face:[0,1,0],ease:.005});
  // Two grab handles and a white cup at each end of the cap.
  for(const s of [-1,1]){
    grabRail(g,m,b.point([s*(w*.44-.056),height,0]),b.point([s*(w*.44+.056),height,0]),{up:b.turn([0,1,0]),rise:.041,radius:.0066,bend:.018,bases:false});
    for(const k of [-1,1])b.fix(rod(g,m.steel,[s*w*.44+k*.056,height,0],[s*w*.44+k*.056,height+.005,0],.0155,.0125,14));
    b.fix(rod(g,m.gel,[s*w*.84,height,0],[s*w*.84,height+.0075,0],.034,.036,22));
    b.fix(rod(g,m.foam,[s*w*.84,height+.0075,0],[s*w*.84,height+.0077,0],.029,.029,22));
  }
  return b;
}
// The rounded block that carries each end of a swinging back, with the
// heads of its three bolts. Local to the bench of the back.
export function endBlock(b,m,s,{x,y,z=0,width=.118,height=.112}){
  const side=bench(b.g,b.point([x,y,z]),b.turn([s,0,0]),b.turn([0,1,0]));
  side.sawn(panel(0,0,width,height,.045),0,.03);
  for(const [u,v] of [[-.03,.022],[.03,.022],[0,-.028]])side.fix(rod(b.g,m.steel,[u,v,.03],[u,v,.034],.0075,.0055,10));
}

// Whitecap's outboard platform is 18 by 15 inches and 1 5/16 thick. Slats
// lie across two bearers, and two stainless brackets brace it off the
// transom. `at` is the middle of its forward edge, on top. `wall(y)` is the
// transom's face at a height.
export const platform={width:.457,length:.381,thick:.033};
export function swimPlatform(g,m,at,wall){
  const {width,length,thick}=platform,b=bench(g,at,[0,1,0],[0,0,-1]),{board,sawn}=b,w=width/2;
  const slats=6,gap=.0115,pitch=(length+gap)/slats,slat=pitch-gap;
  // Local y runs forward, so the platform lies at y from 0 back to -length.
  for(let i=0;i<slats;i++){
    const y=-slat/2-i*pitch;
    if(i<slats-1){board([-w,y,-.009],[w,y,-.009],slat,.018,{ease:.004});continue}
    // The last slat has the round corners.
    const r=.045,shape=new T.Shape();
    shape.moveTo(w,y+slat/2);shape.lineTo(-w,y+slat/2);shape.absarc(r-w,y-slat/2+r,r,Math.PI,Math.PI*1.5);
    shape.absarc(w-r,y-slat/2+r,r,Math.PI*1.5,Math.PI*2);
    sawn(shape,-.018,.018,{ease:.004});
  }
  for(const s of [-1,1]){
    const x=s*(w-.075);
    board([x,-.004,-.0255],[x,-length+.02,-.0255],.042,thick-.018);
    for(let i=0;i<slats;i++)b.fix(rod(g,m.steel,[x,-slat/2-i*pitch,0],[x,-slat/2-i*pitch,.0012],.0052,.004,8));
    // A flat arm under the bearer and a brace down to the transom.
    const X=at[0]+x,y=at[1]-thick,z=at[2]+length*.8,foot=y-.135;
    const lean=[0,-(wall(y)-wall(y-.1))/.1,1];
    rod(g,m.steel,[X,y-.0125,wall(y)],[X,y-.0125,z],.0125,.0125,14);
    rod(g,m.steel,[X,foot,wall(foot)],[X,y-.0125,z-.03],.0111,.0111,14);
    for(const [h,post] of [[y-.0125,[0,0,1]],[foot,[0,y-.0125-foot,z-.03-wall(foot)]]])
      railBase(g,m,[X,h,wall(h)+.0015],{up:lean,ahead:[0,1,0],post,radius:.0118,width:.054});
  }
}
