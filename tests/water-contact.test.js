import test from 'node:test';
import assert from 'node:assert/strict';
import {DoubleSide,Group,Matrix4,MeshBasicMaterial,PerspectiveCamera,Raycaster,Vector3,Vector4} from 'three';
import {contactGroup,contactsAt,cells} from '../game/water-contacts.js';
import {Slaps} from '../game/slaps.js';
import {makeTraffic} from '../game/traffic.js';
import {overboard} from '../game/crew/overboard.js';
import {BLAST} from '../game/impacts.js';
import {tackle} from '../game/fishing/tackle.js';
import {RodLoad} from '../game/fishing/rod-load.js';
import {boats,hulls} from '../game/boats.js';
import {hullSections,moulds} from '../game/hull.js';
import {surface} from '../game/shapes.js';
import {waterInputs,waterContacts,waterWidths} from '../game/water-inputs.js';

function tileAt(c,x,z){
  const col=Math.floor((x-c.origin.x)*c.origin.z),row=Math.floor((z-c.origin.y)*c.origin.z);
  const mask=Math.fround(c.tiles[(row*cells+col)>>2].getComponent(col&3));
  return c.spots.filter((p,i)=>mask&(1<<i)).map(p=>p.x).sort((a,b)=>a-b);
}

test('the 24 closest contacts share bounded local lists that clear when a prop leaves',()=>{
  const c=waterContacts({floatwake:true});
  c.reset({x:40,z:0});
  for(let x=77;x>=41;x--)c.add(x,0,.21);
  assert.equal(c.sample(null,{u:1,v:0}),24);
  assert.deepEqual(c.spots.map(p=>p.x).sort((a,b)=>a-b),Array.from({length:24},(_,i)=>41+i));
  assert.deepEqual(tileAt(c,43,0),[41,42,43,44,45,46,47,48]);
  assert.deepEqual(tileAt(c,61,0),[57,58,59,60,61,62,63,64]);
  assert.deepEqual(tileAt(c,41,-.01),tileAt(c,41,0),'the same object spans the cell boundary');
  assert.deepEqual(tileAt(c,21,0),[]);
  c.reset({x:40,z:0});
  assert.equal(c.sample(),0);
  assert.ok(c.tiles.every(t=>t.lengthSq()===0));
  c.add(74,0,.15);
  assert.equal(c.sample(),1);
  assert.ok(c.flows[0].w>0&&c.flows[0].w<.2);
});

test('a crowded cork line keeps even the last contact through a float upload',()=>{
  const c=waterContacts({floatwake:true}),boat={x:0,z:0};
  c.reset(boat);
  for(let i=0;i<24;i++)c.add(.12*i,.4,.12);
  assert.equal(c.sample(null,{u:1,v:0}),24);
  const xs=c.spots.map(p=>p.x);
  assert.deepEqual(tileAt(c,1,.4),xs);
  assert.deepEqual(tileAt(c,-.01,.4),xs);
  assert.deepEqual(tileAt(c,5.01,.4),xs.slice(16));
  assert.deepEqual(tileAt(c,10,.4),[]);
  c.sample(null,{u:.1,v:0});
  assert.deepEqual(tileAt(c,1,.4),xs);
  assert.deepEqual(tileAt(c,5.01,.4),[],'slow flow skips cells beyond the shorter wake');
  c.reset(boat);
  c.add(1,.4,.12);
  assert.equal(c.sample(),1);
  assert.deepEqual(tileAt(c,1,.4),[1]);
  assert.deepEqual(tileAt(c,5.01,.4),[]);
});

test('the wreck corks ride the wave independently of the hull in one draw per line',t=>{
  const before=globalThis.document;
  const ctx=new Proxy({},{get:(o,k)=>o[k]??(()=>({addColorStop(){},width:1}))});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{if(before===undefined)delete globalThis.document;else globalThis.document=before});
  const c=waterContacts({floatwake:true}),traffic=makeTraffic(new Group(),c.add);
  const lines=new Set();
  for(const p of traffic.ramps.filter(r=>r.kind==='wreck')){
    traffic.prepare(p);
    const g=p.model,line=g.getObjectByName('Wreck cork line');
    assert.equal(line.children.length,1);
    const pos=line.children[0].geometry.attributes.position;
    assert.ok(!lines.has(pos),'a second wreck has its own waves');
    lines.add(pos);
    g.position.set(p.x,.14,p.z);
    g.rotation.set(.005,-p.yaw,.013,'YXZ');
    for(const time of [1,2]){
      const level=(x,z)=>.24*Math.sin(x*.68+z*.21+time);
      c.reset(p,time);
      p.corks(level,10);
      assert.equal(c.sample(null,null,time),17);
      const point=new Vector3();
      for(const {x,y:z} of c.spots.slice(0,17)){
        let lo=Infinity,hi=-Infinity;
        for(let i=0;i<pos.count;i++){
          point.fromBufferAttribute(pos,i).applyMatrix4(g.matrix);
          if(Math.hypot(point.x-x,point.z-z)>.17)continue;
          lo=Math.min(lo,point.y);hi=Math.max(hi,point.y);
        }
        assert.ok(lo<level(x,z)&&hi>level(x,z));
        assert.ok(Math.abs((lo+hi)*.5-level(x,z)-.045)<.002);
      }
    }
  }
  assert.ok(lines.size>0);
});

test('late props use the right scene, and only Fidelity collects the existing nearby pilings',()=>{
  const scene=new Group(),other=new Group(),model=new Group();
  scene.add(model);
  const post=new Matrix4().makeRotationY(Math.PI/2).setPosition(101,0,10);
  const pilings=new Slaps([{inverse:post.clone().invert(),piles:[{x:2,z:0,r:.17}]}]);
  const c=waterContacts({floatwake:true},scene,pilings);
  assert.equal(contactsAt(model),c);
  assert.equal(contactsAt(other),undefined);
  const boat={x:100,z:0};
  c.reset(boat);
  assert.equal(c.sample(),1);
  assert.deepEqual(c.spots[0].toArray().slice(0,3),[101,8,.17]);
  const near=pilings.near;
  c.reset(boat);
  assert.equal(pilings.near,near);
  c.reset({x:180,z:10});
  assert.equal(c.sample(),0);
  const off=waterContacts({floatwake:false},scene,pilings);
  assert.ok(!off.add&&!off.tiles&&!contactsAt(model));
});

test('a landing can place its pier and floating gear on the first trailer frame',()=>{
  const piers=[],c=waterContacts({floatwake:true},new Group(),new Slaps(piers));
  const berth={x:72,z:0},hull={x:0,z:3};
  c.reset(berth,1);
  assert.equal(c.sample(null,null,1),0);
  c.reset(hull,2);
  c.add(-1,4,.21);
  piers.push({inverse:new Matrix4(),piles:[{x:2,z:4,r:.17}]});
  assert.equal(c.sample(null,null,2),2);
  assert.deepEqual(tileAt(c,0,4),[-1,2]);
  assert.equal(c.sample(null,null,2),2,'a second view reuses the pier');
  c.reset(berth,3);
  assert.equal(c.sample(null,null,3),0,'no ramp contacts follow a return to the berth');
});

test('a group of batched floats rotates with its tow, with independent speeds on each side',()=>{
  const c=waterContacts({floatwake:true}),group=contactGroup(c.add);
  assert.equal(contactGroup(),undefined);
  group.add(-3,0,.4,1.6);group.add(3,0,.4,1.6);
  const origin={x:5,z:3,yaw:0};
  c.reset(origin,1);group.draw(origin);c.sample(null,null,1);
  assert.equal(c.spots[0].x,2);
  assert.equal(c.spots[1].x,8);
  origin.z+=.5;origin.yaw=.1;
  c.reset(origin,1.1);group.draw(origin);
  assert.equal(c.sample(null,null,1.1),2);
  assert.ok(c.flows[0].z<2.1&&c.flows[1].z>7.9);
  assert.equal(c.forms[1].x,Math.sin(.1));
  assert.equal(c.forms[1].y,-Math.cos(.1));
});

test('the shape follows a turning, moving vessel and clears when it lifts or is hidden',()=>{
  const c=waterContacts({floatwake:true}),boat={x:0,z:0};
  const ship={x:7,z:5,yaw:0,half:3,radius:1,g:new Group()};
  const draw=t=>{c.reset(boat);c.vessel(ship);return c.sample(null,{u:.25,v:0},t)};
  assert.equal(draw(0),1);
  assert.deepEqual(c.forms[0].toArray(),[0,-1,2,5]);
  ship.x+=1;ship.yaw=Math.PI/2;
  assert.equal(draw(.1),1);
  assert.equal(c.forms[0].x,1);
  assert.equal(c.flows[0].z,9.75);
  ship.airborne=true;
  assert.equal(draw(.2),0);
  ship.airborne=false;ship.g.visible=false;
  assert.equal(draw(.3),0);
});

test('each float follows its own current and slack water has no travelling wave',()=>{
  const c=waterContacts({floatwake:true});
  c.reset({x:0,z:0});
  c.add(-2,1,.21);c.add(4,1,.49);c.add(8,1,.23,.38);
  const fallback={u:0,v:.8};
  c.sample((x,z,out)=>x===8?null:Object.assign(out,{u:x<0?-.55:1.1,v:0}),fallback);
  const [ebb,flood,dry]=c.flows;
  assert.equal(ebb.x,-1);assert.equal(flood.x,1);
  assert.ok(ebb.z>0&&ebb.z<flood.z);
  assert.equal(dry.z,0);
  c.sample(null,fallback);
  assert.equal(ebb.y,1);assert.equal(dry.w,.38);
  c.sample(()=>({u:.003,v:-.003}));
  assert.ok(c.flows.every(v=>v.z===0));
});

test('bubbles follow the flow past each object, even after slots change or the camera redraws',()=>{
  const c=waterContacts({floatwake:true}),can={},pot={};
  const tide={u:1,v:0};
  function draw(t,x,swap){
    c.reset({x:0,z:0});
    if(swap)c.add(0,1,.21,1,pot);
    c.add(x,0,.2,1,can);
    if(!swap)c.add(0,1,.21,1,pot);
    c.sample(null,tide,t);
    const fixed=c.flows[swap?0:1];
    assert.equal(fixed.x,1);
    assert.equal(fixed.z,1);
    return c.flows[swap?1:0];
  }
  draw(0,2,false);
  assert.equal(draw(.1,2.1,true).z,0,'drifting at the speed of the tide');
  assert.equal(draw(.1,2.1,false).z,0,'same frame');
  const passing=draw(.2,2.45,true);
  assert.equal(passing.x,-1);
  assert.ok(Math.abs(passing.z-2.5)<1e-8);
  assert.equal(draw(.3,-4,true).z,1,'teleports do not cause a burst');
  assert.equal(draw(2,0,true).z,1,'a returning pickup starts fresh');
});

test('turtles, gators and dolphins displace water by shape and exposure, while birds stay dry',()=>{
  const c=waterContacts({floatwake:true}),boat={x:0,z:0,levelAt:()=>.21};
  const animals=['Bottlenose dolphin','Loggerhead turtle','American alligator','Dock gator 1','Bald eagle'].map((name,i)=>{
    const body=new Group();body.name=name;body.position.set(i+1,.21,3);body.rotation.y=-Math.PI/2;
    return body;
  });
  animals[3].userData.label='American alligator';
  const ripples=[new Vector4(1,3,1),new Vector4(2,3,.4),new Vector4(),new Vector4(3.434,3,.48)];
  const wildlife={ripples,visit:visit=>animals.forEach(visit)};
  function draw(t){
    c.reset(boat);c.animals(wildlife,t);
    return c.sample(null,{u:-.5,v:0},t);
  }
  assert.equal(draw(0),4);
  assert.deepEqual(c.forms.slice(0,4).map(a=>a.w),[4.2,2.3,2.6,2.6]);
  assert.ok(c.forms[1].z<c.forms[0].z&&c.forms[0].z<c.forms[2].z);
  assert.ok(c.spots[2].w>c.spots[1].w,'more taper at the tail');
  animals[3].position.y=-.43;
  animals[0].position.x=ripples[0].x=1.4;
  ripples[0].z=.31;
  assert.equal(draw(.1),4);
  assert.ok(Math.abs(c.flows[0].z-4.5)<1e-6);
  assert.ok(c.flows[0].w<.3);
  assert.equal(c.forms[3].w,-1,'one ring where the dolphin went under');
  assert.equal(draw(.1),4);
  for(const r of ripples)r.z=0;
  assert.equal(draw(.5),1);
  assert.equal(c.spots[0].x,1.4);
  assert.equal(draw(1.3),0);
});

test('a mullet leaves one expanding ring per impact in the current, even on a redraw',()=>{
  const c=waterContacts({floatwake:true}),impact=new Vector4(3,5,.68,0);
  function draw(t){
    c.reset({x:0,z:0},t);c.animals({impact},t);
    return c.sample(null,{u:0,v:-.7},t);
  }
  assert.equal(draw(4),1);
  impact.w=.055;impact.z=.34;
  assert.equal(draw(4.055),1);
  assert.ok(Math.abs(c.forms[0].w+1.055)<1e-9);
  assert.equal(c.flows[0].y,-1);
  impact.x=6;impact.z=1;impact.w=0;
  assert.equal(draw(4.51),2);
  impact.z=0;
  assert.equal(draw(5.4),1);
  assert.equal(c.spots[0].x,6);
  assert.equal(c.sample(null,{u:0,v:-.7},5.4),1,'no duplicate when painting the same frame twice');
  assert.equal(draw(4.7),0,'a rewind inside the lifetime of an old splash clears it');
  assert.equal(draw(0),0);
  assert.equal(draw(4.52),0,'no future splash when a replay resets');
});

test('a fishing cork and a hooked tarpon follow the tackle, leaving the surface on a jump',()=>{
  const scene=new Group(),hand=new Group(),boat={x:0,z:0,yaw:0,swell:0,heave:0,levelAt:()=>0};
  const c=waterContacts({floatwake:true},scene);
  hand.name='Starboard grip';
  const gear=tackle(scene,hand,boat,new PerspectiveCamera(),new Vector4(),{clearance:()=>30});
  const game={phase:'wait',elapsed:2,travel:11,cross:0,sweep:0,fighting:true,
    tension:.6,slack:0,dig:0,pull:1,pullSide:1,runBeat:0,jump:0};
  const state={game,load:new RodLoad(),turn:0,lift:.47,flex:0,reel:0,drag:0};
  const draw=()=>{
    c.reset(boat);gear.compose(state,{x:0,z:-14.57,dist:12},2,false);
    return c.sample();
  };
  assert.equal(draw(),1);
  assert.equal(c.spots[0].z,.075);
  game.phase='fight';game.fish={kind:'tarpon',size:65};
  assert.equal(draw(),1);
  assert.ok(c.forms[0].z>.5);
  game.jump=1;
  assert.equal(draw(),0);
  game.jump=0;game.phase='kept';
  assert.equal(draw(),0);
});

test('crew overboard start at splashdown in world coordinates and stop when rescued',()=>{
  const scene=new Group(),model=new Group(),driver=new Group(),angler=new Group();
  driver.name='Driver';angler.name='Angler';
  model.add(driver,angler);scene.add(model);
  model.position.set(150,.2,-47);model.rotation.y=Math.PI/2;
  const c=waterContacts({floatwake:true},scene),pose=overboard(model);
  function draw(t,boarded=false){
    c.reset(model.position);pose(BLAST,t,1,t,boarded);
    return c.sample(null,null,t);
  }
  assert.equal(draw(.8),0);
  assert.equal(draw(1.45),2,'one swimmer and an impact');
  assert.equal(draw(3),2);
  const torsos=[driver.localToWorld(new Vector3(-.11,1.48,.92)),angler.localToWorld(new Vector3(0,.88,0))];
  torsos.forEach(({x,z},i)=>assert.ok(Math.hypot(c.spots[i].x-x,c.spots[i].y-z)<1e-6));
  assert.equal(draw(3.1,true),0);
});

test('the meniscus narrows towards each bow and clears the cockpit floor',()=>{
  const widths=Array.from({length:82},()=>new Vector4());
  for(const id of hulls){
    const sections=hullSections(id),halfBeam=Math.max(...sections.map(s=>s.side[0][0]));
    waterWidths(id,boats[id].sink,widths);
    assert.ok(widths.every(v=>v.toArray().every(w=>w>=0&&w<=halfBeam)),id);
    for(let i=0;i<41;i++)assert.equal(widths[i].x,widths[i+41].x);
    assert.equal(widths[0].x,0);
    assert.ok(widths[10].x<widths[20].x);
    assert.ok(widths[61].y<widths[20].x&&widths[20].x<widths[20].y);
    for(const row of sections)assert.ok(row.floor.every(point=>point[1]>.27));
    // Cast from outside the rendered panels. Even at a chine the estimated
    // cut must stay within the narrowest band of wet paint (43 mm).
    const skin=new Group(),paint=new MeshBasicMaterial({side:DoubleSide});
    for(const part of ['side','chine','bottom']){
      const rows=sections.map(s=>s[part]).filter(Boolean);
      if(rows.length)surface(skin,paint,rows);
    }
    for(const i of [10,15,20,25,30]){
      for(const [h,width] of [[0,widths[i].x],[.05,widths[i].y],[-.05,widths[i+41].y]]){
        const ray=new Raycaster(new Vector3(2,boats[id].sink+h,i*.15-3),new Vector3(-1,0,0));
        const [hit]=ray.intersectObject(skin);
        assert.ok(hit&&Math.abs(hit.point.x-width)<.043,id+' station '+i+' height '+h);
      }
    }
  }
});

test('the stern contact follows the mould all the way down to the keel',()=>{
  const widths=Array.from({length:82},()=>new Vector4());
  for(const id of hulls){
    const {back,lean}=waterWidths(id,boats[id].sink,widths);
    const {side,chine,bottom}=hullSections(id)[0];
    for(const [,y,z] of [...side,...(chine||[]),...bottom]){
      assert.ok(Math.abs(back+lean*y-z)<1e-6,id);
    }
    assert.ok(Math.abs(lean-(moulds[id].stern?.lean??0))<1e-6,id);
  }
});

test('water follows the drawn pitch, roll and sink, even with a trailer origin',()=>{
  const model=new Group(),contacts=waterContacts({waterline:true,floatwake:true});
  const boat={x:14001,z:-8400,yaw:.47,swell:0,heave:0,throttle:0,speed:0,steer:0};
  model.userData.boat='17';
  model.rotation.set(.18,-boat.yaw,-.25,'YXZ');
  model.position.set(boat.x,-.32,boat.z);model.updateMatrixWorld();
  const trip={flow:{level:1,feed:0,u:1,v:0},weather:{sea:0}};
  const peer={x:boat.x+4,z:boat.z,yaw:0,half:3};
  const lighting={night:{value:0},flash:{value:0},headlight:{value:new Vector4()},lampReach:{value:0}};
  const water=waterInputs(trip,{fleet:[],peers:new Map([[1,peer]])},{ripples:[]},new Vector4(),lighting,model,contacts);
  const {hullFrame,hullSize,floatCount,widths,transom}=water.uniforms;
  contacts.reset(boat);
  water.sample(boat,1,.02,false,false);
  assert.equal(floatCount.value,1);
  water.sample(boat,1,0,false,false);
  assert.equal(floatCount.value,1,'a second camera must not submit the same peer twice');
  assert.equal(hullSize.value.w,.2);
  assert.deepEqual(transom.value.toArray(),[2.21,0,.63,.76]);
  const beam=widths.value[20].x;
  const deck=new Vector3(.62,.308,1);
  const p=deck.clone().applyMatrix4(model.matrixWorld);
  p.x-=boat.x;p.z-=boat.z;
  assert.ok(p.applyMatrix4(hullFrame.value).distanceTo(deck)<1e-9);
  contacts.reset(boat);
  peer.airborne=true;
  model.userData.boat='190';
  water.sample(boat,2,.02,false,false);
  assert.equal(floatCount.value,0);
  assert.equal(hullSize.value.w,0);
  assert.deepEqual(transom.value.toArray(),[2.84,0,0,1]);
  assert.ok(widths.value[20].x>beam);
});
