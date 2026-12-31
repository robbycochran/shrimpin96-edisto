// The helm is a small transparent 3D view, independent of the game's
// adaptive resolution. Screen pixels are orthographic world units.
// Only the three input surfaces live in the DOM, outside the moving meshes.
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {pilotFinish,pilots} from './helm-lamps.js';
import {air} from './air.js';

// Bake the reflection of sky, horizon, coaming and glints into one small
// matcap. Normals pick up the light as the wheel turns and lever swings.
function fittings(){
  const size=192,rgba=new Uint8ClampedArray(size*size*4);
  const colors=[0x292827,0xb8a17f,0x11171d,0xf0faff,0x386187].map(c=>new T.Color(c));
  const color=new T.Color(),smooth=T.MathUtils.smoothstep;
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=((i+.5)/size-.5)/.495,y=((j+.5)/size-.5)/.495;
    const z=Math.sqrt(Math.max(0,1-x*x-y*y));
    const rx=2*z*x,ry=2*z*y,rz=2*z*z-1,sky=ry+.11*rx+.12*rz;
    const gleam=smooth(Math.abs(rx*.83+rz*.55),.93,.992)+smooth(-ry,.972,.998)*.58;
    color.copy(colors[0]).lerp(colors[1],smooth(sky,-.91,-.43))
      .lerp(colors[2],smooth(sky,-.42,-.2)).lerp(colors[3],smooth(sky,.03,.12))
      .lerp(colors[4],smooth(sky,.10,.97)).addScalar(gleam*.62).convertLinearToSRGB();
    const k=(j*size+i)*4;
    rgba[k]=255*color.r;rgba[k+1]=255*color.g;rgba[k+2]=255*color.b;rgba[k+3]=255;
  }
  const matcap=new T.DataTexture(new Uint8Array(rgba.buffer),size,size);
  matcap.colorSpace=T.SRGBColorSpace;
  matcap.magFilter=matcap.minFilter=T.LinearFilter;
  matcap.needsUpdate=true;
  return [
    new T.MeshPhongMaterial({vertexColors:true,specular:0x3b3935,shininess:24}),
    new T.MeshMatcapMaterial({vertexColors:true,matcap})
  ];
}
const chrome=[1.,1.,1.,1.],satin=[.8,.83,.83,.76],graphite=[.19,.205,.19,0],black=[.065,.073,.076,0],
  rubber=[.127,.135,.14,0],ivory=[1.,.93,.72,0],red=[.86,.18,.075,0],mint=[.62,1.,.86,0];

// Turned pieces have their local axis along Z, toward the driver.
function batch(material){
  const pieces=[[],[]];
  function put(shape,finish,x,y,z,angle=0){
    const g=shape.index?shape.toNonIndexed():shape;
    g.deleteAttribute('uv');
    if(angle)g.rotateZ(angle);
    g.translate(x,y,z);
    const tint=new T.Color().setRGB(...finish.slice(0,3),T.SRGBColorSpace);
    const data=new Float32Array(3*g.attributes.position.count);
    for(let i=0;i<data.length;i+=3)tint.toArray(data,i);
    g.setAttribute('color',new T.BufferAttribute(data,3));
    pieces[finish[3]?1:0].push(g);
  }
  return {
    put,
    box:(f,x,y,z,w,h,d,r=1,a)=>put(new RoundedBoxGeometry(w,h,d,2,r),f,x,y,z,a),
    ring:(f,x,y,z,r,t,steps=40)=>put(new T.TorusGeometry(r,t,10,steps),f,x,y,z),
    disk:(f,x,y,z,r,h)=>put(new T.CylinderGeometry(r,r,h,28).rotateX(Math.PI/2),f,x,y,z),
    build(){
      const group=new T.Group();
      pieces.forEach((list,i)=>{
        if(list.length)group.add(new T.Mesh(mergeGeometries(list),material[i]));
        for(const shape of list)shape.dispose();
      });
      return group;
    }
  };
}
function destroyerWheel(material){
  const g=batch(material);
  g.ring(black,0,0,-1.5,40,4.85,72);
  g.ring(chrome,0,0,.55,40,4.18,72);
  for(let arm=0;arm<3;arm++){
    const a=arm*Math.PI*2/3-Math.PI/2,x=Math.cos(a),y=Math.sin(a);
    const blade=new T.Shape();
    blade.moveTo(5,-6);blade.lineTo(36,-3.3);blade.lineTo(40,-3);blade.lineTo(40,3);
    blade.lineTo(36,3.3);blade.lineTo(5,6);blade.closePath();
    const slot=new T.Path();slot.absellipse(23,0,9,1.36,0,Math.PI*2,true);blade.holes.push(slot);
    g.put(new T.ExtrudeGeometry(blade,{depth:2,bevelThickness:.68,bevelSize:.55,bevelSegments:2,curveSegments:6}),satin,0,0,-1,a);
    g.box(chrome,x*36,y*36,-.2,6,8.2,4.9,1.6,a);
  }
  g.disk(black,0,0,0,13,9);
  g.ring(chrome,0,0,4,11.7,1.6);
  g.disk(graphite,0,0,5,10.2,3);
  g.ring(satin,0,0,6.3,7,.7);
  g.disk(black,0,0,6.6,6.5,.7);
  g.box(ivory,0,8.2,7,1.6,3,.6,.3);
  for(let i=0;i<6;i++)g.disk(satin,9*Math.cos(i*Math.PI/3),9*Math.sin(i*Math.PI/3),6.6,.78,.55);
  // Polished spinner at twelve o'clock with an inlaid cap. It describes
  // a short arc as the wheel turns, making direction visible at a glance.
  g.disk(black,0,40,2,7.8,6);
  g.disk(chrome,0,40,8,5.2,10);
  g.disk(rubber,0,40,14,8.7,8);
  g.ring(chrome,0,40,15,8,1.85);
  g.ring(chrome,0,40,18,7.7,1.45);
  g.disk(graphite,0,40,18.3,6.5,1.4);
  g.ring(black,0,40,19,5.4,.7);
  g.disk(ivory,0,40,19.3,4.45,.5);
  const mesh=g.build();
  mesh.name='Three-spoke wheel and spinner';
  return mesh;
}
function controlBox(material){
  const g=batch(material);
  g.box(black,0,0,-4,54,130,11,5);
  g.box(chrome,0,0,0,52,129,9,4.4);
  g.box(rubber,0,0,3,44,119,6,3);
  g.box(satin,0,0,5,15,95,4,2);
  g.box(black,0,0,6,12,93,3,1.5);
  for(const sign of [-1,1]){
    for(let i=-5;i<=5;i++){
      g.box(i===0?ivory:satin,sign*14,i*7.7,6,i%2?3.2:5.6,i===0?2:1,.52,.25);
    }
    for(const y of [-51,51]){
      g.disk(chrome,sign*16,y,6,2.25,1.8);
      g.box(black,sign*16,y,7.1,3.25,.9,.5,.18,.69*sign);
    }
    const arrow=new T.Shape();
    arrow.moveTo(0,5);arrow.lineTo(-5,-3);arrow.lineTo(5,-3);arrow.closePath();
    g.put(new T.ExtrudeGeometry(arrow,{depth:1,bevelEnabled:false}),sign>0?mint:red,0,52*sign,6,sign>0?0:Math.PI);
  }
  const base=g.build();
  const arm=batch(material);
  arm.box(chrome,0,0,23,7.5,6,40,2);
  arm.box(black,0,0,43,64,22,21,7);
  for(let j=-2;j<=2;j++)arm.box(rubber,0,j*3.6,52-Math.abs(j)*.75,60,3.25,4,1.6);
  arm.box(satin,-31,0,44,4,15,13,2);
  arm.box(red,-33,0,44,3,10,9,1.5);
  const lever=arm.build();lever.position.z=7;
  base.add(lever);base.name='Binnacle';lever.name='Throttle grip';
  return {base,lever};
}
function plotter(material,layout){
  const slim=layout==='slim';
  const chartHeight=124,detailHeight=156;
  const chartWidth=expanded=>expanded?170:slim?230:layout==='console'?192:216;
  const g=batch(material);
  g.box(black,0,-2,-5,178,90,13,6);
  g.box(graphite,0,0,-1,177,89,11,5);
  g.box(black,0,0,3,168,80,4,2);
  const enclosure=g.build();
  const surface=document.createElement('canvas');
  surface.width=410;surface.height=190;
  const ctx=surface.getContext('2d');
  const screen=new T.CanvasTexture(surface);
  screen.colorSpace=T.SRGBColorSpace;
  screen.generateMipmaps=false;screen.minFilter=T.LinearFilter;
  const face=new T.Mesh(new T.PlaneGeometry(164,76),new T.MeshBasicMaterial({map:screen}));
  face.position.z=5.2;
  enclosure.add(face);
  enclosure.name='Sounder';
  // Repaint just the face at chart cadence. Its numbers, trace and map all
  // share a single texture and the same slightly cloudy cover.
  function paint(chart,direction,title,depth,speed,bed,expanded,glare,brightness,tide,current,warning=false,alarm=''){
    const ink='#0a1423',cream='#e3fbf9',blue='#65d4ee',split=chartWidth(expanded),end=expanded?332:410;
    // Leave a row below the entire expanded display for current and SOG.
    ctx.save();
    if(current)ctx.scale(1,detailHeight/190);
    ctx.fillStyle='#cae5e9';ctx.fillRect(0,0,410,190);
    ctx.fillStyle=ink;ctx.fillRect(0,0,split-1,190);
    ctx.fillStyle=blue;ctx.fillRect(0,0,split-2,30);
    ctx.fillStyle=ink;ctx.textAlign='center';
    ctx.font='32px "Basin Panel",monospace';
    // Keep the water ahead of the bow clear for course and alert markers.
    ctx.fillText(title,(split-42)/2,25,split-50);
    ctx.fillStyle=ink;ctx.fillRect(split-43,0,41,30);
    ctx.font='bold 22px Arial';ctx.fillStyle=cream;ctx.fillText(direction,split-23,23,38);
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(chart,2,32,split-5,chartHeight);
    ctx.fillStyle=cream;
    ctx.font='bold 28px Arial';
    ctx.fillText(tide.toUpperCase(),split/2,182,split-10);
    const width=end-split;
    function cell(y,label,number,unit,size=64){
      const lit=label==='DEPTH'?alarm:warning&&'#ffcb69';
      if(lit){
        ctx.fillStyle=lit;ctx.fillRect(split+2,y,width-2,size>64?104:95);
      }else{
        ctx.fillStyle=blue;ctx.fillRect(split+2,y,width-2,31);
      }
      ctx.fillStyle=ink;ctx.font='32px "Basin Panel",monospace';
      ctx.fillText(label,split+width/2,y+25);
      ctx.fillStyle=ink;
      ctx.font='bold 20px Arial';ctx.fillText(unit,end-18,y+54);
      ctx.save();
      ctx.translate(split+(width-29)*.5,y+(size>64?93:85));ctx.scale(1.13,1);
      ctx.font='900 '+size+'px "Arial Black",Arial,sans-serif';
      ctx.fillText(number,0,0,(width-43)/1.13);
      ctx.restore();
    }
    if(layout!=='floating'){
      cell(0,'SPEED',speed,'KT',slim?59:74);
      const half=expanded?end:split+width/2;
      const center=(half+split)/2,bar=slim?95:104;
      const heading=slim?split+width/2:center;
      ctx.fillStyle=ink;ctx.fillRect(split+2,bar,width-2,3);
      if(alarm){
        ctx.fillStyle=alarm;ctx.fillRect(split+2,bar+2,half-split-2,190-bar-2);
      }
      ctx.fillStyle=alarm||blue;ctx.fillRect(split+2,bar+2,(slim?width:half-split)-2,28);
      ctx.fillStyle=ink;ctx.font='32px "Basin Panel",monospace';
      ctx.fillText('DEPTH',heading-14,bar+23);
      ctx.font='bold 18px Arial';ctx.fillText('FT',heading+(slim?45:39),bar+23);
      ctx.fillStyle=ink;ctx.font='900 46px "Arial Black",Arial,sans-serif';
      ctx.fillText(depth,center+1,slim?174:179,half-split-6);
      if(!expanded){
        const traceY=slim?126:108;
        ctx.fillRect(half,traceY-2,3,192-traceY);
        ctx.drawImage(bed,half+4,traceY,end-half-4,190-traceY);
      }
    }else{
      cell(0,'DEPTH',depth,'FT');
      cell(95,'SPEED',speed,'KT');
    }
    if(expanded){
      ctx.fillStyle=ink;ctx.fillRect(end+2,0,2,190);
      ctx.drawImage(bed,end+5,1,410-end-6,188);
    }
    ctx.restore();
    if(current){
      ctx.fillStyle=ink;ctx.fillRect(0,detailHeight,410,190-detailHeight);
      ctx.fillStyle=cream;ctx.textAlign='center';ctx.font='bold 26px Arial';
      ctx.fillText(current.replace('\n','   '),205,182,400);
    }
    const patina=ctx.createLinearGradient(0,0,50,190);
    patina.addColorStop(0,'#0c294339');patina.addColorStop(.61,'#ddfbdc12');patina.addColorStop(1,'#13395638');
    ctx.fillStyle=patina;ctx.fillRect(0,0,410,190);
    // Faint stationary electrode rows under the moving reflection.
    ctx.fillStyle='#09193915';
    for(let row=0;row<190;row+=4)ctx.fillRect(0,row,410,1);
    const x=glare*4.1;
    const band=ctx.createLinearGradient(x-100,104,x+85,42);
    band.addColorStop(0,'#fff8d800');band.addColorStop(.32,'#fffdf352');
    band.addColorStop(.34,'#fffef594');band.addColorStop(.58,'#fffef7ce');
    band.addColorStop(.6,'#fffef435');band.addColorStop(.88,'#fffef400');
    ctx.globalAlpha=brightness;ctx.fillStyle=band;ctx.fillRect(0,0,410,190);
    ctx.globalAlpha=1;
    screen.needsUpdate=true;
  }
  const chartAspect=(expanded,details)=>chartHeight/(chartWidth(expanded)-5)*(details?detailHeight/190:1);
  return {enclosure,paint,chartAspect};
}

// Rolled edge and a shallow fiberglass face. Leave a little extra material
// below the viewport and past each end so a roll never reveals a gap.
function coaming(width,foot,helm,box,gate){
  const span=width+32,h=Math.ceil(foot+106),top=helm.position.y+16;
  const surface=document.createElement('canvas');
  const scale=Math.min(2,4096/span);
  surface.width=Math.round(span*scale);surface.height=Math.round(h*scale);
  const ctx=surface.getContext('2d');
  ctx.scale(surface.width/span,surface.height/h);
  const coat=ctx.createLinearGradient(0,0,0,h);
  coat.addColorStop(0,'#ede8d6');coat.addColorStop(.64,'#d3d1c3');coat.addColorStop(1,'#93958f');
  ctx.fillStyle=coat;ctx.fillRect(0,0,span,h);
  // Fine mottling in the gelcoat stays fixed as the display moves.
  const pixels=ctx.getImageData(0,0,surface.width,surface.height);
  let seed=96;
  for(let i=0;i<pixels.data.length;i+=4){
    seed=Math.imul(1664525,seed)+1013904223|0;
    const d=seed/0x80000000*8;
    for(let c=0;c<3;c++)pixels.data[i+c]+=d;
  }
  ctx.putImageData(pixels,0,0);
  // A pair of narrow paint lines runs around the lower molding.
  const line=h-15-Math.min(foot*.5,22);
  ctx.fillStyle='#526863';ctx.fillRect(0,line-3,span,1);
  ctx.fillStyle='#233747';ctx.fillRect(0,line,span,3);
  ctx.fillStyle='#fffce486';ctx.fillRect(0,line+3,span,1);
  function shade(object,w,ht,r){
    const cx=object.position.x+span/2,cy=h-12-object.position.y;
    ctx.save();
    ctx.shadowColor='#081720af';ctx.shadowBlur=scale*6;
    ctx.shadowOffsetX=2*scale;ctx.shadowOffsetY=4*scale;
    ctx.fillStyle='#252827';ctx.beginPath();
    ctx.roundRect(cx-w/2,cy-ht/2,w,ht,r);ctx.fill();ctx.restore();
  }
  shade(box,174*box.scale.x,89*box.scale.y,6);
  shade(gate,51*gate.scale.x,126*gate.scale.y,5);
  shade(helm,35*helm.scale.x,34*helm.scale.x,17);
  ctx.strokeStyle='#10233024';ctx.lineWidth=6*helm.scale.x;
  ctx.shadowColor='#0a172776';ctx.shadowBlur=scale*4;
  ctx.beginPath();
  ctx.ellipse(helm.position.x+span/2+3,h-12-helm.position.y+6,40*helm.scale.x,37*helm.scale.x,0,0,Math.PI*2);
  ctx.stroke();

  // Each station runs from the back edge across the sunlit radius to
  // the near face. A wider boat leaves more of the water visible midships.
  const sections=Math.ceil(span/6),pos=[],uv=[],colors=[],triangles=[];
  const profile=[[0,-51,.60],[1,-49,1],[4,-35,.95],[6,-29,1.2],
    [8,-25,1.45],[10,-23,1.07],[14,-22,.85],[16,-22,.93]];
  const stride=profile.length+1;
  const start=helm.position.x+35,end=box.position.x-box.scale.x*81;
  const gap=end-start;
  for(let i=0;i<=sections;i++){
    const u=i/sections,x=(u-.5)*span;
    const shoulder=Math.min(x-start,end-x);
    const dip=32*T.MathUtils.smoothstep(gap,50,445)*T.MathUtils.smoothstep(shoulder,0,Math.max(1,Math.min(200,gap*.5)));
    const rim=top-dip+12*T.MathUtils.smoothstep(x,gate.position.x-60,gate.position.x+2);
    function point(y,z,value){
      pos.push(x,y,z);uv.push(u,(y+12)/h);colors.push(value,value,value);
    }
    for(const [down,z,value] of profile)point(rim-down,z,value);
    point(-12,-18,.96);
    if(i)for(let j=0;j<stride-1;j++){
      const a=(i-1)*stride+j,b=i*stride+j;
      triangles.push(a,a+1,b,b,a+1,b+1);
    }
  }
  const molding=new T.BufferGeometry();
  molding.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  molding.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  molding.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  molding.setIndex(triangles);
  const coatMap=new T.CanvasTexture(surface);
  coatMap.colorSpace=T.SRGBColorSpace;coatMap.generateMipmaps=false;coatMap.minFilter=T.LinearFilter;
  const mesh=new T.Mesh(molding,new T.MeshBasicMaterial({map:coatMap,vertexColors:true}));
  mesh.name='Fiberglass console';
  return mesh;
}

export function makeHelmOverlay(game,{canvas,renderer,openHelm,paintHelm,gatherPrograms},layout){
  const mounted=layout==='console',slim=layout==='slim';
  const hud=game.querySelector('#hud'),unit=hud.querySelector('#portUnit');
  const wheelHit=hud.querySelector('#wheelSlide'),throttleHit=hud.querySelector('#binnacle');
  const scene=new T.Scene(),camera=new T.OrthographicCamera(0,1,1,0,1,6000);
  camera.position.z=5000;
  const sunlight=new T.DirectionalLight(0xfff9eb,2.65);
  sunlight.position.set(-.41,.63,.68);
  const ambient=new T.AmbientLight(0xeff6ff,1.34);
  scene.add(sunlight,ambient);
  const metal=fittings(),wheel=destroyerWheel(metal),{base,lever}=controlBox(metal),{enclosure,paint,chartAspect}=plotter(metal,layout);
  const plate=new T.Group(),frame=new T.Group();
  plate.add(wheel);frame.add(plate,base,enclosure);scene.add(frame);
  const finish=pilotFinish();
  const arc=pilots(finish,true),gear=pilots(finish,false);
  // Continue the 52-unit chrome throttle case around the gear window.
  const bezel=batch(metal);
  bezel.box(chrome,0,76,0,52,44,9,4.4);
  gear.mesh.add(bezel.build());
  // The scale belongs to the fixed column, not the spinning spokes.
  plate.add(arc.mesh);base.add(gear.mesh);
  if(mounted||slim){
    const collar=batch(metal);
    if(slim){
      // A dark circular backing is just wide enough to separate the hub
      // and inner spokes from the bright wake. Leave open water at the rim.
      collar.disk(black,0,0,-18,26,5);
      collar.disk(rubber,0,0,-15,25,3);
      collar.ring(graphite,0,0,-14,24,1.5);
      for(let i=0;i<4;i++){
        const a=Math.PI*(.25+i/2);
        collar.disk(satin,21*Math.cos(a),21*Math.sin(a),-13,1.45,1);
      }
    }
    collar.disk(black,0,0,-14,17.5,11);
    collar.ring(satin,0,0,-10,16.6,1);
    collar.disk(graphite,0,0,-8,14,6);
    plate.add(collar.build());
  }
  hud.append(canvas);
  game.classList.add('helmModels','pilotHelm');
  let dirty=true,stowed=false,primed=false,asked,linking,angle=0,throwAngle=0,previous='',panel,kA,kT,kP,kR,kL;
  // Prime the first frame from the primary pointer. A touchscreen laptop
  // can switch inputs without resizing or changing its media queries.
  let touch=matchMedia('(pointer:coarse)').matches||
    (!matchMedia('(pointer:fine)').matches&&navigator.maxTouchPoints>0);
  if(slim)game.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||!['touch','mouse'].includes(e.pointerType))return;
    const next=e.pointerType==='touch';
    if(touch===next||hud.querySelector('.litHelm'))return;
    touch=next;dirty=true;
  },true);
  // The title, landings and ramp hide the helm. Its buffers can wait for
  // the water, where the next draw measures it again.
  function idle(){
    if(hud.offsetWidth&&!game.classList.contains('postcard'))return;
    dirty=true;
    renderer?.setSize(1,1,false);
  }
  const watch=new ResizeObserver(()=>{dirty=true;idle()});
  new MutationObserver(idle).observe(game,{attributes:true,attributeFilter:['class']});
  for(const target of [game,hud,unit,wheelHit,throttleHit])watch.observe(target);
  // Three's shared backend needs a new renderer after context loss.
  // Keep the live HTML controls and chart in place while it recovers.
  function offline(){
    renderer?.dispose();
    renderer=null;primed=false;
    game.classList.remove('helmModels');
  }
  renderer.onDeviceLost=offline;
  canvas.addEventListener('webglcontextrestored',async()=>{
    const next=await openHelm(canvas).catch(()=>null);
    if(!next||next.getContext().isContextLost())return;
    renderer=next;
    renderer.onDeviceLost=offline;
    dirty=true;previous='';
    game.classList.add('helmModels');
  });
  function resize(){
    const safe=hud.getBoundingClientRect(),display=unit.getBoundingClientRect();
    const bounds=mounted?game.getBoundingClientRect():safe;
    const helmbox=wheelHit.getBoundingClientRect(),gate=throttleHit.getBoundingClientRect();
    if(!bounds.width||!display.width||!helmbox.width)return false;
    dirty=false;
    // Include the outer fade of both lights in the transparent strip.
    const hardwareScale=slim?(touch ? .98 : .83):1;
    const wheelScale=Math.min(helmbox.width,helmbox.height)*hardwareScale/98;
    // With the finder on the boat, the strip only has to hold the controls.
    const top=Math.min(stowed?Infinity:display.top,helmbox.top+helmbox.height/2-86*wheelScale,
      gate.top+gate.height/2-120*gate.height/132*hardwareScale);
    const h=Math.ceil(bounds.bottom-top+7);
    renderer.setSize(bounds.width,h);
    canvas.style.left=(bounds.left-safe.left)+'px';
    canvas.style.bottom=(safe.bottom-bounds.bottom)+'px';
    frame.position.x=mounted?bounds.width/2:0;
    camera.right=bounds.width;camera.top=h;camera.updateProjectionMatrix();
    function position(object,r){
      object.position.set(r.left-bounds.left+r.width/2-frame.position.x,bounds.bottom-r.bottom+r.height/2,0);
    }
    position(plate,helmbox);position(base,gate);
    if(!stowed)position(enclosure,display);
    // Fill the existing thumb targets without shifting the chart or changing
    // either input axis when the user switches between a mouse and touch.
    plate.scale.setScalar(wheelScale);
    base.scale.set(gate.width/69,gate.height/132,gate.width/69);
    base.scale.multiplyScalar(hardwareScale);
    if(!stowed)enclosure.scale.set(display.width/178,display.height/90,1);
    if(mounted){
      if(panel){
        frame.remove(panel);panel.geometry.dispose();
        panel.material.map.dispose();panel.material.dispose();
      }
      panel=coaming(bounds.width,bounds.bottom-gate.bottom,plate,enclosure,base);
      frame.add(panel);
    }
    paintHelm(renderer,frame);
    previous='';
    return true;
  }
  const radians=Math.PI/180;
  function approach(value,target,still,dt){
    const delta=target-value;
    return still||Math.abs(delta)<.002?target:value+delta*(1-Math.exp(-22*dt));
  }
  function draw(pose,dt,steer,power,still,updated,yaw=0){
    if(!renderer||dirty&&!resize())return;
    // Both styles use the same stationary input surfaces and live plotter.
    const minimal=game.classList.contains('minimalHelm');
    if(plate.visible===minimal){
      plate.visible=base.visible=!minimal;
      previous='';
    }
    // Clear view hides the unit but leaves its box, which places the rest.
    const shown=!stowed&&!game.classList.contains('gaugesOff');
    if(enclosure.visible!==shown){enclosure.visible=shown;previous=''}
    angle=approach(angle,-steer*.58,still,dt);
    throwAngle=approach(throwAngle,-power*.75,still,dt);
    if(!minimal){
      if(arc.set(steer))updated=true;
      if(gear.set(power))updated=true;
    }
    // Don't spin at rest or redraw the same frame on a calm sea.
    // The same raw inputs give the same key, unless a redraw was forced.
    if(!updated&&previous&&angle===kA&&throwAngle===kT&&pose.pitch===kP&&pose.roll===kR&&pose.lift===kL)return;
    kA=angle;kT=throwAngle;kP=pose.pitch;kR=pose.roll;kL=pose.lift;
    const key=[angle,throwAngle,pose.pitch,pose.roll,pose.lift].map(n=>n.toFixed(3)).join('/');
    if(!updated&&key===previous)return;
    previous=key;
    // One pivot for the mounted instruments, capped at the ends of wider screens.
    frame.position.y=-pose.lift;
    if(mounted)frame.rotation.set(pose.pitch*radians,0,-pose.roll*radians*Math.min(.65,255/camera.right));
    const roll=mounted?0:-pose.roll*radians,tilt=mounted?0:pose.pitch*radians;
    plate.rotation.set(-.305+tilt,.11,roll,'YXZ');
    wheel.rotation.z=angle;
    enclosure.rotation.set(-.115+tilt,-.042,.015+roll,'YXZ');
    base.rotation.set(-.082+tilt,-.055,roll,'YXZ');
    lever.rotation.x=throwAngle;
    const sun=air.sun.value,s=Math.sin(yaw),c=Math.cos(yaw);
    const night=air.night.value;
    // Resolve the sky's key light along the beam and stern. A little
    // reflected light from the deck keeps the legends readable into sun.
    sunlight.position.set(sun.x*c+sun.z*s,sun.y,.5+.65*(sun.z*c-sun.x*s));
    sunlight.color.copy(air.lightColor.value);
    sunlight.intensity=2.65-2.15*night;
    ambient.intensity=1.55-.91*night;
    gear.mesh.material.emissiveIntensity=1-.42*night;
    renderer.render(scene,camera);
  }
  // The strip draws while the menu or the ramp hides it. Return false until
  // it can. The first draw only asks for the shaders and returns a promise
  // while they link. The second has them.
  function prime(){
    if(primed)return true;
    if(!renderer)return false;
    const rehearse=()=>{
      arc.rehearse(true);gear.rehearse(true);
      renderer.render(scene,camera);
      arc.rehearse(false);gear.rehearse(false);
    };
    if(asked===renderer&&linking)return linking;
    if(asked!==renderer){
      asked=renderer;
      paintHelm(renderer,frame);
      const programs=gatherPrograms(renderer);
      programs.collect(rehearse);
      // A draw meanwhile leaves out what isn't linked yet. Ask for another.
      const job=programs.settle().then(()=>{
        previous='';
        if(linking===job)linking=null;
      });
      return linking=job;
    }
    rehearse();
    previous='';
    return primed=true;
  }
  function stow(away){
    if(stowed===away)return;
    stowed=away;dirty=true;
  }
  return {paint,draw,prime,chartAspect,stow};
}
