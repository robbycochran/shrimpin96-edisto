import * as T from 'three';
import {clamp,mix} from '../math.js';
import {vintage} from './tins.js';
import {flavors,snack,firstSnack} from './provisions.js';
import {paint} from '../shapes.js';
import {blueCooler} from '../fishing/blue-cooler.js';

// Reuse the floating and cooler models in a brief orthographic pass.
const ease=t=>1-Math.pow(1-clamp(t),3);
function card(shape,map,z){
  const m=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
  const p=new T.Mesh(shape,m);
  p.position.z=z;
  return p;
}
function spark(){
  return paint(512,512,(c,w)=>{
    c.translate(w/2,w/2);
    const ring=c.createRadialGradient(0,0,44,0,0,204);
    ring.addColorStop(0,'#fff9c2');ring.addColorStop(.55,'#ffc51aab');ring.addColorStop(1,'#ffc51a00');
    c.fillStyle=ring;c.fillRect(-256,-256,512,512);
    for(let i=0;i<19;i++){
      c.save();c.rotate(2*Math.PI*i/19);
      const l=145+i*43%93;
      c.beginPath();c.moveTo(75,-14);c.lineTo(l,-4);c.lineTo(75,10);
      c.fillStyle=i%3?'#ffc436':'#fff2bf';c.fill();
      if(i%2){
        c.translate(l-9,18);c.rotate(-.35);
        c.fillStyle='#fffbe6';c.beginPath();
        for(let j=0;j<8;j++){
          const r=j%2?5:j%4?19:12;
          c.lineTo(r*Math.sin(j*.7854),r*Math.cos(j*.7854));
        }
        c.fill();
      }
      c.restore();
    }
  });
}
function ink(tex,id){
  const c=tex.image.getContext('2d');
  c.clearRect(0,0,640,200);
  c.save();c.translate(320,100);c.transform(1,-.064,-.14,1,0,0);
  c.fillStyle='#0a1e29';
  c.beginPath();c.moveTo(-291,-56);c.lineTo(280,-56);c.lineTo(248,-17);c.lineTo(295,22);
  c.lineTo(-291,22);c.lineTo(-257,-16);c.closePath();c.fill();
  c.fillStyle=id===vintage?'#ff8557':'#ffc530';c.fillRect(-128,15,256,58);
  c.fillStyle='#fcf3cd';c.textAlign='center';c.textBaseline='middle';
  c.font='1000 54px "Arial Black",Arial,sans-serif';
  c.fillText(id==='cooler'?'BLUE COOLER':flavors[id].toUpperCase(),0,-15,472);
  c.fillStyle='#102333';c.font='1000 41px "Arial Black",Arial,sans-serif';
  c.fillText(id==='cooler'?'ABOARD':id===vintage?'’96 BOOST':'+1 BOOST',0,48,235);
  c.restore();tex.needsUpdate=true;
}

export function canPop(counter){
  const camera=new T.OrthographicCamera(-1,1,1,-1,1,1800);
  camera.position.z=900;
  const scene=new T.Scene(),light=new T.DirectionalLight(0xfff4e2,2.6);
  light.position.set(-3,5,4);
  const rim=new T.DirectionalLight(0xd9f6ff,2.54);
  rim.position.set(3,3,-3);
  // The burst and text move independently but use the same unit quad.
  // The first pickup used to allocate the label's buffers mid-frame.
  const quad=new T.PlaneGeometry();
  const stamp=card(quad,spark(),-135),label=card(quad,paint(640,200,()=>{}),135);
  scene.add(stamp,label,light,rim,new T.HemisphereLight(0xfffdeb,0xd9d2cc,1.82));
  const cans=new Map(),reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const lifetime=1.41;
  let age=3,body,raised,hit=false,endX,endY,vw,vh,onIce;
  function sample(id){
    if(!cans.has(id)){
      const copy=id==='cooler'?blueCooler(true):snack(id);
      copy.traverse(o=>{o.castShadow=o.receiveShadow=false});
      copy.visible=false;scene.add(copy);cans.set(id,copy);
    }
    return cans.get(id);
  }
  let printed;
  function caption(id){
    if(id===printed)return;
    ink(label.material.map,id);
    printed=id;
  }
  function prepare(stage,environment){
    scene.environment=environment;
    // Original is first at the landing. Preserve a live label on restore.
    if(printed===undefined)caption(0);
    // The dock specials add a double-sided paper band.
    sample(0);sample(vintage);
    stage(scene,scene,camera,'pickup');
  }
  function begin(id,land){
    // A second pickup can replace the first before it reaches the counter.
    // Put the outgoing tin away now, without scheduling a delayed hit.
    if(!hit)onIce?.();
    if(body)body.visible=false;
    body=sample(id);body.visible=true;raised=id>=firstSnack;
    onIce=id<firstSnack?land:undefined;
    caption(id);
    age=0;hit=false;vw=0;
    if(id==='cooler')delete counter.dataset.flavor;
    else counter.dataset.flavor=flavors[id];
  }
  function reset(){
    age=3;onIce=undefined;delete counter.dataset.flavor;
  }
  function draw(renderer,dt,env,hidden){
    if(age>=lifetime)return;
    age+=dt;
    if(printed!=='cooler'&&!hit&&age>1.259){
      hit=true;
      onIce?.();
      if(!hidden&&!reduced.matches)counter.animate([{scale:'1'},{scale:'1.29'},{scale:'1'}],{duration:285,easing:'ease-out'});
    }
    if(age>=lifetime){reset();return}
    if(hidden)return;
    if(vw!==innerWidth||vh!==innerHeight){
      vw=innerWidth;vh=innerHeight;
      const r=counter.getBoundingClientRect();
      endX=r.width?r.x+r.width/2:vw-38;
      endY=r.height?r.y+r.height/2:vh-108;
      Object.assign(camera,{left:0,right:vw,top:vh,bottom:0});
      camera.updateProjectionMatrix();
    }
    scene.environment=env;scene.environmentIntensity=.42;
    const still=reduced.matches;
    const unit=Math.min(vw*.209,vh*.166,121);
    // Course cans have no pantry counter. Keep their pop beside the
    // boat, leaving the turn cues clear above it.
    const cx=Math.min(vw-unit*1.05,vw*.769),cy=vh*(counter.hidden?.56:vw<vh?.31:.411);
    const entry=still?1:ease(age/.38),exit=still?0:clamp((age-.94)/.41)**2;
    const bounce=still?0:Math.sin(clamp(age/.46)*Math.PI);
    const out=1-ease((age-.96)/.38);
    const scale=unit*(entry+.219*bounce)*(still?out:1-.96*exit);
    const px=mix(mix(vw*.542,cx,entry),endX,exit);
    const py=mix(mix(vh*.65,cy,entry),endY,exit)-.37*unit*bounce-.53*unit*Math.sin(exit*Math.PI);
    if(printed==='cooler'){
      // Face the broken hinge toward the player. It never flies into
      // the pantry or awards a boost before the delivery.
      body.position.set(cx,vh-cy,0);
      body.scale.setScalar(.56*scale*out);
      body.rotation.set(.29,.35*entry,-.08,'ZXY');
    }else{
      body.position.set(px,vh-py+(raised?.18*scale:0),0);body.scale.setScalar(raised?1.14*scale:scale);
      body.rotation.set(.207+1.6*(1-entry),-6.283*(1-entry)+3.14*exit,
        .15+(still?0:.068*Math.sin(8*age))-.87*(1-entry)-.62*exit,'ZXY');
    }
    const burst=still?0:ease((age-.085)/.36);
    stamp.position.set(cx,vh-cy,-135);stamp.scale.setScalar(unit*(1.39+.54*burst));
    stamp.rotation.z=.63*burst+.28*age;
    stamp.material.opacity=burst*(1-ease((age-.56)/.45));
    const show=still?out:ease((age-.2)/.11)*(1-ease((age-.97)/.17));
    label.scale.set(unit*1.82*show,unit*.57*show,1);
    label.position.set(cx,vh-cy-unit*.46,135);
    const clear=renderer.autoClear,auto=renderer.info.autoReset;
    renderer.autoClear=renderer.info.autoReset=false;
    try{renderer.clearDepth();renderer.render(scene,camera)}
    finally{renderer.autoClear=clear;renderer.info.autoReset=auto}
  }
  return {begin,prepare,reset,draw,get active(){return age<lifetime}};
}
