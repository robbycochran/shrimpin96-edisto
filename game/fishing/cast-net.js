import * as T from 'three';
import {describe} from '../finishes.js';
import {clamp,mix} from '../math.js';
import {finish,v3} from '../shapes.js';
import {bowRail,railRadius,railSteps} from '../hull.js';
import {boats,fitted,hullOf,hulls,original} from '../boats.js';
import {MAIN_DETAIL} from '../mirror.js';
import {shrimpMeshes} from './shrimp-mesh.js';
import {Leadline,CastFlight,CONTACT,decks} from './cast-flight.js';
import {NetHold,holdBody} from './cast-hold.js';
import {NetHaul} from './net-haul.js';
import {pursed,bunched} from './cast-stance.js';
import {SWING,HAUL} from './shrimp.js';
import {NetSplash} from './net-splash.js';

const up=v3(0,1,0),tau=Math.PI*2,sum=(a,b)=>a+b;

// Same Catmull-Rom samples as the two polished tubes, including the
// narrow gap at the bow. Compute them once for every crew in the room.
const steel=Object.fromEntries(hulls.map(id=>{
  const rails=[],posts=[];
  for(const side of [-1,1]){
    const curve=new T.CatmullRomCurve3(bowRail(side,id).map(p=>v3(...p)));
    const path=curve.getSpacedPoints(railSteps);
    const fine=curve.getSpacedPoints(railSteps*4);
    const top=Math.max(...fine.map(p=>p.y));
    const post=fine.findLast(p=>p.y>=top-.01).clone();
    post.y=top;
    post.x=mix(post.x,path.at(-1).x,.5);
    posts.push(post);
    // A wide throw crosses only a short section. Share the endpoint so
    // a line over an exact join can touch either neighbouring section.
    for(let i=0;i<railSteps;i+=10){
      const points=path.slice(i,i+11);
      rails.push({points,box:new T.Box3().setFromPoints(points)});
    }
  }
  return [id,{rails,posts,over:boats[id].rope,reach:Math.max(1.43,posts[0].y+.065)}];
}));
// Endpoints and vertices may be in world space or in an actor's rig.
// Keep the rail solve in the boat's coordinate system in either case.
export function routeHandline(positions,local,fromBoat,boat){
  const start=v3(),end=v3(),point=v3(),steps=positions.count-1;
  return (hand,horn,sag)=>{
    const {rails,posts,over,reach}=steel[boat?hullOf(boat):original];
    start.copy(hand).applyMatrix4(local);
    end.copy(horn).applyMatrix4(local);
    const dx=end.x-start.x,dz=end.z-start.z;
    let lift=0,bend=.5;
    // Look down from the boat. If the slack rope would drop through a
    // rail, it can instead slide along its top. A steep line needs more
    // clearance on the far side of the tube.
    if(Math.min(start.y,end.y)-sag*.25<reach){
      const left=Math.min(start.x,end.x),right=Math.max(start.x,end.x);
      const front=Math.min(start.z,end.z),back=Math.max(start.z,end.z);
      // A near-axial throw can just brush the rounded end of a rail
      // without crossing its centerline. Roll it over the crown as the
      // hand passes the post. Leave the middle of the bow gap clear.
      const span2=dx*dx+dz*dz;
      if(front<posts[0].z+.11&&span2>1e-7)for(const post of posts){
        const x=post.x-start.x,z=post.z-start.z;
        const f=(x*dx+z*dz)/span2;
        if(f<=0||f>=1)continue;
        const gap=Math.hypot(x-f*dx,z-f*dz);
        if(gap>=.11)continue;
        const contact=1-T.MathUtils.smoothstep(gap,railRadius+.034,.11);
        const slope=clamp((post.y+.1-end.y)/Math.max(.05,(1-f)*Math.sqrt(span2)),0,6);
        // The post leans forward below its crown. Turn down just past it.
        const past=Math.max(f,Math.min(.95,f+.04*contact/Math.sqrt(span2)));
        const rise=(post.y+Math.max(.08,over)+railRadius*(Math.hypot(1,slope)-1)-mix(start.y,end.y,f)+sag*f*(1-f))*contact*past/f;
        if(rise>lift){lift=rise;bend=past}
      }
      for(const {points:path,box} of rails){
        if(right<box.min.x||left>box.max.x||back<box.min.z||front>box.max.z)continue;
        for(let i=1;i<path.length;i++){
          const a=path[i-1],b=path[i],x=b.x-a.x,z=b.z-a.z;
          const det=dx*z-dz*x;
          if(Math.abs(det)<1e-7)continue;
          const ax=a.x-start.x,az=a.z-start.z;
          const f=(ax*z-az*x)/det,t=(ax*dz-az*dx)/det;
          if(f<=0||f>=1||t<0||t>1)continue;
          const y=mix(a.y,b.y,t);
          const gap=(1-f)*Math.abs(det)/Math.hypot(x,z);
          const slope=clamp((y+.1-end.y)/Math.max(.05,gap),0,11);
          const high=y+railRadius*Math.hypot(1,slope)+.024;
          const rise=high-mix(start.y,end.y,f)+sag*f*(1-f);
          // A line already bent round the post may only need lifting there.
          const share=Math.max(.4,f<bend?f/bend:(1-f)/(1-bend));
          if(rise>lift){lift=rise;bend=f}
          else if(rise>lift*share)lift=rise/share;
        }
      }
    }
    // Make a vertex sit exactly on the bend. Keep both ends attached.
    const knot=clamp(Math.round(bend*steps),1,steps-1);
    for(let i=0;i<=steps;i++){
      const v=i<=knot?bend*i/knot:1-(1-bend)*(steps-i)/(steps-knot);
      point.lerpVectors(start,end,v);
      point.y+=lift*(i<=knot?i/knot:(steps-i)/(steps-knot))-sag*v*(1-v);
      point.applyMatrix4(fromBoat);
      positions.setXYZ(i,point.x,point.y,point.z);
    }
    positions.needsUpdate=true;
  };
}

// The trip simulation has already resolved the haul. Hold that many
// shrimp inside the moving web for the short lift, without counting them
// again, fabricating a catch on a visitor, or drawing a pile on every trip.
function pouch(shoal,pos){
  const point=v3(),center=v3(),shrimp=new T.Object3D();
  for(const part of shoal){
    part.name='In the net';part.userData.urgent=1;
    part.layers.set(MAIN_DETAIL);
    part.castShadow=part.visible=false;
  }
  return (count,t)=>{
    if(!count){
      for(const part of shoal)part.visible=false;
      return;
    }
    // Stay in the lower folds as the knot rises. Two evenly sampled
    // rings follow the lead line even when the boat rolls under the net.
    center.set(0,0,0);
    for(let row=rows-3;row<=rows-2;row++)for(let i=0;i<cols;i+=5)
      center.add(point.fromBufferAttribute(pos,row*(cols+1)+i));
    center.multiplyScalar(5/(2*cols));
    const total=Math.min(count,shoal[0].instanceMatrix.count);
    for(let i=0;i<total;i++){
      const a=i*2.4+t*.65,r=.043*Math.sqrt((i+.5)/total);
      const kick=Math.max(0,Math.sin(17*t+4*i))**7;
      shrimp.position.set(r*Math.cos(a),.011*(i%5-2)+.009*kick,r*Math.sin(a)).add(center);
      shrimp.rotation.set(.71*Math.sin(i*5),-a+Math.PI/2,.52*Math.cos(13*i)+.33*kick,'YXZ');
      shrimp.scale.setScalar(.076+.005*(i%5));shrimp.updateMatrix();
      for(const part of shoal)part.setMatrixAt(i,shrimp.matrix);
    }
    for(const part of shoal){
      part.count=total;part.visible=part.instanceMatrix.needsUpdate=true;
    }
  };
}

// Every crew uses the same weave. Only the amplitude of the folds
// changes as the lead line opens and the drawstring closes.
const cols=Leadline.spokes*2,rows=Leadline.rings*2,n=(cols+1)*(rows+1);
const folds=new Float64Array(2*n);
for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
  const v=j/rows,a=tau*i/cols+.23*v,k=2*(i+j*(cols+1));
  const wave=Math.sin(16*a+v*1.43);
  folds[k]=wave*Math.cos(a);folds[k+1]=wave*Math.sin(a);
}

// The fitted crew's tracked bundle swings outboard at close to the speed of
// the throw by now, so letting go here asks for the smallest push.
const LET_GO=.32;
// A visitor's clock is rounded and can step back. Hold the net still for
// less than this. More is a replay.
const jitter=.12,stall=.5;
// Seconds in which water takes the way off a net.
const halt=.025;
// Ease from one motion into the next without a jump in place or speed. Keep
// what the last one left behind at each vertex and let it die away.
function handoff(){
  const gap=new Float32Array(n*3),rate=new Float32Array(n*3);
  let age=0,span=0,near=0,carry=0;
  return {
    // Speed is lost at once, as in water. The distance it covered is given
    // back over the whole span, so a sinking net never turns and rises.
    at(seconds){
      age=seconds;
      near=1-T.MathUtils.smoothstep(age,0,span);
      carry=near*halt*(1-Math.exp(-age/halt));
    },
    begin(seconds,late=0){span=seconds;this.at(late)},
    keep(k,x,y,z,u,v,w){
      k*=3;gap[k]=x;gap[k+1]=y;gap[k+2]=z;rate[k]=u;rate[k+1]=v;rate[k+2]=w;
    },
    stop(){span=0},
    get live(){return age<span},
    get left(){return near},
    pass(dt){this.at(age+dt)},
    add(p,k){
      k*=3;
      p.x+=near*gap[k]+carry*rate[k];p.y+=near*gap[k+1]+carry*rate[k+1];p.z+=near*gap[k+2]+carry*rate[k+2];
    }
  };
}

// One flexible mesh from horn to lead line. UV derivatives filter the fine
// diamond web at distance. The perimeter puckers as the brails draw it shut.
export function castNet(scene,boat,localCrew=false){
  const actor=boat.getObjectByName('Angler');
  const geo=new T.BufferGeometry(),uv=[],idx=[];
  const pos=new T.BufferAttribute(new Float32Array(n*3),3);
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    uv.push(i/cols,j/rows);
    const k=i+j*(cols+1);
    if(i&&j)idx.push(k-cols-2,k-cols-1,k,k,k-1,k-cols-2);
  }
  geo.setIndex(idx);geo.setAttribute('position',pos);geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const held={value:0};
  // The shared cast mesh owns the weave. This placeholder carries its state.
  const material=new T.MeshBasicMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true});
  describe(material,{castMesh:held});
  const web=new T.Mesh(geo,material);web.name='Cast net';web.frustumCulled=false;scene.add(web);
  const weights=new T.InstancedMesh(new T.CylinderGeometry(.0074,.0074,1,6),finish(0xa2aaa6,.34,.46),cols);
  weights.name='Lead sinkers';
  const matrix=new T.Matrix4(),tangent=v3(),direction=new T.Quaternion(),scale=v3(1,1,1);
  weights.frustumCulled=false;scene.add(weights);
  const lineGeo=new T.BufferGeometry();
  const lp=new T.BufferAttribute(new Float32Array(25*3),3);
  lineGeo.setAttribute('position',lp);
  const rope=new T.Line(lineGeo,new T.LineBasicMaterial({color:0x60dba4}));
  rope.name='Handline';rope.frustumCulled=false;scene.add(rope);
  const local=new T.Matrix4(),lay=routeHandline(lp,local,boat.matrixWorld,boat);
  const horn=v3(),point=v3(),pin=v3(),tug=v3(),solver=new Leadline();
  const rain=new T.BufferGeometry(),drops=38;
  const drips=new T.BufferAttribute(new Float32Array(drops*6),3);
  rain.setAttribute('position',drips);
  const draining=new T.LineSegments(rain,new T.LineBasicMaterial({
    color:0xcbe8e8,transparent:true,opacity:.57,depthWrite:false}));
  draining.name='Net runoff';draining.frustumCulled=false;scene.add(draining);
  // After a jump these and the poles come before anything else. See gpu/gather.js.
  for(const part of [web,weights,rope])part.userData.urgent=.5;
  const age=new Float32Array(drops);
  const bundle=new NetHold(),guard=holdBody(actor,boat,bundle);
  const flight=new CastFlight(),sea=new NetHaul(flight),opening=handoff(),origin=v3(),world=new T.Matrix4();
  // The bundle a moment before release and at release, near the origin.
  const early=new T.BufferAttribute(new Float32Array(n*3),3),last=early.clone();
  const grip=v3(),pull=v3(),fist=v3();
  const coils=['Port grip','Starboard grip'].map(name=>actor?.getObjectByName(name));
  // Phase time of the last frame of a cast, or zero with the net in hand
  // before one. Negative if there was neither.
  let seen=-1;
  // That time belongs to a haul, and how much of the bundle's look was left
  // when it began.
  let pulling=false,loose=0;
  // The last release, to repeat it if the clock is turned back.
  const thrown={x:0,z:0,net:0,radius:0,side:0,start:0,boat:v3(),ready:false},berth=v3();
  // The cast last drawn, and how the boat is moving under it.
  const shown={x:0,z:0,net:0,side:0},drift=v3(),ahead=new T.Matrix4();
  let heading=0,turning=0;
  const shoal=localCrew?shrimpMeshes(scene,36,'net'):null;
  const load=shoal?pouch(shoal,pos):null;
  const splash=new NetSplash(scene,localCrew);
  if(localCrew)splash.mesh.userData.turn=-1.65;
  let wet=false,cord,landing;
  // The net without a tracked pose: gathered in the fist, or emptied over the deck.
  function drape(hand,center,radius,height,tilt,turn,dt,water,depth,bundled){
    solver.step(dt,radius,height,tilt,turn,water,depth,0,0,0);
    solver.sample(pin,0,0);
    horn.copy(pin).add(center);
    // Before a throw the light web hangs from the fist as a narrow bundle.
    tug.subVectors(hand,horn).multiplyScalar(bundled?.72:0);
    tug.y*=.78;
    const gather=1-.28*(1-T.MathUtils.smoothstep(radius,.13,.37));
    for(let j=0,k=0;j<=rows;j++){
      const v=j/rows,flare=bundled?.16+.54*v*v:1,ridge=(bundled?.05:.015)*v*(1-.7*v);
      for(let i=0;i<=cols;i++,k++){
        solver.sample(point,j,i);
        point.x=mix(pin.x,point.x,gather*flare);point.z=mix(pin.z,point.z,gather*flare);
        point.addScaledVector(tug,1-v);
        point.add(center);
        point.x+=ridge*folds[2*k];point.z+=ridge*folds[2*k+1];
        point.y-=.008*v*(i%2);
        pos.setXYZ(k,point.x,point.y,point.z);
      }
    }
  }
  // Bow room for the hem. Measured from a capsule around the keel.
  function room(at,radius,inverse=local){
    point.copy(at).applyMatrix4(inverse);
    const gap=Math.hypot(point.x,point.z-clamp(point.z,-1.68,1.68))+.03-fitted(boat).gunwale;
    return Math.min(radius,Math.max(.133,gap*.89));
  }
  // The water the solver met, so the splash and the net agree on it.
  const surface=(x,z)=>landing.y+landing.slopeX*(x-landing.x)+landing.slopeZ*(z-landing.z);
  function aboard(x,z){
    point.set(x,0,z).applyMatrix4(local);
    return Math.hypot(point.x,point.z-clamp(point.z,-1.68,1.68))<fitted(boat).gunwale;
  }
  function moor(clock){
    Object.assign(flight.drift,{x:drift.x,z:drift.z,turn:turning});
    flight.moor(boat.matrixWorld,origin.x,origin.z,clock);
  }
  // The shape the bundle would hang in at one moment of the fitted throw.
  function hangs(cue){
    const {x,z}=berth;
    world.copy(cue.world());
    world.elements[12]-=x;world.elements[14]-=z;
    return t=>{
      cue.at(t);
      cue.gather(cue.balance,bundle.coarse,Leadline.rings,Leadline.spokes,world);
      bundle.read(bundle.coarse,1,x,0,z);
      guard(cue,cue.balance.anchor);
    };
  }
  // It swings about that shape from the drop of the bait until the release.
  function sway(cue,tracked,hand,toss,clock,dt){
    if(toss&&tracked){
      bundle.reachFor(clock,seen,boat.matrixWorld,hangs(cue));cue.now();
    }else{
      bundle.read(pos,2);guard(tracked?cue:null,hand);
      bundle.follow(dt,boat.matrixWorld,clock);
    }
    bundle.sway(pos);
  }
  // Take the drawn vertices in last and early back to the nodes of a flight.
  function nodes(places,speeds){
    for(const [from,to] of [[last,places],[early,speeds]]){
      // The gathers have no single horn yet. Throw the middle of them.
      for(let a=0;a<3;a++){
        to[a]=0;
        for(let i=0;i<cols;i++)to[a]+=from.array[3*i+a]/cols;
      }
      for(let j=2,k=3;j<=rows;j+=2)for(let i=0;i<cols;i+=2)for(let a=0;a<3;a++)
        to[k++]=from.array[3*(i+j*(cols+1))+a];
    }
  }
  // The grid of cords is coarser than the folds in the hand. Shake the
  // difference out while the net opens.
  function shake(span,places,speeds){
    opening.begin(span);
    resample(speeds,(k,p)=>early.setXYZ(k,early.getX(k)-p.x,early.getY(k)-p.y,early.getZ(k)-p.z));
    resample(places,(k,p)=>opening.keep(k,last.getX(k)-p.x,last.getY(k)-p.y,last.getZ(k)-p.z,
      early.getX(k),early.getY(k),early.getZ(k)));
  }
  // Load the bundle exactly as it was drawn when the hands opened, however
  // late this frame is. Positions are relative to a point below the hand.
  function letGo(toss,cue,start,clock,hand,center,radius){
    origin.set(hand.x,0,hand.z);
    if(cue){
      bundle.reachFor(start,seen,boat.matrixWorld,hangs(cue));
      world.copy(cue.world());
      world.elements[12]-=origin.x;world.elements[14]-=origin.z;
      cue.recall(start-1/60,early,rows,cols,world);
      cue.recall(start,last,rows,cols,world);
      for(let k=0;k<3*n;k++)early.array[k]=(last.array[k]-early.array[k])*60;
      bundle.sway(last);bundle.rush(early);
    }else{
      const drawn=seen>=0&&seen<start,late=drawn?start-seen:0;
      if(drawn){
        pull.subVectors(hand,grip).divideScalar(toss.time-seen);
        // The rest of the way to the release happens between two frames.
        if(bundle.active){bundle.sway(pos,-1);bundle.coast(late,pull,boat.matrixWorld,start);bundle.sway(pos)}
      }
      else{
        // A visitor first seen in mid-throw. Start from the usual bundle.
        solver.active=false;
        pull.copy(hand).y-=.43;
        drape(hand,pull,.132,.43,0,0,0,-1,1,true);
        pull.set(0,0,0);
      }
      for(let k=0;k<n;k++){
        last.setXYZ(k,pos.getX(k)-origin.x+pull.x*late,pos.getY(k)+pull.y*late,pos.getZ(k)-origin.z+pull.z*late);
        early.setXYZ(k,pull.x,pull.y,pull.z);
      }
      if(drawn&&bundle.active)bundle.rush(early);
    }
    flight.load(toss.net,start);
    nodes(flight.p0,flight.v0);
    // The boat may drift or turn toward the net. Open it for the room that
    // will be left there.
    moor(clock);flight.sail(CONTACT);
    ahead.fromArray(flight.boat).invert();
    point.subVectors(center,origin);
    const open=room(point,radius,ahead);
    // The splash carries the net on by its speed times halt. Come down a
    // quarter of that short, so it does not slide far past the mark.
    const {x,z}=center,near=1-.25*halt/(CONTACT-start);
    flight.aim((x-origin.x)*near,center.y,(z-origin.z)*near,open,toss.side,CONTACT,radius);
    shake(.2,flight.p0,flight.v0);
    thrown.boat.copy(berth);
    Object.assign(thrown,{x:toss.x,z:toss.z,net:toss.net,radius,side:toss.side,start,ready:true});
  }
  // Ease over from the vertices in last to those about to be drawn.
  function bridge(span){
    opening.begin(span);
    for(let k=0;k<n;k++)opening.keep(k,last.getX(k)-pos.getX(k),last.getY(k)-pos.getY(k),last.getZ(k)-pos.getZ(k),0,0,0);
  }
  // Visit the drawn vertices of a solved state.
  function resample(from,each){
    flight.position.set(from);
    for(let j=0,k=0;j<=rows;j++)for(let i=0;i<=cols;i++,k++)each(k,flight.sample(point,j,i));
  }
  const matches=(cast,toss)=>cast.net===toss.net&&cast.side===toss.side&&Math.hypot(cast.x-toss.x,cast.z-toss.z)<.05;
  // The same release again, from a boat that has not moved away.
  const repeats=(toss,start,radius)=>thrown.ready&&thrown.start===start&&matches(thrown,toss)&&
    Math.abs(thrown.radius-radius)<.01&&thrown.boat.distanceToSquared(berth)<.25;
  // The water around the net, for the solver.
  function wade(toss,depth,sweep,sink){
    const {x,z}=origin;
    sea.level=toss.y;sea.slopeX=toss.slopeX;sea.slopeZ=toss.slopeZ;
    sea.x=toss.x-x;sea.z=toss.z-z;sea.bed=toss.y-depth;
    sea.sink=sink;sea.flowX=sweep.x/sink;sea.flowZ=sweep.z/sink;sea.fall=Math.max(.15,depth-.12)/sink;
  }
  // The line is taken up. A haul can start at any point of a cast, from the
  // net as it was drawn, even before it has left the hands.
  function takeUp(toss){
    if(sea.active)sea.take(sea.from+sea.steps/120-seen);
    else if(flight.active)sea.take(flight.start+flight.steps/120-seen);
    else{
      for(let k=0;k<n;k++)last.setXYZ(k,pos.getX(k)-origin.x,pos.getY(k),pos.getZ(k)-origin.z);
      early.array.fill(0);bundle.pace(early);
      flight.load(toss.net,0);nodes(flight.p,flight.v);
      flight.was.set(flight.p);flight.outside.fill(0);
      shake(.35,flight.p,flight.v);
      sea.take(0);
    }
    thrown.ready=false;
  }
  const update=(hand,center,radius,height,tilt,turn,dt,water=-10,depth=5,sweep,sink=1,count=0,elapsed=0,toss)=>{
    web.visible=weights.visible=rope.visible=!!hand;
    draining.visible=false;
    if(!hand){
      cord?.(null,null);splash.lose();
      held.value=0;
      load?.(0);bundle.reset();opening.stop();solver.active=flight.active=sea.active=thrown.ready=wet=pulling=false;
      loose=0;seen=-1;return;
    }
    // Nothing can be solved from a place that is not a number. Wait a frame.
    if(!Number.isFinite(hand.x+hand.y+hand.z+boat.matrixWorld.elements.reduce(sum)))return;
    const haul=!!toss?.haul;
    if(!haul)wet=false;
    // On a close cast the skirt opens into the water available alongside
    // the hull. This bends only the display net and leaves the shared cast
    // target untouched.
    local.copy(boat.matrixWorld).invert();
    flight.deck=bundle.deck=decks[hullOf(boat)];
    const cue=actor?.userData.castCue,tracked=!!cue?.blend&&!haul;
    const bundled=radius<.133&&!haul&&water<0;
    const start=tracked?LET_GO:SWING;
    let clock=toss?toss.time:0,leap=false;
    point.setFromMatrixPosition(boat.matrixWorld);
    if(toss){
      // Drawing can stop in one cast and resume at a later point of another.
      const other=seen>0&&!matches(shown,toss);
      const back=pulling?!haul:!haul&&clock<seen;
      if(back||other||pulling&&clock<seen){
        if(!other&&pulling===haul&&seen-clock<(haul?stall:jitter))clock=seen;
        else{
          leap=haul&&pulling&&!other;
          flight.active=sea.active=solver.active=pulling=false;
          // Seen past the release, there is no bundle in the hand.
          seen=other||haul||clock>=start?-1:0;
        }
      }
      shown.x=toss.x;shown.z=toss.z;shown.net=toss.net;shown.side=toss.side;
    }else if(bundled)thrown.ready=false;
    // Bait is left, so the net comes back up out of the basket for another
    // throw. Shake it out from how it lay there.
    const again=!toss&&bundled&&pulling;
    if(again)last.copy(pos);
    if(!toss)pulling=false;
    const inHand=!haul&&(toss?clock<start:bundled);
    if(inHand)flight.active=sea.active=false;
    if(dt>0){
      const m=boat.matrixWorld.elements,bow=Math.atan2(m[8],m[10]),swing=bow-heading;
      if(seen<0){drift.set(0,0,0);turning=0}
      else{
        drift.subVectors(point,berth).divideScalar(dt).setY(0).clampLength(0,4);
        turning=clamp(Math.atan2(Math.sin(swing),Math.cos(swing))/dt,-1,1);
      }
      berth.copy(point);heading=bow;
    }
    let folded=0,strung=0;
    if(toss&&!inHand){
      const now=haul?0:clock;
      if(!flight.active&&!sea.active||haul&&!pulling){
        const known=haul?seen>=0:clock<CONTACT;
        if(!known||haul&&!flight.active&&!sea.active)origin.set(hand.x,0,hand.z);
        if(known&&!haul){
          if(repeats(toss,start,radius)){flight.rewind();flight.active=true}
          else letGo(toss,tracked?cue:null,start,clock,hand,center,radius);
        }
        wade(toss,depth,sweep,sink);
        sea.reach(hand.x-origin.x,hand.y,hand.z-origin.z,toss.slide,true);
        if(haul){
          moor(0);
          if(known)takeUp(toss);
        }
        // Drawing started late, or a long gap hid the flight.
        if(!known){opening.stop();sea.seed(toss.net,room(center,radius),clock,haul)}
        pulling=haul;
      }
      moor(clock);wade(toss,depth,sweep,sink);
      sea.reach(hand.x-origin.x,hand.y,hand.z-origin.z,toss.slide);
      if(sea.active||sea.meet(clock)){
        if(sea.behind(clock)){sea.seed(toss.net,room(center,radius),clock,haul);leap=haul}
        sea.sail(clock);
      }else flight.fly(clock);
      // It was drawn somewhere else a moment ago. Bring it from there.
      if(leap)last.copy(pos);
      if(haul)opening.pass(dt);
      else opening.at(now-start);
      // The other fist holds the coil. Let the web slide around it.
      const free=coils[toss.side<0?1:0],fend=free?.047*(haul?1:T.MathUtils.smoothstep(clock,start,start+.12)):0;
      if(free)free.getWorldPosition(fist).sub(origin);
      const ridge=haul?.03*pursed(clock/HAUL):0;
      for(let j=0,k=0;j<=rows;j++)for(let i=0;i<=cols;i++,k++){
        flight.sample(point,j,i);
        if(opening.live)opening.add(point,k);
        if(ridge){
          const v=j/rows,deep=ridge*v*(1-.7*v);
          point.x+=deep*folds[2*k];point.z+=deep*folds[2*k+1];
        }
        pull.subVectors(point,fist);
        const close=pull.lengthSq();
        if(close<fend*fend&&close>1e-9)point.addScaledVector(pull,fend/Math.sqrt(close)-1);
        pos.setXYZ(k,point.x+origin.x,point.y,point.z+origin.z);
      }
      if(leap){
        // The longer the way, the longer it takes, but it still gets home.
        const way=point.fromBufferAttribute(last,0).distanceTo(pull.fromBufferAttribute(pos,0));
        bridge(Math.max(.1,Math.min(clamp(way/6,.3,.8),.94*HAUL-clock)));
        pos.array.set(last.array);
      }
      if(haul)folded=loose*(1-T.MathUtils.smoothstep(clock,0,.24));
      else if(tracked){
        folded=1-T.MathUtils.smoothstep(clock,start,start+.24);
        strung=1-T.MathUtils.smoothstep(clock,start,start+.13);
      }
    }else{
      if(inHand&&tracked)folded=strung=cue.blend;
      // The bunched mesh follows the grips. Save the cord solve for flight.
      if(folded===1)solver.active=false;
      else drape(hand,center,room(center,radius),height,tilt,turn,dt,water,depth,bundled);
    }
    if(!haul)loose=folded;
    // Gathered on the line it is as thick to look at as it was in the hand.
    held.value=haul?Math.max(folded,.62*bunched(clock/HAUL)):folded;
    if(inHand&&folded){
      cue.gather(cue.balance,pos,rows,cols,cue.world(),cue.blend);
      if(folded<1){
        // The tracked web is already up at the bow. Bring it to where his
        // hand is on the way there.
        pull.copy(cue.balance.anchor).applyMatrix4(cue.world()).sub(hand).multiplyScalar(-folded);
        for(let k=0;k<n;k++)pos.setXYZ(k,pos.getX(k)+pull.x,pos.getY(k)+pull.y,pos.getZ(k)+pull.z);
      }
    }
    // It swings again once it is up out of the basket.
    const lifted=again||!toss&&opening.live;
    if(inHand&&!lifted)sway(cue,tracked,hand,toss,clock,dt);
    else bundle.reset();
    if(again)bridge(.5);
    else if(lifted)opening.pass(dt);
    if(lifted){
      held.value=Math.max(folded,.62*opening.left);
      for(let k=0;k<n;k++){opening.add(point.fromBufferAttribute(pos,k),k);pos.setXYZ(k,point.x,point.y,point.z)}
    }
    if(strung){
      cord??=cue.cord(scene,rows,cols);
      cord(pos,cue.balance,strung,cue.world());
    }else cord?.(null,null);
    horn.fromBufferAttribute(pos,0);
    seen=toss?clock:bundled?0:-1;grip.copy(hand);
    const sag=Math.min(.96,hand.distanceTo(horn)*.38)*(haul?1-.98*T.MathUtils.smoothstep(clock,0,.3):1);
    lay(hand,horn,sag);
    load?.(haul&&clock>.45*HAUL?count:0,elapsed);
    // Crimped leads follow each edge of the hem, including the seam.
    // Shorten them when the brails draw the web into a bunch.
    const rim=rows*(cols+1);
    for(let i=0;i<cols;i++){
      point.fromBufferAttribute(pos,rim+i);
      tangent.fromBufferAttribute(pos,rim+i+1).sub(point);
      point.addScaledVector(tangent,.5);
      scale.y=Math.min(.043,.85*tangent.length());
      direction.setFromUnitVectors(up,tangent.normalize());
      weights.setMatrixAt(i,matrix.compose(point,direction,scale));
    }
    weights.instanceMatrix.needsUpdate=pos.needsUpdate=true;
    if(toss){
      landing=toss;
      splash.feed(pos.array,3*rim,6,surface,dt,aboard);
    }else splash.ready();
    // Drain from the lower pouch as it breaks the surface. Each water
    // streak falls from its own last contact while the boat pulls ahead.
    if(haul&&clock<.96*HAUL&&horn.y>toss.y+.35){
      const top=toss.y;
      if(!wet){
        for(let i=0;i<drops;i++)age[i]=-.29*(i*17%drops)/drops;
        wet=true;
      }
      for(let i=0;i<drops;i++){
        const t=age[i],u=age[i]+=Math.min(.06,dt);
        if(t<=0&&u>=0){
          point.fromBufferAttribute(pos,(10+i%4)*(cols+1)+i*31%cols);
          drips.setXYZ(i*2,point.x,point.y,point.z);
        }
        if(u<0||u>.56){drips.setXYZ(i*2,0,-20,0);drips.setXYZ(i*2+1,0,-20,0);continue}
        const k=i*2,x=drips.getX(k),z=drips.getZ(k);
        const y=Math.max(top,drips.getY(k)-4.905*(u*u-Math.max(0,t)**2)-.32*dt);
        drips.setY(k,y);
        drips.setXYZ(k+1,x,Math.max(top,y-.022-.15*u),z);
      }
      drips.needsUpdate=draining.visible=true;
    }
  };
  update.settle=dt=>splash.step(dt);
  update.spray=splash.mesh;
  // The gathered leads show as the net comes up to the hand, and the catch
  // during the haul. Queue them in that order after the first houses. Only a
  // backend that needs no draw can also add the catch to the first frame.
  update.prepare=(stage,first=stage)=>{
    if(!shoal)return;
    cord??=actor?.userData.castCue?.cord?.(scene,rows,cols);
    if(cord){cord.mesh.userData.turn=-1.7;stage(cord.mesh)}
    for(const part of shoal){part.userData.turn=-1.6;first(part)}
    first(draining);
  };
  return update;
}
