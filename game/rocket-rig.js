// The rocket motor as an object: an offset pipe smoker for a chamber, a
// potato gun for a torch, propane and nitrous bottles on a welded frame.
// Loaded by rocket.js only. Meters, bow at -z. The motor hangs from its
// nozzle lip, tipped so the push points down toward the hull's balance.
import * as T from 'three';
import {randomSeed} from './math.js';
import {DECK_DETAIL} from './mirror.js';
import {fixedParts} from './placement.js';
import {batch,box,compactParts,mesh,rod,pipe,surface,paint,finish} from './shapes.js';
import {boats} from './boats.js';
import {size} from './rocket-engine.js';

export const LIP=[0,1.5,2.72],TIP=-.087;
const two={side:T.DoubleSide};

// Three scans, for paint over rust, tank paint and bare rust. Everything
// else is plain color and shares one draw.
const arriving=[];
function scan(name,repeat,more){
  const load=(kind,color)=>{
    if(typeof document==='undefined')return null;
    let map;
    arriving.push(new Promise(done=>{map=new T.TextureLoader().load(new URL('./rocket/'+name+kind+'.webp',import.meta.url).href,done,undefined,done)}));
    map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.setScalar(repeat);map.anisotropy=4;
    if(color)map.colorSpace=T.SRGBColorSpace;
    return map;
  };
  const orm=load('-orm');
  return finish(0xffffff,1,1,{map:load('',true),normalMap:load('-normal'),roughnessMap:orm,metalnessMap:orm,...two,...more});
}
// Straw, purple and blue: the oxide colors steel keeps after it has been hot.
const heatTint=()=>paint(8,256,(c,w,h)=>{
  const g=c.createLinearGradient(0,0,0,h);
  for(const [t,color] of [[0,'#5e5a57'],[.16,'#6d6a6c'],[.3,'#4f5f7d'],[.42,'#4b4a78'],[.52,'#7a4a5c'],[.63,'#a07b45'],[.78,'#a39a86'],[1,'#8f8f8d']])g.addColorStop(t,color);
  c.fillStyle=g;c.fillRect(0,0,w,h);
  const roll=randomSeed(31);
  for(let i=0;i<70;i++){c.fillStyle=i%2?'#0000000d':'#ffffff0c';c.fillRect(0,roll()*h,w,1+roll()*3)}
});
// Four faces on one sheet, so the gauges are a single draw.
const faces=[[1000,'°F',750],[160,'psi',130],[300,'psi',250],[1500,'psi',1200]];
const dials=()=>paint(512,512,c=>{
  faces.forEach(([top,unit,red],at)=>{
    c.save();c.translate(at%2*256,at>1?256:0);
    c.fillStyle='#e9e6da';c.fillRect(0,0,256,256);c.translate(128,128);
    c.lineWidth=9;c.strokeStyle='#b3291f';
    const sweep=k=>Math.PI*(.75+1.5*k);
    c.beginPath();c.arc(0,0,99,sweep(red/top),sweep(1));c.stroke();
    c.fillStyle=c.strokeStyle='#191816';c.textAlign='center';c.textBaseline='middle';c.font='bold 23px Arial';
    for(let i=0;i<=40;i++){
      const a=sweep(i/40),q=i%8?104:92;
      c.lineWidth=i%8?2:5;c.beginPath();c.moveTo(Math.cos(a)*q,Math.sin(a)*q);c.lineTo(Math.cos(a)*113,Math.sin(a)*113);c.stroke();
      if(i%8===0)c.fillText(String(Math.round(top*i/40)),Math.cos(a)*68,Math.sin(a)*68);
    }
    c.font='17px Arial';c.fillText(unit,0,44);
    c.fillStyle='#6b51300f';for(let i=0;i<9;i++)c.fillRect(-128,-120+i*27,256,9);
    c.restore();
  });
});

// Real pieces have crisp edges and one texture scale. Turned parts split
// where the profile bends sharply, and texture runs in meters.
function turn(g,m,rows,at=[0,0,0],dir='z',n=24){
  const place=(z,q,a)=>{
    const c=q*Math.cos(a),s=q*Math.sin(a);
    return dir==='z'?[at[0]+c,at[1]+s,at[2]+z]:dir==='y'?[at[0]+s,at[1]+z,at[2]+c]:[at[0]+z,at[1]+c,at[2]+s];
  };
  const widest=Math.max(...rows.map(p=>p[1]));
  let from=0,along=0;
  const heading=i=>Math.atan2(rows[i+1][1]-rows[i][1],rows[i+1][0]-rows[i][0]);
  for(let i=1;i<rows.length;i++){
    if(i<rows.length-1&&Math.abs(Math.atan2(Math.sin(heading(i)-heading(i-1)),Math.cos(heading(i)-heading(i-1))))<.45)continue;
    const part=rows.slice(from,i+1);
    const skin=surface(g,m,part.map(([z,q])=>Array.from({length:n+1},(_,k)=>place(z,q,k/n*Math.PI*2))),true);
    const uv=skin.geometry.attributes.uv,norm=skin.geometry.attributes.normal;
    part.forEach(([z,q],j)=>{
      if(j)along+=Math.hypot(z-part[j-1][0],q-part[j-1][1]);
      for(let k=0;k<=n;k++)uv.setXY(j*(n+1)+k,k/n*Math.PI*2*widest,along);
      // Close the seam in the shading.
      const a=j*(n+1),b=a+n,v=new T.Vector3().fromBufferAttribute(norm,a).add(new T.Vector3().fromBufferAttribute(norm,b)).normalize();
      norm.setXYZ(a,...v);norm.setXYZ(b,...v);
    });
    from=i;
  }
}
function scaled(part,u,v){
  const uv=part.geometry.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*u,uv.getY(i)*v);
  return part;
}
const plate=(g,m,x,y,z,w,h,l)=>scaled(box(g,m,x,y,z,w,h,l),Math.max(w,l),Math.max(h,.08));
// Angle iron between two points, with its legs turned about the length.
function angle(g,m,a,b,w=.05,spin=0){
  const p=new T.Vector3(...a),q=new T.Vector3(...b),d=q.clone().sub(p),length=d.length();
  const turnTo=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),spin));
  const mid=p.add(q).multiplyScalar(.5);
  for(const [x,z,wide,deep] of [[w/2,0,w,.006],[0,w/2,.006,w]]){
    const leg=scaled(mesh(g,new T.BoxGeometry(wide,length,deep),m),w,length);
    leg.quaternion.copy(turnTo);leg.position.copy(new T.Vector3(x,0,z).applyQuaternion(turnTo).add(mid));
  }
}
// A hand-laid weld is a row of ripples. Three sides are enough at this size.
function weld(g,m,path,r=.007){
  const line=new T.CatmullRomCurve3(path.map(p=>new T.Vector3(...p))),n=Math.min(72,Math.ceil(line.getLength()/.016));
  const geo=new T.TubeGeometry(line,n,r,3,false),p=geo.attributes.position,c=new T.Vector3(),v=new T.Vector3();
  for(let i=0;i<=n;i++){
    line.getPointAt(i/n,c);
    for(let k=0;k<4;k++){v.fromBufferAttribute(p,i*4+k).sub(c).multiplyScalar(i%2?1.1:.75).add(c);p.setXYZ(i*4+k,...v)}
  }
  geo.computeVertexNormals();
  return mesh(g,geo,m);
}
const circle=(z,q,at=[0,0],n=18)=>Array.from({length:n+1},(_,i)=>[at[0]+q*Math.cos(i/n*Math.PI*2),at[1]+q*Math.sin(i/n*Math.PI*2),z]);
function bolts(g,m,z,q,n,at=[0,0],long=.03){
  for(let i=0;i<n;i++){
    const a=(i+.5)/n*Math.PI*2,x=at[0]+q*Math.cos(a),y=at[1]+q*Math.sin(a);
    rod(g,m,[x,y,z-long*.65],[x,y,z+long*.65],.0125,.0125,5);
  }
}
function hose(g,m,brass,path,r){
  pipe(g,m,path,r,path.length*6,false,7);
  const end=(a,b)=>{
    const d=new T.Vector3(...b).sub(new T.Vector3(...a)).normalize().multiplyScalar(.05);
    rod(g,brass,a,[a[0]+d.x,a[1]+d.y,a[2]+d.z],r*1.35,r*1.35,6);
  };
  end(path[0],path[1]);end(path.at(-1),path.at(-2));
}

/**
 * Builds the motor on the 17 and returns what the simulation moves. It is a
 * long job, so it stops for a frame between stages, and stays hidden.
 */
export async function rocketRig(model,pause=()=>{}){
  const g=new T.Group();g.name='Rocket rig';g.visible=false;model.add(g);
  const pit=scan('pit',1.5),tank=scan('tank',1.7,{vertexColors:true}),rusty=scan('rust',2.4);
  // The nitrous bottles are the same scan under blue paint.
  const cylinder=tank.clone(),white=new T.Color(0xffffff),blue=new T.Color(0x6f8fae);
  const plain=(color,rough,metal=0)=>finish(color,rough,metal,two);
  const steel=plain(0x24282d,.36,.72),bead=plain(0x5b5550,.45,.7),bolt=plain(0x9a9c9b,.42,.75),brass=plain(0xb58d46,.32,.85),dark=plain(0x1b1a19,.75,.1);
  const rubber=plain(0x181818,.82),braided=plain(0x9fa3a4,.45,.7),pvc=plain(0xe9e8e1,.38),primer=plain(0x5b3a78,.6);
  const red=plain(0xa3231a,.45),strap=plain(0xc8641c,.85),wood=plain(0x9a7a52,.9);
  const dialed=finish(0xffffff,.35,0,{map:dials()}),hot=finish(0xffffff,.38,.75,{map:heatTint(),...two});
  hot.emissive=new T.Color(0,0,0);

  // A stand on the sole that lifts the cooler to the height of the old seat.
  {
    const {at:[x,y,z]}=boats['17r'].cooler,sole=.306;
    box(g,wood,x,y-.012,z,.86,.024,.47,.004);
    for(const s of [-1,1]){
      box(g,wood,x+s*.37,(sole+y-.024)/2,z,.045,y-.024-sole,.45,.004);
      for(const d of [-.19,.19])rod(g,bolt,[x+s*.37,y-.002,z+d],[x+s*.37,y+.003,z+d],.011,.011,6);
    }
  }
  // The motor, drawn from the lip forward along its own axis.
  const motor=new T.Group();motor.name='Rocket motor';motor.position.fromArray(LIP);motor.rotation.x=TIP;g.add(motor);
  const lip=size.exit/2,throat=size.throat/2,r=size.chamber/2,back=-.34,front=back-.92;
  // The converging end is a pipe cap. A water jacket hides the throat.
  turn(motor,steel,[[-.13,throat+.012],[-.17,.085],[-.2,.12],[-.235,.155],[-.28,.18],[back,r]]);
  turn(motor,steel,[[-.215,.128],[-.2,.108],[-.115,.108],[-.1,.09],[-.1,.066]]);
  weld(motor,bead,circle(-.21,.128));weld(motor,bead,circle(-.1,.0685),.005);weld(motor,bead,circle(back,r+.002),.009);
  // Cook chamber: quarter-inch pipe, still in its stove paint.
  turn(motor,pit,[[front,r],[back,r]]);
  turn(motor,rusty,[[front-.012,r+.05],[front+.012,r+.05]]);turn(motor,rusty,[[front+.012,r+.05],[front+.012,r]]);
  turn(motor,rusty,[[front-.014,r+.05],[front-.038,r+.05]]);turn(motor,rusty,[[front-.038,r+.05],[front-.038,0]]);
  bolts(motor,bolt,front-.013,r+.026,16);
  weld(motor,bead,circle(front+.016,r+.004));
  // The lid is welded shut under two strongbacks. Its spring handle and
  // thermometer stayed on.
  const on=(a,q,z)=>[q*Math.cos(a),q*Math.sin(a),z],arc=(a,b,q,z,n=8)=>Array.from({length:n+1},(_,i)=>on(a+(b-a)*i/n,q,z));
  const lid=[1.75,3.05],z0=front+.2,z1=back-.16;
  surface(motor,pit,[arc(...lid,r+.007,z0),arc(...lid,r+.007,z1)]);
  weld(motor,bead,[...arc(...lid,r+.006,z0),...arc(lid[1],lid[0],r+.006,z1),on(lid[0],r+.006,z0)],.006);
  for(const z of [z0+.09,z1-.09]){
    surface(motor,rusty,[arc(lid[0]-.16,lid[1]+.16,r+.018,z-.022,10),arc(lid[0]-.16,lid[1]+.16,r+.018,z+.022,10)]);
    for(const a of [lid[0]-.1,lid[1]+.1])rod(motor,bolt,on(a,r,z),on(a,r+.04,z),.011,.011,6);
  }
  {
    const a=2.72,mid=(z0+z1)/2,coil=[];
    for(const z of [mid-.1,mid+.1])rod(motor,bolt,on(a,r,z),on(a,r+.075,z),.007,.007,6);
    for(let i=0;i<=102;i++){const w=i/102*Math.PI*2*17,q=r+.075+.016*Math.cos(w);coil.push(on(a+.016*Math.sin(w)/r,q,mid-.1+.2*i/102))}
    pipe(motor,bolt,coil,.0035,102,false,3);
  }
  // Stack, cut short and closed with a rupture disc.
  turn(motor,pit,[[r-.02,.047],[r+.2,.047]],[0,0,back-.13],'y',20);
  turn(motor,rusty,[[r+.2,.047],[r+.2,.085],[r+.212,.085],[r+.216,.085],[r+.228,.085],[r+.228,.03]],[0,0,back-.13],'y',20);
  for(let i=0;i<6;i++){const a=i/6*Math.PI*2;rod(motor,bolt,[.067*Math.cos(a),r+.185,back-.13+.067*Math.sin(a)],[.067*Math.cos(a),r+.245,back-.13+.067*Math.sin(a)],.0075,.0075,6)}
  weld(motor,bead,Array.from({length:17},(_,i)=>{const a=i/16*Math.PI*2,x=.05*Math.cos(a);return [x,Math.sqrt(r*r-x*x)+.004,back-.13+.05*Math.sin(a)]}),.006);
  await pause();
  // The offset firebox hangs low on the front. Propellant meets here.
  const fire=[0,-.075],fr=.15,ff=front-.4;
  turn(motor,pit,[[ff,fr],[front-.038,fr]],[...fire,0]);weld(motor,bead,circle(front-.044,fr+.002,fire));
  turn(motor,rusty,[[ff+.012,fr],[ff+.012,fr+.035],[ff-.014,fr+.035],[ff-.014,0]],[...fire,0]);bolts(motor,bolt,ff,fr+.02,10,fire,.026);
  for(const [x,y] of [[-.06,.03],[.06,.03],[0,-.06]])rod(motor,bolt,[x,fire[1]+y,ff-.05],[x,fire[1]+y,ff],.022,.022,6);
  // A potato gun lights it: PVC barrel into the firebox, screw cap aft.
  const gx=-.33,gy=.0,elbow=ff+.17;
  rod(motor,pvc,[-.13,gy,elbow],[gx+.03,gy,elbow],.026,.026,20);
  pipe(motor,pvc,[[gx+.035,gy,elbow],[gx+.012,gy,elbow+.006],[gx,gy,elbow+.03],[gx,gy,elbow+.06]],.034,8,false,14);
  turn(motor,pvc,[[elbow+.05,.026],[elbow+.2,.026],[elbow+.2,.034],[elbow+.235,.036],[elbow+.265,.056],[elbow+.31,.056],[elbow+.31,.051],[elbow+.55,.051],[elbow+.55,.059],[elbow+.625,.059]],[gx,gy,0],'z',24);
  turn(motor,pvc,[[elbow+.625,.057],[elbow+.65,.057],[elbow+.65,.022],[elbow+.675,.022],[elbow+.675,0]],[gx,gy,0],'z',24);
  for(const [z,q] of [[elbow+.192,.0268],[elbow+.317,.0518],[elbow+.543,.0518]])turn(motor,primer,[[z-.007,q],[z+.007,q]],[gx,gy,0],'z',24);
  rod(motor,red,[gx-.05,gy+.02,elbow+.44],[gx-.085,gy+.033,elbow+.44],.013,.013,12);rod(motor,dark,[gx-.045,gy+.018,elbow+.44],[gx-.062,gy+.024,elbow+.44],.019,.019,12);
  pipe(motor,dark,[[gx-.05,gy+.02,elbow+.42],[gx-.04,gy+.1,elbow+.33],[gx+.04,gy+.07,elbow+.12],[-.17,gy+.03,elbow]],.0035,24,false,5);
  for(const z of [elbow+.36,elbow+.5])pipe(motor,bolt,circle(z,.0535,[gx,gy],14).slice(0,-1),.0035,14,true,3);
  plate(motor,rusty,gx+.09,gy-.01,elbow+.43,.11,.006,.05);
  // Thermometer on the lid, looking out to port.
  const watch=new T.Group();watch.position.set(...on(2.36,r+.03,(z0+z1)/2+.04));watch.rotation.set(-Math.PI/2,0,0);
  watch.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),new T.Vector3(Math.cos(2.36),Math.sin(2.36),0));motor.add(watch);
  rod(watch,bolt,[0,0,-.03],[0,0,.004],.044,.044,24);
  const needles=[];
  function gauge(parent,x,y,z,q,at){
    const face=mesh(parent,new T.CircleGeometry(q,20),dialed,x,y,z),uv=face.geometry.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,(at%2+uv.getX(i))/2,(at>1?0:.5)+uv.getY(i)/2);
    const pin=new T.Object3D();pin.position.set(x,y,z+.002);parent.add(pin);
    needles[at]={pin,q,top:faces[at][0]};
  }
  gauge(watch,0,0,.005,.04,0);

  await pause();
  // Lugs under the barrel carry the push into the frame.
  const world=(x,y,z)=>new T.Vector3(x,y,z).applyEuler(motor.rotation).add(motor.position).toArray();
  for(const z of [back-.14,front+.14]){
    const [,cy,cz]=world(0,0,z),low=cy-r*.72;
    for(const s of [-1,1]){
      angle(g,rusty,[s*.72,.64,cz+(z>front+.3?.02:-.05)],[s*.2,low,cz],.05,s>0?Math.PI:0);
      plate(g,steel,s*.72,.645,cz+(z>front+.3?.02:-.05),.13,.01,.13);
      for(const [dx,dz] of [[-.045,-.045],[.045,.045],[-.045,.045],[.045,-.045]])rod(g,bolt,[s*.72+dx,.64,cz+(z>front+.3?.02:-.05)+dz],[s*.72+dx,.667,cz+(z>front+.3?.02:-.05)+dz],.009,.009,6);
    }
    angle(g,rusty,[-.27,low,cz],[.27,low,cz],.05,Math.PI/2);
    angle(g,rusty,[-.5,.92,cz],[.5,.92,cz],.045,Math.PI/2);
    // U-bolt over the pipe.
    pipe(g,bolt,Array.from({length:13},(_,i)=>{const a=-.55+i/12*(Math.PI+1.1);return [(r+.009)*Math.cos(a),cy+(r+.009)*Math.sin(a),cz]}),.0065,16,false,4);
  }
  for(const s of [-1,1])angle(g,rusty,[s*.72,.66,1.42],world(s*.17,-r*.75,back-.12),.045,s>0?Math.PI:0);

  // Two nitrous bottles lie nose down so liquid sits at the valve.
  for(const x of [-.135,.115]){
    const lie=new T.Group();lie.position.set(x,1.055,2.38);lie.rotation.x=-.05;g.add(lie);
    turn(lie,cylinder,[[0,0],[.0,.06],[-.012,.085],[-.05,.108],[-1.02,.108],[-1.08,.098],[-1.13,.07],[-1.16,.036]],[0,0,0],'z',22);
    turn(lie,rusty,[[-1.15,.04],[-1.185,.04]],[0,0,0],'z',18);
    rod(lie,brass,[0,0,-1.18],[0,0,-1.25],.02,.018,8);rod(lie,brass,[0,-.03,-1.235],[0,.045,-1.235],.013,.013,8);
    turn(lie,dark,[[.045,.0],[.045,.034],[.062,.034],[.062,0]],[0,0,-1.235],'y',12);
  }
  for(const z of [1.55,2.15]){
    pipe(g,strap,[[-.27,.95,z],[-.25,1.1,z],[-.135,1.175,z],[-.01,1.15,z],[.115,1.17,z],[.235,1.09,z],[.25,.95,z]],.009,16,false,3);
    plate(g,bolt,-.01,1.165,z,.07,.03,.055);
  }
  // Barbecue tanks. The working one is upside down, because an ordinary
  // tank has no dip tube and the engine wants liquid.
  function bbq(x,y,z,flip){
    const t=new T.Group();t.position.set(x,y+(flip?.46:0),z);t.rotation.x=flip?Math.PI:0;t.rotation.y=.5;g.add(t);
    turn(t,tank,[[0,.108],[.045,.108]],[0,0,0],'y',22);
    turn(t,tank,[[.03,.0],[.032,.06],[.045,.105],[.075,.138],[.115,.153],[.2,.155],[.292,.153],[.33,.138],[.358,.105],[.37,.06],[.372,0]],[0,0,0],'y',24);
    turn(t,tank,[[.197,.158],[.215,.158]],[0,0,0],'y',24);
    const ring=(h,a,b)=>Array.from({length:17},(_,i)=>{const w=a+(b-a)*i/16;return [.1*Math.sin(w),h,.1*Math.cos(w)]});
    surface(t,tank,[ring(.355,.55,5.75),ring(.455,.55,5.75)]);surface(t,tank,[ring(.435,-.56,.56),ring(.455,-.56,.56)]);
    rod(t,brass,[0,.37,0],[0,.415,0],.019,.019,8);rod(t,brass,[0,.4,0],[0,.4,.06],.014,.014,8);
    turn(t,dark,[[.42,0],[.42,.026],[.445,.022],[.445,0]],[0,0,0],'y',5);
  }
  bbq(-.5,.955,1.62,true);bbq(-.5,.955,2.03,false);
  plate(g,rusty,-.5,.945,1.83,.36,.006,.8);
  for(const [z] of [[1.62],[2.03]])pipe(g,strap,Array.from({length:14},(_,i)=>{const a=i/14*Math.PI*2;return [-.5+.163*Math.cos(a),1.19,z+.163*Math.sin(a)]}),.007,18,true,3);

  await pause();
  // Plumbing. Two quarter-turn valves share one bar and one cable.
  const inlet=(x,y)=>world(x,fire[1]+y,ff-.05),[ax,ay,az]=inlet(-.06,.03),[bx,by,bz]=inlet(.06,.03);
  for(const [x,y,z] of [[ax,ay,az-.07],[bx,by,bz-.07]]){
    rod(g,brass,[x,y,z+.075],[x,y,z-.055],.019,.019,8);rod(g,brass,[x,y,z],[x,y+.045,z],.012,.012,8);
    box(g,red,x+.055,y+.048,z,.13,.005,.017);
  }
  hose(g,braided,brass,[[ax,ay,az-.12],[ax-.03,ay-.09,az-.17],[-.32,1.13,az+.02],[-.45,.985,1.42],[-.5,1.0,1.56]],.0135);
  for(const [i,x] of [[0,-.135],[1,.115]])hose(g,braided,brass,[[x,1.0,1.14],[x,.96,1.06],[x*.4+.05,1.05,1.02+.01*i],[.06,1.17,1.03]],.0125);
  pipe(g,braided,[[.06,1.17,1.03],[.075,1.24,1.02],[bx,by-.03,bz-.17],[bx,by,bz-.12]],.0165,12,false,7);
  // River water from a bilge pump cools the throat, then goes overboard.
  const jacket=s=>world(s*.105,-.02,-.15);
  pipe(g,rubber,[[.62,.72,2.3],[.55,.98,2.42],[.32,1.3,2.55],jacket(1)],.017,20,false,7);
  pipe(g,rubber,[jacket(-1),[-.3,1.44,2.56],[-.52,1.2,2.6],[-.66,.82,2.62],[-.7,.55,2.66]],.017,20,false,7);
  for(const s of [-1,1]){const [x,y,z]=jacket(s);rod(g,bolt,[x-s*.02,y,z],[x+s*.03,y,z],.022,.022,8)}
  // Gauges on a scrap of plywood, turned aft where the mate can read them.
  const board=new T.Group();board.position.set(-.53,1.56,2.25);board.rotation.set(-.18,-.5,0);g.add(board);
  box(board,wood,0,0,-.012,.31,.15,.018);angle(g,rusty,[-.53,.945,2.215],[-.53,1.6,2.215],.03);
  for(const [at,x] of [[1,-.098],[2,0],[3,.098]]){
    rod(board,bolt,[x,0,-.004],[x,0,.014],.045,.045,24);gauge(board,x,0,.0155,.041,at);
  }
  pipe(g,brass,[[-.53,1.54,2.22],[-.5,1.5,2.0],[-.3,1.52,1.7],world(-.12,.12,front+.1)],.004,30,false,5);

  // The bare cone runs red. It needs its own material to glow.
  turn(motor,hot,[[-.13,throat+.007],[-.004,lip+.007],[0,lip+.004],[0,lip]]);turn(motor,hot,[[0,lip],[-.13,throat],[-.17,.09]]);
  for(const {geometry:{attributes:{position,uv}}} of motor.children.filter(o=>o.material===hot))
    for(let i=0;i<uv.count;i++)uv.setXY(i,.5,Math.min(1,Math.max(0,-position.getZ(i)/.13)));
  const mouth=new T.Object3D();motor.add(mouth);

  await pause();
  // Nothing here moves but the needles. Merge the rest by finish.
  g.updateMatrixWorld(true);
  const home=g.matrixWorld.clone().invert(),local=o=>new T.Matrix4().multiplyMatrices(home,o.matrixWorld);
  const pins=needles.map(({pin,...rest})=>({...rest,frame:local(pin)})),aim=local(mouth);
  const loose=[];
  g.traverse(o=>{if(o.isMesh)loose.push(o)});
  for(const part of loose){
    part.geometry.applyMatrix4(local(part));
    if(part.material===tank||part.material===cylinder){
      const c=part.material===tank?white:blue,n=part.geometry.attributes.position.count;
      part.geometry.setAttribute('color',new T.Float32BufferAttribute(Array.from({length:n},()=>[c.r,c.g,c.b]).flat(),3));
      part.material=tank;
    }
  }
  g.clear();
  for(const part of loose){part.position.set(0,0,0);part.quaternion.identity();part.scale.set(1,1,1);g.add(part)}
  aim.decompose(mouth.position,mouth.quaternion,mouth.scale);g.add(mouth);
  await pause();
  batch(g,{palette:true});
  await pause();
  fixedParts(compactParts(g));
  // Four thin quads, rewritten when a reading changes.
  const hands=new T.BufferGeometry(),at=new T.Float32BufferAttribute(new Float32Array(pins.length*12),3),facing=[];
  for(const {frame} of pins){const n=new T.Vector3(0,0,1).transformDirection(frame);for(let k=0;k<4;k++)facing.push(...n)}
  hands.setAttribute('position',at);hands.setAttribute('normal',new T.Float32BufferAttribute(facing,3));
  hands.setIndex(pins.flatMap((_,i)=>[0,1,2,0,2,3].map(k=>i*4+k)));
  const pointers=mesh(g,hands,red);pointers.name='Rocket gauges';pointers.frustumCulled=false;
  // The fine parts stay off the reflection, and only the big shapes cast.
  for(const o of g.children)if(o.isMesh){
    o.castShadow=[pit,tank,rusty].includes(o.material);
    if([pointers.material,dialed,hot].includes(o.material))o.layers.set(DECK_DETAIL);
  }
  const shown=pins.map(()=>NaN),v=new T.Vector3();
  let glow=0;
  return {
    group:g,mouth,arrived:Promise.all(arriving),
    // Everything here is read off the engine.
    show(engine){
      const f=k=>(k-273.15)*1.8+32;
      const read=[f(engine.shell),engine.pressure*(1+.05*engine.wobble)/6895,(engine.fuel.pressure-101325)/6895,(engine.oxidizer.pressure-101325)/6895];
      pins.forEach(({q,top,frame},i)=>{
        const turned=-Math.PI*(.75+1.5*Math.min(1,Math.max(0,read[i]/top)));
        if(Math.abs(turned-shown[i])<.01)return;
        shown[i]=turned;
        const c=Math.cos(turned),s=Math.sin(turned);
        [[-.13,-.03],[.73,-.02],[.73,.02],[-.13,.03]].forEach(([x,y],k)=>at.setXYZ(i*4+k,...v.set(q*(x*c-y*s),q*(x*s+y*c),0).applyMatrix4(frame)));
        at.needsUpdate=true;
      });
      if(Math.abs(engine.cone-glow)>2){glow=engine.cone;glowOf(glow,hot.emissive)}
    }
  };
}
/** Light given off by hot steel. Invisible below about 800 K. */
export function glowOf(kelvin,color){
  const band=um=>Math.pow(um,-5)/(Math.exp(14388/(um*kelvin))-1)/(Math.pow(um,-5)/(Math.exp(14388/(um*1500))-1));
  // Relative to 1500 K, where steel is bright orange.
  return color.setRGB(18*band(.61),6*band(.55),1.2*band(.465));
}
