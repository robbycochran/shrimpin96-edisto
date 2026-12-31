import * as T from 'three';
import {finish} from './finishes.js';

// Deck hardware shared by the Whalers, in metres and dimensioned from marine
// catalogs: 8 inch open cleats, 6 3/4 inch pull-ups, 2 5/8 inch rail bases
// with three screws, 3 7/16 by 4 9/16 inch rod holder flanges on a 1 5/8 inch
// bore. Sizes the catalogs do not settle are marked "by eye".
//
// Every builder takes (group, materials, at, options). Pass the boat's own
// {steel, black, gel, rubber}: each part becomes a plain mesh in that group,
// so batch() folds it into draws the boat already has and the usual finish
// traits apply. A fixture at the default pose uses the boat's axes: x to
// starboard, y up, z aft. `up` is the normal of the surface it is fastened
// to and `ahead` the way it points. Light builders return lamp records.
const rad=Math.PI/180;
const vec=p=>p.isVector3?p.clone():new T.Vector3(...p);

// All lenses on all boats share this material. The pigment is in the
// vertices, so red, green and white together cost one draw.
export const lens=finish(0xffffff,.17,.02,{vertexColors:true,side:T.DoubleSide});
lens.name='Lamp lens';
export const lampColors=Object.freeze({port:0xff1711,starboard:0x0cff53,white:0xffefcf,deck:0xffe9c4,courtesy:0xffc67a});
const pigments={port:0xb3150f,starboard:0x0b8a4a,white:0xf4f3ea};

function fixture(g,at,{up=[0,1,0],ahead=[0,0,-1],scale=1}={}){
  const y=vec(up).normalize(),z=vec(ahead).negate();
  z.addScaledVector(y,-z.dot(y));
  if(z.lengthSq()<1e-8)z.set(Math.abs(y.x)<.9?1:0,0,Math.abs(y.x)<.9?0:1).addScaledVector(y,-(Math.abs(y.x)<.9?y.x:y.z));
  z.normalize();
  const x=new T.Vector3().crossVectors(y,z);
  const spin=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
  const origin=vec(at);
  const point=p=>vec(p).multiplyScalar(scale).applyQuaternion(spin).add(origin);
  const turn=p=>vec(p).applyQuaternion(spin).normalize();
  function put(m,geometry,p=[0,0,0],along){
    const part=new T.Mesh(geometry,m);
    part.position.copy(point(p));
    part.quaternion.copy(spin);
    if(along)part.quaternion.multiply(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),vec(along).normalize()));
    part.scale.setScalar(scale);
    part.castShadow=part.receiveShadow=true;
    g.add(part);
    return part;
  }
  // Turned parts are lathed about `along`. Rows are [radius, height].
  const turned=(m,rows,p,along,sides=24)=>put(m,lathe(rows,sides),p,along);
  const bar=(m,path,r,sides=8,caps=true)=>put(m,sweep(path,r,sides,caps));
  // A cast horn: a smooth taper through the given points with round tips.
  const cast=(m,path,r,sides=10,options)=>{const c=horn(path,r,options);return bar(m,c.path,c.radii,sides,false)};
  const screws=(m,holes,r=.0042,p=[0,0,0],along)=>{
    for(const [a,b,c] of holes)turned(m,[[r,0],[r*.72,r*.3],[0,r*.42]],[p[0]+a,p[1]+b,p[2]+c],along,6);
  };
  return {put,turned,bar,cast,screws,point,turn,scale};
}

// Join duplicate rows where an edge should stay crisp. Smooth normals across
// a machined corner make polished steel look like soft plastic.
function lathe(rows,sides){
  const points=[];
  rows.forEach(([r,y],i)=>{
    points.push(new T.Vector2(r,y));
    const a=rows[i-1],b=rows[i+1];
    if(!a||!b)return;
    const u=Math.atan2(y-a[1],r-a[0]),v=Math.atan2(b[1]-y,b[0]-r);
    if(Math.cos(u-v)<.8)points.push(new T.Vector2(r,y));
  });
  const n=points.length,pos=[],nor=[],uv=[],index=[];
  for(let j=0;j<=sides;j++){
    const c=Math.cos(j*2*Math.PI/sides),s=Math.sin(j*2*Math.PI/sides);
    points.forEach((p,i)=>{
      const same=k=>points[k]&&points[k].distanceTo(p)>1e-9;
      const a=same(i-1)?points[i-1]:p,b=same(i+1)?points[i+1]:p;
      // The pole of a dome is level, whatever the last facet does.
      const t=p.x?b.clone().sub(a).normalize():new T.Vector2(Math.sign(b.x-a.x),0);
      pos.push(p.x*c,p.y,p.x*s);nor.push(t.y*c,-t.x,t.y*s);uv.push(j/sides,i/(n-1));
    });
  }
  for(let j=0;j<sides;j++)for(let i=1;i<n;i++){
    if(points[i].equals(points[i-1]))continue;
    const a=j*n+i-1,b=a+1,c=a+n,d=b+n;
    if(points[i-1].x>0)index.push(a,b,c);
    if(points[i].x>0)index.push(b,d,c);
  }
  return build(pos,nor,uv,index);
}

function build(pos,nor,uv,index){
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(nor,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(index);
  return geo;
}

// Curve through the points of a casting and close it with half domes. A tip
// starts one radius short, so the part keeps the length it was given.
function horn(path,radii,{steps=2,start=true,end=true}={}){
  const points=path.map(vec),n=points.length-1;
  const trim=(i,j)=>points[i].add(points[j].clone().sub(points[i]).setLength(radii[i]));
  if(start)trim(0,1);
  if(end)trim(n,n-1);
  const line=new T.CatmullRomCurve3(points),width=new T.CatmullRomCurve3(radii.map(r=>new T.Vector3(r,0,0)),false,'catmullrom');
  const rows=Array.from({length:n*steps+1},(_,i)=>[line.getPoint(i/(n*steps)),width.getPoint(i/(n*steps)).x]);
  const tip=(row,out)=>[40,86].map(a=>[row[0].clone().addScaledVector(out,row[1]*Math.sin(a*rad)),row[1]*Math.cos(a*rad)]);
  const head=start?tip(rows[0],line.getTangent(0).negate()).reverse():[],tail=end?tip(rows.at(-1),line.getTangent(1)):[];
  const all=[...head,...rows,...tail];
  return {path:all.map(r=>r[0]),radii:all.map(r=>r[1])};
}

// A round bar through the given points. Straight runs need only two rings,
// and the normals are exact, so a polished tube reflects without twisting.
export function sweep(path,radius,sides=10,caps=true){
  const p=path.map(vec),n=p.length;
  const r=i=>Array.isArray(radius)?radius[i]:radius;
  const tangent=p.map((_,i)=>{
    const a=p[Math.max(0,i-1)],b=p[Math.min(n-1,i+1)];
    const u=p[i].clone().sub(a).normalize(),v=b.clone().sub(p[i]).normalize();
    return u.add(v).normalize();
  });
  const side=new T.Vector3(1,0,0);
  if(Math.abs(tangent[0].x)>.8)side.set(0,1,0);
  side.addScaledVector(tangent[0],-side.dot(tangent[0])).normalize();
  const pos=[],nor=[],uv=[],index=[];
  let run=0;
  for(let i=0;i<n;i++){
    if(i){
      side.applyQuaternion(new T.Quaternion().setFromUnitVectors(tangent[i-1],tangent[i]));
      side.addScaledVector(tangent[i],-side.dot(tangent[i])).normalize();
      run+=p[i].distanceTo(p[i-1]);
    }
    const other=new T.Vector3().crossVectors(tangent[i],side);
    // Lean the normals with the taper of a cast part.
    const a0=Math.max(0,i-1),b0=Math.min(n-1,i+1),slope=(r(b0)-r(a0))/(p[a0].distanceTo(p[b0])||1);
    for(let j=0;j<=sides;j++){
      const a=j*2*Math.PI/sides,d=side.clone().multiplyScalar(Math.cos(a)).addScaledVector(other,Math.sin(a));
      pos.push(...p[i].clone().addScaledVector(d,r(i)).toArray());nor.push(...d.addScaledVector(tangent[i],-slope).normalize().toArray());uv.push(j/sides,run);
    }
    if(i)for(let j=0;j<sides;j++){
      const a=(i-1)*(sides+1)+j,b=a+1,c=a+sides+1,d=c+1;
      index.push(a,b,c,b,d,c);
    }
  }
  if(caps)for(const end of [0,n-1]){
    const out=tangent[end].clone().multiplyScalar(end?1:-1),base=pos.length/3,row=end*(sides+1);
    for(let j=0;j<=sides;j++){pos.push(...pos.slice((row+j)*3,(row+j)*3+3));nor.push(...out.toArray());uv.push(0,0)}
    for(let j=1;j<sides-1;j++)index.push(base,base+(end?j:j+1),base+(end?j+1:j));
  }
  return build(pos,nor,uv,index);
}

// Replace each corner with a circular arc of the given radius, as a tube
// bender does. Use the result for clearance checks as well as drawing.
export function bentPath(points,bend=.075,step=12){
  const p=points.map(vec),out=[p[0].toArray()];
  for(let i=1;i<p.length-1;i++){
    const u=p[i-1].clone().sub(p[i]),v=p[i+1].clone().sub(p[i]);
    const a=u.length(),b=v.length();u.divideScalar(a);v.divideScalar(b);
    const half=Math.acos(T.MathUtils.clamp(u.dot(v),-1,1))/2;
    if(half>Math.PI/2-.004){out.push(p[i].toArray());continue}
    const cut=Math.min(bend/Math.tan(half),a*.49,b*.49),r=cut*Math.tan(half);
    const axis=u.clone().add(v).normalize(),centre=p[i].clone().addScaledVector(axis,r/Math.sin(half));
    const from=p[i].clone().addScaledVector(u,cut).sub(centre),to=p[i].clone().addScaledVector(v,cut).sub(centre);
    const sweepAngle=Math.PI-2*half,steps=Math.max(2,Math.ceil(sweepAngle/(step*rad)));
    for(let k=0;k<=steps;k++){
      const t=k/steps,s=Math.sin(sweepAngle);
      out.push(centre.clone().addScaledVector(from,Math.sin((1-t)*sweepAngle)/s).addScaledVector(to,Math.sin(t*sweepAngle)/s).toArray());
    }
  }
  out.push(p.at(-1).toArray());
  return out;
}

// A flat plate with rounded ends and a small bevel. Width is athwart the
// fixture, length fore and aft. `corner` below half the width squares it.
export function plate(width,length,height,{bevel=.0015,corner=width/2,arc=5}={}){
  const w=width/2,l=length/2,c=Math.min(corner,w,l),ring=[];
  bevel=Math.min(bevel,height/2);
  for(const [sx,sz,start] of [[1,1,0],[-1,1,90],[-1,-1,180],[1,-1,270]])for(let i=0;i<=arc;i++){
    const a=(start+90*i/arc)*rad;
    ring.push([sx*(w-c)+c*Math.cos(a),sz*(l-c)+c*Math.sin(a),Math.cos(a),Math.sin(a)]);
  }
  const n=ring.length,pos=[],nor=[],uv=[],index=[];
  const rows=[[0,0,0],[height-bevel,0,0],[height-bevel,0,.7],[height,bevel,.7],[height,bevel,1]];
  for(const [y,inset,tilt] of rows)for(const [x,z,u,v] of ring){
    pos.push(x-u*inset,y,z-v*inset);
    const flat=Math.sqrt(1-tilt*tilt);nor.push(u*flat,tilt,v*flat);uv.push(x,z);
  }
  for(const j of [0,2])for(let i=0;i<n;i++){
    const a=j*n+i,b=j*n+(i+1)%n;index.push(a,a+n,b,b,a+n,b+n);
  }
  for(let i=1;i<n-1;i++)index.push(4*n,4*n+i+1,4*n+i);
  return build(pos,nor,uv,index);
}

// A molded door, pad or recess of the same plate, in any material.
export function panel(g,material,at,options){
  const {width,length,height}=options;
  fixture(g,at,options).put(material,plate(width,length,height,options));
}

// --- Mooring -------------------------------------------------------------
export function hornCleat(g,m,at,options={}){
  const {length=.203}=options,f=fixture(g,at,options),k=length/.203;
  for(const s of [-1,1]){
    f.put(m.steel,plate(.032*k,.05*k,.006*k),[0,0,s*.036*k]);
    f.turned(m.steel,[[.0125*k,0],[.0092*k,.004*k],[.0075*k,.012*k],[.0075*k,.036*k]],[0,.005*k,s*.036*k],undefined,16);
    f.screws(m.steel,[[0,.006*k,s*.053*k]]);
  }
  horns(f,m,length,.043*k,k);
}
function horns(f,m,length,y,k){
  const z=[-.5,-.4,-.25,0,.25,.4,.5].map(v=>v*length);
  f.cast(m.steel,z.map(v=>[0,y+.005*k*(2*v/length)**2,v]),[.0052,.0068,.0087,.0098,.0087,.0068,.0052].map(r=>r*k),14);
}
// 6 3/4 by 1 1/4 inch flange. The horns stand 1 7/8 inches when raised.
export function pullUpCleat(g,m,at,options={}){
  const {raised=false,length=.171}=options,f=fixture(g,at,options),k=length/.171;
  f.put(m.steel,plate(.032*k,length,.004*k));
  if(!raised){
    f.put(m.black,plate(.022*k,length*.86,.0006),[0,.0038*k,0]);
    f.put(m.steel,plate(.0185*k,length*.82,.0022*k,{bevel:.001*k}),[0,.0038*k,0]);
    return;
  }
  for(const s of [-1,1])f.turned(m.steel,[[.0085*k,0],[.0085*k,.044*k]],[0,.003*k,s*.034*k],undefined,16);
  horns(f,m,length*.94,.043*k,k);
}
// U-bolt on an oval backing plate. 3/8 inch bar for a bow or stern eye.
export function towEye(g,m,at,options={}){
  const {bar=.0095,width=.038,reach=.051}=options,f=fixture(g,at,options),r=bar/2;
  f.put(m.steel,plate(.026,width+.042,.005));
  const h=width/2+r,arc=Array.from({length:15},(_,i)=>{
    const a=i*Math.PI/14;return [0,reach-h+h*Math.sin(a),-h*Math.cos(a)];
  });
  f.bar(m.steel,[[0,0,-h],...arc,[0,0,h]],r,14,false);
  for(const s of [-1,1])f.turned(m.steel,[[r*1.9,0],[r*1.9,.004],[r,.007]],[0,.004,s*h],undefined,12);
}
// Forged ring on a round pad, for a lifting bridle.
export function liftingEye(g,m,at,options={}){
  const f=fixture(g,at,options);
  f.turned(m.steel,[[.025,0],[.025,.004],[.014,.008],[.009,.016]],[0,0,0],undefined,24);
  const ring=Array.from({length:29},(_,i)=>[0,.034+.0185*Math.sin(i*Math.PI/14),.0185*Math.cos(i*Math.PI/14)]);
  f.bar(m.steel,ring,.006,12,false);
}
// Skene chock, 4 1/2 inches. The curled horns overlap on a diagonal so a
// line drops in but cannot jump out. `hand` mirrors the opening.
export function skeneChock(g,m,at,options={}){
  const {length=.114,hand=1}=options,f=fixture(g,at,options),k=length/.114;
  f.put(m.steel,plate(.024*k,length,.006*k));
  for(const s of [-1,1]){
    const path=[[0,.004,.044],[0,.016,.043],[.002,.027,.034],[.004,.032,.02],[.005,.031,.006],[.005,.028,-.004]];
    f.cast(m.steel,path.map(([x,y,z])=>[s*hand*x*k,y*k,s*z*k]),[.0085,.0075,.0068,.006,.005,.004].map(r=>r*k),12,{start:false});
    f.screws(m.steel,[[0,.006*k,s*.0515*k]],.0032*k);
  }
}

// --- Rails ---------------------------------------------------------------
export function bentRail(g,m,points,{radius=.0127,bend=.075,sides=20}={}){
  const part=new T.Mesh(sweep(bentPath(points,bend),radius,sides),m.steel);
  part.castShadow=part.receiveShadow=true;g.add(part);
  return part;
}
// 2 5/8 inch welded base. `post` is the direction the tube leaves it, so one
// function serves the 90, 60 and 45 degree castings.
export function railBase(g,m,at,options={}){
  const {post=[0,1,0],radius=.0127,width=.0667,sides=32}=options,f=fixture(g,at,options),r=width/2;
  f.turned(m.steel,[[r,0],[r,.0028],[r*.93,.0045],[radius*1.55,.0075]],[0,0,0],undefined,sides);
  // The post arrives in boat space. Bring it into the frame of the pad.
  const x=f.turn([1,0,0]),y=f.turn([0,1,0]),z=f.turn([0,0,1]),d=vec(post).normalize();
  const local=[d.dot(x),d.dot(y),d.dot(z)];
  f.turned(m.steel,[[radius*1.28,-.004],[radius*1.28,.026],[radius*1.02,.0275]],[0,.004,0],local,Math.ceil(sides*.6));
  f.screws(m.steel,[90,210,330].map(a=>[r*.72*Math.cos(a*rad),.0056,r*.72*Math.sin(a*rad)]));
}
// Welded tee: a short sleeve on the run and a collar around the branch.
export function railTee(g,m,at,{run=[0,0,1],branch=[0,-1,0],radius=.0127,post=radius,scale=1}={}){
  const f=fixture(g,at,{scale});
  const R=radius*1.16,h=radius*1.9;
  f.turned(m.steel,[[radius,-h],[R,-h+.002],[R,h-.002],[radius,h]],[0,0,0],run,20);
  f.turned(m.steel,[[post*1.32,radius*.3],[post*1.22,radius*2.1],[post,radius*2.3]],[0,0,0],branch,20);
}
export function railEnd(g,m,at,{out=[0,0,1],radius=.0127,scale=1}={}){
  fixture(g,at,{scale}).turned(m.steel,[[radius*1.14,-.012],[radius*1.14,0],...[20,40,60,75,90].map(a=>[radius*1.14*Math.cos(a*rad),radius*Math.sin(a*rad)])],[0,0,0],out,20);
}
// One tube from surface to surface with a radius at each end.
export function grabRail(g,m,a,b,{up=[0,1,0],rise=.06,radius=.0111,bend=.035,bases=true}={}){
  const n=vec(up).normalize().multiplyScalar(rise),p=vec(a),q=vec(b);
  bentRail(g,m,[a,p.clone().add(n).toArray(),q.clone().add(n).toArray(),b],{radius,bend,sides:14});
  if(bases)for(const at of [a,b])railBase(g,m,at,{up,ahead:q.clone().sub(p).toArray(),post:up,radius,width:.05,sides:22});
}

// --- Rod storage ---------------------------------------------------------
// The flange lies flat and the tube rakes `angle` degrees from square, with
// its mouth leaning aft. Its opening is therefore a lengthened oval.
export function rodHolder(g,m,at,options={}){
  const {angle=30,flange=[.087,.116]}=options,f=fixture(g,at,options),bore=.0206,long=bore/Math.cos(angle*rad);
  f.put(m.steel,plate(...flange,.004,{bevel:.002,corner:.0435}));
  const oval=(r,y,tilt=0)=>Array.from({length:27},(_,i)=>{
    const a=i*Math.PI/13,z=(long+r)*Math.sin(a);
    return [(bore+r)*Math.cos(a),y+tilt*(z/long),z];
  });
  f.bar(m.steel,oval(.0035,.0065,-.002),.0038,6,false);
  // Dark liner and its rolled edge. Its floor sits just above the flange.
  f.bar(m.black,oval(-.0005,.0085,-.002),.0017,5,false);
  f.put(m.black,plate(2*bore,2*long,.0008,{bevel:.0002,corner:bore}),[0,.0038,0]);
  f.screws(m.steel,[[0,.004,.007-flange[1]/2],[-.034,.004,flange[1]*.27],[.034,.004,flange[1]*.27]]);
}
// Aluminum launcher tube. `axis` points out of the mouth.
export function rocketLauncher(g,m,at,{axis=[0,1,0],length=.25,body=m.gel,radius=.0254,scale=1}={}){
  const f=fixture(g,at,{scale});
  f.turned(body,[[0,0],[radius,0],[radius,length-.014],[radius*1.17,length-.004],[radius*1.17,length],
    [radius*.9,length],[radius*.88,length-.03]],[0,0,0],axis,24);
  f.turned(m.black,[[radius*.89,length-.03],[0,length-.03]],[0,0,0],axis,24);
}

// --- Hull and deck -------------------------------------------------------
// Extrude a D-section rub rail along `path`. `out` gives the outward normal
// at each point. The insert is its own material and both ends are capped.
export function rubRail(g,{body,insert},path,{out,height=.038,depth=.026,caps=true}){
  const h=height/2,p=path.map(vec),n=path.map((_,i)=>vec(typeof out==='function'?out(path[i],i):out[i]).normalize());
  const strips=[
    [body,[[0,h],[.55*depth,h],[.88*depth,.72*h],[depth,.36*h],[.86*depth,.3*h]]],
    [insert,[[.86*depth,.3*h],[1.12*depth,.22*h],[1.22*depth,0],[1.12*depth,-.22*h],[.86*depth,-.3*h]]],
    [body,[[.86*depth,-.3*h],[depth,-.36*h],[.88*depth,-.72*h],[.55*depth,-h],[0,-h]]]
  ];
  const frames=p.map((_,i)=>{
    const t=p[Math.min(p.length-1,i+1)].clone().sub(p[Math.max(0,i-1)]).normalize();
    const o=n[i].clone().addScaledVector(t,-n[i].dot(t)).normalize();
    return {o,t,u:new T.Vector3().crossVectors(o,t).normalize()};
  });
  for(const f of frames)if(f.u.y<0)f.u.negate();
  const at=(i,[d,y])=>p[i].clone().addScaledVector(frames[i].o,d).addScaledVector(frames[i].u,y).toArray();
  // Either winding of the path must face outwards.
  const flip=new T.Vector3().crossVectors(frames[0].t,frames[0].u).dot(frames[0].o)<0;
  function add(m,pos,index){
    const geo=build(pos,pos.map(()=>0),pos.filter((_,i)=>i%3<2),flip?index.reverse():index);
    geo.computeVertexNormals();
    const part=new T.Mesh(geo,m);part.castShadow=part.receiveShadow=true;g.add(part);
  }
  for(const [m,shape] of strips){
    const w=shape.length,pos=[],index=[];
    p.forEach((_,i)=>shape.forEach((s,j)=>{
      pos.push(...at(i,s));
      if(i&&j){const c=i*w+j;index.push(c-w-1,c-w,c,c,c-1,c-w-1)}
    }));
    add(m,pos,index);
  }
  if(!caps)return;
  // Fan each cap from inside the section, which is not quite convex.
  const outline=[[.4*depth,0],...strips[0][1].slice(0,-1),...strips[1][1].slice(1,-1),...strips[2][1].slice(1)];
  for(const i of [0,p.length-1]){
    const index=[];for(let j=1;j<outline.length;j++){
      const k=j===outline.length-1?1:j+1;index.push(0,...(i?[j,k]:[k,j]));
    }
    add(body,outline.flatMap(s=>at(i,s)),index);
  }
}
// Mushroom through-hull. `up` is the outward normal of the hull skin.
export function throughHull(g,m,at,options={}){
  const {bore=.0125,body=m.steel}=options,f=fixture(g,at,options),r=bore*1.9;
  f.turned(body,[[r,0],[r*.98,.003],[bore*1.35,.0065],[bore,.0055],[bore,.002]],[0,0,0],undefined,24);
  f.turned(m.black,[[bore,.002],[0,.002]],[0,0,0],undefined,24);
}
// Cockpit scupper with a rubber flap hinged at the top.
export function scupper(g,m,at,options={}){
  const {bore=.021}=options,f=fixture(g,at,options);
  throughHull(g,m,at,{...options,bore});
  f.put(m.rubber??m.black,plate(bore*2.1,bore*2.2,.003,{corner:bore*.9}),[0,.007,0]);
  f.screws(m.steel,[[-bore*.5,.010,-bore*.8],[bore*.5,.010,-bore*.8]],.003);
}
// The pin runs athwart the fixture. 3 by 1 1/2 inches, open flat.
export function hinge(g,m,at,options={}){
  const {width=.038,length=.076}=options,f=fixture(g,at,options);
  for(const s of [-1,1]){
    f.put(m.steel,plate(width,length/2-.003,.0028,{bevel:.001,corner:.006,arc:3}),[0,0,s*length/4]);
    f.screws(m.steel,[-1,1].map(e=>[e*width*.27,.0028,s*length*.32]),.0034);
  }
  f.bar(m.steel,[[-width/2,.0035,0],[width/2,.0035,0]],.0042,12);
}
// 2 inch round lift ring, recessed.
export function latch(g,m,at,options={}){
  const f=fixture(g,at,options),r=.026;
  f.turned(m.steel,[[r,0],[r,.0016],[r*.94,.003],[r*.8,.003],[r*.78,.0012]],[0,0,0],undefined,28);
  f.turned(m.black,[[r*.78,.0012],[0,.0012]],[0,0,0],undefined,28);
  const ring=Array.from({length:21},(_,i)=>[r*.6*Math.cos(i*Math.PI/10),.0032,r*.6*Math.sin(i*Math.PI/10)]);
  f.bar(m.steel,ring,.0021,8,false);
  f.bar(m.steel,[[-r*.62,.0028,-r*.32],[r*.62,.0028,-r*.32]],.003,10);
}
// Screw-out inspection plate, 5 inch opening, with two key slots.
export function deckPlate(g,m,at,options={}){
  const {bore=.0635,body=m.gel}=options,f=fixture(g,at,options),r=bore*1.28;
  f.turned(body,[[r,0],[r,.0025],[r*.96,.0045],[bore*1.03,.0045],[bore*1.02,.002]],[0,0,0],undefined,24);
  f.turned(m.black,[[bore*1.02,.0021],[bore*.99,.0021]],[0,0,0],undefined,24);
  f.turned(body,[[bore*.99,.002],[bore*.985,.0042],[bore*.85,.0042],[bore*.83,.003],[0,.003]],[0,0,0],undefined,24);
  for(const s of [-1,1])f.put(m.black,plate(.007,.016,.0006,{bevel:.0002}),[s*bore*.5,.003,0]);
}
// 1 1/2 inch hose fill, 3 1/2 inch flange, chained cap with a key slot.
export function fuelFill(g,m,at,options={}){
  const f=fixture(g,at,options),r=.0445;
  f.turned(m.steel,[[r,0],[r,.002],[r*.93,.0045],[r*.68,.0055],[r*.66,.004]],[0,0,0],undefined,32);
  f.turned(m.steel,[[r*.63,.004],[r*.62,.0085],[r*.56,.0095],[0,.0095]],[0,0,0],undefined,28);
  f.put(m.black,plate(.005,.026,.0006,{bevel:.0002}),[0,.0094,0]);
  f.screws(m.steel,[30,150,270].map(a=>[r*.82*Math.cos(a*rad),.0048,r*.82*Math.sin(a*rad)]),.0035);
}
// Tank vent with a hooded mouth. `up` is outward and `ahead` faces the bow.
export function fuelVent(g,m,at,options={}){
  const f=fixture(g,at,options);
  f.turned(m.steel,[[.019,0],[.019,.003],[.014,.006],[.0125,.017],[.0105,.0205],[.006,.0225],[0,.023]],[0,0,0],undefined,24);
  f.put(m.black,plate(.013,.006,.0008,{bevel:.0002}),[0,.011,.0131],[0,0,1]);
}
// Extruded edging along a windscreen, with screws every `pitch` metres.
export function screenTrim(g,m,path,{radius=.006,pitch=.16,body=m.steel,out=[0,0,-1]}={}){
  const part=new T.Mesh(sweep(path,radius,10),body);
  part.castShadow=part.receiveShadow=true;g.add(part);
  const n=vec(out).normalize();let run=pitch/2;
  for(let i=1;i<path.length;i++){
    const a=vec(path[i-1]),b=vec(path[i]),d=a.distanceTo(b);
    for(;run<=d;run+=pitch)fixture(g,a.clone().lerp(b,run/d).addScaledVector(n,radius*.9)).screws(m.steel,[[0,0,0]],.0035,[0,0,0],n.toArray());
    run-=d;
  }
}

// --- Lights --------------------------------------------------------------
// Sectors follow Rule 21: each side light covers 112.5 degrees, from dead
// ahead to 22.5 degrees abaft the beam. A white light on a boat this size
// shows all round. `axis` bisects the sector in the boat's horizontal plane
// and `arc` is the half-angle. An arc of pi has no sector at all.
// Side lights toe in, as real ones do, so both show from ahead. They fade over
// a wider angle than the 3 degrees of a real cutoff. Up close the two lamps of
// a wide bow would otherwise both go dark, and one would snap to the other.
export const sideArc=56.25*rad,fadeArc=3*rad,sideFade=10*rad,toeIn=4*rad;
const wide=Math.PI;
function lamp(f,kind,at,color,size,axis,arc){
  return {kind,at:f.point(at).toArray(),color,size,axis:arc===wide?[0,0,0]:f.turn(axis).toArray(),arc};
}
const bearing=a=>[Math.sin(a),0,-Math.cos(a)];
// Cosines where a sector starts to show and reaches full strength.
export const lampCut=({arc,kind})=>arc>=wide?[-2,-1.5]:
  [Math.cos(arc+(kind==='port'||kind==='starboard'?sideFade:fadeArc)),Math.cos(arc)];
// Brightness toward an eye in boat space. night.js does the same in a shader.
export function shows(light,eye){
  if(light.arc>=wide)return 1;
  const d=vec(eye).sub(vec(light.at)),a=vec(light.axis);
  if(light.kind!=='flood'){d.y=0;a.y=0}
  const [from,to]=lampCut(light);
  return T.MathUtils.smoothstep(d.normalize().dot(a.normalize()),from,to);
}
// Lamp records for a boat that builds its own fixtures. White shows all round,
// or in a sector of `arc` about the bow or, with `aft`, the stern.
export function sideLamps([x,y,z],size=.8,reach=0){
  return [-1,1].map(s=>{
    const [bx,,bz]=bearing(s*sideArc);
    return {kind:s<0?'port':'starboard',at:[s*x+bx*reach,y,z+bz*reach],color:s<0?lampColors.port:lampColors.starboard,
      size,axis:bearing(s*(sideArc-toeIn)),arc:sideArc};
  });
}
export const whiteLamp=(at,size=.85,arc=wide,aft=false,color=lampColors.white)=>
  ({kind:'white',at,color,size,axis:arc===wide?[0,0,0]:[0,0,aft?1:-1],arc});
// Boats other than the player's list their lamps here as they are built, some
// long after the trip starts. night.js draws the glare. `boat` holds the T-top.
// While userData.anchored is set, only the white lamps burn.
const lit=[];
let drawGlare;
export function showLamps(part,lights,boat=part){
  const entry={part,boat,lights:lights.toSorted((a,b)=>(b.kind==='white')-(a.kind==='white'))};
  lit.push(entry);
  drawGlare?.(entry);
}
export function onLamps(draw){drawGlare=draw;lit.forEach(draw)}
// A curved strip of lens between two bearings. Rows are [radius, height].
function lensBand(rows,from,to,color,steps=12){
  const c=new T.Color(color),pos=[],nor=[],uv=[],colors=[],index=[],w=rows.length;
  for(let i=0;i<=steps;i++){
    const [x,,z]=bearing(from+(to-from)*i/steps);
    rows.forEach(([r,y],j)=>{
      const a=rows[Math.max(0,j-1)],b=rows[Math.min(w-1,j+1)],l=Math.hypot(b[0]-a[0],b[1]-a[1]);
      pos.push(x*r,y,z*r);nor.push(x*(b[1]-a[1])/l,-(b[0]-a[0])/l,z*(b[1]-a[1])/l);
      uv.push(i/steps,j/(w-1));colors.push(c.r,c.g,c.b);
      if(i&&j){const n=i*w+j;index.push(n-w-1,n,n-1,n,n-w-1,n-w)}
    });
  }
  const geo=build(pos,nor,uv,index);
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return geo;
}
const side=112.5*rad;
// 'teardrop' is the low chrome casting of the 1990s, 'dome' the ball-topped
// light with a chock on each side that Whaler calls classic. Both by eye.
export function comboBowLight(g,m,at,options={}){
  const {style='teardrop'}=options,f=fixture(g,at,options),dome=style==='dome';
  const r=dome?.034:.029,y=dome?.026:.013,h=dome?.024:.027;
  if(dome){
    f.put(m.steel,plate(.15,.082,.008,{corner:.022,arc:3}),[0,0,.004]);
    f.turned(m.steel,[[.047,.007],[.043,.017],[.036,y]],[0,0,0],undefined,26);
    // A rolled lip under half an ellipsoid.
    const cap=[0,18,37,55,73,90].map(t=>[r*1.27*Math.cos(t*rad),y+h+.012+.039*Math.sin(t*rad)]);
    f.turned(m.steel,[[r*.93,y+h],[r*1.2,y+h],[r*1.255,y+h+.005],...cap],[0,0,0],undefined,28);
    for(const s of [-1,1])f.cast(m.steel,[[s*.066,.004,.022],[s*.067,.02,.018],[s*.064,.03,.002],[s*.058,.031,-.016],[s*.052,.026,-.027]],
      [.008,.0075,.007,.006,.005],8,{start:false});
    f.screws(m.steel,[[-.06,.008,.034],[.06,.008,.034]]);
  }else{
    f.put(m.steel,plate(.07,.142,.006,{bevel:.003}),[0,0,.032]);
    // The casting falls away in a long tail behind the lens.
    const tail=[0,.25,.5,.75,1].map(t=>[0,.0055,.004+t*.09]);
    f.cast(m.steel,tail,[.033,.031,.025,.016,.005],18,{start:false});
    f.turned(m.steel,[[.034,.004],[.032,y]],[0,0,0],undefined,30);
    f.turned(m.steel,[[r*.95,y+h],[r*1.1,y+h],[r*1.1,y+h+.003],...[25,50,70,90].map(t=>[r*1.1*Math.cos(t*rad),y+h+.003+.012*Math.sin(t*rad)])],[0,0,0],undefined,30);
    f.screws(m.steel,[[0,.0125,.088]]);
  }
  // Chrome closes the 135 degrees astern, so neither color leaks aft.
  f.put(m.steel,plainColor(lensBand([[r,y],[r,y+h]],side,2*Math.PI-side,0xffffff,6)));
  f.put(lens,lensBand([[r,y],[r*1.06,y+h/2],[r,y+h]],-side,0,pigments.port));
  f.put(lens,lensBand([[r,y],[r*1.06,y+h/2],[r,y+h]],0,side,pigments.starboard));
  return ['port','starboard'].map((kind,i)=>{
    const s=i?1:-1,[x,,z]=bearing(s*sideArc);
    return lamp(f,kind,[x*r*1.1,y+h/2,z*r*1.1],lampColors[kind],.8,bearing(s*(sideArc-toeIn)),sideArc);
  });
}
function plainColor(geo){geo.deleteAttribute('color');return geo}
// One flush side light. `up` is the outward normal of the hull or console
// side and `ahead` still faces the bow. The shield stops it crossing the bow.
export function sideLight(g,m,at,options={}){
  const {kind='port'}=options,f=fixture(g,at,options);
  f.put(m.steel,plate(.044,.098,.005,{corner:.018}));
  const strip=[[-.031,.004],[-.026,.013],[0,.017],[.026,.013],[.031,.004]],w=.013;
  const c=new T.Color(pigments[kind]),pos=[],colors=[],index=[],uv=[];
  strip.forEach(([z,y],i)=>[-w,-w*.6,w*.6,w].forEach((x,j)=>{
    pos.push(x,j===0||j===3?.004:y,z);colors.push(c.r,c.g,c.b);uv.push(j/3,i/4);
    if(i&&j){const n=i*4+j;index.push(n-5,n-1,n,n,n-4,n-5)}
  }));
  const geo=build(pos,pos.map(()=>0),uv,index);geo.computeVertexNormals();
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  f.put(lens,geo);
  f.screws(m.steel,[[0,.005,-.041],[0,.005,.041]],.0034);
  const s=kind==='port'?-1:1;
  // The sector belongs to the boat, whatever the flare of the panel.
  const boat=fixture(g,f.point([0,.018,0]).toArray());
  return [lamp(boat,kind,[0,0,0],lampColors[kind],.8,bearing(s*(sideArc-toeIn)),sideArc)];
}
// Removable all-round white on a plug-in pole. `lean` tilts it aft. Pass the
// boat's own white as `glass` to spare a draw where no colored lens is near.
export function allRoundLight(g,m,at,options={}){
  const {height=1.07,lean=0,base=true,glass=lens}=options,f=fixture(g,at,options),a=lean*rad;
  const axis=[0,Math.cos(a),Math.sin(a)],on=d=>axis.map(v=>v*d);
  if(base){
    f.put(m.black,plate(.041,.095,.006));
    f.turned(m.black,[[.0165,0],[.0155,.028],[.0125,.03]],[0,.004,0],axis,20);
    f.screws(m.steel,[[0,.006,-.038],[0,.006,.038]]);
  }
  f.bar(m.steel,[on(.01),on(height-.05)],.0095,16);
  f.turned(m.black,[[.0095,-.064],[.017,-.056],[.0185,-.044],[.0185,-.04]],on(height),axis,24);
  // The lens encircles the lamp. A small cap keeps glare out of the helm.
  const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(...axis));
  const globe=lensBand([[.017,-.04],[.0195,-.026],[.0195,-.012],[.0175,-.004]],0,2*Math.PI,pigments.white,24).applyQuaternion(q);
  f.put(glass,glass===lens?globe:plainColor(globe),on(height));
  f.turned(m.steel,[[.018,-.004],[.019,-.001],[.017,.003],[.0125,.0065],[.0065,.0085],[0,.009]],on(height),axis,24);
  return [lamp(f,'white',on(height-.02),lampColors.white,.85,[0,1,0],wide)];
}
// Rectangular deck flood under a T-top. `aim` is the beam in boat space.
export function spreaderLight(g,m,at,options={}){
  const {aim=[0,-.9,.44],body=m.gel}=options,d=vec(aim).normalize().toArray();
  const f=fixture(g,at,{...options,up:d,ahead:Math.abs(d[1])>.98?[0,0,-1]:[0,1,0]});
  f.put(body,plate(.118,.07,.034,{bevel:.005,corner:.012}),[0,-.012,0]);
  f.put(m.black,plate(.104,.056,.0012,{bevel:.0004,corner:.008}),[0,.0218,0]);
  f.put(lens,tint(plate(.094,.046,.003,{bevel:.001,corner:.006}),pigments.white),[0,.022,0]);
  f.bar(m.steel,[[-.062,0,0],[-.062,-.034,0],[.062,-.034,0],[.062,0,0]],.004,6);
  return [{...lamp(f,'flood',[0,.027,0],lampColors.deck,.7,[0,1,0],65*rad),axis:d}];
}
// Low round lamp on an inner face. `up` is the outward normal of the liner.
export function courtesyLight(g,m,at,options={}){
  const f=fixture(g,at,options);
  f.turned(m.steel,[[.024,0],[.023,.003],[.017,.005],[.016,.003]],[0,0,0],undefined,28);
  f.put(lens,tint(plate(.032,.032,.003,{bevel:.001}),pigments.white),[0,.002,0]);
  return [lamp(f,'flood',[0,.007,0],lampColors.courtesy,.16,[0,1,0],75*rad)];
}
function tint(geo,color){
  const c=new T.Color(color),n=geo.attributes.position.count;
  geo.setAttribute('color',new T.Float32BufferAttribute(Array.from({length:n},()=>[c.r,c.g,c.b]).flat(),3));
  return geo;
}
