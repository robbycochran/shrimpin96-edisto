import {fitted} from '../boats.js';
import {angle,clamp,damp} from '../math.js';
import {Rollers} from '../rollers.js';
import {motion} from '../swell.js';
import {Boat,KNOTS} from '../drive.js';

// The bank mesh and the collision sampler share this little stretch of
// water. Round both ends into a turning basin and cut out the pier.
export const end=166;
export function bankWidth(z,side){
  const width=22+6*Math.sin(z*.05+side*.7)+.4*Math.cos(z*1.35)+.28*Math.sin(z*.52)+1.04*Math.sin(z*.31)+z*z*.0011;
  const cap=Math.max(0,(Math.abs(z)-(end-42))/42);
  return width*Math.sqrt(Math.max(0,1-cap*cap));
}
export function distanceToPier(x,z){
  const dx=Math.abs(x-13.2)-10.86,dz=Math.abs(z+10.5)-1.07;
  return Math.hypot(Math.max(dx,0),Math.max(dz,0))+Math.min(0,Math.max(dx,dz));
}
export function clearance(x,z){
  const along=Math.abs(z),across=bankWidth(z,x<0?-1:1)-Math.abs(x);
  return Math.min(end-along,across,distanceToPier(x,z));
}

const bindings=new Map([
  ['KeyW','fwd'],['ArrowUp','fwd'],['KeyS','rev'],['ArrowDown','rev'],
  ['KeyA','left'],['ArrowLeft','left'],['KeyD','right'],['ArrowRight','right']
]);
export function outing(rig){
  const boat=new Boat(clearance,{x:0,z:0,yaw:0});
  boat.rigUp({hp:rig==='four'?1600:150,boat:rig==='open'?'open':'montauk'});
  const rollers=new Rollers(),traffic={fleet:[],peers:new Map()};
  boat.rollers=rollers;
  boat.levelAt=(x,z)=>rollers.height(x,z);
  const held=new Map();
  const state={boat,time:0,helm:0,yaw:0,omega:0,motion:0,orbit:0,delay:0,lift:0,reset,step,
    press:(key,dir)=>held.set(key,dir),release:key=>held.delete(key),clear:()=>held.clear(),
    get knots(){return Math.round(boat.speed*KNOTS)}
  };
  function reset(){
    boat.reset();held.clear();rollers.reset();
    Object.assign(state,{time:0,yaw:0,omega:0,motion:0,orbit:0,delay:0,lift:0});
    boat.dropIn();
  }
  function step(dt,orbiting=false){
    if(!(dt>0))return;
    let left=0,right=0,fwd=0,rev=0;
    for(const dir of held.values()){
      if(dir==='left')left=1;
      if(dir==='right')right=1;
      if(dir==='fwd')fwd=1;
      if(dir==='rev')rev=1;
    }
    state.time+=dt;
    boat.advance(dt,state.time,fwd-rev,right-left);
    rollers.update(boat,traffic,state.time);
    motion(boat,state.time,clearance(boat.x,boat.z),dt,0,null,clearance);
    state.motion=damp(state.motion,Math.min(1.11,Math.abs(boat.speed)/boat.top),5.2,dt);
    const omega=8.45,error=angle(state.yaw-boat.yaw);
    const impulse=(state.omega+omega*error)*dt,decay=Math.exp(-omega*dt);
    state.yaw=boat.yaw+(error+impulse)*decay;
    state.omega=(state.omega-omega*impulse)*decay;
    if(!orbiting&&state.time>state.delay)state.orbit=damp(state.orbit,0,3.4,dt);
  }
  return state;
}

export function follow(camera,state,model,dt){
  const {boat,helm,motion:k}=state;
  const narrow=Math.max(0,1.33-camera.aspect);
  const facing=(helm===1?boat.yaw:state.yaw)+state.orbit,s=Math.sin(facing),c=Math.cos(facing);
  if(helm===1){
    camera.fov=69+10*narrow;
    const [x,y,z]=fitted(model).helm.at;
    camera.position.set(x-.176,y+1.956,z+1.191).applyMatrix4(model.matrixWorld);
    const eye=camera.position;
    camera.lookAt(eye.x+s,eye.y-.205+boat.pitch*.39+boat.surge*.56,eye.z-c);
    camera.rotateZ((boat.roll+boat.bank)*.46);
  }else{
    camera.fov=(helm===0?43:48)+k*10+narrow*14;
    const d=(helm===0?10.65:15.7)*(1+narrow*.44)+k*1.88;
    let target=0;
    for(let i=1;i<=d;i++){
      const x=boat.x-s*i,z=boat.z+c*i;
      if(distanceToPier(x,z)<1.05||clearance(x,z)<-.7){
        target=Math.max(target,clamp(1-(i-1.65)/d));
      }
    }
    state.lift=damp(state.lift,target,target>state.lift?11:4,dt);
    const vertical=(helm===0?3.96:6.85)+k*2.37+narrow*.78;
    const reach=d*(1-.84*state.lift),ahead=boat.speed*.072;
    const y=1.84+k*.49+boat.heave*.37+boat.swell*.38;
    camera.position.set(boat.x-s*reach,y+Math.sqrt((vertical-y)**2+d*d-reach*reach)+boat.heave*.2,boat.z+c*reach);
    camera.lookAt(boat.x+Math.sin(boat.yaw)*ahead,y,boat.z-Math.cos(boat.yaw)*ahead);
    camera.rotateZ(boat.roll*.078);
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export function pilotControls(trip,playing,leave){
  const camera=document.getElementById('seat');
  function cycle(){
    trip.helm=(trip.helm+1)%3;trip.orbit=0;
    camera.textContent=['Helm','High','Chase'][trip.helm];
  }
  camera.onclick=cycle;
  document.getElementById('restart').onclick=trip.reset;
  window.addEventListener('keydown',e=>{
    if(!playing()||e.metaKey||e.ctrlKey||e.altKey)return;
    const dir=bindings.get(e.code);
    if(dir){e.preventDefault();trip.press(e.code,dir)}
    if(e.repeat)return;
    if(e.code==='KeyR')trip.reset();
    if(e.code==='KeyC')cycle();
    if(e.code==='Escape')leave();
  });
  window.addEventListener('keyup',e=>trip.release(e.code));
  window.addEventListener('blur',trip.clear);
  for(const b of document.querySelectorAll('[data-steer]')){
    b.onpointerdown=e=>{
      e.preventDefault();b.setPointerCapture(e.pointerId);
      b.classList.add('down');trip.press(e.pointerId,b.dataset.steer);
    };
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>{
      b.classList.remove('down');trip.release(e.pointerId);
    };
    b.oncontextmenu=e=>e.preventDefault();
  }
}
