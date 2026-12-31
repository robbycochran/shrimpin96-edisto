// Rig space faces aft at rest. +x projects to the left from the helm.
// The right boot (mirrored on starboard) braces on the .9805 m step.
// All frame coordinates are relative to the .635 m casting deck below it.
import {Euler,MathUtils,Quaternion,Vector3} from 'three';
import {bowKeys} from './bow-keys.js';
import {SWING,waterTouch} from './shrimp.js';
import {decks,railHeight} from './cast-flight.js';
import {original} from '../boats.js';

const {clamp,smoothstep:S,lerp}=MathUtils;
const V=(...p)=>new Vector3(...p),Q=()=>new Quaternion();
const forward=V(0,0,-1),up=V(0,1,0),hang=V(0,-1,0),g=9.81,tau=2*Math.PI;
const armJoint=()=>({hand:V(),elbow:V(),grip:Q()});
const leg=()=>({hip:V(),knee:V(),ankle:V(),sole:V(),rotation:Q()});

// Animation estimate. Keep the original 3.2 kg calibration on the stock
// seven-foot net. Most of the load follows the length of the lead line,
// with a smaller share for wet webbing proportional to its area.
export function carriedMass(radius=2.09){
  const k=clamp(radius,1.52,2.44)/2.09;
  return k*(2.4+.8*k);
}

// Monotone tangents preserve holds, ground contacts and changes of direction.
const slopes=bowKeys.map((b,i)=>{
  const a=bowKeys[Math.max(0,i-1)],c=bowKeys[Math.min(i+1,bowKeys.length-1)];
  return b.map((v,j)=>{
    const u=(v-a[j])/Math.max(1,b[0]-a[0]),w=(c[j]-v)/Math.max(1,c[0]-b[0]);
    return u*w>0?2*u*w/(u+w):0;
  });
});
export function bowSample(frame,out=new Float64Array(bowKeys[0].length)){
  let i=0,hi=bowKeys.length-1;
  while(hi-i>1){
    const m=(i+hi)>>1;
    if(bowKeys[m][0]<frame)i=m;else hi=m;
  }
  const a=bowKeys[i],b=bowKeys[hi],span=b[0]-a[0],t=clamp((frame-a[0])/span,0,1);
  const v=t*t*(3-2*t),k=t*(1-t)*span;
  for(let j=1;j<a.length;j++)
    out[j]=.001*(lerp(a[j],b[j],v)+k*((1-t)*slopes[i][j]-t*slopes[hi][j]));
  return out;
}

// The cast meter stays authoritative. Hold the coiled pose, drive through
// the hand sweep, then transfer the lead line to the existing river solver.
export function bowFrame(progress,t){
  if(t<=SWING)return 44*progress+12*t/SWING;
  // First visible spray at frame 296. The cast gauge and water cue
  // keep their original duration, including for 12 Hz clients.
  return Math.min(382,56+240*(t-SWING)/(waterTouch('net')-SWING));
}

export function castStance(){
  const sample=new Float64Array(bowKeys[0].length);
  const high=armJoint(),low=armJoint(),front=leg(),rear=leg();
  const legs=[front,rear];
  const hip=V(),anchor=V(),lead=V(),long=V(),short=V(),lip=V();
  const center=V(),load=V(),footprint=V(),down=V(),sling=V(),aim=Q(),stretch=V();
  const turn=Q(),pelvis=Q(),look=Q(),tilt=Q(),local=Q(),joint=Q(),euler=new Euler();
  const net=V(),delta=V(),axis=V(),pole=V(),shoulder=V(),shift=V(),target=V();
  const plain=Q(),shoved=V(),dragged=V();
  const state={high,low,front,rear,turn,pelvis,look,hip,anchor,lead,long,short,lip,
    center,load,footprint,down,sling,solve,placeCoil,hinge,pressure:0,side:-1,lift:0,stepping:false,frame:0,fold:0,mass:0,
    broad:false,pinch:0,lag:0,bodyMass:0,bank:0,pitch:0,loft:null};
  function from(p,i){
    p.set(-state.side*sample[i],sample[i+1],sample[i+2]);
    return p;
  }
  // The estimated elbow defines the bend plane, not the length of either
  // bone. Reproject onto the shoulder and wrist spheres after interpolation.
  function hinge(elbow,root,end,a,b){
    axis.subVectors(end,root);
    const d=clamp(axis.length(),Math.abs(a-b)+.011,a+b-.001);
    axis.normalize();
    pole.copy(elbow).sub(root);
    pole.addScaledVector(axis,-axis.dot(pole)).normalize();
    const f=(a*a-b*b+d*d)/(2*d);
    elbow.copy(root).addScaledVector(axis,f).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-f*f)));
  }
  // His own movement while he waits goes on top of the tracked arm. Note how
  // far it takes the hand, since the net hangs from there.
  function reach(j,grip,s,idx,extra,drag){
    shoulder.set(.185*s,.512,0);
    from(j.elbow,idx).sub(hip).applyQuaternion(local);
    from(j.hand,idx+6).sub(hip).applyQuaternion(local);
    if(extra){
      drag.copy(j.hand).applyQuaternion(plain);
      j.hand.add(delta.set(-state.side*extra.x,extra.y,extra.z).applyQuaternion(local));
    }
    j.hand.sub(shoulder).clampLength(.06,.616).add(shoulder);
    hinge(j.elbow,shoulder,j.hand,.317,.301);
    j.grip.setFromUnitVectors(forward,axis.subVectors(j.hand,j.elbow).normalize());
    j.grip.multiply(joint.setFromAxisAngle(forward,s*(.55+.27*state.lag)));
    grip.copy(j.hand).applyQuaternion(turn);
    if(extra)drag.subVectors(grip,drag);
    grip.add(hip);
  }
  function bend(j,s,yaw,forwardBias){
    j.hip.set(.105*s,0,0).applyQuaternion(pelvis).add(hip);
    j.knee.set(-Math.sin(yaw)+s*.16,0,-Math.cos(yaw)+forwardBias).add(j.hip);
    hinge(j.knee,j.hip,j.ankle,.407,.351);
  }
  function torsoMoment(out){
    return out.set(0,.512*.280084+.77*.081,-.047*.081)
      .addScaledVector(high.elbow,.021328).addScaledVector(low.elbow,.021328)
      .addScaledVector(high.hand,.01288).addScaledVector(low.hand,.01288);
  }
  function bodyCenter(){
    // Collapse the 14 FreeMoCap segments onto their endpoints. Paired
    // shoulder/hip offsets cancel. The fingers travel with each palm.
    // Use the actual bent joints after retargeting and deck compensation.
    torsoMoment(center).applyQuaternion(turn).addScaledVector(hip,.7914);
    for(const j of legs){
      const toe=delta.set(0,-.0605,-.174).applyQuaternion(j.rotation).add(j.ankle);
      toe.y-=.045;
      center.addScaledVector(j.knee,.069666).addScaledVector(j.ankle,.027384).addScaledVector(toe,.00725);
    }
  }
  function placeCoil(coil,amount=1){
    // The loops whip past the fist in a different plane from the lead.
    // Work in the chest frame. Both cast directions use the same mesh.
    aim.setFromUnitVectors(hang,axis.copy(sling).normalize());
    aim.premultiply(joint.copy(turn).invert());
    stretch.set(1.13,sling.length()/.203,1);
    coil.position.lerp(high.hand,amount);
    coil.quaternion.slerp(aim,amount);
    coil.scale.lerp(stretch,amount);
  }
  function solve(id,side,frame,boat,kg=3.2,mark,ready){
    if(!ready?.amount)ready=null;
    bowSample(frame,sample);
    state.side=side;state.frame=frame;
    const reflect=-side;
    // The broad shirt needs its own reach around the waist. Both sets
    // were fitted offline. Each arm still costs one hinge solve.
    state.broad=id==='earl';
    const arms=state.broad?46:10;
    const weight=id==='earl'?116:id==='biscuit'?93:78;
    state.bodyMass=weight;
    state.mass=kg*(1-S(frame,100,132));
    state.pinch=1-S(frame,47,56);
    state.fold=1-S(frame,119,173);
    state.lift=sample[26];
    state.bank=sample[36];state.pitch=sample[37];
    from(hip,1);from(long,27);from(short,30);from(center,33);
    turn.setFromEuler(euler.set(sample[5],reflect*sample[4],reflect*sample[6],'YXZ'));
    local.copy(turn).invert();
    pelvis.setFromAxisAngle(up,reflect*sample[7]);
    // A forward cast in the film can travel across either rail in play.
    // Convert the target into the same bow-step coordinates as the feet.
    // The gaze finds the mark first. Share the turn down the spine while
    // keeping both boot contacts independent of the target.
    let gaze=reflect*sample[8],nod=sample[9],steer=0;
    if(mark&&(frame>48||ready?.gaze)){
      const dx=boat.x-mark.x,dz=boat.z-mark.z,c=Math.cos(boat.yaw),s=Math.sin(boat.yaw);
      const cross=dx*c+dz*s-hip.x,ahead=dz*c-dx*s-2.39-hip.z;
      const bearing=Math.atan2(Math.max(0,cross*reflect),ahead);
      const offset=reflect*(Math.min(bearing,1.96)-Math.PI-sample[8]);
      const glance=1-(1-S(frame,48,100))*(1-(ready?.gaze||0));
      gaze+=offset*glance;
      // Follow the web down to the mark after it has cleared the fist.
      const drop=Math.atan2(hip.y+.77+.635,Math.hypot(cross,ahead));
      nod=lerp(nod,-Math.min(.54,drop),Math.max(ready?.gaze||0,S(frame,146,296)));
      steer=clamp(.67*offset*S(frame,63,135),-1.23,1.23);
      turn.premultiply(joint.setFromAxisAngle(up,steer));
      pelvis.premultiply(joint.setFromAxisAngle(up,steer*.53));
      const follow=.56*steer*S(frame,99,153);
      long.applyAxisAngle(up,follow);
      short.applyAxisAngle(up,follow);
    }
    const flex=sample[25],yaw=sample[24]*reflect;
    rear.rotation.setFromEuler(euler.set(-flex,yaw,0,'YXZ'));
    // The rounded boot rotates on its toe. Its lowest point stays on
    // nonskid until the observed lift, then returns at the landing.
    rear.ankle.set(reflect*sample[22],.045+.0605*Math.cos(flex)+.174*Math.sin(flex)+state.lift,sample[23]);
    const facing=sample[43]*reflect,plant=sample[44],level=frame<=235?.3455:sample[45];
    front.ankle.set(sample[41]*reflect,.045+.0605*Math.cos(plant)+.174*Math.sin(plant)+level,sample[42]);
    front.rotation.setFromEuler(euler.set(-plant,facing,0,'YXZ'));
    state.stepping=frame>235&&frame<340;
    // Resolve gravity and acceleration in the deck frame. The game uses
    // heel, pitch and turn rate. The viewer can supply wave accelerations.
    const roll=(boat.roll||0)+(boat.rock||0)+(boat.bank||0),pitch=(boat.pitch||0)+(boat.surge||0);
    // The fitted stance faces aft, so the apparent load from forward
    // acceleration points along its negative Z. Keep explicit studio inputs.
    const motion=boat.crewMotion;
    const normal=clamp(g*Math.cos(roll)*Math.cos(pitch)+(boat.ay??motion?.lift??0),.45*g,1.65*g);
    const ax=boat.ax??motion?.across??clamp((boat.yawRate||0)*(boat.speed||0),-2,2);
    const az=boat.az??-(motion?.along||0);
    down.set((g*Math.sin(roll)*Math.cos(pitch)+ax)/normal,0,(-g*Math.sin(pitch)+az)/normal).clampLength(0,.34);
    from(sling,38).applyAxisAngle(up,steer).addScaledVector(down,.321).clampLength(.18,.52);
    long.addScaledVector(down,.69*state.fold);short.addScaledVector(down,.228*state.fold);
    state.lag=clamp(reflect*(from(delta,arms+6).x-long.x)*1.47,-.96,1);
    tilt.setFromEuler(euler.set(-.455*down.z,0,.455*down.x));
    turn.premultiply(tilt);
    if(ready){
      plain.copy(turn);
      gaze+=reflect*ready.turn;nod+=ready.nod;
      turn.premultiply(joint.setFromEuler(euler.set(ready.pitch,reflect*ready.yaw,reflect*ready.roll,'YXZ')));
      pelvis.premultiply(joint.setFromAxisAngle(up,.45*reflect*ready.yaw));
    }
    reach(high,anchor,side,arms,ready?.high,shoved);reach(low,lead,-side,arms+3,ready?.low,dragged);
    const tip=S(plant,0,.12);
    front.sole.set(0,-.1055+.045*tip,-.072-.102*tip).applyQuaternion(front.rotation).add(front.ankle);
    front.sole.y=level;
    const toe=S(flex,0,.12);
    const base=rear.sole.set(0,-.1055+.045*toe,-.072-.102*toe).applyQuaternion(rear.rotation).add(rear.ankle);
    base.y=state.lift;
    net.lerpVectors(long,short,.35).lerp(anchor,.12);
    const mass=state.mass/(weight+state.mass);
    // Account for the changed arm and chest moment before solving the
    // hips. Both boots are already in their final deck coordinates.
    torsoMoment(delta);
    target.copy(delta).applyQuaternion(local.conjugate());
    center.add(delta.applyQuaternion(turn)).sub(target);
    const single=S(frame,59,89)*(1-S(frame,184,217));
    const recover=S(frame,209,239)*(1-S(frame,326,362));
    const support=single+recover;
    const height=center.y-level*single;
    shift.subVectors(net,center).multiplyScalar(-mass);
    shift.y=-Math.min(.059,.036*Math.max(0,normal-g)/g+.035*(motion?.knees||0)+.38*mass);
    shift.addScaledVector(down,-(.64+.4*support)*height);
    // Let weight travel across the deck between plants. Counter the
    // projected load sooner than the toe leaves, then settle into the heel.
    shift.x+=single*(front.sole.x-center.x)+recover*(base.x-center.x);
    shift.z+=single*(front.sole.z-center.z)+recover*(base.z-center.z);
    // Ease the recovered load into the space between both boots while
    // the free hand feeds line. The last reach is partially occluded.
    if(frame>360)shift.x+=reflect*S(frame,360,395)*clamp(reflect*(front.ankle.x-center.x)+.012,0,.125);
    shift.clampLength(0,.165+.128*single+.185*recover);
    if(ready){shift.x+=reflect*ready.x;shift.y+=ready.y;shift.z+=ready.z}
    // Respect the reach of both legs. Stop short of locking a knee.
    for(const j of legs){
      const s=j===rear?side:-side;
      target.set(.105*s,0,0).applyQuaternion(pelvis).add(hip).add(shift);
      delta.subVectors(target,j.ankle);
      if(delta.lengthSq()>.754**2){
        const flexion=Math.min(.058,delta.length()-.754);
        delta.y-=flexion;shift.y-=flexion;
        if(delta.lengthSq()>.754**2)shift.addScaledVector(delta,.754/delta.length()-1);
      }
    }
    hip.add(shift);anchor.add(shift);lead.add(shift);
    // Both bundles were measured against the deck. Let the long fold
    // swing free as the coils leave the hand, even as the hips drive up.
    const carried=1-S(frame,65,84);
    long.addScaledVector(shift,.36*carried);short.addScaledVector(shift,.49*carried);
    if(ready){
      // The rest of the way his own movement took the hands.
      delta.set(reflect*ready.x,ready.y,ready.z);
      long.add(shoved).addScaledVector(delta,1-.36*carried);
      short.add(dragged).addScaledVector(delta,1-.49*carried);
    }
    long.y=Math.max(.058,long.y);short.y=Math.max(.055,short.y);
    bend(front,-side,facing,.32);
    bend(rear,side,yaw,0);
    look.setFromEuler(euler.set(nod,gaze,.28*down.x,'YXZ'));
    look.premultiply(joint.copy(turn).invert());
    lip.set(.009*reflect,id==='earl'?.073:id==='biscuit'?.072:.071,id==='earl'?-.117:-.098).applyQuaternion(look);
    lip.add(delta.set(0,id==='earl'?.64:id==='biscuit'?.652:.658,-.022));
    lip.applyQuaternion(turn).add(hip);
    bodyCenter();
    net.lerpVectors(long,short,.35).lerp(anchor,.12);
    load.lerpVectors(center,net,mass);
    footprint.copy(load).addScaledVector(down,load.y);
    axis.subVectors(front.sole,base);axis.y=0;
    const span=axis.lengthSq()+front.sole.y*down.dot(axis);
    const share=target.subVectors(footprint,base).dot(axis)/Math.max(.01,span);
    const contact=S(frame,56,66)*(1-S(frame,205,223));
    const swing=S(frame,213,235)*(1-S(frame,340,365));
    state.pressure=lerp(clamp(share,0,1),1,contact)*(1-swing);
    footprint.addScaledVector(down,-level*state.pressure);
    footprint.y=level*state.pressure;
    if(state.loft){
      // The folds swing higher over a tall rail. He throws just the same.
      const raise=state.loft.hands*S(frame,56,80)*(1-S(frame,123,173));
      long.y+=raise;short.y+=raise;
    }
    return state;
  }
  return state;
}

export function placeGrip(st,j,amount=1){
  const arm=j.side===st.side?st.high:st.low;
  j.knuckle.position.lerp(arm.hand,amount);j.knuckle.quaternion.slerp(arm.grip,amount);
  j.elbow.lerp(arm.elbow,amount);
}

// What a caster does while the bait soaks. He rocks his weight from one
// planted boot to the other, breathes, looks at the bait and back, and every
// few seconds gives the loaded net a swing to feel its weight. Everything is
// a function of the time since the bait went in, so any frame rate and any
// replay sees the same man. Metres and radians, seen from a port-side throw.
// Seconds between two readying swings, and how long one takes. That is close
// to the time a net this long swings in, so a small push builds a wide arc.
const every=3.7,lasts=2.6;
const place=()=>({x:0,y:0,z:0});
// Rounds a sine off into a hold on each boot and a quick step between them.
const plant=a=>{const s=Math.sin(a);return s*(1.5-.5*s*s)};
// Repeatable noise in place of chance.
const chance=k=>{const s=Math.sin(k*127.1+11.7)*43758.5453;return s-Math.floor(s)};
export function readyPose(){
  return {amount:0,gaze:0,x:0,y:0,z:0,pitch:0,yaw:0,roll:0,turn:0,nod:0,high:place(),low:place(),swing:0};
}
// The wait is how long this bait soaks. He gets keener as it runs out.
export function castReady(age,wait,amount,out){
  out.amount=amount;
  const keen=.8+.2*S(age,wait-2.5,wait),k=amount*keen;
  const rock=plant(1.57*age+.5*Math.sin(.41*age)-1.2),drift=Math.sin(.67*age+.9);
  const breath=Math.sin(1.95*age+.35*Math.sin(.53*age));
  let swing=0,heave=0,gaze=0;
  // A swing can still be dying away as the next one starts.
  const now=Math.floor(age/every);
  for(let i=now-1;i<=now;i++){
    if(i<0)continue;
    const u=(age-(i+.32*chance(i))*every)/lasts;
    if(u>0&&u<1){
      const near=Math.sin(Math.PI*u)**2*(.82+.36*chance(i+40));
      swing+=near*Math.sin(tau*1.36*u);heave+=near*Math.cos(tau*1.36*u);
    }
    // Eyes go out to the bait on some swings and come back to the net.
    const look=(age-(i+.5+.3*chance(i+90))*every)/(1.5+chance(i+7));
    if(look>0&&look<1)gaze=Math.max(gaze,S(look,0,.24)*(1-S(look,.76,1)));
  }
  out.swing=k*swing;out.gaze=amount*gaze;
  // Along the line from the rear boot to the one on the step.
  const along=.05+.06*rock+.05*swing;
  out.x=k*(.38*along+.012*drift);out.z=k*.92*along;
  out.y=k*(-.012-.016*(1-rock*rock)-.018*swing*swing+.004*breath);
  out.pitch=k*(.02*breath-.05*rock-.045*swing);
  out.yaw=k*(.08*drift+.06*rock+.27*swing);
  out.roll=k*(.035*rock+.045*swing);
  out.turn=k*(.05*Math.sin(.83*age+2)-.1*rock);
  out.nod=k*(.04*Math.sin(1.13*age)-.03*breath);
  // The arms load and give with the net. The wrists stay on it.
  out.high.x=k*-.09*swing;out.high.y=k*(.012*breath+.03*heave+.022*rock);out.high.z=k*.075*swing;
  out.low.x=k*(-.075*swing-.014*drift);out.low.y=k*(.01*breath-.028*heave-.018*rock);out.low.z=k*.08*swing;
  return out;
}
// In over the first seconds of the soak, out as the throw begins. A crew with
// no tracked throw lets go sooner. A slow fade keeps it out of the release.
export const readiness=(age,thrown=0,fade=.2)=>S(age,.5,2.1)*(1-S(thrown,0,fade));
export const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

// How one man brings in a wet cast net. The hands take turns on the line,
// each pull comes from the legs and back, then both heave the net over the
// rail and he turns with it to the basket. The line and the brails in
// net-haul.js run on the same clock, so the net moves because he pulls.
// Shares of the haul. Three pulls, a heave, the swing inboard, the drop.
export const pulls=3,first=.015,stroke=.15,heave=first+pulls*stroke;
export const over=.66,above=.85,open=.915;
// Line from the belt to the horn as the third pull ends.
const lifted=1;

// A pull starts and ends slowly. The line never quite stops.
const draw=(q,ease=.5)=>q-ease*Math.sin(tau*q)/tau;
// Every pull gains about as much, so the net comes in as one steady weight.
// The last one eases it out of the water.
const share=[0,.37,.71,1];
// Metres of line still out, given what was out when he took it up.
export function lineOut(u,out,slide=0){
  const q=clamp((u-first)/stroke,0,pulls),n=Math.min(pulls-1,Math.floor(q)),part=draw(q-n,[.45,.42,.4][n]);
  const line=lerp(out,Math.min(lifted,.4*out),lerp(share[n],share[n+1],part));
  return Math.max(0,line-slide)*(1-S(u,heave,heave+.19));
}
// How far the lead line is drawn together, and the web taken into the folds.
export const pursed=u=>S(u,.03,.46);
export const bunched=u=>S(u,.08,.46);

const basket={x:.547,z:-1.177},man={x:0,z:-1.861};
const turnTo=(x,z)=>Math.atan2(-x,-z);
// Where the line leaves the boat, from the angler, at each bearing.
function toRail({tube:rail},bearing){
  const x=Math.abs(Math.sin(bearing)),z=-Math.cos(bearing);
  let out=.9;
  for(let i=1;i<rail.length;i++){
    const [a,,b]=rail[i-1],[c,,d]=rail[i],u=c-a,w=d-b,det=x*w-z*u;
    if(Math.abs(det)<1e-6)continue;
    const r=((a-man.x)*w-(b-man.z)*u)/det,t=((a-man.x)*z-(b-man.z)*x)/det;
    if(r>0&&t>=0&&t<=1)out=Math.min(out,r);
  }
  return out;
}

export function haulStance(){
  const st={main:V(),free:V(),hip:V(),torso:new Quaternion(),look:new Quaternion(),drop:0,near:V(),gripping:true};
  const lean=V(),axis=V(),turn=new Quaternion(),euler=new Euler();
  const arm=(out,bearing,r,y)=>out.set(man.x-Math.sin(bearing)*r,y,man.z-Math.cos(bearing)*r);
  // Everything here is in the boat's axes. aim is the bearing of the net.
  return Object.assign(st,{solve(u,side,aim,deck=decks[original]){
    // Shoulders and boots allow him to face only so far fore or aft.
    const face=-side*1.46;
    let off=aim-face;off=clamp(Math.atan2(Math.sin(off),Math.cos(off)),-.95,.95);
    const out=face+off;
    // A port haul turns by way of the stern, as his boots do.
    const home=turnTo(basket.x-man.x,basket.z-man.z)+(side<0?tau:0);
    const q=clamp((u-first)/stroke,0,pulls),n=Math.min(pulls-1,Math.floor(q)),f=q-n;
    const work=S(u,0,.07),hoist=S(u,heave-.03,over-.05),cross=S(u,side<0?.62:.58,side<0?.88:above),low=S(u,.765,.945);
    const pulling=work*(1-S(u,heave,heave+.06));
    // The two hands trade places. The one going out lifts clear of the line.
    const drawn=1-draw(f),back=S(f,.04,.94),main=n&1?drawn:back,free=n&1?back:drawn;
    const edge=toRail(deck,out),far=Math.min(.78,edge-.07);
    // He hauls from higher up over a rail that stands taller than the 190's.
    const abeam=man.z-Math.cos(out)*edge,tall=Math.max(0,railHeight(deck,abeam)-railHeight(decks[original],abeam));
    const slip=(p,a,s)=>{
      arm(p,out,lerp(.23,far,a),tall+lerp(1.56,1.47,a)+.13*Math.sin(Math.PI*back)*((n&1)!==s?1:0));
      return p;
    };
    slip(st.main,main,1);slip(st.free,free,0);
    arm(st.near,out,.23,1.56+tall);st.gripping=u<heave;
    // Fold forward for a new grip and sit back against the weight. He
    // leans on the line throughout and rocks a little with each pull, which
    // is half over before his back is in it.
    const beat=pulling*Math.sin(tau*(f-.29)),strain=pulling*(.55+.45*Math.sin(tau*(f-.16)));
    const brace=S(u,heave-.05,heave+.035)*(1-S(u,heave+.04,over+.03));
    let tip=.05*work-.12*beat-.2*brace-.17*pulling;
    // Hands low at the rail, then high enough to swing the leads over it.
    const swing=lerp(out,home,cross);
    if(hoist){
      const r=lerp(lerp(far,1,hoist),.86,cross)-.3*S(Math.abs(home-out),1.2,2)*Math.sin(Math.PI*cross),y=lerp(1.47,2.2,hoist)-.24*cross-.6*low+tall*lerp(1,.8,hoist)*(1-S(u,.68,.79));
      arm(axis,swing,r,y);st.main.lerp(axis,S(u,heave-.015,heave+.05));
      // The other hand shares the lift below the first and lets go as it
      // comes aboard. It steadies the bag over the basket.
      arm(axis,swing-side*.2,r*lerp(.9,.74,cross),y-lerp(.3,.36,cross)+.1*low);
      st.free.lerp(axis,S(u,heave-.015,heave+.08));
    }
    tip+=lerp(.42*hoist,.3,cross)*(1-low)+.62*low;
    // Lean along the line, and later toward the basket.
    const tilt=lerp(out,home,cross);
    lean.set(-Math.sin(tilt)*tip,0,-Math.cos(tilt)*tip);
    const twist=pulling*(n&1?1:-1)*side*(.3*Math.cos(Math.PI*f));
    const chest=lerp(out*.8+face*.2,side<0?3.42:-1.98,cross)+twist;
    st.torso.setFromAxisAngle(up,chest);
    axis.set(lean.z,0,-lean.x);
    const a=axis.length();
    if(a>1e-6)st.torso.premultiply(turn.setFromAxisAngle(axis.divideScalar(a),a));
    const sit=.03*work+.1*pulling+.05*strain+.13*brace-.03*cross;
    arm(st.hip,tilt,-sit-.05*beat+.1*hoist*(1-low)+.07*low,0).sub(axis.set(man.x,0,man.z));
    st.drop=.035*work+.045*pulling+.045*strain+.095*brace-.02*hoist*(1-low)+.115*low;
    // Watch the net come in, then the basket.
    st.look.setFromEuler(euler.set(lerp(-.3+.06*pulling,-.02,hoist*(1-cross))-.42*S(cross,.4,1),lerp(out,home,.86*cross),0,'YXZ'));
    return st;
  }});
}
