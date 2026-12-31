import * as T from 'three';
import {randomSeed} from '../math.js';
import {batch,finish,mesh,paint,rod} from '../shapes.js';

// One shared 1024 square sampler. Build the sheet in ordinary memory so it
// can be uploaded again after a device loss. Each tile has a mip gutter.
const tau=2*Math.PI;
const steel=0,canvas=1,yellow=2,shells=3,gull=4,diver=5,flake=6,line=7,white=8;
const U=(tile,u)=>(8+tile%3*340+328*u)/1024;
const V=(tile,v)=>1-(8+Math.floor(tile/3)*340+328*(1-v))/1024;
const after=[],sheets=[
  {file:'salt.webp',tile:steel},
  {file:'feathers.webp',tile:gull}
];
let atlas,plate;
export function salt(){
  if(plate)return plate;
  if(typeof Image!=='undefined'){
    atlas=paint(1024,1024,c=>{
      const dry=['#eae2ce','#e2dccc','#f3b20c','#514b2e','#9da9b8','#413932','#d9d2bd','#ac976f','#ffffff'];
      for(const [i,ink] of dry.entries()){
        c.fillStyle=ink;c.fillRect(2+i%3*340,2+Math.floor(i/3)*340,340,340);
      }
    });
  }
  plate=finish(0xffffff,.77,.038,{map:atlas??null,vertexColors:true,side:T.DoubleSide});
  return plate;
}

// An unavailable picture leaves the gear painted and playable. Give the
// network time to recover and try just that picture again, off the clock.
function develop(sheet){
  sheet.pending=true;
  const photo=new Image();
  photo.onload=()=>{
    const c=atlas.image.getContext('2d'),half=photo.width/2;
    for(let i=0;i<4;i++){
      const t=sheet.tile+i;
      c.drawImage(photo,i%2*half,i<2?0:half,half,half,2+t%3*340,2+Math.floor(t/3)*340,340,340);
    }
    atlas.needsUpdate=true;
    sheet.pending=false;
    sheet.ready=true;
    if(sheet.tile===steel)for(const refresh of after.splice(0))refresh();
  };
  photo.onerror=()=>{sheet.pending=false;sheet.retry=performance.now()+30000};
  photo.src=new URL('./'+sheet.file,import.meta.url).href;
}

export function uncover(){
  salt();
  if(!atlas)return;
  for(const sheet of sheets)if(!sheet.ready&&!sheet.pending&&!(sheet.retry>performance.now()))develop(sheet);
}

// The leading edge of a folded wing is at u=0, the primaries at u=1.
export function plumage(geometry,dark,plain=false){
  const tile=plain?white:dark?diver:gull,{uv}=geometry.attributes;
  for(let i=0;i<uv.count;i++)uv.setXY(i,U(tile,uv.getX(i)),V(tile,uv.getY(i)));
  return salt();
}

// Apply the wear over the letters as well as the background. Each face
// repaints at most twice, when the cloth arrives and when the font loads.
export function print(w,h,design,fabric=false,font){
  salt();
  function draw(c){
    c.save();
    design(c,w,h);
    if(sheets[0].ready){
      c.globalCompositeOperation='multiply';
      c.globalAlpha=fabric?.86:.94;
      c.drawImage(atlas.image,fabric?348:8,8,328,328,0,0,w,h);
    }
    c.restore();
  }
  const map=paint(w,h,draw);
  const refresh=()=>{draw(map.image.getContext('2d'));map.needsUpdate=true};
  if(!sheets[0].ready&&atlas)after.push(refresh);
  if(font)document.fonts?.load(font).then(refresh,()=>{});
  return map;
}

// Convert the plain painted parts into one textured draw. Preserve the
// signwriting, lamps, glass, cargo and any parts that move independently.
export function weather(g){
  const finishCoat=salt(),col=new T.Color();
  for(const item of g.children){
    const m=item.material,a=item.geometry?.attributes;
    if(!item.isMesh||!a?.uv||m===finishCoat||m.map||m.transparent||m.emissiveIntensity>1)continue;
    const {uv}=a,colors=new Float32Array(uv.count*3);
    col.copy(m.color).multiplyScalar(m.metalness>.3?.89:1.18);
    const tile=m.roughness>.88?line:m.roughness===.75?canvas:m.metalness>.45?steel:flake;
    if(tile===line)col.setScalar(1.27);
    for(let i=0;i<uv.count;i++){
      const u=uv.getX(i),v=uv.getY(i);
      uv.setXY(i,U(tile,u),V(tile,v));
      col.toArray(colors,i*3);
    }
    item.geometry.setAttribute('color',new T.BufferAttribute(colors,3));
    item.material=finishCoat;
  }
  return batch(g,{palette:true});
}

// A small indexed surface builder. Reef growth, the collar seams and the
// float share a material and index buffer even on the 89 m wedding circuit.
function skin(){
  const xyz=[],uv=[],rgb=[],indices=[];
  const col=new T.Color();
  function point(x,y,z,tile,u,v,ink=0xffffff,light=1){
    col.setHex(ink).multiplyScalar(light);
    xyz.push(x,y,z);uv.push(U(tile,u),V(tile,v));rgb.push(col.r,col.g,col.b);
    return xyz.length/3-1;
  }
  function quad(a,b,c,d){indices.push(a,b,c,c,d,a)}
  function build(){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    geo.setIndex(indices);geo.computeVertexNormals();
    return geo;
  }
  return {point,quad,build};
}

// Scattered colonies at the splash line. Tilt each ribbed shell outward
// and turn the lip back on itself to leave a dark, recessed mouth.
// Wet strips caught across the top of the sleeve. Start on the inside,
// climb the curve of the tube and trail in the direction of the current.
function kelp(out,rand,angle,mid,thick,h){
  for(let j=0;j<7;j++){
    const length=1.3+rand()*1.85,slip=rand()*.43;
    const arc=angle+(.47-rand())*.47/mid;
    const tip=rand()*.62-.1;
    const width=(.016+.042*rand())/mid;
    const color=[0x596823,0x526625,0x6b7329,0x493b14][j%4];
    for(let i=0;i<=10;i++){
      const t=i/10,b=Math.PI*.57+tip-length*t;
      const drag=Math.max(0,-b);
      const y=(h+.019)*Math.sin(Math.max(-.41,b))+.019*(1+Math.sin(t*14+j))-.31*drag;
      const r=mid+(thick+.021)*Math.cos(Math.max(0,b))+.13*drag;
      const a=arc+(slip*t+.037*Math.sin(12*t+j))/mid,w=width*(1-.83*t);
      const n=out.point(Math.sin(a-w)*r,y,Math.cos(a-w)*r,steel,t,.2,color,.83);
      out.point(Math.sin(a+w)*r,y+.023*Math.sin(t*18),Math.cos(a+w)*r,steel,t,.7,color,1.42);
      if(i)out.quad(n-2,n-1,n+1,n);
    }
  }
}
function wrack(out,rand,a,r,y,scale){
  const x=Math.sin(a),z=Math.cos(a);
  function v(dx,dy,dz,tile,u,w,color,light){
    return out.point(x*(r+dz)+z*dx,y+dy,z*(r+dz)-x*dx,tile,u,w,color,light);
  }
  for(let j=0;j<6;j++){
    const X=(rand()-.5)*.58*scale,Y=(rand()-.5)*.115*scale;
    const h=(.026+.06*rand())*scale;
    const lean=rand()*.7+.26,up=Math.sin(lean),face=Math.cos(lean);
    const seed=rand(),stone=rand()<.2?0xa5906e:0xf2e3bc;
    let previous;
    for(const [radius,rise,light] of [[1,-.31,.38],[.61,.88,1.1],[.39,.93,1.3],[.17,.4,.09]]){
      const row=[];
      for(let k=0;k<6;k++){
        const b=k*tau/6+seed,l=Math.sin(b)*radius;
        row.push(v(X+Math.cos(b)*h*radius,Y+h*(l*face+rise*up),h*(rise*face-l*up),
          steel,.47+.27*Math.cos(b),.54+.2*l,stone,light*(.82+.18*(k%2))));
      }
      if(previous)for(let k=0;k<6;k++){
        const n=(k+1)%6;
        out.quad(previous[k],previous[n],row[n],row[k]);
      }
      previous=row;
    }
  }
  for(let j=0;j<7;j++){
    const dx=(rand()-.5)*.52*scale,bias=(rand()-.5)*.38,twist=rand()*5;
    const span=scale*(.21+.35*rand()),dark=j%3?0x676a22:0x374a19;
    let last;
    for(let k=0;k<=5;k++){
      const u=k/5,curl=twist+u*6;
      const mid=dx+u*bias+.052*Math.sin(curl),w=scale*(.005+.039*Math.sin(Math.PI*u)**.5);
      const left=v(mid-w,-u*span+.041,u*.18+.017*Math.cos(curl),canvas,.1,u,dark,.92);
      const right=v(mid+w,-u*span+.036,u*.18+.042*Math.sin(curl),canvas,.9,u,dark,1.23);
      if(k)out.quad(last,last+1,right,left);
      last=left;
    }
  }
}

// Wet stripe, crushed mussel shells and weeds underneath a waterline.
export function crust(g,r,y,count=7){
  const out=skin(),rand=randomSeed(29+count);
  for(let i=0;i<=48;i++){
    const a=i*tau/48,x=r*Math.sin(a),z=r*Math.cos(a);
    const n=out.point(x,y-.1,z,shells,i/48,0);
    out.point(x,y+.045+.055*rand(),z,shells,i/48,.52);
    if(i)out.quad(n-2,n,n+1,n-1);
  }
  for(let i=0;i<count;i++)wrack(out,rand,(i+rand())*tau/count,r,y+.046,.86);
  mesh(g,out.build(),salt());
}

export function ring(radius,color,width=.61){
  const out=skin(),rand=randomSeed(Math.round(radius*78));
  const sections=Math.min(48,Math.max(8,Math.round(radius*1.48)));
  const steps=radius>12?5:9,mid=radius-width*.5;
  const thick=width*.5,h=Math.min(.39,.88*thick),brass=color===0xffbc19||color===0xffc21c;
  function rim(angle,y,r,tile,u,v,ink,light){
    return out.point(Math.sin(angle)*r,y,Math.cos(angle)*r,tile,u,v,ink,light);
  }
  // The tube is one unbroken chain of fabric sleeves joined by rubber
  // collars. Two turns of line clamp each splice. All dimensions are metres.
  for(let j=0;j<sections;j++){
    const base=j*tau/sections;
    for(let k=0;k<=steps;k++){
      const t=k/steps,a=base+t*tau/sections;
      const rock=.031*Math.sin(7*a)+.014*Math.sin(19*a);
      const dent=1-.06*Math.cos(t*tau)**6;
      for(let i=0;i<=14;i++){
        const b=(i/14-.25)*tau,v=(1+Math.sin(b))*.5;
        const tile=v<.097?shells:brass?yellow:flake;
        const n=rim(a,rock+h*dent*Math.sin(b),mid+thick*dent*Math.cos(b),tile,t,
          tile===shells?v*7:(v-.097)/.903*(brass?.69:1),brass||tile===shells?0xffffff:color,.75+.52*v);
        if(i&&k)out.quad(n-16,n-1,n,n-15);
      }
    }
    for(const [offset,w,depth,ink] of [[0,.099,.015,0x292b29],[-.058,.021,.036,0xc9b383],[.058,.021,.036,0xdfc48f]]){
      for(let i=0;i<=14;i++){
        const b=i*tau/14,r=mid+(thick+depth)*Math.cos(b);
        const y=.031*Math.sin(7*base)+.014*Math.sin(19*base)+(h+depth)*Math.sin(b);
        const n=rim(base+(offset-w)/mid,y,r,canvas,0,i/14,ink,1);
        rim(base+(offset+w)/mid,y,r,canvas,1,i/14,ink,1);
        if(i)out.quad(n-2,n-1,n+1,n);
      }
    }
    if(j%Math.ceil(sections/12)===0){
      if(j%3!==1)kelp(out,rand,base+.12/mid,mid,thick,h);
      wrack(out,rand,base+.38*tau/sections,radius-.054,.088,1.27);
      wrack(out,rand,base+.69*tau/sections,mid+.053,h+.008,.83);
    }
  }
  const loop=new T.Mesh(out.build(),salt());
  loop.name='Mark ring';
  return loop;
}

// Fold from the head rope to the loose end. The luff and brass cringles
// stay put, and a frayed leech flutters faster than the body of the flag.
export function burgee(g,kind,y,width,height){
  const rose=kind==='rose';
  const cloth=print(512,320,(c,w,h)=>{
    c.fillStyle=rose?'#ee4867':kind==='place'?'#15527a':'#ffcc2a';
    c.fillRect(0,0,w,h);
    if(kind==='finish')for(let i=0;i<8;i++)for(let j=0;j<5;j++){
      c.fillStyle=(i+j)%2?'#10151f':'#fffdf2';c.fillRect(i*64,j*64,64,64);
    }
    if(kind==='start'||kind==='place'){
      c.fillStyle=kind==='place'?'#fff9ea':'#161811';
      c.font=(kind==='place'?275:158)+'px "Basin Panel",monospace';
      c.textAlign='center';c.textBaseline='middle';
      c.fillText(kind==='place'?'?':'START',267,169,444);
    }
    c.fillStyle='#e3dac1';c.fillRect(0,0,25,h);
    c.setLineDash([6,3]);c.lineWidth=2;
    for(const d of [6,12]){
      c.strokeStyle='#635c456e';c.strokeRect(24+d,d,w-24-d*2,h-2*d);
      c.strokeStyle='#fffee491';c.strokeRect(25+d,d+1,w-24-d*2,h-2*d);
    }
    for(const v of [24,h-24]){
      c.fillStyle='#8c6927';c.beginPath();c.arc(12,v,10,0,tau);c.fill();
      c.fillStyle='#3c372c';c.beginPath();c.arc(12,v,5,0,tau);c.fill();
    }
  },true,'158px "Basin Panel"');
  const knots=finish(0xa68138,.37,.55);
  for(const s of [-1,1]){
    const h=y+height*(s*.425-.5);
    rod(g,knots,[-.02,h,0],[.16,h,0],.024);
  }
  const n=28,m=11;
  const plane=new T.PlaneGeometry(width,height,n,m);
  const flag=mesh(g,plane,finish(0xffffff,.9,0,{map:cloth,side:T.DoubleSide}),.106,y,0);
  flag.castShadow=false;
  const {position:p,uv}=plane.attributes;
  p.setUsage(T.DynamicDrawUsage);
  function wind(t){
    for(let i=0;i<p.count;i++){
      const u=uv.getX(i),v=uv.getY(i);
      const a=8.7*u-4.4*t+.59*v,fold=Math.sin(a)+.41*Math.sin(a*2.02+1.9*v);
      const edge=u===1?Math.sin(i*39)*.017-.018*(i%3):0;
      p.setXYZ(i,width*u*(.953+.022*Math.cos(a))+edge,
        height*((v-1)*(1-(rose?.46:0)*u)-.124*u+.049*fold*u),width*u*.088*fold);
    }
    p.needsUpdate=true;plane.computeVertexNormals();
  }
  wind(0);
  plane.boundingSphere=new T.Sphere(new T.Vector3(width*.5,-height*.5,0),width);
  g.userData.wind=wind;
}
