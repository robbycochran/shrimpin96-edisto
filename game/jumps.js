/** @import {Boat} from './drive.js' */
import {clamp,damp} from './math.js';
import {boats as rigs,boatId} from './boats.js';
import {moulds} from './hull.js';
import {UNIT} from './channel.js';
import {atMarina,quayAngle} from './shore/marina.js';

// The marker is the start of the run. The ramp origin is the high lip.
// The same measurements drive deck construction and the keel contact.
export const length=15.6,height=3.12,width=11.8;
// The long trawler and the work scow set the outer limits. Other
// surfaces only catch a keel over their own footprint.
const standard={run:length,beam:width};
export const spans={
  wreck:{run:length,beam:4.6},
  gate:{run:12.8,beam:10.4},
  roof:{run:10.4,beam:7.6},
  slides:{run:9.6,beam:5.4},
  blob:{run:6.8,beam:5.6}
};
// The two spars bend out towards the submerged stern at the last frame.
export const sparJoint=9;
const flare=u=>Math.max(0,1-u*spans.wreck.run/(spans.wreck.run-sparJoint));
export function wreckRail(u){
  return 1.76+(spans.wreck.beam/2-1.76)*flare(u);
}

// The keel straddles the low divider at the center of the slides.
export function rampRise(kind,u,across=0){
  if(kind==='slides'){
    const divider=.33*(1-(1-u)**5)*clamp(1-Math.abs(across)/.54);
    return height*(u-.103*Math.sin(2*Math.PI*u))+divider;
  }
  if(kind==='blob')return Math.max(0,height*u*(2-u)-.085*across**2);
  if(kind==='wreck')return Math.max(0,height*u-.05*across*clamp(u*6));
  return height*u;
}

export const approachCans=[88,37];
export const towAside=13.4,towBehind=32;
// The trailer run heads down the wharf towards Pressley’s, 60 m out
// from the boardwalk. Keep the original Sound jump in place.
const [marinaX,marinaZ]=atMarina(399,60);
/** @type {[string,number,number,number,string][]} */
const rampSites=[
  ['Sound jump',-67,56,-2.19,'wreck'],
  ['South Edisto jump',-634,-677,-1.73,'gate'],
  ['Atlantic jump',494,325,1.08,'wreck'],
  ['Bennett’s Point roof',-1464,-947,3,'roof'],
  ['Edisto Beach slides',222,385,-.9,'slides'],
  ['Big Bay blob',100,46,-2.8,'blob'],
  ['Marina jump',marinaX/UNIT,marinaZ/UNIT,quayAngle-Math.PI/2,'gate']
];
// Where a boat waits on the run-in to a ramp, lined up with it.
export const runUp=i=>{const {x,z,yaw}=jumps[i];return {x,z,yaw}};
// The same line, further back while other boats wait on it.
export function openRun(i,boats){
  const start=runUp(i);
  for(let back=0;back<=112;back+=16){
    const x=start.x-back*Math.sin(start.yaw),z=start.z+back*Math.cos(start.yaw);
    if(boats.every(b=>Math.hypot(b.x-x,b.z-z)>=10))return {x,z,yaw:start.yaw};
  }
  return start;
}
export const jumps=rampSites.map(([name,x,z,yaw,kind])=>{
  x*=UNIT;z*=UNIT;
  return {name,x,z,yaw,pad:{name,kind,x:x+138*Math.sin(yaw),z:z-138*Math.cos(yaw),yaw}};
});

export function towPad(ship,pad){
  const s=Math.sin(ship.yaw),c=Math.cos(ship.yaw);
  pad.yaw=ship.yaw;
  pad.x=ship.x+c*towAside-s*towBehind;
  pad.z=ship.z+s*towAside+c*towBehind;
  pad.speed=ship.velocity;
  return pad;
}

/** @param {Boat} b */
export function clearFlight(b){
  b.airborne=false;
  b.riding=null;
  b.launchRamp='';
  b.air=b.airPitch=b.vy=b.landKick=b.flight=0;
  b.dip=b.nod=0;b.landing=null;
}

// A landing carries the hull below its resting line. Buoyancy throws it
// back and the bow slaps, then both die out in about a second. This only
// moves the picture. Speed and steering never read it. The time since the
// landing is enough to work it out, so the film can seek through one too.
const settled=2.5;
export function splashdown(b,since,{fall,nose,energy}){
  if(since>settled){b.landing=null;b.dip=b.nod=0;return}
  // Keep the entry velocity through contact. Cap the stroke on steep
  // ramp drops, then let the boat come back on plane with one smaller lift.
  // Low transoms have less freeboard to spend before the deck goes under.
  const {hull,sink}=rigs[boatId(b.model)];
  const freeboard=moulds[hull].stations[0][2]-sink;
  const stroke=clamp(freeboard/.73);
  const decay=Math.exp(-4.5*since);
  b.dip=-clamp(fall,0,8.2)*stroke*decay*Math.sin(11.3*since)/11.3;
  // The bow carries its entry angle into the stroke. Pressure under the
  // forward chines lifts it as the stern loads, just behind peak immersion.
  const turn=13*since,c=Math.cos(turn);
  b.nod=decay*(nose*(c+4.5/13*Math.sin(turn))+.09*energy*stroke*(1-c));
}

// A vee can't stand level on a flat deck. It falls onto the side the boat is
// steering or drifting toward and rocks once. Some of the lean goes into the
// air with it. The three-point bottom of the 17 stands flatter.
/** @param {Boat} b */
function teeter(b,dt){
  let lean=0;
  if(b.riding){
    const p=b.riding,off=(b.x-p.x)*Math.cos(p.yaw)+(b.z-p.z)*Math.sin(p.yaw);
    b.tipSide||=Math.sign(Math.abs(b.steer)>.08?b.steer:Math.abs(b.slip)>.15?b.slip:off)||1;
    lean=-b.tipSide*(b.model==='190'||b.model==='19'||b.model==='204c'?.048:.02);
  }else b.tipSide=0;
  if(!lean&&!b.tip&&!b.tipSpeed)return;
  const [pull,drag]=b.airborne?[2.5,1.2]:[70,5];
  b.tipSpeed+=dt*(pull*(lean-b.tip)-drag*b.tipSpeed);b.tip+=dt*b.tipSpeed;
  if(!lean&&Math.abs(b.tip)+Math.abs(b.tipSpeed)<1e-4)b.tip=b.tipSpeed=0;
}

// Only a keel that entered between the spars can ride them. Push it out
// of the timber, keep its forward momentum and let it steer back in.
/** @param {Boat} b */
function slideAlongSpar(b,yaw,s,c,u,across,dt){
  // The gap narrows as the boat settles out of the water onto the planks.
  const limit=wreckRail(u)-.38-.36*(1-flare(u));
  if(Math.abs(across)<=limit)return across;
  const side=Math.sign(across),edge=side*limit;
  b.x+=c*(edge-across);b.z+=s*(edge-across);
  const angle=b.yaw-yaw,sn=Math.sin(angle),cs=Math.cos(angle);
  if(side*(sn*b.speed+cs*b.slip)>0){
    const forward=cs*b.speed-sn*b.slip;
    if(side*sn>0)b.yaw-=sn*(1-Math.exp(-9*dt));
    if(side*b.yawRate>0)b.yawRate=0;
    b.speed=forward*Math.cos(b.yaw-yaw);
    b.slip=-forward*Math.sin(b.yaw-yaw);
  }
  return edge;
}

// Apply after each substep, so even a boosted rig must enter at the low
// edge. Steering off a pontoon gives a shorter drop than hitting the lip.
/** @param {Boat} b */
export function rampMotion(b,dt,trolling){
  b.landKick*=Math.exp(-dt*5.2);
  if(b.landing)splashdown(b,b.landing.since+=dt,b.landing);
  teeter(b,dt);
  if(!b.riding&&!b.airborne){
    if(b.disabled||trolling||b.speed<4||!b.ramps)return;
    for(const pad of b.ramps){
      const dx=b.x-pad.x,dz=b.z-pad.z;
      if(Math.abs(dx)>21||Math.abs(dz)>21)continue;
      const s=Math.sin(pad.yaw),c=Math.cos(pad.yaw);
      const along=dx*s-dz*c;
      const {run,beam}=spans[pad.kind]??standard;
      if(along< -run-2||along> -run||Math.abs(dx*c+dz*s)>beam*.5-.38)continue;
      if(Math.cos(b.yaw-pad.yaw)<.74)continue;
      b.riding=pad;break;
    }
  }
  if(b.riding){
    const p=b.riding,s=Math.sin(p.yaw),c=Math.cos(p.yaw);
    const dx=b.x-p.x,dz=b.z-p.z,along=dx*s-dz*c;
    const {run,beam}=spans[p.kind]??standard;
    const u=clamp(1+along/run);
    let across=dx*c+dz*s;
    if(p.kind==='wreck'&&!b.disabled&&b.speed>1)across=slideAlongSpar(b,p.yaw,s,c,u,across,dt);
    const edge=Math.abs(across)>beam*.5-.18;
    // Ride the contour, keeping the same launch impulse for scoring.
    const tilt=(rampRise(p.kind,u+.01,across)-rampRise(p.kind,u-.01,across))/(.02*run);
    const pitch=Math.atan(height/length)*Math.cos(b.yaw-p.yaw);
    b.air=rampRise(p.kind,u,across)+.21*u;
    b.airPitch=Math.atan(tilt)*Math.cos(b.yaw-p.yaw)*clamp(u*4);
    if(!edge&&!b.disabled&&along<0&&along> -run-3&&b.speed>1)return;
    b.riding=null;
    b.launchKind='ramp';
    if(b.air<.08){clearFlight(b);return}
    // Only a launch over the lip of a fixed ramp earns its name.
    // A slide off the side still uses the normal drop and splash.
    b.launchRamp=!edge&&!b.disabled&&along>=0&&b.speed>1?p.name||'':'';
    b.airborne=true;
    b.vy=edge||b.disabled?0:clamp((b.speed-(p.speed||0))*Math.tan(pitch)*1.15,0,12.85);
    b.speed*=Math.cos(pitch);
    b.flight=0;
    return;
  }
  if(!b.airborne)return;
  // Preserve launch velocity in air. The bow settles by the apex and
  // meets the water slightly bow-down, then the existing slam drives spray.
  b.air+=dt*(b.vy-4.905*dt);
  b.vy-=9.81*dt;
  b.flight+=dt*Math.hypot(b.speed,b.slip);
  b.airPitch=damp(b.airPitch,clamp(.026+b.vy*.022,-.14,.29),4.3,dt);
  if(b.vy>0||b.air>3.45)return;
  const surface=b.levelAt?b.levelAt(b.x,b.z):0;
  if(b.air>surface)return;
  const energy=clamp((1.2-b.vy+.048*b.speed)/11);
  b.swell=surface;
  const distance=b.flight,ramp=b.launchRamp,fall=-b.vy,nose=b.airPitch;
  clearFlight(b);
  b.speed*=1-.085*energy;
  b.coolOff=b.launchKind==='wave'?2.45:b.launchKind==='ramp'?.73:1.13;
  b.pounding=energy;
  b.landKick=energy;
  // Freeze the wave under the chines at contact. In the time the spray
  // crosses the bottom, the boat can already be on the back of the crest.
  // Positive sweep is stern first, negative is bow first.
  const sn=Math.sin(b.yaw),cs=Math.cos(b.yaw);
  const slope=b.levelAt?(b.levelAt(b.x+1.6*sn,b.z-1.6*cs)-b.levelAt(b.x-2.6*sn,b.z+2.6*cs))/4.2:0;
  const sweep=clamp(4.2*(nose+b.pitch+b.climbing-slope)/Math.max(2,fall),-.13,.13);
  b.landing={since:0,fall,nose,energy,slope,sweep};
  splashdown(b,0,b.landing);
  b.floatState=null;
  if(distance>5){
    b.lastKind=b.launchKind;
    b.lastRamp=ramp;
    b.lastJump=distance;
    b.record=Math.max(b.record,distance);
    b.landings++;
  }
}

// Shared by the live compass inset and the chart.
export function jumpMark(ctx,x,y,yaw,size){
  ctx.save();ctx.translate(x,y);ctx.rotate(yaw);ctx.scale(size,size);
  for(const w of [5,2.6]){
    ctx.strokeStyle=w>3?'#102932':'#ffbf47';
    ctx.lineWidth=w;ctx.beginPath();
    for(const z of [-3,3]){ctx.moveTo(-6,z+2);ctx.lineTo(0,z-2);ctx.lineTo(6,z+2)}
    ctx.stroke();
  }
  ctx.restore();
}

// Sweep the bow across the last frame, including intermediate crest
// samples for the fastest rigs. A parallel run in the trough, slow
// crossing or a heavy plowing bow won't get the same lift.
/** @param {Boat} b */
export function crestJump(b,sea,allowed){
  const speed=b.speed;
  if(!allowed||b.disabled||b.airborne||b.riding||b.coolOff||speed<9||b.mud||b.impact>0)return;
  const ocean=sea>.18,wakes=b.rollers?.near.length>0;
  if(!ocean&&!wakes)return;
  const dx=b.x-b.prevX,dz=b.z-b.prevZ;
  const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.87));
  const sn=Math.sin(b.yaw),cs=Math.cos(b.yaw);
  const trim=1-.61*b.plow;
  let power=0,pitch=0,kind='',crest=0;
  for(let i=1;i<=count;i++){
    const k=i/count;
    const x=b.prevX+k*dx+.81*sn,z=b.prevZ+k*dz-.81*cs;
    if(wakes){
      const ridge=b.rollers.height(x,z);
      if(ridge>.16){
        const rise=ridge-b.rollers.height(x-sn*1.61,z+cs*1.61);
        if(rise>.115){
          // Estimate the top of the face under the remaining bow. Using
          // only the first sample above threshold penalizes high frame
          // rates, which hit the bottom edge earlier than coarse steps.
          let peak=ridge,face=rise;
          for(let d=.53;d<1.62;d+=.53){
            const ahead=b.rollers.height(x+sn*d,z-cs*d);
            if(ahead<=peak)break;
            peak=ahead;
            face=Math.max(face,peak-b.rollers.height(x+sn*(d-1.61),z-cs*(d-1.61)));
          }
          const v=trim*Math.sqrt(clamp((speed-8)/24))*(2.26+3.97*face+1.17*peak);
          if(v>power){power=v;pitch=.16+.14*face;kind='wake';crest=b.levelAt(x,z)+peak-ridge}
        }
      }
    }
    if(ocean&&speed>10){
      const h=b.levelAt(x,z);
      if(h<.28)continue;
      const past=b.levelAt(x-2.9*sn,z+2.9*cs);
      const next=b.levelAt(x+1.77*sn,z-1.77*cs);
      const slope=(h-past)/2.9;
      const front=h-next;
      // The stern still has lift while the wave falls away under the bow.
      if(slope>.105&&front>-.086&&slope+front*.42>.23){
        const v=trim*clamp((speed-8.5)/7)*(.72+clamp(speed,0,38)*slope*.593+1.27*h);
        if(v>power){power=v;pitch=.066+slope*.42;kind='wave';crest=h}
      }
    }
  }
  if(power<2.82)return;
  b.launchKind=kind;
  b.airborne=true;b.flight=0;
  b.air=clamp(Math.max(b.swell,crest),.09,2.68);
  b.vy=clamp(power,2.75,6.81);
  b.airPitch=clamp(pitch,.086,.325);
  b.speed*=Math.cos(b.airPitch*.68);
  b.pounding=clamp(power*.086);
}
