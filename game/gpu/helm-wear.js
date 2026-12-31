// One sheet for the fixed panel and the parts that turn with the wheel.
// The live plotter and needles still draw through the clear areas.
import {BufferGeometry,Float32BufferAttribute,Mesh,MeshBasicMaterial} from 'three';
import {paint} from '../shapes.js';
import {randomSeed} from '../math.js';
import {MAIN_DETAIL} from '../mirror.js';
import {lighting} from '../sky.js';

function glass(c,x,y,w,h,random,dial){
  c.save();c.translate(x,y);
  c.beginPath();
  if(dial)c.arc(w/2,h/2,w/2,0,Math.PI*2);
  else c.rect(0,0,w,h);
  c.clip();
  const sheen=c.createLinearGradient(.42*w,0,.6*w,h);
  for(const [at,tone] of [[0,'#485d7099'],[.45,'#e8f4ff40'],[.5,'#c2e7f107'],[1,'#13151770']])sheen.addColorStop(at,tone);
  // Keep the haze thin enough to read a needle or the speed by day. The wear
  // shows in the drops around the rim.
  c.globalAlpha=dial?.5:.28;
  c.fillStyle=sheen;c.fillRect(0,0,w,h);
  // Wipe arcs and the rims left by drying drops, mostly at the edges.
  for(let i=0;i<64;i++){
    const a=-1.57+(random()-.5)*1.7;
    c.beginPath();c.arc(w*(.38+random()*.21),h*1.52,h*(.56+random()),a,a+.02+random()*.24);
    c.strokeStyle='#f6fbff44';c.lineWidth=.3+random()*.53;c.stroke();
  }
  c.globalAlpha=dial?1:.4;
  for(let i=0;i<(dial?240:840);i++){
    const u=random()-.5,v=random()-.5;
    if((dial?Math.hypot(u,v):Math.max(Math.abs(u),Math.abs(v)))<.375&&random()<.86)continue;
    const r=.34+random()**4*3;
    c.beginPath();c.ellipse((u+.5)*w,(v+.5)*h,r,r*(1+random()*.34),random(),0,6.2832);
    c.fillStyle='#fffbda33';c.fill();c.strokeStyle='#f7f4dfaa';c.lineWidth=.42+random()*.64;c.stroke();
  }
  if(dial){
    c.beginPath();c.arc(w/2,h/2,w*.48,0,6.284);c.lineWidth=4;c.strokeStyle='#212529cc';c.stroke();
    c.beginPath();c.arc(w/2,h/2,w*.45,3.81,4.95);c.lineWidth=1.8;c.strokeStyle='#eaf5fbb0';c.stroke();
  }
  c.restore();
}
function sheet(c){
  const random=randomSeed(41);
  glass(c,4,4,480,288,random,false);
  for(let i=0;i<3;i++)glass(c,4+i*208,304,200,200,random,true);
  // Recessed fastener heads and the larger inset on the spinner.
  for(const [x,r] of [[560,56],[770,130]]){
    const metal=c.createLinearGradient(x-r,140-r,x+r,140+r);
    for(const [p,color] of [[0,'#526476'],[.3,'#e2ded0'],[.53,'#475262'],[.72,'#acb3b3'],[1,'#263443']])metal.addColorStop(p,color);
    const disc=(size,color)=>{c.beginPath();c.arc(x,140,size,0,6.284);c.fillStyle=color;c.fill()};
    disc(r,'#0e141a');disc(r*.9,metal);disc(r*.71,'#121b24');
    if(r===56){
      disc(r*.61,metal);c.fillStyle='#161f29';c.fillRect(x-24,135,48,10);c.fillRect(x-5,116,10,48);
    }
  }
  // Fine scratches run along the tube. Two patches under the palms are smoother.
  for(let j=0;j<1800;j++){
    c.fillStyle=random()<.5?'#f0e3d72b':'#685a4c36';
    c.fillRect(656+random()*300,316+random()*176,2+random()*50,.25+random());
  }
}

// Quads share a single draw even though the needles stand proud of the LCD.
function decals(parent,material){
  const points=[],uv=[],index=[];
  function patch(x,y,z,w,h,u,v,a,b,turn=0){
    const start=points.length/3;
    for(const [s,t] of [[0,0],[1,0],[0,1],[1,1]]){
      const dx=(s-.5)*w,dy=(t-.5)*h;
      points.push(x+dx*Math.cos(turn)-dy*Math.sin(turn),y+dx*Math.sin(turn)+dy*Math.cos(turn),z);
      uv.push((u+s*a)/1024,1-(v+(1-t)*b)/512);
    }
    for(const n of [0,1,2,2,1,3])index.push(start+n);
  }
  const geo=new BufferGeometry(),mesh=new Mesh(geo,material);
  mesh.name='Local helm wear';
  mesh.layers.set(MAIN_DETAIL);
  parent.add(mesh);
  function finish(){
    geo.setAttribute('position',new Float32BufferAttribute(points,3));
    geo.setAttribute('uv',new Float32BufferAttribute(uv,2));
    geo.setIndex(index);
    return mesh;
  }
  return {patch,finish};
}

export function fitWear(model,map=paint(1024,512,sheet)){
  const dash=model.getObjectByName('Helm panel'),wheel=dash.getObjectByName('Steering wheel');
  const material=new MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
  const fixed=decals(dash,material),moving=decals(wheel,material);
  for(const [i,x] of [-.329,-.21,.322].entries())fixed.patch(x,.025,.1015,.096,.096,4+i*208,304,200,200);
  fixed.patch(.052,.014,.091,.305,.182,4,4,480,288);
  for(const [x,y] of [[-.377,.084],[-.139,.084],[-.377,-.101],[-.139,-.101]])
    fixed.patch(x,y,.063,.012,.012,500,80,120,120,x*28+y);
  moving.patch(0,0,.018,.058,.058,636,6,268,268);
  moving.patch(0,0,.019,.018,.018,500,80,120,120,.55);
  moving.patch(.156,.084,.0673,.027,.027,636,6,268,268);
  for(let j=0;j<64;j++){
    const t=(j+.5)*Math.PI/32;
    if(Math.abs(Math.sin(t)-.5)<.16)continue;
    moving.patch(.178*Math.cos(t),.178*Math.sin(t),.0152,.0175,.013,656+(j%4)*55,320+(j%5)*30,76,40,t+Math.PI/2);
  }
  const pieces=[fixed.finish(),moving.finish()];
  return {
    update(){material.opacity=.88*(1-.94*lighting.night.value)},
    dispose(){
      for(const mesh of pieces){mesh.removeFromParent();mesh.geometry.dispose()}
      material.dispose();map.dispose();
    }
  };
}
