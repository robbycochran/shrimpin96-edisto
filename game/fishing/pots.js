import {clamp,randomSeed} from '../math.js';
import {workingChannels,launch} from '../channel.js';

// A repeatable demonstration run clear of the working channel. The other
// strings follow the banks. These are fictional hazards, not gear locations.
export const crabRun={name:'Crab Pot Run',x:-762,z:-881,yaw:-.48};
import {strike} from '../impacts.js';
export const berthTime=9;
const sq=(x,z)=>x*x+z*z;
function segment(x,z,ax,az,bx,bz){
  const u=bx-ax,v=bz-az;
  const t=clamp(((x-ax)*u+(z-az)*v)/(u*u+v*v||1));
  return sq(x-ax-t*u,z-az-t*v);
}
// Both a practice line and a working pot are judged at the lower unit.
export const motorOffset=2.7;
export function clipsLine(p,engines,ax,az,x,z){
  return segment(p.x,p.z,ax,az,x,z)<(1.19+(engines-1)*.12)**2;
}
export function potField(basin){
  const pots=[],roll=randomSeed(96483);
  const put=(x,z)=>pots.push({x,z,phase:roll()*6.28,cut:false});
  const {x:ox,z:oz,yaw}=crabRun;
  for(const d of [34,97,162])put(ox+Math.sin(yaw)*d,oz-Math.cos(yaw)*d);
  const routes=[];
  for(const lane of workingChannels)for(let i=1;i<lane.length;i++){
    const [x,z]=lane[i-1],[a,b]=lane[i];
    routes.push([x,z,a,b]);
  }
  function place(x,z){
    if(sq(x-crabRun.x,z-crabRun.z)<245**2||basin.clearance(x,z)<25)return;
    if(routes.some(([a,b,c,d])=>segment(x,z,a,b,c,d)<18**2))return;
    if(pots.some(p=>sq(p.x-x,p.z-z)<23**2))return;
    put(x,z);
  }
  // The first string is off the starboard side of the idle run.
  for(let i=0;i<2;i++)place(launch.x-36-i*6,launch.z+76+i*48);
  // Offset from the centerline on alternate banks. Leave space around
  // navigation turns, ramps and every fishing approach.
  let side=-1;
  for(const [a,b,c,d] of routes){
    const span=Math.hypot(c-a,d-b);
    if(span<129)continue;
    const u=(c-a)/span,v=(d-b)/span;
    for(let at=Math.min(150,span*.48);at<span-50;at+=440+roll()*300){
      side=-side;
      const near=Math.min(167,basin.distance(a+at*u,b+at*v));
      const across=side*clamp(near*(.39+.36*roll()),25,132);
      const count=2+Math.floor(roll()*2);
      for(let j=0;j<count;j++){
        const offset=across+roll()*5;
        const t=at+34*(j-(count-1)*.5)+roll()*4;
        if(t>25&&t<span-25)place(a+t*u+v*offset,b+t*v-u*offset);
      }
    }
  }
  // Away from the marked routes, align short strings with the SDF contours.
  for(let i=0;i<1150;i++){
    const x=3000-roll()*18500,z=3750-roll()*15900;
    const dist=basin.distance(x,z);
    if(dist<35||dist>127)continue;
    const u=basin.distance(x,z+6)-basin.distance(x,z-6);
    const v=basin.distance(x-6,z)-basin.distance(x+6,z);
    const len=Math.hypot(u,v);
    if(len<2)continue;
    for(let k=-1;k<=1;k++)place(x+u*36*k/len,z+v*36*k/len);
  }
  return pots;
}

// The float can pass under the bow. The line catches when the lower unit
// crosses it. Sweep the transom between frames, even on the 1,600 hp rig.
export function potWatch(basin,all=potField(basin)){
  let cx=Infinity,cz=Infinity,ax,az,locked=0;
  const near=[];
  function recenter(b){
    if(sq(b.x-cx,b.z-cz)<58**2)return;
    near.length=0;cx=b.x;cz=b.z;
    for(const p of all)if(sq(p.x-cx,p.z-cz)<255**2)near.push(p);
  }
  function reset(){
    for(const p of all)p.cut=false;
    near.length=0;cx=cz=Infinity;ax=az=undefined;locked=0;
  }
  function advance(b,dt,monitor=true){
    recenter(b);
    const sn=Math.sin(b.yaw),cs=Math.cos(b.yaw);
    const x=b.x-motorOffset*sn,z=b.z+motorOffset*cs;
    // A jump or a skipped launch frame must never draw a virtual collision
    // across a creek. A boosted quad travels up to 9.2 m in one tick.
    const canHit=monitor&&!b.disabled&&!b.airborne&&Math.abs(b.speed)>.6&&sq(x-ax,z-az)<10**2;
    let ahead=Infinity,hit=false;
    locked=Math.max(0,locked-dt);
    if(monitor&&!b.disabled)for(const p of near){
      if(p.cut)continue;
      const dx=p.x-b.x,dz=p.z-b.z,side=dx*cs+dz*sn;
      const along=(dx*sn-dz*cs)*(b.speed<0?-1:1);
      if(Math.abs(side)<2.8&&along>0&&along<Math.min(144,45+Math.abs(b.speed)*2))
        ahead=Math.min(ahead,along);
      if(canHit&&!locked&&clipsLine(p,b.engines,ax,az,x,z)){
        p.cut=hit=true;
        locked=.28;
      }
    }
    ax=x;az=z;
    if(hit)strike(b,'pot',Math.abs(b.speed));
    return {hit,ahead};
  }
  return {reset,advance,near,all,recenter};
}

// Pick a side with an unobstructed run next to the drifting boat. An
// emergency near a dock can use a shorter approach. Sample both sides.
const offset=d=>d*d/(d+10);
export function approach(b,clearance){
  const sn=Math.sin(b.yaw),cs=Math.cos(b.yaw);
  let best;
  for(const side of [1,-1])for(const angle of [.66,1.08,.19,2.1,2.6]){
    let reach=0;
    const u=side*Math.sin(angle),v=-Math.cos(angle);
    for(let t=0;t<=82;t+=2){
      const x=3.03*side+offset(t)*u,z=t*v;
      // In the final few metres the rescue boat is parallel and slow.
      // A wide turning radius here would place her instantly at the dock.
      const needed=3.03+1.47*clamp(t/4);
      if(clearance(b.x+x*cs-z*sn,b.z+x*sn+z*cs)<needed)break;
      reach=t;
    }
    if(!best||reach>best.reach)best={side,u,v,reach};
    if(reach===82)return best;
  }
  return best;
}

// The skiff starts ahead and outboard and turns parallel as she draws
// alongside. Positions are boat-local (+z aft), distances in metres.
export function towPose(plan,t){
  const progress=clamp((t-1.45)/(berthTime-1.45));
  const left=(1-progress)**2;
  const d=plan.reach*left;
  // Steer along the exact tangent of the curved approach. A skiff
  // approaching from astern comes alongside bow-to-bow with the player.
  const lateral=plan.u*(1-100/((d+10)**2));
  const yaw=plan.v<0?Math.PI+Math.atan2(lateral,-plan.v):Math.atan2(-lateral,plan.v);
  const speed=progress?2*plan.reach*(1-progress)*Math.hypot(lateral,plan.v)/(berthTime-1.45):0;
  return {x:plan.side*3.03+plan.u*offset(d),z:plan.v*d,yaw,speed};
}

// Look ahead before cutting to the tow. Leave room for the second hull
// and the full exit shot, including a margin at either side of the bow.
export function towChannel(b,clearance){
  let best={reach:0,yaw:b.yaw};
  for(let i=0;i<24;i++){
    const yaw=b.yaw+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/12;
    const sn=Math.sin(yaw),cs=Math.cos(yaw);
    let reach=0;
    for(let d=0;d<=34;d++){
      if(clearance(b.x+sn*d,b.z-cs*d)<4.25)break;
      reach=d;
    }
    if(reach>best.reach)best={reach,yaw};
    if(reach===34)break;
  }
  return best;
}
