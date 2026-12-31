// Rain on the boat's acrylic. Work in hull space, even when the camera
// leaves the wheel. Distances on the glass and drop radii are millimetres.
import {Box3,Quaternion,Triangle,Vector3} from 'three';
import {clamp,randomSeed} from './math.js';

export const columns=256,rows=64;
const tick=1/30;
// The streaks in the air stand for far more rain than they number. Real
// rain wets a pane until its beads touch, so land several for each streak.
const splash=3;
const wrap=p=>p.x*(1+Math.max(0,p.z+.422)*1.24);

// The windshield can be curved, folded around the console or split in two.
// The hull builder bakes its vertices and the fabric into boat coordinates.
export function panes(model){
  const id=model.userData.boat,roof=model.getObjectByName('T-top');
  const glass=new Set(),faces=[];
  let area=0,low=Infinity,high=-Infinity,width=0;
  model.getObjectByName('Montauk '+id)?.traverse(mesh=>{
    if(mesh.material?.name!=='Windshield')return;
    glass.add(mesh);
    const {attributes:{position},index}=mesh.geometry;
    const point=i=>new Vector3().fromBufferAttribute(position,index?index.getX(i):i);
    for(let i=0;i<(index?.count??position.count);i+=3){
      const t=new Triangle(point(i),point(i+1),point(i+2)),size=t.getArea();
      if(!size)continue;
      for(const p of [t.a,t.b,t.c]){
        low=Math.min(low,p.y);high=Math.max(high,p.y);width=Math.max(width,Math.abs(wrap(p)));
      }
      // Outside points towards the bow (-Z) or out over the gunwale.
      const normal=t.getNormal(new Vector3());
      if(Math.abs(normal.z)>.45?normal.z>0:normal.x*t.getMidpoint(new Vector3()).x<0)normal.negate();
      area+=size;
      faces.push({t,normal,until:area});
    }
  });
  if(!area)return;
  // The console moulding hides the bottom 3 cm on the 190.
  const sill=1000*low+(id==='190'?30:0);
  const cell=Math.max(6,Math.ceil(1000*Math.max(width/(columns/2-2),(high-low)/(rows-2))));
  const canvas=new Box3();
  roof?.traverse(mesh=>{
    if(mesh.visible&&mesh.material?.name==='Sunbrella'){
      const g=mesh.geometry;
      if(!g.boundingBox)g.computeBoundingBox();
      canvas.union(g.boundingBox);
    }
  });
  function sheltered(p,fall){
    if(!roof?.visible||canvas.isEmpty()||fall.y>=0)return false;
    // Project back up the incoming ray to the working height of the fabric.
    const {min,max}=canvas,h=min.y+.4*(max.y-min.y),dt=(p.y-h)/fall.y;
    const x=p.x-dt*fall.x,z=p.z-dt*fall.z;
    return dt>0&&x>=min.x&&x<=max.x&&z>=min.z&&z<=max.z;
  }
  return {glass,area,faces,cell,sill,sheltered};
}

// Pinned drops have different release thresholds. A join conserves volume
// and momentum. Runs leave short, fading wet tracks on the same pane.
export function beads(){
  const random=randomSeed(9837),drops=[],trails=[];
  let cursor=0,time=0;
  function add(x,y,r){
    if(drops.length<256)drops.push({x,y,r,vx:0,vy:0,pin:2.35+random()*1.44,phase:random()*6.28});
  }
  // Damp air hardly dries the glass. Beads last until the rain passes.
  function step(across,down,rain=0){
    time+=tick;
    let n=0;
    for(const d of drops){
      const slide=clamp((d.r-d.pin)/1.85,0,1),speed=166*slide*slide*(3-2*slide);
      const side=across+.075*Math.sin(time*6+d.phase+.036*d.y);
      d.vx+=(side*speed-d.vx)*.43;
      d.vy+=(-down*speed-d.vy)*.43;
      const dx=d.vx*tick,dy=d.vy*tick;
      if(Math.abs(dy)>.24){
        const t=trails[cursor]??={};
        cursor=(cursor+1)%384;
        t.x=d.x+dx/2;t.y=d.y+dy/2;t.r=d.r*.53;t.time=time;
      }
      d.x+=dx;d.y+=dy;
      d.r-=tick*.115*(1-.8*rain)+Math.abs(dy)*.009;
      if(d.y<0||d.r<.55)continue;
      // Only a few dozen drops normally survive at once. Test against
      // the already advanced drops, never against last frame's positions.
      let joined=false;
      for(let i=0;i<n;i++){
        const p=drops[i],u=d.x-p.x,v=d.y-p.y;
        if(u*u+v*v>(d.r+p.r)**2)continue;
        const volume=p.r**3+d.r**3,f=d.r**3/volume;
        p.x+=u*f;p.y+=v*f;
        p.vx+=(d.vx-p.vx)*f;p.vy+=(d.vy-p.vy)*f;
        if(f>.5){p.pin=d.pin;p.phase=d.phase}
        p.r=Math.cbrt(volume);
        joined=true;
        break;
      }
      if(!joined)drops[n++]=d;
    }
    drops.length=n;
    if(!n&&trails.length&&time-trails[(cursor||trails.length)-1].time>1.2){
      trails.length=cursor=0;
    }
  }
  function draw(mark){
    for(const t of trails){
      const left=1-(time-t.time)/1.2;
      if(left>0)mark(t.x,t.y,t.r,1.45,left);
    }
    for(const d of drops)mark(d.x,d.y,d.r*1.58,1+Math.min(.8,Math.abs(d.vy)*.004));
  }
  return {add,step,draw,get wet(){return drops.length+trails.length>0}};
}

export function shower(pane,sheets){
  // Sample the flux through the pane, independent of camera, frame rate
  // and the number of visible streaks. Match storm.js and gpu/weather.js.
  const density=16900/(25*14*25*(sheets?.76:1)**3);
  const random=randomSeed(847),water=beads();
  const inverse=new Quaternion(),velocity=new Vector3(),hit=new Vector3(),fall=new Vector3();
  let elapsed=0,budget=0;
  function rain(strength){
    const high=velocity.length()+12.1;
    budget+=splash*strength*tick*pane.area*density*high;
    while(budget>=1){
      budget--;
      const at=random()*pane.area,{t,normal}=pane.faces.find(f=>at<f.until);
      const weight=random();
      fall.set(.66*random(),-8.4-3.61*weight,.66*random()).applyQuaternion(inverse).add(velocity);
      if(random()*high>=-fall.dot(normal))continue;
      const a=Math.sqrt(random()),b=a*random();
      hit.copy(t.a).multiplyScalar(1-a).addScaledVector(t.b,a-b).addScaledVector(t.c,b);
      const y=hit.y*1000-pane.sill;
      if(y>=0&&!pane.sheltered(hit,fall))water.add(wrap(hit)*1000,y,1+3.35*weight*weight);
    }
  }
  function update(dt,model,boat,weather,wind){
    const strength=weather.falling??weather.rain;
    if(!(dt>0)||dt>.25||(!water.wet&&!(strength>.002)))return false;
    elapsed+=dt;
    if(elapsed<tick-1e-9)return false;
    const {x:pitch,z:roll}=model.rotation,s=Math.sin(roll),c=Math.cos(roll),g=Math.cos(pitch);
    const a=(boat.crewMotion?.across??0)/9.81;
    if(strength>.002){
      const k=.38+.12*weather.gust,u=Math.sin(boat.yaw),v=Math.cos(boat.yaw);
      inverse.copy(model.quaternion).invert();
      velocity.set(wind.x*k-u*boat.speed-v*boat.slip,0,wind.y*k+v*boat.speed-u*boat.slip).applyQuaternion(inverse);
    }
    const before=water.wet;
    while(elapsed>=tick-1e-9){
      elapsed-=tick;
      water.step(clamp(-s*g-a*c,-.65,.65),c*g-a*s,clamp(strength,0,1));
      if(strength>.002)rain(strength);
    }
    return before||water.wet;
  }
  return {update,draw:water.draw};
}
