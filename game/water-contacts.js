import {Vector4} from 'three';
import {clamp} from './math.js';

// One collection per running scene. Late-loaded mission and rescue models
// can submit their rendered positions without keeping a list of dead actors.
const waters=new WeakMap();
export function contactsAt(node){
  for(let p=node;p;p=p.parent){
    const list=waters.get(p);
    if(list)return list;
  }
}

// Save individual waterlines before a structure is batched into one mesh.
// A moving group keeps a distinct velocity history per part as it turns.
export function contactGroup(submit){
  if(!submit)return;
  const parts=[];
  function add(x,z,radius,stem=0,yaw=0,turnover=1){
    parts.push({x,z,radius,stem,yaw,turnover});
  }
  function draw(anchor){
    const yaw=anchor?.yaw??0,c=Math.cos(yaw),s=Math.sin(yaw);
    const x=anchor?.x??0,z=anchor?.z??0;
    for(const p of parts){
      submit(x+p.x*c-p.z*s,z+p.x*s+p.z*c,p.radius,.61,anchor?p:undefined,p.stem,yaw+p.yaw,p.turnover);
    }
  }
  return {add,draw};
}

// One bit per contact, one 5 m square per component. Every 24-bit mask
// fits exactly in a float, even when a whole string of corks shares a cell.
export const cells=16,cellSize=5,limit=24;
export const slowFlow=.4,shortReach=1.6;
const reach=36;
const bin=d=>clamp(Math.floor(d/cellSize),0,cells-1);
const vectors=n=>Array.from({length:n},()=>new Vector4(0,0,0,0));
export function waterContacts(built,scene,pilings){
  if(!built?.floatwake){
    if(scene)waters.delete(scene);
    return {built};
  }
  const spots=vectors(limit),flows=vectors(limit),forms=vectors(limit),tiles=vectors(cells*cells/4);
  const origin=new Vector4();
  const ranges=new Float32Array(limit),weights=new Float32Array(limit),objects=[],water={};
  const rings=Array.from({length:8},()=>({start:-Infinity}));
  const center={x:0,z:0};
  let levelAt,count=0,ring=0,clock=-Infinity,collecting=false,previous=new WeakMap();
  function reset(boat,time){
    // A rewind can land inside the lifetime of an impact from an earlier
    // take. Forget its velocity too, before the next pose is submitted.
    if(time<clock){
      previous=new WeakMap();
      for(const r of rings)r.start=-Infinity;
    }
    objects.length=count=0;
    collecting=true;
    center.x=boat.x;center.z=boat.z;levelAt=boat.levelAt;
    origin.set(boat.x-cellSize*cells/2,boat.z-cellSize*cells/2,1/cellSize,cells);
  }
  // The centreline extends 'stem' metres either way. A radius alone gives
  // a round float. 'turnover' sets the speed at which it starts to froth.
  // 'taper' narrows a swimmer towards its tail and snout.
  function add(px,pz,radius,strength=1,object,stem=0,yaw=0,turnover=1,taper=0){
    if(!built.floatwake||strength<=0)return;
    const d2=(px-center.x)**2+(pz-center.z)**2;
    if(!(d2<reach*reach))return;
    const d=Math.sqrt(d2);
    const score=Math.max(0,d-stem-radius)/Math.max(.45,strength);
    let i=count;
    if(i===limit){
      i=0;
      for(let j=1;j<count;j++)if(ranges[j]>ranges[i])i=j;
      if(score>=ranges[i])return;
    }else count++;
    ranges[i]=score;
    objects[i]=object;
    weights[i]=strength;
    flows[i].w=strength*clamp((reach-d)/12);
    spots[i].set(px,pz,radius,taper);
    forms[i].set(stem?Math.sin(yaw):0,stem?-Math.cos(yaw):0,stem,turnover);
  }
  function vessel(ship,half=ship.half||2.7,radius=ship.radius||1.04){
    if(ship.airborne||ship.air>.12||ship.riding||ship.g?.visible===false)return;
    add(ship.x,ship.z,radius,1,ship,Math.max(0,half-radius),ship.yaw,5);
  }
  // Keep the origin of a splash as the fish swims on. Repainting a frame
  // or sampling a second frame of the same impact must not start it again.
  function splash(source,px,pz,start,power){
    if((px-center.x)**2+(pz-center.z)**2>=reach*reach)return;
    for(const r of rings)if(r.source===source&&Math.abs(r.start-start)<.12)return;
    const r=rings[ring++%rings.length];
    r.source=source;r.x=px;r.z=pz;r.start=start;r.power=power;
  }
  function animals(wildlife,time){
    const {impact,ripples}=wildlife;
    if(impact?.z>0)splash(impact,impact.x,impact.y,time-impact.w,impact.z/Math.max(.04,1-impact.w/.11));
    if(!ripples?.some(p=>p.z>0))return;
    // The wildlife camera already visits only visible subjects. Its model
    // and the swimmer field agree on the displayed pose, even in a replay.
    wildlife.visit?.(animal=>{
      const p=animal.position,id=animal.userData.label||animal.name;
      const yaw=-animal.rotation.y;
      if(id==='American alligator'){
        const wet=animal.userData.label?clamp((p.y-(levelAt?.(p.x,p.z)??0)+.4)*2.5):clamp((ripples[3].z-.402)/.078);
        add(p.x,p.z,.218,.86*wet,animal,1.12,yaw,2.6,.78);
      }else if(id==='Bottlenose dolphin'||id==='Loggerhead turtle'){
        const pose=ripples.find(v=>v.x===p.x&&v.y===p.z&&v.z>0);
        if(!pose)return;
        if(id==='Loggerhead turtle'){
          add(p.x,p.z,.26,.72*clamp(pose.z/.4),animal,.147,yaw,2.3,.17);
        }else{
          const wet=clamp((pose.z-.06)/.94);
          const last=previous.get(animal);
          if(last&&time>last.time&&time-last.time<=.3&&last.wet>=.55&&wet<.55)
            splash(animal,p.x,p.z,time,.73);
          add(p.x,p.z,.19,wet,animal,.82*wet,yaw,4.2,.5);
        }
      }
    });
  }
  function index(i){
    const p=spots[i],a=forms[i];
    // At low speed a round float's outermost wave fades within 1.52 m.
    // Match the shader's early exit so crowded moorings stay cheap.
    const slow=flows[i].z<a.w*slowFlow;
    const r=p.z+a.z+(a.z?5:slow?shortReach:3);
    const x0=bin(p.x-origin.x-r),x1=bin(p.x-origin.x+r);
    const z0=bin(p.y-origin.y-r),z1=bin(p.y-origin.y+r);
    for(let row=z0;row<=z1;row++)for(let col=x0;col<=x1;col++){
      const tile=tiles[(row*cells+col)>>2],k=col&3;
      tile.setComponent(k,tile.getComponent(k)|(1<<i));
    }
  }
  function sample(currentAt,fallback,time=0){
    clock=time;
    if(collecting){
      // Landings register piers while placing the buildings. Wait for
      // them so the posts appear even in the first paused preview.
      if(built.floatwake&&pilings)for(const post of pilings.around(center))add(post.x,post.z,post.r,.4);
      for(const r of rings){
        const age=time-r.start;
        if(age>=0&&age<1.15)add(r.x,r.z,.12,r.power,undefined,0,0,-1-age);
      }
    }
    collecting=false;
    for(const tile of tiles)tile.setScalar(0);
    for(let i=0;i<count;i++){
      const p=spots[i],flow=currentAt?currentAt(p.x,p.y,water):fallback;
      let u=flow?.u||0,v=flow?.v||0;
      // Subtract the object's ground velocity from the local current. A
      // drifting can hardly stirs the surface. Keep history by identity
      // across slot changes. A redraw reuses the last velocity.
      const object=objects[i];
      if(object){
        let last=previous.get(object);
        if(!last){
          last={x:p.x,z:p.y,time,u:0,v:0,wet:weights[i]};
          previous.set(object,last);
        }else if(time!==last.time){
          const dt=time-last.time,dx=p.x-last.x,dz=p.y-last.z;
          const moving=dt>0&&dt<=.3&&dx*dx+dz*dz<(dt*(forms[i].w===5?65:30))**2;
          last.u=moving?dx/dt:0;last.v=moving?dz/dt:0;
          last.x=p.x;last.z=p.y;last.time=time;last.wet=weights[i];
        }
        if(flow||!currentAt){u-=last.u;v-=last.v}
      }
      const speed=Math.hypot(u,v),scale=1/Math.max(.001,speed);
      flows[i].set(u*scale,v*scale,speed<.01?0:speed,flows[i].w);
      index(i);
    }
    return count;
  }
  const list={built,reset,add,vessel,animals,splash,sample,spots,flows,forms,tiles,origin,
    get collecting(){return collecting&&built.floatwake}};
  if(scene)waters.set(scene,list);
  return list;
}
