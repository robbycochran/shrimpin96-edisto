import * as T from 'three';
import {box,mesh,paint,finish} from '../shapes.js';
import {randomSeed} from '../math.js';
import {worn} from '../finishes.js';

// Shallow clapboards, the shaded strip under a porch, and seams in the
// weathered tin. Reuse these maps across the creek and both beach rows.
export function cottageMaterials(){
  const rand=randomSeed(131922);
  const boards=paint(256,512,(c,w,h)=>{
    c.fillStyle='#e9e6dd';c.fillRect(0,0,w,h);
    for(let i=0;i<32;i++){
      const y=i*16;
      c.fillStyle='rgba(71,57,36,'+rand()*.13+')';c.fillRect(0,y,w,16);
      c.fillStyle='#786f62';c.fillRect(0,y,w,1.75);
      c.fillStyle='#fefef3';c.fillRect(0,y+13,w,2.1);
    }
    for(let i=0;i<3200;i++){
      c.fillStyle=rand()>.5?'#70665713':'#ffffff23';
      c.fillRect(rand()*w,rand()*h,7+54*rand(),.34+1.31*rand());
    }
    const shade=c.createLinearGradient(0,0,0,h);
    for(const [u,color] of [[0,'#15202d77'],[.13,'#1a26340d'],[.41,'#19263300'],[.49,'#16263824'],
      [.5,'#17222e52'],[.69,'#1d283000'],[.95,'#242d341e'],[1,'#2a34424c']])shade.addColorStop(u,color);
    c.fillStyle=shade;c.fillRect(0,0,w,h);
  });
  const roof=paint(512,256,(c,w,h)=>{
    c.fillStyle='#c5c6c0';c.fillRect(0,0,w,h);
    for(let i=0;i<24;i++){
      const x=i*w/24;
      c.fillStyle='rgba(43,45,47,'+rand()*.19+')';c.fillRect(x,0,w/24,h);
      c.fillStyle='#575758';c.fillRect(x,0,2,h);
      c.fillStyle='#faf9ed';c.fillRect(x+2,0,1.75,h);
    }
    for(let i=0;i<4500;i++){
      c.fillStyle=rand()>.5?'#5149412b':'#ede5d21f';c.fillRect(rand()*w,rand()*h,2,3+rand()*54);
    }
  });
  const palette=[0x8fb4ba,0xe4e5e1,0xe7cfa8,0xe3dbc7,0x9ba89e,0xf8f2ea,0xd2b2aa,0xa0b9c7];
  // The last three cover the pier heads: brown shingle, blue and pale tin.
  const tin=[0x465663,0x939c9f,0x618087,0x995041,0x6a5647,0x4a6ba6,0xd2cbbb];
  return {
    walls:palette.map(color=>worn(finish(color,.81,0,{map:boards,bumpMap:boards,bumpScale:.056}),'clapboard')),
    roofs:tin.map(color=>worn(finish(color,.64,.18,{map:roof,bumpMap:roof,bumpScale:.098}),'roof')),
    shade:finish(0x414239,.88),trim:worn(finish(0xe7dfd2,.72),'trim')
  };
}

function triangle(g,m,x,y,z,w,h,angle=0){
  const path=new T.Shape();path.moveTo(-w/2,0);path.lineTo(w/2,0);path.lineTo(0,h);
  const geo=new T.ShapeGeometry(path),uv=geo.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,.5+uv.getX(i)/w,.27+.28*uv.getY(i)/h);
  mesh(g,geo,m,x,y,z).rotation.y=angle;
}

// Main volume and a lower-detail roofline are visible out to the edge
// of the mist. Stair treads, braces and porch pickets are a nearer batch.
export function cottage(style,materials,woodwork){
  const {timber,aged,pane}=materials;
  const {walls,roofs,trim,shade}=woodwork;
  const clap=walls[style],metal=roofs[[0,1,0,3,2,1,0,2][style]];
  const g=new T.Group(),detail=new T.Group();
  const width=[13.6,14.8,11.6,13.4,10.77,15.61,12.86,14.18][style];
  const first=3.83,stories=style%4?2:1;
  const floor=3.02,eave=first+floor*stories;
  const ridge=[1.55,3.25,2.33,2.94,1.8,2.6,2.27,1.96][style];
  const roofDepth=5.68,pitch=Math.atan(ridge/roofDepth);
  const raised=style===5||style===2;
  const screen=style===0||style===3||style===6;
  const stepSide=style%2?1:-1;
  const stair=style===1||style===4||style===6?0:stepSide*(width*.5-1.48);
  const half=width/2;
  box(g,clap,0,first+floor*stories/2,0,width,floor*stories,10.27);
  for(let i=-2;i<=2;i++){
    const x=i*(width-.46)/4;
    for(const z of [-4.83,1.57,7.29]){
      box(g,timber,x,1.36,z,.27,5.15,.27);
      if(z>7)for(const s of [-1,1]){
        if(Math.abs(i+s)>2)continue;
        box(detail,aged,x+s*.51,first-.72,z,.19,1.48,.197).rotation.z=-s*.787;
      }
    }
    box(g,trim,x,first+floor*stories/2,7.28,.172,floor*stories,.18);
    if(raised)box(g,shade,x*.846,first-1.56,4.27,2.81,3.12,.14);
  }
  for(let level=0;level<stories;level++){
    const y=first+level*floor;
    const edge=7.45;
    box(g,aged,0,y-.106,1.14,width+.39,.226,13.1);
    box(g,trim,0,y-.078,7.642,width+.39,.242,.091);
    box(g,shade,0,y+2.83,6.19,width,.124,2.26);
    const from=level===0?stair-.831:half,to=level===0?stair+.831:half;
    for(const [l,r] of [[-half,from],[to,half]]){
      if(r-l<.1)continue;
      for(const h of [.17,1.057])box(g,trim,(l+r)*.5,y+h,edge,r-l,.105,.115);
      const n=Math.ceil((r-l)/.233);
      for(let i=1;i<n;i++)box(detail,trim,l+(r-l)*i/n,y+.612,edge,.054,.893,.059);
    }
    if(screen){
      const sign=style===6?-1:1;
      // Dark fly screen over one bay with a recessed door.
      box(g,shade,sign*width*.354,y+1.49,7.18,width*.262,2.96,.051);
      box(detail,trim,sign*width*.368,y+1.49,7.228,.09,2.97,.094);
      box(detail,trim,sign*width*.361,y+1.91,7.23,width*.255,.08,.084);
    }
    const bays=[5,4,3,5,3,5,4,3][style];
    for(let i=0;i<bays;i++){
      const x=(i-(bays-1)*.5)*(width-.73)/bays;
      const glass=(i%2===0?1.54:2.01)*(bays===3?1.18:1);
      const h=i===Math.floor(bays/2)?2.46:style%3?1.91:1.55;
      const middle=y+1.43+(h<1.97?.19:-.08);
      box(g,trim,x,middle,5.157,glass+.2,h+.21,.16);
      pane(g,x,middle,5.264,glass,h,.079);
      box(detail,trim,x,middle,5.327,glass,.06,.058);
      box(detail,trim,x,middle,5.327,.061,h,.058);
      if(bays<5)for(const s of [-1,1])box(detail,shade,x+s*(glass*.5+.32),middle,5.19,.39,h+.08,.15);
    }
    for(const s of [-1,1]){
      for(const z of [-3.09,.07,3.06]){
        box(g,trim,s*half,y+1.64,z,.15,1.88,1.65);
        pane(g,s*(half+.09),y+1.64,z,.065,1.66,1.43);
      }
      box(g,trim,s*half,y+1.51,5.082,.196,3.04,.214);
      if(level===0)box(g,trim,s*half,y+1.031,6.24,.13,.122,2.51);
    }
  }
  for(const s of [-1,1]){
    box(g,metal,0,eave+ridge*.5,s*roofDepth*.5,width+1.06,.164,Math.hypot(roofDepth,ridge)+.12).rotation.x=s*pitch;
    box(g,trim,0,eave,s*roofDepth,width+1.12,.214,.125);
    triangle(g,clap,s*half,eave,0,2*roofDepth,ridge,s*Math.PI/2);
    box(g,trim,s*half,eave+ridge*.3,0,.161,ridge*.27,1.38);
    box(detail,shade,s*(half+.091),eave+ridge*.3,0,.068,ridge*.19,1.18);
  }
  box(g,metal,0,eave-.157,6.61,width+.88,.186,3.11).rotation.x=.147;
  box(g,trim,0,eave-.41,8.09,width+.93,.223,.142);
  if(style===4){
    // Deep white gable over the central steps and screened gallery.
    const rise=1.41,span=6.1,base=eave-.02;
    triangle(g,shade,0,base,8.58,span,rise);
    box(g,trim,0,base,8.66,span+.1,.205,.14);
    for(const s of [-1,1]){
      const run=span*.5,ang=Math.atan2(rise,run);
      box(g,metal,s*run*.5,base+rise*.5,6.51,Math.hypot(run,rise)+.48,.141,4.34).rotation.z=-s*ang;
      box(g,trim,s*run*.5,base+rise*.5,8.72,Math.hypot(run,rise)+.49,.204,.14).rotation.z=-s*ang;
      box(g,trim,s*(run-.18),base-1.66,8.52,.205,3.31,.234);
      box(g,trim,s*.58,base-1.04,8.52,.123,4.07,.153);
      box(detail,trim,s*.89,2.73,11.02,.113,.147,6.12).rotation.x=.597;
    }
    box(g,trim,0,base+.66,8.66,.144,1.24,.136);
    for(const s of [-1,1]){
      box(g,clap,s*2.16,1.96,4.65,4.31,3.69,.26);
      box(g,shade,s*2.18,1.66,4.84,1.5,2.37,.09);
      box(g,trim,s*2.18,1.66,4.9,.121,2.37,.071);
    }
  }
  if(style===1||style===3||style===7){
    // Front-facing gables cut across the long main ridge.
    const span=style===7?3.8:style===3?5.2:6.36;
    const h=style===7?1.38:ridge*.76;
    for(const x of style===7?[-3.45,3.45]:[0]){
      const base=eave+.23;
      const drop=style===7?.86:1.24;
      box(g,clap,x,base+drop*.5,3.12,span,drop,5.54);
      triangle(g,clap,x,base+drop,5.89,span,h);
      for(const s of [-1,1]){
        box(g,metal,x+s*span*.25,base+drop+h*.5,3.18,
          Math.hypot(span*.5,h)+.57,.115,6.13).rotation.z=-s*Math.atan(2*h/span);
        box(g,trim,x+s*span*.25,base+drop+h*.5,6.22,
          Math.hypot(span*.5,h)+.56,.184,.117).rotation.z=-s*Math.atan(2*h/span);
      }
      for(let i=-1;i<=1;i++){
        const w=span*.152;
        box(g,trim,x+i*(w+.11),base+drop*.58,5.921,w+.126,drop+.13,.12);
        pane(g,x+i*(w+.11),base+drop*.58,6.013,w,drop-.04,.062);
      }
      if(style!==7)box(g,trim,x,base+drop+.84,5.93,.62,.64,.084);
    }
  }
  if(style===2||style===5){
    const u=style===2?width*.184:0,v=eave+ridge;
    box(g,clap,u,v-.018,0,3.65,2.8,3.55);
    for(const k of [-1,1]){
      pane(g,u,v+.77,k*1.79,3.26,.73,.071);
      pane(g,u+k*1.84,v+.77,0,.078,.73,3.12);
      box(g,metal,u,v+1.69,k,4.33,.134,2.28).rotation.x=.31*k;
    }
    for(let k=-1;k<2;k++)box(detail,trim,u+k*.84,v+.77,1.858,.092,.85,.088);
  }
  const landing=stair===0;
  const middle=landing?0:stair-stepSide*2.36;
  const out=landing?10.98:8.92;
  box(g,timber,stair,first-.106,8.331,1.77,.22,1.864);
  const pitchDown=-Math.atan(3.27/4.69);
  for(const s of [-1,1]){
    const x=landing?s*.735:middle,z=landing?out:out+s*.73;
    for(const dy of [-.175,.87]){
      const plank=box(g,dy>0?trim:aged,x,first-1.48+dy,z,.115,.128,5.72);
      plank.rotation.order='YXZ';plank.rotation.y=landing?0:-stepSide*Math.PI/2;
      plank.rotation.x=-pitchDown;
    }
    if(landing||s===stepSide)box(detail,trim,stair+s*.765,first+.49,8.19,.098,.98,.092);
  }
  for(let j=0;j<17;j++){
    const f=(j+.5)/17,dy=first-3.27*f+.12;
    const x=landing?0:stair-stepSide*4.69*f,z=landing?8.65+4.69*f:out;
    box(detail,timber,x,dy,z,landing?1.51:.282,.074,landing?.282:1.51);
    for(const s of [-1,1])box(detail,trim,landing?s*.733:x,dy+.426,landing?z:out+s*.73,.072,.935,.073);
  }
  return {g,detail};
}
