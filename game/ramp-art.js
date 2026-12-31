// Material masks, independent of hull paint and vinyl. The artist's grid
// is larger than the uploaded image so a hairline can cover part of a texel.
import * as T from 'three';
import {MAIN_DETAIL} from './mirror.js';
import {fitted} from './boats.js';
import {restAfterUpload} from './shapes.js';
import {randomSeed} from './math.js';

// Shared looks, independently reversible on either quality for phone runs.
const switches=new URLSearchParams(globalThis.location?.search);
export const boatWear=switches.get('boatwear')!=='off';
export const trailerWear=switches.get('trailerwear')!=='off';
export const runoff=switches.get('runoff')!=='off';

function plate(height,scaleY,draw){
  let map;
  function repaint(){
    const image=document.createElement('canvas');
    image.width=1024;image.height=height;
    const ctx=image.getContext('2d',{willReadFrequently:true});
    ctx.scale(.5,scaleY);
    ctx.lineCap='round';
    draw(ctx,randomSeed(4628));
    return {image};
  }
  return ()=>{
    if(!map){
      map=new T.CanvasTexture(repaint().image);
      map.flipY=false;
      map.colorSpace=T.NoColorSpace;
      map.anisotropy=4;
      restAfterUpload(map,repaint);
    }
    return map;
  };
}

function line(c,x,y,u,v,width,color){
  c.beginPath();c.moveTo(x,y);c.lineTo(u,v);
  c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function dot(c,x,y,r,color){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
}

// Red is abrasion, green polishing compound, blue the paths left by
// draining water. Upper half is the long side, lower half the transom.
export const hullMarks=plate(256,.25,(c,roll)=>{
  c.fillStyle='#000';c.fillRect(0,0,2048,1024);
  c.globalCompositeOperation='lighter';
  for(const stern of [false,true]){
    c.save();c.translate(0,stern?512:0);
    for(let i=0;i<36;i++){
      const x=roll()*2048,y=128+roll()*212;
      for(let j=0;j<14;j++){
        const a=roll()*6.28;
        c.beginPath();c.arc(x+roll()*8,y+roll()*8,22+roll()*36,a,a+.4+roll()*2.3);
        c.strokeStyle='#001b00';c.lineWidth=1.3;c.stroke();
      }
    }
    // Short rivulets catch light at the lower end. Keep their paths out
    // of the waterline mask so the edge of the wet band stays continuous.
    for(let i=0;i<58;i++){
      const x=roll()*2048,y=239+roll()*92,end=y+9+roll()**2*49;
      const u=x+roll()*4-2;
      line(c,x,y,u,end,1+roll()*2,'#00005c');
      dot(c,u,end,2.6,'#0000b0');
    }
    // A fender slides along the boat. A thin cut and the polished edge
    // beside it read as a scratch, even where the two filter together.
    const rubs=stern?[[1258,215,46],[761,248,57],[1304,269,32]]:
      [[1175,247,104],[824,227,63],[493,206,132],[269,173,45],[1531,294,92]];
    for(const [x,y,span] of rubs){
      const slope=roll()*.1-.075;
      for(let i=0;i<3;i++){
        const start=roll()*span*.4,len=span*(.36+roll()*.64);
        const a=x+start,b=y+start*slope+i*(3+roll()*2),end=b+len*slope;
        line(c,a,b,a+len,end,1.8-i*.4,'#8b0000');
        line(c,a,b+2,a+len,end+2,1.4,'#005600');
      }
    }
    // Fine branches running out from the old rail fittings.
    for(const at of stern?[926,1122]:[601,256]){
      for(let j=0;j<9;j++){
        let x=at,y=stern?186:154,a=roll()*6.28;
        for(let i=0;i<6;i++){
          const u=x+Math.cos(a)*roll()*10,v=y+Math.sin(a)*roll()*10;
          line(c,x,y,u,v,1.4-i*.18,'#790000');
          a+=roll()-.5;x=u;y=v;
        }
      }
    }
    // Factory names are separate meshes, outside the vinyl alpha mask.
    // Reserve their aft panels on all moulds, including the shorter 17.
    if(!stern){
      c.globalCompositeOperation='source-over';
      c.fillStyle='#000';c.fillRect(1296,0,752,276);
    }
    c.restore();
  }
});

// 256 units per metre along the trailer. One rail image serves both
// sides. Keep the backing plates clear of the stamped fender steps.
export const beamPrint=plate(128,.5,(c,roll)=>{
  c.fillStyle='#b9c2c9';c.fillRect(0,0,2048,256);
  for(let i=0;i<1100;i++){
    const x=roll()*2048,y=roll()*256;
    line(c,x,y,x+roll()*450,y,1.3,roll()>.5?'#fffff842':'#39475033');
  }
  function bolt(x,y){
    for(let i=0;i<42;i++){
      const a=roll()*6.28,r=5+roll()**2*12;
      dot(c,x+Math.cos(a)*r,y+Math.sin(a)*r,roll()*2.4,'#faf8eb80');
    }
    dot(c,x,y+1.4,7,'#303b45');dot(c,x,y,6.4,'#8a9392');
    dot(c,x,y-.6,5.2,'#e4ebef');dot(c,x,y,4,'#38414c');dot(c,x,y+1,2.7,'#818b97');
  }
  for(const z of [3.2,3.53,4.27,4.91,5.55,6.44,7.045]){
    const x=z*256;
    c.fillStyle='#828b90';c.fillRect(x-15,164,31,37);
    for(let j=0;j<15;j++){
      dot(c,x-15,j*2.5+166,2.4,'#525e64');dot(c,x-14,j*2.5+165,2,'#c6ceca');
    }
    bolt(x,174);bolt(x,191);
  }
  for(const z of [3.74,5.87,6.81]){
    const x=z*256;
    c.fillStyle='#263039';c.beginPath();c.roundRect(x-34,172,68,21,4);c.fill();
    c.fillStyle=z>6?'#bf2612':'#e87610';c.beginPath();c.roundRect(x-31,174,62,16,3);c.fill();
    for(let i=-28;i<=28;i+=4)for(let j=-6;j<8;j+=4)dot(c,x+i,182+j,1.2,'#fff6c87a');
  }
});

// One transparent draw for both wheel prints and falling beads. The tracks
// stay in slab coordinates, even when Bennett's short ramp compresses travel.
const drains=[[.89,.35,7.28],[.53,.33,7.05],[1.09,.38,5.56]];
export function haulOut(ramp){
  const geometry=new T.BufferGeometry();
  const material=new T.MeshBasicMaterial({transparent:true,depthWrite:false,vertexColors:true,
    side:T.DoubleSide,forceSinglePass:true});
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Trailer runoff';
  mesh.frustumCulled=false;mesh.layers.set(MAIN_DETAIL);
  ramp.add(mesh);
  // Two strips per tire per step and three drops per outlet.
  const limit=80,quads=limit*4+2*(drains.length+2)*3;
  function attribute(name,size){
    const buffer=new T.BufferAttribute(new Float32Array(quads*4*size),size);
    geometry.setAttribute(name,buffer.setUsage(T.DynamicDrawUsage));
    return buffer;
  }
  const position=attribute('position',3),color=attribute('color',4);
  const index=[];
  for(let i=0;i<quads*4;i+=4)index.push(i,i+1,i+2,i+2,i+1,i+3);
  geometry.setIndex(index);
  const path=[],local=new T.Matrix4(),origin=new T.Vector3();
  const grade=ramp.parent.rotation.x,down=Math.cos(grade),slide=Math.sin(grade);
  let trip,count;
  function clear(){
    trip=null;path.length=0;mesh.visible=false;geometry.setDrawRange(0,0);
  }
  function track(point,side,edge,opacity){
    const offset=side*1.036+edge;
    position.setXYZ(count,point.x+point.c*offset,.009,point.z-point.s*offset);
    color.setXYZW(count++,.031,.046,.052,edge?0:opacity*point.strength);
  }
  function bead(x,y,z,alpha){
    position.setXYZ(count,x-.006,y,z);
    position.setXYZ(count+1,x,y+.036,z-.006);
    position.setXYZ(count+2,x,y-.014,z+.006);
    position.setXYZ(count+3,x+.006,y,z);
    for(let i=0;i<4;i++)color.setXYZW(count++,.69,.88,1,alpha);
  }
  function update(state,pose,time,boat){
    const wet=boat.userData.runoff;
    if(!wet)return clear();
    if(trip!==state){clear();trip=state}
    const s=Math.sin(pose.trailer),c=Math.cos(pose.trailer);
    const x=pose.x+s*4.87,z=pose.z+c*4.87,last=path.at(-1);
    if(!last||Math.hypot(x-last.x,z-last.z)>.26){
      if(path.length===limit)path.shift();
      path.push({x,z,s,c,strength:.53+.09*Math.sin(z*17)});
    }
    count=0;
    for(const side of [-1,1])for(const edge of [-.15,.15]){
      for(let i=1;i<path.length;i++){
        track(path[i-1],side,edge,wet);track(path[i-1],side,0,wet);
        track(path[i],side,edge,wet);track(path[i],side,0,wet);
      }
    }
    // Locate the scuppers on the actual transom as it settles onto
    // the bunks. Gravity is world down, tilted relative to the concrete.
    const {aft,sink,shade}=fitted(boat),level=ramp.matrixWorld.elements[13];
    local.copy(ramp.matrixWorld).invert().multiply(boat.matrixWorld);
    for(const side of [-1,1])for(let i=0;i<drains.length+2;i++){
      if(i<drains.length){
        const [u,v,w]=drains[i];
        origin.set(pose.x+c*side*u+s*w,v,pose.z-s*side*u+c*w);
      }else{
        const u=i===drains.length?.81:.61;
        origin.set(side*(u-shade[0]),sink+.04,2.84-aft).applyMatrix4(local);
      }
      const phase=i+side*11;
      for(let j=0;j<3*wet;j++){
        const age=(time+43.1+phase*.134-j*.019)%(.287+.07*Math.sin(phase*4));
        const fall=4.905*age*age,y=origin.y-down*fall;
        if(y>.015&&level+origin.y*down-origin.z*slide-fall>.015)
          bead(origin.x+.011*Math.cos(phase+j),y,origin.z+slide*fall,.71*wet);
      }
    }
    position.needsUpdate=color.needsUpdate=true;
    geometry.setDrawRange(0,count*1.5);
    mesh.visible=count>0;
  }
  return {update,clear};
}
