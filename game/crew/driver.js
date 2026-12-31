import * as T from 'three';
import {MAIN_DETAIL} from '../mirror.js';
import {clasp,contour} from './anatomy.js';
import {clamp} from '../math.js';
import {mesh,surface,pipe,rod,finish,batch,v3} from '../shapes.js';

import {skipperSkin as skin,tee,portrait,cigar,bindCigar} from './crew.js';

import {sleeve,armSkin,pants} from './workwear.js';

const navy=finish(0x223749,.84),cuff=finish(0x382a22,.76);
const khaki=pants(false),welt=finish(0x8e7c61,.96),stitch=finish(0x594c39,.97),sand=finish(0xc7b89b,.9),rubber=finish(0x222831,.88);
function group(g,name,x=0,y=0,z=0){
  const child=new T.Group();
  child.name=name;child.position.set(x,y,z);g.add(child);
  return child;
}
// The forefoot rests on the foot bar. Use the same curved footprint for
// the rubber, the salt-stained band and the fabric upper. Taper at the arch.
function deckShoe(g,x,s){
  const outline=[[1,-.31],[.91,-.66],[.63,-.89],[.23,-.992],[-.26,-1],
    [-.68,-.9],[-.91,-.71],[-1,-.48],[-.79,.03],[-.76,.65],[-.63,.88],
    [-.22,1],[.34,.99],[.73,.83],[.82,.51],[1,-.31]];
  const part=(m,rows)=>surface(g,m,rows.map(([y,w,z,l])=>
    outline.map(([u,v])=>[x+s*u*w,y,z+l*v])),s<0);
  part(rubber,[[.667,.002,.589,.003],[.667,.062,.59,.13],
    [.673,.068,.592,.141],[.683,.068,.592,.141]]);
  part(sand,[[.683,.068,.592,.141],[.695,.067,.592,.14],[.698,.064,.592,.138]]);
  part(navy,[[.698,.064,.592,.138],[.726,.063,.594,.134],
    [.742,.058,.606,.121],[.755,.054,.638,.092],[.792,.057,.669,.065],
    [.798,.052,.673,.059],[.786,.038,.675,.041]]);
  for(const [z,y] of [[.523,.752],[.554,.764],[.585,.784]]){
    pipe(g,sand,[[x-s*.037,y-.011,z],[x-s*.02,y-.002,z+.002],
      [x,y,z+.005],[x+s*.02,y-.001,z+.008],[x+s*.037,y-.01,z+.01]],.003,4,false,5);
  }
}

// The flap, snap and side seam use the same rings as the thigh. Follow
// the tangent of the fabric and tuck the sides of the patch under it.
function patchPocket(g,leg,s){
  const {position,normal}=leg.geometry.attributes,n=v3();
  function point(row,k,height){
    const i=row*19+(s<0?9+k:(18-k)%18);
    return v3().fromBufferAttribute(position,i).addScaledVector(n.fromBufferAttribute(normal,i),height);
  }
  function strip(m,rows){
    surface(g,m,rows.map(([row,offset])=>[-1,0,1,2,3].map(k=>
      point(row,k,k===-1||k===3?-.002:offset).toArray())),s>0);
  }
  strip(khaki,[[2,-.003],[3,.006],[4,.009],[5,.011],[6,.009],[7,-.002]]);
  strip(welt,[[2,-.002],[3,.009],[4,.016]]);
  rod(g,cuff,point(3,1,.007).toArray(),point(3,1,.013).toArray(),.008,.007,7);
  const seam=[];
  for(let j=6;j<=19;j++){
    const offset=j===6||j===19?-.003:.0014;
    const a=point(j,0,offset),b=point(j,1,offset);
    seam.push([a.toArray(),a.lerp(b,.136).toArray()]);
  }
  surface(g,stitch,seam,s>0);
}

// The trouser fabric compresses against the vinyl and bunches above
// the knee. Offset successive folds so they travel across the thigh.
function drape(p,j,t){
  const top=Math.max(0,-Math.sin(t));
  if(j>=2&&j<=7){
    p.z+=.018*Math.cos(t)*Math.sin((j-1)*.68);
    p.y+=top*(.013*Math.sin(j*2.86+2.4*Math.cos(t))+.006*Math.sin(t*6+j));
  }
  if(j>=8&&j<=17){
    // Creases fan out around the bent knee and settle near the shoe.
    const bend=Math.cos(t),fold=Math.sin(2.24*j+2.58*bend);
    const gather=(j>=10&&j<=13)||j>=16;
    const r=fold*(gather ? .006 : .002);
    p.x+=bend*r;p.z+=Math.sin(t)*r;
    // The inside of a bent knee travels less than the kneecap.
    // Keep a little room between adjacent rings at the turn.
    const tuck=Math.max(0,Math.sin(t))**2;
    if(j===8){p.y+=.019*tuck;p.z+=.006*tuck}
    if(j===10){p.y-=.008*tuck;p.z+=.008*tuck}
    p.y+=(j===17 ? .004 : .008)*bend*Math.cos(1.23*j);
  }
  if(j<=7)p.y=Math.max(p.y,1.144-.06*clamp((.77-p.z)/.072));
}

// Light reaches the ridges more easily than the recesses between them.
// Bake the strongest inward bend of each vertex once, before replicas
// borrow this geometry. Ignore edges so small they belong to lacework.
function foldShadows({index,attributes:{position,normal}}){
  const recess=new Float32Array(position.count);
  const a=v3(),d=v3(),n=v3();
  function edge(i,j){
    d.fromBufferAttribute(position,j).sub(a.fromBufferAttribute(position,i));
    const span=d.length();
    if(span<.007)return;
    const from=d.dot(n.fromBufferAttribute(normal,i))/span;
    const to=-d.dot(n.fromBufferAttribute(normal,j))/span;
    recess[i]=Math.max(recess[i],from);recess[j]=Math.max(recess[j],to);
  }
  for(let i=0;i<index.count;i+=3){
    const j=index.getX(i),k=index.getX(i+1),m=index.getX(i+2);
    edge(j,k);edge(k,m);edge(m,j);
  }
  return recess;
}

function seatedLegs(g){
  // Hips sink into the cushion. The crease at the back of the knee
  // leads into a loose calf and a rolled hem above each fixed shoe.
  contour(g,khaki,[
    [-.082,1.143,1.019,.003,.003],[-.082,1.144,1.019,.157,.102],
    [-.082,1.17,1.019,.195,.162],[-.082,1.239,1.019,.216,.189],
    [-.082,1.296,1.019,.206,.174],[-.082,1.339,1.019,.157,.145],
    [-.082,1.352,1.019,.018,.01]
  ],18);
  for(const s of [-1,1]){
    const hip=-.082+s*.105,x=-.119+s*.291;
    const point=f=>hip+(x-hip)*f;
    // Draw the port knee back from the wheel and its revolving knob.
    // The two ankle stations and the boot sole stay on the same rail.
    const z=s<0?.662:.631;
    const shin=f=>z+(.679-z)*f;
    const leg=contour(g,khaki,[
      [hip,1.24,1.121,.056,.048],
      [hip,1.246,1.081,.112,.103],
      [point(.14),1.251,.97,.121,.109],
      [point(.31),1.242,.891,.117,.105],
      [point(.37),1.247,.858,.119,.104],
      [point(.42),1.236,.835,.116,.107],
      [point(.55),1.231,.768,.111,.101],
      [point(.79),1.216,z+.074,.103,.096],
      [point(.9),1.196,z+.028,.098,.097],
      [x,1.159,z,.093,.092],
      [x,1.111,z,.086,.088],
      [x,1.094,z+.012,.087,.082],
      [x,1.063,z+.012,.082,.086],
      [x,1.042,z+.022,.078,.083],
      [x,.983,shin(.44),.078,.077],
      [x,.906,shin(.77),.069,.068],
      [x,.84,shin(.96),.062,.063],
      [x,.816,.679,.065,.069],
      [x,.801,.679,.063,.065],
      [x,.793,.679,.068,.07],
      [x,.773,.679,.067,.069],
      [x,.772,.679,.048,.047],
      [x,.735,.679,.036,.034]
    ],18,[1,0,0],drape);
    patchPocket(g,leg,s);
    deckShoe(g,x,s);
  }
  batch(g,{palette:true});
  // Bake soft contact under the shirt and wear on the knees into the
  // existing palette. Reuse it on every visitor along with the mesh.
  for(const part of g.children){
    part.name='Seated legs';
    const {position:p,color:c}=part.geometry.attributes;
    if(!c)continue;
    const shadows=foldShadows(part.geometry);
    for(let i=0;i<p.count;i++){
      const x=p.getX(i)+.082,y=p.getY(i),z=p.getZ(i);
      if(y<.79)continue;
      const overlap=clamp((.4-Math.hypot(x,(z-1.003)*.98))/.2);
      const scuff=clamp(1-Math.abs(y-1.194)*8)*clamp((.67-z)*9);
      const cuff=clamp(1-Math.abs(.803-y)*76);
      const crease=clamp(1-Math.abs(1.09-y-.12*x)*37);
      const shade=(1-.33*overlap+.32*scuff-.24*cuff-.23*crease)*(1-.57*shadows[i]);
      c.setXYZ(i,c.getX(i)*shade,c.getY(i)*shade,c.getZ(i)*shade);
    }
  }
}

// Solve the elbow in the plane of the shoulder, hand and outward bend.
// Keep the wrist at the control even as the torso leans into a turn.
function makeArm(root,side){
  const label=side<0?'Wheel':'Throttle';
  const upper=root.getObjectByName(label+' sleeve')||sleeve(root);
  upper.name=label+' sleeve';
  const poseSkin=armSkin(root,skin,label+' forearm');
  let seam;
  if(side<0){
    seam=root.getObjectByName('Wrist band')||mesh(root,new T.CylinderGeometry(.04,.037,1,18),cuff);
    seam.name='Wrist band';seam.userData.later=true;
  }
  const a=v3(),elbow=v3();
  let hand=root.getObjectByName(label+' hand');
  if(!hand){
    hand=group(root,label+' hand');
    clasp(hand,skin,side<0);
    batch(hand,{palette:true});
  }
  const up=v3(0,1,0),axis=v3(),bend=v3(),delta=v3(),wrist=v3(),start=v3();
  function place(segment,a,b){
    delta.subVectors(a,b);
    segment.position.lerpVectors(a,b,.5);
    segment.scale.y=delta.length();
    segment.quaternion.setFromUnitVectors(up,delta.normalize());
  }
  const rootOfPalm=v3();
  return (body,target,orientation,atHelm,onRim=side<0,fit)=>{
    hand.position.copy(target);
    hand.quaternion.copy(orientation);
    if(!atHelm)hand.rotation.set(-.21,side*.28,side*.45);
    const socket=fit?.wrist??(hand.userData.socket|| (onRim?.049:.069));
    rootOfPalm.set(side*.004,.009,socket).applyQuaternion(hand.quaternion).add(target);
    if(fit)a.fromArray(fit.shoulder);
    else a.set(side*.194,.449,side<0?0:-.013);
    a.applyMatrix4(body.matrix);
    axis.subVectors(rootOfPalm,a);
    const distance=axis.length();
    if(distance<1e-6)return;
    axis.multiplyScalar(1/distance);
    // The shoulder blade slides forward with the last part of a reach.
    // Keeping a few degrees of bend stops the elbow snapping through lock.
    const reach=Math.min(distance,.594);
    a.addScaledVector(axis,distance-reach);
    bend.set(side*(fit?.outward??.43),-1,.28);
    bend.addScaledVector(axis,-bend.dot(axis)).normalize();
    const along=(reach*reach+.317**2-.294**2)/(2*reach);
    const offset=Math.sqrt(Math.max(0,.317**2-along**2));
    const b=elbow.copy(a).addScaledVector(axis,along).addScaledVector(bend,offset);
    place(upper,a,b);
    poseSkin(a,b,rootOfPalm,hand.quaternion);
    if(side<0){
      start.lerpVectors(b,rootOfPalm,.79);
      wrist.lerpVectors(b,rootOfPalm,.908);
      place(seam,start,wrist);
    }
  };
}

// Short-range contact under both thighs. Keep the edge on the flat
// part of the cushion and let the shade travel with the seated driver.
function seatContact(root){
  const plane=new T.PlaneGeometry(.84,.49,12,8);
  plane.rotateX(-Math.PI/2);
  const p=plane.attributes.position,colors=[];
  for(let i=0;i<p.count;i++){
    const z=p.getZ(i),x=Math.abs(p.getX(i));
    const crest=clamp(1-(x-.12)**2*11-((z+.018)*3.66)**2);
    const edge=clamp((.245-Math.abs(z))*28)*clamp((.42-x)*16);
    colors.push(.009,.014,.021,crest*edge*.76);
  }
  plane.setAttribute('color',new T.Float32BufferAttribute(colors,4));
  const ink=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false});
  const shade=new T.Mesh(plane,ink);
  shade.name='Seat contact';shade.userData.later=true;
  shade.layers.set(MAIN_DETAIL);
  shade.position.set(-.082,1.155,1.018);
  root.add(shade);
}

export function makeDriver(model,dash,wheel,lever,particles){
  dash.name='Helm panel';wheel.name='Steering wheel';lever.name='Throttle lever';
  const root=group(model,'Driver');
  seatedLegs(root);
  seatContact(root);
  const body=group(root,'Torso',-.113,1.245,1.017);
  tee(body,false);
  const head=group(body,'Head',0,.601,-.031);
  portrait(head,false);
  return controls(root,dash,wheel,lever,cigar(head,particles));
}

// Cloning a Three model shares its geometry. Bind the controls and
// moving parts to the visiting boat while keeping its fixed kit shared.
export function visitingDriver(model){
  const root=model.getObjectByName('Driver'),dash=model.getObjectByName('Helm panel');
  const wheel=dash.getObjectByName('Steering wheel'),lever=dash.getObjectByName('Throttle lever');
  root.position.set(0,0,0);root.rotation.set(0,0,0);
  root.traverse(o=>{
    if(o.name==='Cigar')bindCigar(o);
    if(o.isPoints||o.name==='Cigar smoke'||o.name==='Seat contact')o.visible=false;
  });
  const update=controls(root,dash,wheel,lever);
  return (boat,t)=>{
    wheel.rotation.z=-boat.steer*1.84;
    lever.rotation.x=-boat.throttle*.47;
    update(boat,t,true);
  };
}

function controls(root,dash,wheel,lever,puff){
  const body=root.getObjectByName('Torso'),head=body.getObjectByName('Head');
  const q=new T.Quaternion(),shaft=v3(0,0,1);
  const left=makeArm(root,-1),right=makeArm(root,1);
  const rim=v3(),grip=v3();
  return (boat,time,visible,lookSide=0)=>{
    root.visible=visible;
    if(!visible)return;
    const {steer,throttle,speed,roll,pitch}=boat;
    puff?.(time,speed);
    const astern=clamp(-speed/2.6);
    const breathe=.006*Math.sin(time*1.91);
    const push=clamp(throttle),shock=clamp(boat.slam||0);
    const motion=boat.crewMotion;
    const helm=motion?.helm??motion;
    const fold=helm?.forward||0,sway=helm?.side||0,bend=helm?.knees||0;
    const lean=.034*steer+.22*roll+.224*sway;
    // Only reach a little for the lever. Acceleration sets the larger lean.
    body.position.set(-.071+.012*steer-.032*roll+.032*sway,1.223-.014*shock-.034*bend,.984-.012*push-.021*fold);
    body.rotation.set(-.258-.018*push-.042*shock+pitch*.19+breathe-.288*fold-.069*bend,
      .211-.096*steer-.254*astern,-lean-.057,'YXZ');
    // The larger fitted torso rests further back, with less forward
    // lean. The recorded two-hand take has its own seat and column.
    const brace=motion?.seated?0:body.userData.brace;
    if(brace){
      body.position.z+=brace*(.052+.011*push);
      body.rotation.x+=brace*.112;
    }
    body.updateMatrix();
    // Lag the cap and chin behind the shoulders. Recover the sightline
    // as the torso comes back without pulling a hand off either control.
    head.rotation.set(.205-.34*pitch-.46*(boat.surge||0)-breathe+.235*fold-.114*(helm?.nod||0),
      .066*Math.sin(time*.83)+.31*Math.max(0,Math.cos(time*.71))**14-.187-.36*steer-1.11*astern-lookSide*.38*(1-astern),
      -.38*roll-.42*((boat.bank||0)+(boat.rock||0))+.046*Math.sin(time*1.91)+.18*sway-.096*(helm?.tilt||0),'YXZ');

    // Work in boat space. Slide the left grip along the rim near full
    // lock so the arm stays clear of the knees and wheel spinner.
    dash.updateMatrix();wheel.updateMatrix();lever.updateMatrix();
    const driving=!(boat.wreck>=2||boat.boarded);
    const second=motion?.secondGrip;
    const onRim=driving&&Number.isFinite(second);
    // A captured two-hand pose can set shoulder sockets and both grip
    // angles on the same wheel. The boat's default controls are fixed.
    const fitted=onRim?motion?.seated:null;
    const theta=(fitted?.firstGrip??2.54)+clamp(wheel.rotation.z,-.89,.74);
    const local=theta-wheel.rotation.z;
    rim.set(.178*Math.cos(local),.178*Math.sin(local),0)
      .applyMatrix4(wheel.matrix).applyMatrix4(dash.matrix);
    grip.set(0,.161,.127).applyMatrix4(lever.matrix).applyMatrix4(dash.matrix);
    if(boat.wreck>=2&&!boat.boarded){
      rim.set(-.47,1.81+.2*Math.cos(time*6),.86);
      grip.set(.29,1.82-.23*Math.cos(time*5),.87);
    }else if(boat.boarded){
      rim.set(-.36,1.27,.674);grip.set(.148,1.242,.648);
    }
    q.setFromAxisAngle(shaft,theta-Math.PI/2).premultiply(dash.quaternion);
    left(body,rim,q,driving,true,fitted?.left);
    // The recorded two-hand study supplies the second grip in the
    // plane of the wheel. Normal driving keeps this hand on the lever.
    if(onRim){
      const offset=second-wheel.rotation.z;
      grip.set(.178*Math.cos(offset),.178*Math.sin(offset),0).applyMatrix4(wheel.matrix).applyMatrix4(dash.matrix);
      q.setFromAxisAngle(shaft,second-Math.PI/2).premultiply(dash.quaternion);
    }else q.multiplyQuaternions(dash.quaternion,lever.quaternion);
    right(body,grip,q,driving,onRim,fitted?.right);
  };
}
