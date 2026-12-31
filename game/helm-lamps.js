import * as T from 'three';

// Two columns per finish, dormant and lit. The color map catches daylight
// while the emission map keeps the indicators and lettering visible at night.
const rows=['case','amber','ivory','FWD','REV','power','astern','N'];
function atlas(emission){
  const canvas=document.createElement('canvas');
  const w=96,h=56;
  canvas.width=w*2;canvas.height=h*rows.length;
  const ctx=canvas.getContext('2d');
  ctx.textAlign='center';ctx.textBaseline='middle';
  for(const [index,kind] of rows.entries())for(let on=0;on<2;on++){
    ctx.setTransform(1,0,0,1,w*on,h*index);
    ctx.fillStyle='#000';
    ctx.fillRect(0,0,w,h);
    const shell=kind==='case';
    if(emission&&(shell||!on))continue;
    const amber=kind==='amber',cream=kind==='ivory',red=kind==='astern'||kind==='REV';
    const legend=kind==='N'||kind==='FWD'||kind==='REV';
    const shade=ctx.createLinearGradient(0,0,0,h);
    const colors=shell?['#475257','#293238','#1d282e','#162026','#10161b']:
      emission?(amber?['#9b823b','#f2cf61','#ffea91','#efc659','#917733']:
        cream?['#798982','#cbd5c7','#eef6dc','#c9d6cc','#7f918b']:
        red?['#7c1412','#ef2f26','#ff7055','#fe3426','#991410']:
        ['#197542','#35ee65','#77ff96','#38fd74','#17914d']):
        amber?['#525b57','#424a48','#3c4441','#373e3c','#323638']:
        cream?['#83908c','#a2aaa2','#909990','#768180','#586467']:
        red?['#6d201c','#65221c','#441618','#5c1c18','#522120']:
        ['#385047','#2a443d','#192e2a','#23382f','#233b38'];
    for(const [i,color] of colors.entries())shade.addColorStop([0,.12,.47,.87,1][i],color);
    ctx.fillStyle=shade;
    ctx.fillRect(0,0,w,h);
    if(shell)continue;
    ctx.strokeStyle=emission?'#060906':'#111b1e';
    ctx.lineWidth=3;ctx.strokeRect(1,1,w-2,h-2);
    if(legend){
      const active=kind!=='N';
      ctx.fillStyle=!active?'#101819f2':red?(emission?'#ff4935':'#a71912'):emission?'#43ff7b':'#1d994c';
      ctx.fillRect(0,0,w,h);
      ctx.font='900 40px Arial, sans-serif';
      ctx.fillStyle=active?'#050d0c':'#c5cfbf';
      ctx.fillText(kind,w/2,h/2,w-11);
    }
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

export function pilotFinish(){
  const finish=new T.MeshPhongMaterial({map:atlas(false),emissiveMap:atlas(true),emissive:0xffffff});
  finish.userData.pilotPlastic=true;
  return finish;
}

// Small additive quads ride with the fittings, as on the boat's night
// lights. The wheel draws only the active side in a single batch.
function pilotGlow(wheel){
  const pos=[],uv=[],index=[];
  function quad(x,y,z,w,h){
    const i=pos.length/3;
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      pos.push(x+w*(u-.5),y+h*(v-.5),z);
      uv.push(u,v);
    }
    index.push(i,i+1,i+2,i,i+2,i+3);
  }
  if(wheel){
    for(let i=-5;i<=5;i++)if(i){
      const a=i*8/60;
      quad(61*Math.sin(a),61*Math.cos(a),3,48,48);
    }
  }else quad(0,82,8,98,76);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(index);
  const light=new T.MeshBasicMaterial({color:0xffad29,transparent:true,opacity:wheel?.43:.72,
    blending:T.AdditiveBlending,depthWrite:false});
  light.userData.pilotGlow=wheel?'wheel':'gear';
  const glow=new T.Mesh(geometry,light);
  glow.name=wheel?'Steering halo':'Gear halo';
  glow.visible=false;
  return glow;
}

// One indexed surface for each bracket, including its bevels and pilot
// lenses. Steering reveals a contiguous slice of the arc. The gear changes
// atlas cells. Neither needs per-lamp objects or texture uploads.
export function pilots(material,wheel){
  const position=[],uv=[],surface=[],indices=[],lamps=[];
  function tile(kind,x,y,z,width,height,slot){
    const start=position.length/3,row=rows.indexOf(kind);
    const shell=kind==='case',rim=shell?2.2:.9;
    const xs=[0,rim,width-rim,width],ys=[0,rim,height-rim,height];
    for(const [i,dx] of xs.entries())for(const [j,dy] of ys.entries()){
      const end=i===0||i===3,edge=j===0||j===3;
      const bevel=end&&edge?rim*.76:0;
      const u=x+dx-width/2+(i===0?bevel:-bevel);
      const v=y+dy-height/2+(j===0?bevel:-bevel);
      const depth=z-(end||edge?rim*.55:0);
      // The wheel scale follows a cylindrical arc around the stationary hub.
      const a=u/60;
      position.push(wheel?Math.sin(a)*v:u,wheel?Math.cos(a)*v:v,depth);
      // Local coordinates stay fixed while the lettering and backlight change.
      surface.push(Math.round(dx/width*255),Math.round(dy/height*255),shell?0:kind==='N'?255:128);
      uv.push((wheel?.5:0)+(1+dx/width*94)/192,1-(row+(55-dy/height*54)/56)/rows.length);
      if(!i||!j)continue;
      const p=position.length/3-1,q=p-4;
      indices.push(q-1,p-1,p,p,q,q-1);
    }
    if(slot!==undefined)lamps.push({start,end:position.length/3,slot,kind});
  }
  if(wheel){
    // A short trail follows the spinner from the white center line. Leave
    // the inactive side clear so the wheel still reads against the water.
    for(let i=-5;i<=5;i++)tile(i?'amber':'ivory',i*8,61,2,i?7.7:4,i?7.5:11,i);
  }else{
    // One smoked plastic window flush with the top of the throttle housing.
    tile('case',0,78,5.6,47,35);
    tile('N',0,82,7,43,22,0);
    for(let i=1;i<=5;i++)tile('power',(i-3)*8,66,7,6.5,4.5,i);
  }
  const geometry=new T.BufferGeometry();
  const step=indices.length/lamps.length;
  const coords=new T.Float32BufferAttribute(uv,2);
  geometry.setIndex(indices);
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geometry.setAttribute('pilotSurface',new T.Uint8BufferAttribute(surface,3,true));
  geometry.setAttribute('uv',coords);
  geometry.computeVertexNormals();
  const mesh=new T.Mesh(geometry,material);
  const glow=pilotGlow(wheel);
  mesh.add(glow);
  mesh.name=wheel?'Steering repeater':'Gear and power lamps';
  let previous;
  function set(value){
    const level=Math.sign(value)*Math.ceil(Math.abs(Math.round(value*100))/20);
    if(level===previous)return false;
    previous=level;
    glow.visible=level!==0;
    if(wheel){
      geometry.setDrawRange((5+Math.min(0,level))*step,(1+Math.abs(level))*step);
      glow.geometry.setDrawRange((5+Math.min(0,level))*6,Math.abs(level)*6);
      return true;
    }
    glow.material.color.set(level<0?0xff2817:0x36ff75);
    const label=level>0?'FWD':level<0?'REV':'N';
    for(const {start,end,slot,kind} of lamps){
      const lit=slot<=Math.abs(level);
      const row=kind==='N'?label:lit&&level<0?'astern':kind;
      const offset=(rows.indexOf(kind)-rows.indexOf(row))/rows.length;
      for(let i=start;i<end;i++)coords.setXY(i,uv[i*2]+(lit?.5:0),uv[i*2+1]+offset);
    }
    coords.needsUpdate=true;
    return true;
  }
  // Draw the light once with no size, so its shader is ready before the
  // first turn or push of the throttle. The next set() puts it back.
  function rehearse(on){
    glow.scale.setScalar(on?0:1);
    glow.visible=on;glow.frustumCulled=!on;
    if(on)glow.geometry.setDrawRange(0,6);
    previous=undefined;
  }
  return {mesh,set,rehearse};
}
