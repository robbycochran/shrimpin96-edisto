import * as T from 'three';
import {mesh,finish,paint,rod,batch,surface,pipe} from '../shapes.js';
import {clamp,randomSeed} from '../math.js';
import {catchFish} from './fish-model.js';
import {relief,sculpt,egg,limb} from '../sculpt.js';

const tau=Math.PI*2;
function coin(){
  const medal=new T.Group(),rim=finish(0xbd8032,.33,.76);
  mesh(medal,new T.CylinderGeometry(.51,.52,.067,48),rim);
  for(let i=0;i<56;i++){
    const a=i*tau/56,x=Math.cos(a)*.513,z=Math.sin(a)*.513;
    rod(medal,rim,[x,-.032,z],[x,.032,z],.008,.008,4);
  }
  batch(medal);
  const stamp=paint(384,384,c=>{
    const rnd=randomSeed(1774);
    c.fillStyle='#af7c27';c.fillRect(0,0,384,384);
    c.translate(192,192);
    c.fillStyle=c.strokeStyle='#ffdf84';c.lineWidth=6;
    for(const r of [180,116]){
      c.beginPath();c.arc(0,0,r,0,tau);c.stroke();
    }
    const text=' · S H R I M P I N  ·  1 6 9 6 ';
    c.textAlign='center';c.font='bold 37px Georgia';
    for(const letter of text){c.fillText(letter,0,-132);c.rotate(tau/text.length)}
    c.font='bold 74px Georgia';c.fillText('8',0,55);
    c.fillRect(-68,-21,136,8);
    for(let i=0;i<3;i++){
      const x=-48+i*48;
      c.beginPath();c.moveTo(x-18,-36);c.lineTo(x,-86+Math.abs(1-i)*21);
      c.lineTo(x+18,-36);c.fill();
    }
    for(let j=0;j<3822;j++){
      c.fillStyle=rnd()<.5?'#2c100221':'#feedac33';
      c.fillRect(rnd()*384-192,rnd()*384-192,2+rnd()*8,1+rnd()*3);
    }
  });
  const face=mesh(medal,new T.CircleGeometry(.505,64),finish(0xffedcc,.32,.63,
    {map:stamp,bumpMap:stamp,bumpScale:.067}),0,.036,0);
  face.rotation.x=-Math.PI/2;
  return medal;
}

function seashell(pink){
  const group=new T.Group();
  const ridges=relief(256,1,(u,v)=>.81+.16*Math.sin(tau*41*v)+.05*Math.cos(tau*74*u));
  const shell=finish(0xfff5e8,.44,.05,{side:T.DoubleSide,map:ridges,bumpMap:ridges,bumpScale:.017,vertexColors:true});
  const lip=finish(pink?0xe99376:0xb65c39,.37,.06,{side:T.DoubleSide});
  const ivory=finish(0xffedcb,.49,.04);
  const tint=new T.Color(),streakColor=new T.Color(0x763a26),colors=[];
  // Increase aperture radius exponentially over a logarithmic spire.
  const ring=(t,q)=>{
    const a=-t*4.45*tau+1.54;
    const r=.174*Math.exp(-t*3.94);
    const fold=.018*Math.sin(t*273)+.024*Math.cos(t*104+q*2);
    const u=r*(1.09+Math.cos(q)*(1+fold));
    return [u*Math.cos(a),u*Math.sin(a),.104-.572*t**.62+r*1.55*Math.sin(q)*(1+fold)];
  };
  const rows=[];
  for(let j=0;j<=152;j++){
    const row=[],t=j/152;
    for(let k=0;k<=24;k++){
      const q=k*tau/24;
      row.push(ring(t,q));
      tint.setHex(pink?0xf3d7b6:0xe9c295);
      const streak=.5+.5*Math.sin(t*98+1.4*Math.sin(q*5+t*39));
      tint.lerp(streakColor,.64*streak**3);
      colors.push(tint.r,tint.g,tint.b);
    }
    rows.push(row);
  }
  const spiral=surface(group,shell,rows);
  spiral.geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  for(let i=0;i<16;i++){
    const t=i*.0178,p=ring(t,-.45);
    const tip=[p[0]*1.31,p[1]*1.31,p[2]-.056];
    rod(group,ivory,p,tip,.038*(1-t*2),.005);
  }
  const rim=[];
  const fan=[];
  for(let j=0;j<=32;j++){
    const q=tau*j/32;
    const p=ring(0,q),flute=pink?.319:.17;
    const end=[-.023+flute*Math.cos(q),.218+.066*Math.cos(2*q),.144+.326*Math.sin(q)];
    rim.push(end);
    fan.push([p,[end[0]*.81,.066,end[2]*.94],end]);
  }
  surface(group,lip,fan);pipe(group,ivory,rim,.019,67,true,7);
  rod(group,ivory,[0,.069,.278],[.04,.093,.524],.09,.018);
  batch(group);return group;
}

function blueCrab(){
  const g=new T.Group(),blue=finish(0x4589ac,.36,.07),chalk=finish(0xd7d7bd,.49);
  const dark=finish(0x152225,.16),red=finish(0xbd4130,.44);
  const rnd=randomSeed(12936);
  const speckle=relief(128,2,()=>.67+.32*rnd());
  const carapace=finish(0x648067,.37,.07,{map:speckle,bumpMap:speckle,bumpScale:.006});
  const parts=[egg(0,0,0,.328,.103,.217),egg(0,.052,-.027,.202,.09,.153,.061)];
  for(const s of [-1,1]){
    parts.push(limb([.218*s,0,0],[.408*s,0,-.012],.093,.009,.017));
    for(let i=0;i<6;i++){
      const a=i*.211+.148;
      rod(g,carapace,[s*.257*Math.cos(a),.023,.172*Math.sin(a)],
        [s*(.374-.008*i)*Math.cos(a),.019,.233*Math.sin(a)],.035,.003,6);
    }
    const eye=mesh(g,new T.SphereGeometry(.024,9,6),dark,s*.131,.043,.208);
    rod(g,chalk,[s*.102,.007,.15],eye.position.toArray(),.013,.017);
    for(let i=0;i<4;i++){
      const z=.089-i*.073,x=.309+.088*Math.cos(i*.72);
      const p=[s*.179,-.051,z],k=[s*x,-.047,z-.113],q=[s*(x+.055),-.075,z-.191];
      rod(g,blue,p,k,.029,.022,8);rod(g,chalk,k,q,.021,.012);
      if(i===3){
        mesh(g,new T.SphereGeometry(1,10,6),blue,...q).scale.set(.048,.016,.091);
      }else rod(g,blue,q,[q[0]+.056*s,-.061,q[2]-.113],.014,.002);
    }
    rod(g,blue,[.152*s,-.014,.068],[s*.46,-.061,.137],.032,.056);
    rod(g,blue,[s*.46,-.061,.137],[s*.366,-.027,.351],.051,.067);
    for(const finger of [-1,1]){
      const base=[s*(.348+.027*finger),-.032,.344];
      const knuckle=[s*(.288+.059*finger),-.029,.419];
      rod(g,chalk,base,knuckle,.042,.022);
      rod(g,red,knuckle,[s*(.229+.012*finger),-.019,.424],.025,.003,7);
    }
  }
  batch(g);mesh(g,sculpt(parts,.0095),carapace);return g;
}

export function showFind(kind){
  if(kind==='coin'||kind==='crab'||kind==='conch'||kind==='whelk'){
    const object=kind==='coin'?coin():kind==='crab'?blueCrab():seashell(kind==='conch');
    object.scale.setScalar(kind==='crab'?1.63:kind==='coin'?.86:1.24);
    const height={coin:.087,crab:.188,conch:.228,whelk:.228}[kind];
    return {object,height,pose(t){
      object.rotation.set(.13*Math.sin(9*t)*Math.exp(-3*t),kind==='coin'?.13:kind==='crab'?.39:1.04,-.064);
    }};
  }
  const {fish:object,pose}=catchFish(kind);
  // Only the selected fish casts onto the ice. This uses the cooler's
  // existing key light and leaves the open-water shadow pass untouched.
  for(const part of object.children)part.castShadow=true;
  const small=kind==='spot'||kind==='pin'||kind==='mullet';
  // Compress the large end of the scale, leaving room for the tip
  // and tail. Each selection can show a different size on a reused mesh.
  return {object,fit(inches){
    const scale=small?1.28+.054*inches:1.75+3.8*(1-Math.exp(-inches*.02));
    object.scale.setScalar(scale);
    this.height=scale*(small?.105:kind==='drum'?.106:.081);
  },pose(t,quiet=false){
    object.rotation.set(-1.33,1.28,0,'XZY');
    // It lands heavily, flops once or twice and keeps gulping on the ice.
    pose(t*16,clamp(1-t*.77)*.391,quiet?[0,0,0,1]:[
      .38*Math.max(0,Math.sin(t*2.6))**2*Math.exp(-.12*t),.12*Math.exp(-1.7*t)*Math.sin(t*10),
      .2*Math.exp(-3*t)*Math.sin(t*24),1+.5*t
    ]);
  }};
}
