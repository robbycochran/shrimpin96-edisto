import {staff} from './pennant.js';
import {jumps,towPad,spans} from './jumps.js';
import {pontoon} from './pontoon.js';
import {white,blue,rust,wood,yellow,cable,workingLights,trawler,dredge} from './shore/marine-gear.js';
import {creekBoat} from './creek-boat.js';
import {showLamps} from './whaler-fittings.js';
import {followTrawler} from './wildlife/gulls.js';
import {motion,surfaceAt} from './swell.js';
import {buoys} from './place-data.js';
import {lighting} from './sky.js';
import {clamp,randomSeed} from './math.js';
import {worldLine,UNIT,b5} from './channel.js';
import * as T from 'three';
import {beacons} from './soundings.js';
import {rod,mesh,finish,batch,shareShapes,paint,ditherFade} from './shapes.js';

// Charted aids plus small practice markers in the widened game channel.
export const aids=beacons.concat(buoys).map(([x,z,name,color])=>({
  x:x*UNIT,z:z*UNIT,name,label:name.split(' ').pop(),red:color.startsWith('3'),buoy:name.includes('Buoy')
}))
  .concat([[370,-86],[409,-59],[317,-132],[326,-139],b5,[411,51],[289,113],[315,121]].map(([x,z],i)=>
    ({x:x*UNIT,z:z*UNIT,name:'Game marker B'+(i+1),label:'B'+(i+1),red:i%2===1,game:true})));

// Dozens of markers come in a few builds. Make each build once. Only the
// lettered sign belongs to a single marker. Until its marker comes into
// range, a sign borrows the first one's lettering, which nobody sees.
const builds=new Map(),blank=new T.MeshBasicMaterial();
const signFade=[290,360],signRange=395;
function daymark(scene,a){
  const lit=a.name.includes(a.buoy?'Lighted':'Light');
  const key=[a.red,a.buoy,lit].join();
  if(!builds.has(key))builds.set(key,markerBuild(a,lit));
  const g=builds.get(key).clone();
  g.position.set(a.x,0,a.z);g.userData.urgent=3;scene.add(g);
  if(!a.buoy)g.rotation.y=a.game&&a.z<0?.61:-.31;
  g.userData.faces=g.children.filter(part=>part.material===blank);
  return g;
}
function letter(g,material){
  for(const part of g.userData.faces){
    part.material=material;
    ditherFade(part,...signFade);
  }
}
function lettering(a){
  const texture=paint(192,192,(c,w,h)=>{
    c.fillStyle=a.red?'#eb371c':'#08814e';
    c.beginPath();c.moveTo(a.red?96:0,0);c.lineTo(a.red?192:0,192);
    c.lineTo(a.red?0:192,192);if(!a.red)c.lineTo(192,0);
    c.closePath();c.fill();c.strokeStyle='#e9e5ca';c.lineWidth=7;c.stroke();
    c.textAlign='center';c.fillStyle='white';c.font='bold '+(a.label.length>2?53:78)+'px Arial';
    c.fillText(a.label,w/2,a.red?164:121,128);
  });
  return finish(0xffffff,.69,.02,{map:texture,alphaTest:.5,side:T.DoubleSide,emissiveMap:texture,emissive:0x777777});
}
function markerBuild(a,lit){
  const g=new T.Group(),m=blank;
  if(a.buoy){
    const hull=finish(a.red?0xbf301d:0x057648,.48,.12);
    rod(g,hull,[0,-.52,0],[0,.29,0],.49,.49,16);
    rod(g,cable,[0,.04,0],[0,.12,0],.515,.515,16);
    rod(g,hull,[0,.27,0],[0,1.13,0],.43,a.red?.095:.43,16);
    for(let i=0;i<4;i++){
      const t=i*Math.PI/2,d=a.red?.315:.44;
      const plate=mesh(g,new T.PlaneGeometry(.52,.54),m,Math.sin(t)*d,.64,Math.cos(t)*d);
      plate.rotation.y=t;
      if(a.red)plate.rotateX(.37);
    }
    if(lit){
      rod(g,hull,[0,1.02,0],[0,1.46,0],.065);
      rod(g,finish(0xfff6bc,.29,0,{emissive:a.red?0xff310e:0x21ff52}),[0,1.46,0],[0,1.64,0],.095);
    }
    return batch(g,{palette:true});
  }
  rod(g,wood,[0,-.7,0],[0,3.6,0],.142,.115);
  rod(g,cable,[0,-.3,0],[0,.34,0],.15,.146);
  for(const s of [-1,1]){
    mesh(g,new T.PlaneGeometry(1.23,1.28),m,0,2.97,.153*s).rotation.y=s===1?0:Math.PI;
    rod(g,cable,[-.37,2.51,.142*s],[.37,2.51,.142*s],.032);
  }
  if(lit)rod(g,finish(a.red?0xff5022:0x33e382,.25,0,{emissive:a.red?0xff1300:0x10ff53}),[0,3.61,0],[0,3.86,0],.134);
  batch(g);
  for(const part of g.children)part.userData.daymark=true;
  return g;
}

// Gentle constant-radius bends keep the towline taut and let a helmsman
// line up from astern without a sudden sideways sweep at the turnaround.
function dredgeRun(x,z,length,beam,bearing){
  const s=Math.sin(bearing),c=Math.cos(bearing);
  return Array.from({length:24},(_,i)=>{
    const u=beam*Math.sin(i*Math.PI/12),v=length*Math.cos(i*Math.PI/12);
    return [x+u*c-v*s,z+u*s+v*c];
  });
}
export const routes=[
  // Pass the courtesy pier at idle on the way out. The return leg stays
  // west of the fleet slips even when a synchronized skiff cannot yield.
  ['Recreational',2,[[429.4,-39],[430.35,-33.6],[428,-21],[413,32],[396,75],[405,28],[421,-10],[416.8,-33],[414,-45],[396,-72],[387,-89],[414,-64]]],
  ['Shrimp boat',2.26,[[21,79],[-4,0],[-49,-67],[-105,-176],[-107,-210],[-71,-134],[-27,-52],[35,5],[75,156],[53,177]],'Salty Belle'],
  ['Dredger',1.4,dredgeRun(-174,-236,55,34,-.6)],
  ['Recreational',6.7,[[82,209],[101,287],[108,381],[70,400],[27,305],[19,211]]],
  ['Shrimp boat',2.08,[[-361,-530],[-430,-567],[-572,-624],[-508,-623],[-385,-567],[-310,-488]],'Sweet Pea'],
  ['Recreational',4.9,[[-815,-374],[-791,-320],[-780,-204],[-802,-161],[-811,-272]]],
  ['Dredger',1.14,dredgeRun(68,290,54,32,-.35)]
].map(([name,speed,line,call])=>[name,speed,worldLine(line),call]);

export function passage([name,speed,path,call],i){
  const curve=speed?new T.CatmullRomCurve3(path.map(([x,z])=>new T.Vector3(x,0,z)),true):null;
  const small=name==='Recreational',towed=name==='Dredger',start=i*.143%1;
  return {name,call,speed,velocity:0,curve,length:curve?.getLength(),start,u:start,x:path[0][0],z:path[0][1],
    pad:towed?{towed:true,kind:'gate'}:null,yaw:.12,half:towed?10.5:small?2.61:5.97,radius:towed?4.3:small?1.18:2.6};
}
const pos=new T.Vector3(),dir=new T.Vector3();
export function sail(v,b,time,dt,shared){
  if(!v.curve)return;
  // Follow the same distance along the closed spline on every client.
  // Solo traffic can still yield to the one player in that world.
  const k=shared?1:clamp((Math.hypot(b.x-v.x,b.z-v.z)-v.half-v.radius-6)*.082);
  v.velocity=k*v.speed;
  v.u=shared?(v.start+time*v.speed/v.length)%1:(v.u+dt*v.velocity/v.length)%1;
  v.curve.getPointAt(v.u,pos);v.curve.getTangentAt(v.u,dir);
  v.x=pos.x;v.z=pos.z;v.yaw=Math.atan2(dir.x,-dir.z);
  if(v.pad)towPad(v,v.pad);
}

// A Marina jump passes the DNR skiff from the lip until a second after
// touchdown, moored or in pursuit. A slow boat drops short of it and
// coasts through, so wait for the stern to clear before it is solid again.
// One in pursuit can keep alongside, so stop waiting when the splash dies out.
const settle=1,sternRoom=4;
const near=(skiff,boat)=>!!skiff&&hullGap(skiff,boat.x,boat.z)<sternRoom;
export class Flyover{
  passing=false;
  over(boat,moored,pursuer){
    if(boat?.airborne&&boat.launchRamp==='Marina jump')return this.passing=true;
    if(!this.passing||!boat)return false;
    return this.passing=boat.landing?.since<settle||
      near(moored,boat)||!!boat.landing&&near(pursuer,boat);
  }
}

function hullGap(b,x,z){
  const dx=x-b.x,dz=z-b.z;
  if(Math.abs(dx)>30||Math.abs(dz)>30)return 100;
  const sn=Math.sin(b.yaw),cs=Math.cos(b.yaw),along=clamp(dx*sn-dz*cs,-b.half,b.half);
  return Math.hypot(dx-sn*along,dz+cs*along)-b.radius;
}
export function trafficGap(fleet,x,z){
  let d=100;
  for(const a of aids)if(Math.abs(x-a.x)<20)d=Math.min(d,Math.hypot(x-a.x,z-a.z)-(a.buoy?.52:.24));
  for(const b of fleet)d=Math.min(d,hullGap(b,x,z));
  return d;
}

// Solid parts outside the run, in the same local frame as the model.
// The last few metres at the foot of each run are awash. This leaves
// room for the bow probes before the keel starts riding the surface.
const obstacles={
  wreck:[[-9,-1,-6,3],[-6,-2,3,10],[-14,-4,10,12]],
  gate:[[-6.2,-5.2,-2,11],[5.2,7.5,-2,11]],
  roof:[[-7.2,-4.4,-4.8,9]],
  slides:[[2.55,5.8,-3.2,2.1]],
  blob:[[3.4,6.7,-4,1.4]]
};
function structureGap(ramps,x,z,boat){
  if(boat?.airborne)return Infinity;
  let gap=Infinity;
  for(const p of ramps){
    const dx=x-p.x,dz=z-p.z;
    if(!(Math.abs(dx)<27&&Math.abs(dz)<27)||boat?.riding===p)continue;
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw),u=dx*c+dz*s,v=dz*c-dx*s;
    const boxGap=(l,r,a,b)=>Math.hypot(Math.max(l-u,u-r,0),Math.max(a-v,v-b,0));
    const {beam,run}=spans[p.kind];
    gap=Math.min(gap,boxGap(-beam/2,beam/2,p.kind==='wreck'?-8:-1.5,run-2));
    for(const [l,r,a,b] of obstacles[p.kind])gap=Math.min(gap,boxGap(l,r,a,b));
    if(p.kind==='gate'&&!p.towed)gap=Math.min(gap,boxGap(-15,-7,-11,15));
  }
  return gap;
}

export function makeTraffic(scene,waterContact){
  const random=randomSeed(718);
  const wear=paint(512,256,(c,w,h)=>{
    c.fillStyle='#f7f4e7';c.fillRect(0,0,w,h);
    for(let i=0;i<5800;i++){
      c.fillStyle=i%5?'#57473213':'#a64b2926';
      c.fillRect(random()*w,random()*h,1+random()*2,.33+random()**6*48);
    }
    for(let i=0;i<8;i++){
      c.fillStyle='#60564244';c.fillRect(0,32*i,w,1);
      c.fillStyle='#ffffff';c.fillRect(0,32*i+1,w,1);
    }
  });
  for(const material of [wood,white,blue,rust,yellow]){
    material.map=wear;material.bumpMap=wear;material.bumpScale=.056;
  }
  const signs=aids.map(a=>daymark(scene,a)),lettered=new Set();
  const first=lettering(aids[0]);
  for(const g of signs){ditherFade(g,...signFade);letter(g,first)}
  lettered.add(signs[0]);
  // One canvas a frame, nearest first. The fade hides a marker for the last
  // 35 m of its range, so its sign is ready before it can be seen.
  function letterNearest(b){
    let next,nearest=signRange;
    signs.forEach((g,i)=>{
      const d=Math.hypot(b.x-aids[i].x,b.z-aids[i].z);
      if(d<nearest&&!lettered.has(g)){nearest=d;next=i}
    });
    if(next===undefined)return;
    letter(signs[next],lettering(aids[next]));
    lettered.add(signs[next]);
  }
  const localFlags=['USA','Clemson','USC'];
  let skiff=0;
  const fleet=routes.map((route,i)=>{
    const boat=passage(route,i),{name,call}=boat;
    const g=boat.g=new T.Group();scene.add(g);g.name=call||name;g.userData.urgent=3;
    boat.lamps=boat.pad?dredge(g):call?trawler(g,false,call):creekBoat(g,skiff,cable);
    batch(g,{palette:true});
    // The dredger's and the shrimp boats' own shaders come after the first houses and the first
    // throw. Built when the dredger first came into view, they froze an iPhone 13 mini for two seconds.
    g.traverse(o=>{o.castShadow=false;if(boat.pad||call)o.userData.turn=-1.4});
    if(!boat.pad){
      boat.fly=call?staff(g,-2.07,1.18,7.48,1.79):staff(g,-.926,.676,2.608,1.22);
      boat.colors=call?'USA':localFlags[skiff++%localFlags.length];
    }
    if(call)boat.gulls=followTrawler(scene,8192+i);
    return boat;
  });
  const ramps=[...jumps.map(p=>({...p.pad})),...fleet.flatMap(v=>v.pad?[v.pad]:[])];
  shareShapes(fleet.map(v=>v.g));
  const scenery=pontoon(scene,ramps,fleet.find(v=>v.pad).g,waterContact);
  const fixed=ramps.filter(p=>!p.towed);
  for(const v of fleet)ditherFade(v.g,540,645);
  for(const v of fleet)showLamps(v.g,v.lamps);
  function navigate(b,time,dt,shared){
    for(const v of fleet)sail(v,b,time,dt,shared);
  }
  function update(b,time,waterGap,storm,depthAt){
    workingLights(lighting.night.value);
    scenery.prepare(b);
    scenery.update(b);
    for(const p of ramps){
      const g=p.model;
      if(!g)continue;
      g.visible=Math.hypot(b.x-p.x,b.z-p.z)<610;
      if(!g.visible)continue;
      if(p.kind==='roof'){
        g.position.set(p.x,0,p.z);
        g.rotation.y=-p.yaw;
        continue;
      }
      const range2=p.water?(b.x-p.x)**2+(b.z-p.z)**2:Infinity;
      if(range2<52**2)p.water.draw(p);
      const heave=surfaceAt(p.x,p.z,time,waterGap(p.x,p.z),storm,depthAt);
      g.position.set(p.x,heave*.47,p.z);
      g.rotation.set(.005*Math.sin(p.x+time*1.18),-p.yaw,.013*Math.cos(p.z+time*1.4),'YXZ');
      if(p.corks&&b.levelAt&&range2<88**2)p.corks(b.levelAt,Math.sqrt(range2));
    }
    letterNearest(b);
    signs.forEach((g,i)=>{
      const {x,z,buoy}=aids[i];
      g.visible=lettered.has(g)&&Math.hypot(b.x-x,b.z-z)<signRange;
      if(!g.visible)return;
      waterContact?.(x,z,buoy?.49:.15);
      if(!buoy)return;
      g.position.y=surfaceAt(x,z,time,waterGap(x,z),storm,depthAt);
      const sway=.071+storm*.22;
      g.rotation.set(sway*Math.cos(x+time*1.36),.33,sway*Math.sin(z+time*1.73));
    });
    for(const v of fleet){
      const dist=Math.hypot(b.x-v.x,b.z-v.z);
      v.g.visible=dist<685;
      v.gulls?.(v,time,lighting.night.value);
      if(v.g.visible){
        v.fly?.(time,v.yaw,v.velocity,dist<155,v.colors);
        motion(v,time,waterGap(v.x,v.z),0,storm,null,null,depthAt);
        const factor=Math.min(1,3.6/v.half);
        v.g.userData.pace=v.velocity;
        v.g.position.set(v.x,v.swell+Math.sin(time*1.6+v.z)*.048,v.z);
        v.g.rotation.set(v.surge*factor+.012*Math.cos(time*2.2),-v.yaw,v.bank*factor+.018*Math.sin(time*2),'YXZ');
      }
    }
  }
  const flyover=new Flyover();
  return {fleet,ramps,navigate,update,prepare:scenery.prepare,
  // The chart should route around permanent obstructions. A tow can
  // have moved a long way by the time the helm reaches this leg. Markers
  // can stand right on the channel line, so the helm steers around those.
  courseWater(basin){
    return {markers:aids,clearance:(x,z)=>Math.min(basin.clearance(x,z),scenery.clearance(x,z),structureGap(fixed,x,z,null))};
  },
  clearance(x,z,boat){
    let d=Math.min(trafficGap(fleet,x,z),scenery.clearance(x,z),structureGap(ramps,x,z,boat));
    if(!flyover.over(boat,this.watchBoat,this.patrol?.active&&this.patrol)){
      if(this.watchBoat)d=Math.min(d,hullGap(this.watchBoat,x,z));
      if(this.patrol?.active)d=Math.min(d,hullGap(this.patrol,x,z));
    }
    return d;
  }};
}
