import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {crossing,crossings} from '../game/wildlife/crossings.js';
import {makeWildlife} from '../game/wildlife/wildlife.js';
import {runoff,conditions} from '../game/tide.js';
import {makeBasin} from '../game/basin.js';
import {excursions,siteClearance} from '../game/sites.js';
import {pools,gatorAt,raptorAt} from '../game/wildlife/backwater.js';

const boat={x:0,z:0,speed:0},water=()=>60;

test('pods travel in ones, pairs and threes and never spawn along a blocked crossing',()=>{
  for(const n of [1,2,3]){
    const pod=crossing(boat,0,water,false,()=>(n-.5)/3);
    assert.equal(pod.length,n);
    for(const p of pod)assert.ok(p.z<0&&p.x*(p.x+p.dx)<0);
  }
  assert.equal(crossing(boat,0,()=>-3,true),null);
  assert.equal(crossing(boat,0,x=>Math.abs(x)<2?0:10,false),null);
});

test('the reef buoy can interrupt a pod but all sizes can cross in open water',()=>{
  const reef=excursions.find(p=>p.name==='Edisto Forty Reef');
  const b={x:reef.x,z:reef.z,speed:0};
  assert.equal(crossing(b,0,siteClearance,false,()=>.99),null);
  b.x-=54;
  for(const n of [1,2,3]){
    assert.equal(crossing(b,0,siteClearance,false,()=>(n-.5)/3).length,n);
  }
  assert.equal(crossing(b,0,siteClearance,true).length,1);
});

test('fins and shell surface then dive and leave no persistent ripples',()=>{
  const scene=new T.Scene();
  const life=makeWildlife(scene,{clearance:water},()=>.8);
  for(const t of [0,12,13.3]){life.advance(boat,t,0);life.display(boat,t)}
  assert.equal(scene.children.filter(a=>a.visible).length,3);
  assert.ok(life.ripples[0].z>0);
  for(const t of [22,78,81]){life.advance(boat,t,0);life.display(boat,t)}
  assert.equal(scene.children.filter(a=>a.visible).length,1);
  assert.ok(scene.children[3].visible);
  life.reset(82);
  assert.ok(!scene.children.some(a=>a.visible));
  assert.ok(life.ripples.every(p=>p.z===0));
});

test('estuary wildlife stays in range, dives on approach and uses the shared clock',()=>{
  const basin=makeBasin(),scene=new T.Scene();
  const life=makeWildlife(scene,basin);
  const reptile=scene.getObjectByName('American alligator'),bird=scene.getObjectByName('Bald eagle');
  for(const p of pools){
    for(let t=0;t<61;t+=.25){
      const {x,z}=gatorAt(p,t);
      assert.ok(basin.clearance(x,z)>6,p.name);
    }
    life.display({...p,speed:0},0,0,water);
    assert.ok(reptile.visible&&bird.visible&&life.ripples[3].z>0);
    const {x,z}=gatorAt(p,0),a=raptorAt(p,0);
    assert.equal(reptile.position.x,x);
    assert.equal(bird.position.z,a.z);
    life.display({x,z,speed:12},0,0,water);
    assert.ok(!reptile.visible&&life.ripples[3].z===0);
    life.display({...p,speed:0},0,1,water);
    assert.ok(!reptile.visible&&bird.position.y>a.y);
  }
  life.reset(2);
  assert.ok(!reptile.visible&&!bird.visible);
});

test('dock gators wait for their shaders in free boating, but never in a mission',async()=>{
  const scene=new T.Scene();
  let done;
  const life=makeWildlife(scene,makeBasin(),undefined,undefined,parts=>{
    assert.ok(parts.length&&parts.every(o=>o.isMesh));
    return new Promise(resolve=>{done=resolve});
  });
  const helm={x:-9400,z:-6420,speed:0},gators=[{x:-9410,z:-6400,yaw:0,slot:0}];
  const seen=()=>!!scene.getObjectByName('Dock gator 1')?.visible;
  life.display(helm,0,0,water,0,{gators});
  assert.ok(!seen());
  life.display(helm,0,0,water,0,{gators,course:{},elapsed:0});
  assert.ok(seen());
  life.display(helm,0,0,water,0,{gators});
  assert.ok(!seen());
  done();
  await new Promise(setImmediate);
  life.display(helm,0,0,water,0,{gators});
  assert.ok(seen());
  const subjects=[];
  life.visit(o=>subjects.push(o.userData.label));
  assert.ok(subjects.includes('American alligator'),'The camera can still find one here');
  life.display(helm,0,0,water,0,{gators:[{...gators[0],away:true}]});
  assert.ok(!seen());
  // Only their own pool gives up its gator for them.
  const lone=()=>scene.getObjectByName('American alligator').visible;
  const [dockside,creek]=['B&B Seafood','Mosquito Creek'].map(name=>pools.find(p=>p.name===name));
  life.display({...creek,x:creek.x+40,speed:0},0,0,water,0);
  assert.ok(lone());
  life.display({...creek,x:creek.x+40,speed:0},0,0,water,0,{gators});
  assert.ok(lone());
  life.display({...dockside,x:dockside.x+40,speed:0},0,0,water,0,{gators});
  assert.ok(!lone());
});

test('runoff is reproducible, continuous across days and subtly changes clarity and feeding',()=>{
  const ms=Date.UTC(2026,11,17);
  const samples=Array.from({length:30},(_,i)=>conditions(0,0,0,()=>24,0,{flow:.05,level:1},3,ms+i*86400000));
  assert.ok(Math.abs(runoff(ms)-runoff(ms-1))<1e-6);
  assert.equal(samples[0].rain,runoff(ms));
  const sorted=samples.sort((a,b)=>a.rain-b.rain),dry=sorted[0],wet=sorted.at(-1);
  assert.ok(dry.clarity>wet.clarity&&dry.feed<wet.feed);
  assert.equal(dry.depth,wet.depth);
});

test('swept wildlife contacts are decided once without displaying a mesh',()=>{
  for(const turtle of [false,true])for(const offset of [0,6]){
    const swim=crossings({clearance:water},()=>.1);
    const b={x:0,z:0,yaw:0,speed:0};
    swim.advance(b,12,0);
    if(turtle){swim.advance(b,22,0);swim.advance(b,59,0)}
    const start=turtle?60.8:13.11;
    swim.advance(b,start,0);
    const lead=swim.poses[0];
    assert.ok(lead.visible);
    assert.equal(lead.turtle,turtle);
    b.x=lead.x+Math.sin(lead.yaw)*(turtle?9/13:34/8)*.23+offset;
    b.z=lead.z+7;b.speed=24;
    const strikes=[];
    for(let frame=0;frame<40;frame++){
      if(frame)b.z-=b.speed/60;
      const hit=swim.advance(b,start+frame/60,0);
      if(hit)strikes.push(hit);
    }
    assert.deepEqual(strikes,offset?[]:[turtle?'Sea turtle strike':'Dolphin strike']);
  }
});
