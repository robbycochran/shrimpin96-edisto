import {MathUtils} from 'three';
import {HAUL} from './shrimp.js';
import {basket} from './net-haul.js';

const {smoothstep,lerp,clamp}=MathUtils;
// The angler stands here on the hull's centre line, from the casting deck to
// his cap. The bait pole is this tall over the water.
const stand=-2.14,feet=.62,cap=2.57,girth=.4,pole=2.6;
// Nearer than this the pole and he share one picture. Further off, the view
// stays with him until the boat comes up to it.
const close=8.5,far=13;
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
// Ease a value toward its goal at any frame rate.
const ease=(value,goal,rate,dt)=>goal+(value-goal)*Math.exp(-rate*dt);
// The part of the picture clear of the buttons and the helm, from -1 to 1.
function room(aspect){
  const k=smoothstep(aspect,.94,1.78);
  return {side:lerp(.92,.82,k),low:lerp(-.46,-.6,k),high:lerp(.74,.8,k)};
}
const angler=(reach=girth)=>({x:0,z:stand,rim:reach,low:feet,high:cap});
// Where the bag is and how much room it takes as he brings it in, in deck
// coordinates. x and z are where the net landed.
export function bagAt(t,x,z,rim,side=Math.sign(x)){
  // The basket is to starboard. From the port rail he swings the bag across
  // himself first, at the end of his arm.
  const late=side<0?.25:0,k=1-.8*smoothstep(t,.1,1.7);
  const home=smoothstep(t,1.55+late,2.1+late*1.2),carry=smoothstep(t,1.35,1.8)*(1-smoothstep(t,2.2,2.55));
  const low=lerp(0,basket.floor,smoothstep(t,1.2,1.7));
  return {x:lerp(x*k,basket.x,home),z:lerp(stand+(z-stand)*k,basket.z,home),
    rim:lerp(rim,.34,smoothstep(t,.15,1))+(.2+late)*carry,low,high:lerp(low+.3*home,1.9,carry),
    // Both arms are out at full stretch while it swings.
    reach:girth+.45*carry};
}
// The nearest eye along one direction that holds a set of upright cylinders.
// Each edge of the picture is a plane through the eye, so the two outermost
// points on either axis settle the distance exactly.
export function closest(az,elevation,things,tan,aspect){
  const sa=Math.sin(az),ca=Math.cos(az),se=Math.sin(elevation),ce=Math.cos(elevation);
  const back=[sa*ce,se,ca*ce],right=[ca,0,-sa],up=[-sa*se,ce,-ca*se];
  // The furthest the scene reaches along one direction.
  const most=d=>Math.max(...things.map(o=>o.x*d[0]+o.z*d[2]+o.rim*Math.hypot(d[0],d[2])+Math.max(o.low*d[1],o.high*d[1])));
  const edge=(axis,slope)=>{
    const sign=Math.sign(slope);
    return most(axis.map((n,i)=>sign*n+Math.abs(slope)*back[i]));
  };
  const {side,low,high}=room(aspect),h=side*tan*aspect,t=high*tan,b=low*tan;
  const r=edge(right,h),l=edge(right,-h),u=edge(up,t),d=edge(up,b);
  const depth=Math.max((r+l)/(2*h),(u+d)/(t-b));
  // Share any spare room between the two edges.
  const across=(r-l)/2,rise=(u-t*depth-d-b*depth)/2;
  // Turn about a point amid them, so a drag feels anchored.
  const middle=things.reduce((sum,o)=>sum+back[0]*o.x+back[2]*o.z+back[1]*(o.low+o.high)/2,0)/things.length;
  return {radius:depth-middle,aim:back.map((n,i)=>n*middle+right[i]*across+up[i]*rise)};
}
// One steady picture for the whole job: the angler on one side, the bait pole
// on the other and the water he throws to between them. The eye is off the bow
// on the far side of him, so neither the roof nor the net comes between. It
// holds still through the toss, the soak, the throw and the splash, then moves
// in as the bag comes aboard.
export function castCamera(){
  const shot={};
  let now,amount=0,push=0,peak=0,rest=0,angle=0,high=0,side=1,mark,turn=0,steep=0,from=0;
  return (aim,trip,boat,az,elevation,radius,tan,aspect,clear,calm=false)=>{
    const target=trip.target||trip.approach(boat);
    if(!target)return;
    const first=now===undefined,dt=first?0:clamp(trip.now-now,0,.1);
    now=trip.now;
    const c=Math.cos(boat.yaw),s=Math.sin(boat.yaw);
    const deck=p=>[(p.x-boat.x)*c+(p.z-boat.z)*s,(p.z-boat.z)*c-(p.x-boat.x)*s];
    const [bx,bz]=deck(target.bait),[px,pz]=deck(target);
    const reach=Math.hypot(bx,bz-stand),busy=trip.phase!=='idle';
    // Do not swap sides for a pole just off the bow until it is well across.
    if(busy)side=trip.side||1;
    else if(first||Math.abs(bx)>.8)side=Math.sign(bx)||1;
    // He winds up with the net at the end of his arm.
    const things=[angler(.8),{x:px,z:pz,rim:.12,low:0,high:pole},{x:bx,z:bz,rim:trip.radius*.97,low:0,high:0}];
    const line=Math.atan2(bx,bz-stand),k=smoothstep(aspect,.6,1.7);
    // Stand off the line of the throw. A tall screen looks more along it, or
    // the gap between them would push both into the distance.
    const off=lerp(.62,1.2,k),easy=lerp(.42,.36,k);
    // Follow the angle on from the last frame, so a hard turn cannot flip the
    // eye to the far side of the bow.
    const key=(busy?'work':'wait')+target.x+','+target.z,fresh=key!==mark;
    if(fresh)from=side*(Math.PI/2-off);
    const bow=a=>Math.PI+clamp(wrap(a-Math.PI-from)+from,-1.5,1.5);
    const ways=[[side*(Math.PI-off),easy],[side*(Math.PI/2),easy],[side*(Math.PI-off),1.05]];
    if(fresh){
      // A bank or a dock can stand where the eye wants to be. Then look from
      // square on, and last from high up.
      mark=key;
      [turn,steep]=ways.find(([a,e])=>{
        const way=bow(line+a),eye=closest(way,e,things,tan,aspect),out=eye.radius*Math.cos(e);
        const ex=eye.aim[0]+Math.sin(way)*out,ez=eye.aim[2]+Math.cos(way)*out;
        return !clear||clear(boat.x+ex*c-ez*s,boat.z+ex*s+ez*c);
      })??ways[2];
    }
    from+=wrap(line+turn-Math.PI-from);
    const way=Math.PI+clamp(from,-1.5,1.5),near=busy?1:1-smoothstep(reach,close,far);
    if(first||amount<.001){angle=way;high=steep}
    amount=first?near:ease(amount,near,2.6,dt);
    angle=ease(angle,way,2.2,dt);high=ease(high,steep,2.2,dt);
    // Move in and come round to the bow for the haul. From there his back hides
    // neither the bag at the rail nor the basket. Then ease back out.
    const hauling=trip.phase==='hauling'&&!calm;
    if(hauling){push=smoothstep(trip.elapsed,.2,1.35);peak=push;rest=0}
    else if(push){rest+=dt;push=peak*(1-smoothstep(rest,0,1.8))}
    const turned=lerp(angle,Math.PI,push);
    if(amount<.001)return;
    const view=closest(turned,high,things,tan,aspect);
    if(push>.001){
      const [x,z]=deck(trip.landing||target.bait),bag=bagAt(hauling?trip.elapsed:HAUL,x,z,.5,side);
      const inner=closest(turned,high,[angler(bag.reach),bag],tan,aspect);
      view.radius=lerp(view.radius,inner.radius,push);
      view.aim=view.aim.map((n,i)=>lerp(n,inner.aim[i],push));
    }
    aim.x=lerp(aim.x,view.aim[0],amount);
    aim.y=lerp(aim.y,view.aim[1],amount);
    aim.z=lerp(aim.z,view.aim[2],amount);
    shot.az=az+wrap(turned-az)*amount;
    shot.elevation=lerp(elevation,high,amount);
    shot.radius=radius*(view.radius/radius)**amount;
    return shot;
  };
}
