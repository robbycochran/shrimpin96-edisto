import * as T from 'three';
import {fits} from './boats.js';
import {clamp} from './math.js';
import {lighting} from './sky.js';
import {batch,finish,mesh,paint,rod} from './shapes.js';
import {fixedPlacement} from './placement.js';

// Sewn rectangular ensigns. One canvas texture per pattern shared by the
// local rig and every visiting boat. The reverse shows through as on cloth.
const prints=new Map();
const paper='#fff8e7';
function starsAndStripes(c,w,h){
  c.fillStyle=paper;c.fillRect(0,0,w,h);
  c.fillStyle='#b3193e';
  for(let i=0;i<13;i+=2)c.fillRect(0,h*i/13,w,h/13);
  const width=w*.4,height=7*h/13;
  c.fillStyle='#102f5d';c.fillRect(0,0,width,height);
  c.fillStyle=paper;
  for(let j=0;j<9;j++)for(let i=0;i<6-(j%2);i++){
    const x=(2*i+1+j%2)*width/12,y=(j+1)*height/10;
    c.beginPath();
    for(let k=0;k<10;k++){
      const a=k*Math.PI/5,r=(k%2?.012:.029)*h;
      c.lineTo(x+Math.sin(a)*r,y-Math.cos(a)*r);
    }
    c.closePath();c.fill();
  }
}
function college(c,w,h,orange){
  const accent=orange?'#522d80':'#111319';
  c.fillStyle=orange?'#f56600':'#73000a';c.fillRect(0,0,w,h);
  // End-zone lettering with an outlined keyline and contrast end bands.
  c.fillStyle=accent;
  for(const y of [0,h-43])c.fillRect(0,y,w,43);
  c.fillStyle=paper;
  for(const y of [43,h-49])c.fillRect(0,y,w,6);
  c.save();c.translate(w*.5,h*.5);c.rotate(-.04);
  c.lineJoin='round';c.textAlign='center';c.textBaseline='middle';
  const mark=(label,x,y,font,span,stroke)=>{
    c.font=font;c.lineWidth=stroke;c.strokeStyle=accent;
    c.strokeText(label,x,y,span);c.fillText(label,x,y,span);
  };
  if(orange){
    mark('CLEMSON',0,-33,'1000 126px Arial',w*.85,13);
    mark('T I G E R S',0,62,'1000 71px Arial',w*.63,9);
  }else{
    mark('USC',0,-28,'1000 167px Georgia',w*.7,19);
    mark('CAROLINA',0,72,'1000 53px Arial',w*.83,7);
  }
  c.restore();
}
function colors(id){
  if(prints.has(id))return prints.get(id);
  const map=paint(624,338,(c,w,h)=>{
    if(id==='USA')starsAndStripes(c,w,h);else college(c,w,h,id==='Clemson');
    c.fillStyle='#fff2cfcc';c.fillRect(0,0,12,h);
    c.setLineDash([5,4]);c.strokeStyle='#38251554';c.lineWidth=2;c.strokeRect(15,5,w-21,h-10);
  });
  const cloth=finish(0xfffaf1,.82,0,{map,side:T.DoubleSide,emissive:0x2b2625,emissiveMap:map});
  prints.set(id,cloth);
  return cloth;
}

const pole=finish(0xced5d5,.31,.52),tip=finish(0xc39c52,.31,.58);

const h=1.105;
let staffParts;
function hardware(){
  if(!staffParts){
    const g=new T.Group();
    rod(g,pole,[0,0,0],[0,h+.026,0],.014,.01,7);
    rod(g,tip,[0,0,0],[0,.105,0],.029,.021,7);
    mesh(g,new T.SphereGeometry(.023,8,5),tip,0,h+.028,0);
    staffParts=batch(g,{palette:true});
    for(const part of staffParts.children)part.castShadow=false;
    staffParts.traverse(fixedPlacement);
  }
  return staffParts.clone();
}

export function staff(parent,x=-.968,y=.695,z=2.48,size=1){
  const group=hardware();
  parent.add(group);
  // Only the skipper's own staff changes hulls. The others stay put.
  if(arguments.length===1)group.userData.fit=fits('staff');
  group.name='Burgee';
  group.position.set(x,y,z);
  group.scale.setScalar(size);
  group.updateMatrix();

  const geo=new T.PlaneGeometry(1,1,12,4),p=geo.attributes.position;
  geo.boundingSphere=new T.Sphere(new T.Vector3(0,-.15,0),.79);
  const fabric=mesh(group,geo,colors('USA'),0,h,0);
  fabric.castShadow=false;
  fabric.name='Boat flag';
  let pattern;
  return function fly(t,heading=0,speed=0,visible=true,id='USA'){
    if(pattern!==id){
      fabric.userData.flag=pattern=id;
      fabric.material=colors(id);
    }
    group.visible=visible;
    if(!visible)return;
    const v=lighting.breeze.value,c=Math.cos(heading),s=Math.sin(heading);
    const side=v.x*c+v.y*s,aft=speed+v.y*c-v.x*s;
    const load=clamp(Math.hypot(side,aft)*.107);
    fabric.rotation.y=-Math.atan2(aft,side);
    for(let i=0;i<p.count;i++){
      const u=geo.attributes.uv.getX(i),h=geo.attributes.uv.getY(i);
      const phase=12.7*t-7.4*u+h*.83+x+1.19*Math.sin(5*t+.9*z);
      const ripple=.67*Math.sin(phase)+.33*Math.sin(phase*2.11+u*3);
      const hem=.672*u;
      p.setXYZ(i,.013+hem*(.68+.31*load+.017*ripple),
        .367*(h-1)*(1-.06*u)-.172*u*u*(1-load)+u*.019*Math.sin(phase*.54),
        u*(.036+.027*load)*ripple);
    }
    p.needsUpdate=true;geo.computeVertexNormals();
  };
}
