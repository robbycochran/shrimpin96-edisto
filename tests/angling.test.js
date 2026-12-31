import assert from 'node:assert/strict';
import test from 'node:test';
import {makeBasin} from '../game/basin.js';
import {Rod,castTarget,quarry} from '../game/fishing/angling.js';
import {destinations} from '../game/pilot.js';
import {bottomAt} from '../game/tide.js';
import {aboard,Creel,fishImpact,netFind,species} from '../game/fishing/creel.js';
import {sell} from '../game/shore/wharf.js';

const basin=makeBasin(),flow={feed:.84,clarity:.48};
const spot=name=>destinations.find(p=>p.name===name);
test('only another rod or net fish cushions a fish landing',()=>{
  const creel=new Creel();
  for(const kind of ['coin','crab','conch','whelk']){
    creel.keep({kind,size:3});
    assert.equal(fishImpact(creel,kind),undefined);
  }
  creel.land({kind:'red',size:19});
  assert.equal(fishImpact(creel,'red'),'fishOnIce');
  creel.land({kind:'red',size:24});
  assert.equal(fishImpact(creel,'red'),'fishOnFish');
  for(const kind of ['spot','pin','mullet']){
    const net=new Creel();
    net.keep({kind,size:5});
    assert.equal(fishImpact(net,kind),'fishOnIce');
    net.land({kind:'trout',size:16});
    assert.equal(fishImpact(net,'trout'),'fishOnFish');
    assert.equal(fishImpact(net,kind),'fishOnFish');
  }
});
test('rod habitat follows actual cast depth, banks and ocean exposure over the tide',()=>{
  const locations=[['Pine Island','flat'],['Edisto Beach','flat'],['Live Oak Landing','flat'],
    ['Fenwick Cut','marsh'],['Ashepoo River','marsh'],['Edisto Forty Reef','deep'],['Offshore mast','deep']];
  for(const [name,zone] of locations)for(const tide of [0,.76,1.98]){
    const depth=(x,z)=>bottomAt(basin.distance(x,z),basin.band(x,z),x,z)+tide;
    const target=castTarget(spot(name),0,12,basin,depth);
    assert.equal(target?.zone,zone,name+' at '+tide);
  }
});
test('an obstruction shortens a cast and a blocked bow can try again',()=>{
  const b={x:0,z:0,yaw:0};
  const target=limit=>castTarget(b,0,19,{distance:()=>22,band:()=>1,clearance:(x,z)=>limit+z},()=>1);
  assert.equal(target(4),null);
  assert.equal(target(13).dist,9);
  const rod=new Rod();
  rod.press();rod.tick(1.7);assert.equal(rod.range,27);
  rod.release(null,flow);assert.equal(rod.phase,'miss');
  rod.press();assert.equal(rod.phase,'ready');
});

function cast(zone,roll=.2,distance=12){
  const rod=new Rod(()=>roll);
  rod.press();rod.release({zone,dist:distance},flow);
  assert.equal(rod.phase,'flight');
  for(let i=0;i<360&&rod.phase!=='bite';i++)rod.tick(1/60);
  assert.equal(rod.phase,'bite');
  return rod;
}
test('each species can be brought in with the same controls at phone and desktop rates',()=>{
  const caught=new Set();
  for(const dt of [1/120,1/30,.085])for(const zone of ['flat','marsh','deep'])for(const roll of [.15,.55,.95]){
    const rod=cast(zone,roll,27);rod.press();
    let landings=0;
    for(let i=0;i<24/dt;i++){
      if(rod.phase==='fight'){
        if(rod.fighting)rod.release();
        else rod.press();
      }
      const fish=rod.tick(dt);
      if(fish){
        landings++;caught.add(fish.kind);
        assert.ok(fish.size>=species[fish.kind].min&&fish.size<=species[fish.kind].max);
      }
    }
    assert.equal(landings,1,zone);
    assert.equal(rod.phase,'kept');assert.equal(rod.travel,0);
  }
  assert.deepEqual([...caught].sort(),['cobia','drum','flounder','king','mahi','red','tarpon','trout','whiting']);
});
test('missed strikes, high tension, premature strikes and slack all allow a clean retry',()=>{
  for(const failure of ['Missed','Line snapped','Slack line','Too soon']){
    const rod=cast('deep',.84);
    if(failure==='Too soon')rod.phase='wait';
    if(failure!=='Missed')rod.press();
    if(failure==='Slack line')rod.release();
    for(let i=0;i<560;i++)assert.equal(rod.tick(1/60),undefined);
    assert.equal(rod.phase,'miss');assert.ok(rod.lost.startsWith(failure));
    rod.press();rod.release();assert.equal(rod.phase,'ready');
  }
});
test('side finds persist through a shrimp sale and overflow is never discarded or sold twice',()=>{
  const t={creel:new Creel(),earnings:0,phase:'idle',total:12};
  for(const n of [.01,.067,.18,.34,.68,.98]){
    const rolls=[0,n,.5];
    t.creel.load({caught:3,stored:2},.9,1,()=>rolls.shift());
  }
  assert.equal(t.creel.items.size,6);
  assert.equal(t.creel.items.get('coin').count,1);
  assert.equal(netFind(0,1,()=>0),null);assert.equal(netFind(.3,2,()=>.99),null);
  for(const size of [20,23,19])t.creel.land({kind:'trout',size});
  assert.deepEqual(t.creel.items.get('trout'),{best:23,count:3});
  assert.equal(aboard(t),18);
  const boat={...spot('B&B Seafood'),speed:0};
  assert.equal(sell(boat,t),54);
  assert.equal(aboard(t),0);assert.equal(sell(boat,t),0);
  assert.equal(t.creel.shrimp,18);assert.equal(t.creel.items.size,7);
});

test('a fish changes sides and tracking it saves line during a pause',()=>{
  for(const roll of [.14,.71])for(const dt of [1/120,1/30,.066]){
    const track=cast('deep',roll,27),still=cast('deep',roll,27),away=cast('deep',roll,27);
    let first=0,flip=false,max=0;
    for(let i=0;i<6/dt;i++){
      if(track.runSide&&!first)first=track.runSide;
      if(first&&track.runSide===-first)flip=true;
      for(const rod of [track,still,away]){
        if(rod.fighting)rod.release();else rod.press();
        const follow=rod===track?1:rod===away?-1:0;
        const result=rod.tick(dt,follow*rod.runSide);
        assert.equal(result,undefined);
        assert.ok(Math.abs(rod.cross)<1.001);
        if(rod.fighting)max=Math.max(max,rod.cross*rod.runSide);
      }
    }
    assert.equal(first,roll<.5?-1:1);assert.ok(flip);assert.ok(max>.72);
    assert.ok(track.travel<still.travel-1.2);
    assert.equal(still.travel,away.travel);
    track.reset();assert.equal(track.sweep,0);assert.equal(track.cross,0);
  }
});
test('steering into a run cannot replace a pause',()=>{
  for(const zone of ['flat','marsh','deep']){
    const rod=cast(zone,.37,26);rod.press();
    for(let i=0;i<510&&rod.phase==='fight';i++)rod.tick(1/60,rod.runSide);
    assert.match(rod.lost,/Line snapped/);
  }
});

test('the cast crosses the same oyster beds, open channels and offshore structure you see from the boat',()=>{
  const depth=(x,z)=>bottomAt(basin.distance(x,z),basin.band(x,z),x,z)+.76;
  for(const [name,feature,fish,angle=0,meters=12] of [
    ['Morgan Island','Oyster bank','drum',-.66,20],
    ['Fenwick Cut','Open channel','tarpon'],
    ['Edisto Forty Reef','Reef','cobia'],
    ['Offshore mast','Wreck','cobia']
  ]){
    const mark=castTarget(spot(name),angle,meters,basin,depth);
    assert.equal(mark.feature,feature);
    assert.equal(quarry(mark,.73),fish);
    assert.notEqual(quarry({zone:mark.zone},.73),fish);
    assert.notEqual(quarry(mark,.16),fish);
  }
  assert.notEqual(quarry({zone:'marsh'},.8),'tarpon');
  assert.equal(quarry({zone:'marsh',school:1},.8),'tarpon');
});

test('heavy drum stay down, tarpon clear the surface, cobia turn back once at the hull',()=>{
  for(const dt of [1/60,.08])for(const zone of ['flat','marsh','deep']){
    const r=cast(zone,.996,16);
    let high=0,first=0,rush=null,runTime=0;
    for(let i=0;i<25/dt&&r.phase!=='kept';i++){
      if(r.fighting)r.release();else r.press();
      r.tick(dt,r.runSide);
      if(!first&&r.fighting)first=r.elapsed;
      if(r.lastRush){
        if(!rush){rush=r.lastRush;assert.ok(r.travel<2.82)}
        assert.equal(r.lastRush,rush);
        if(r.fighting)runTime+=dt;
      }
      if(r.jump)assert.ok(r.fighting);
      high=Math.max(high,r.jump);
    }
    assert.equal(r.phase,'kept');
    if(zone==='flat')assert.ok(first<1.1);
    if(zone==='marsh')assert.ok(high>.98);
    else assert.equal(high,0);
    if(zone==='deep')assert.ok(runTime>=1.17&&runTime<1.27);
    else assert.equal(rush,null);
    r.reset();assert.equal(r.lastRush,null);assert.equal(r.jump,0);
  }
});
