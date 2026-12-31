import test from 'node:test';
import assert from 'node:assert/strict';
import {boats,boatId,firstBoat,known,lengthOf,original,rated,topless} from '../game/boats.js';
import {Boat,engines,tops} from '../game/drive.js';
import {moulds,bowRail,hullSections} from '../game/hull.js';
import {encodeSnapshot,unpack} from '../game/fleet/snapshot.js';
import {ShrimpTrip} from '../game/fishing/shrimp.js';
import {profile} from '../game/crew/skipper.js';
import {kitBoats,firstBoat as menuFirst,original as menuOriginal,choicesFor,fitPower,kitRows} from '../previews/first-light/windows-ink.js';

const ids=Object.keys(boats);
test('every hull in the table has its data, mould, rail and menu entry',()=>{
  assert.ok(known(original)&&known(firstBoat));
  for(const id of ids){
    const boat=boats[id];
    // The fleet tells a hull from a canopy color by its leading digit.
    assert.match(id,/^\d\w{0,7}$/);
    assert.deepEqual(Object.keys(boat).sort(),Object.keys(boats[original]).sort(),id);
    for(const part of ['cooler','motor','staff','drive','lights','poles'])assert.equal(boat[part].at.length,3,id+' '+part);
    assert.equal(boat.shade.length,4);assert.equal(boat.gear.saddles.length,3);
    const {hull}=boat;
    assert.ok(hullSections(hull).length>1&&moulds[hull]&&bowRail(1,hull).length>4);
    assert.ok((boat.ratings??engines).every(hp=>engines.includes(hp)));
  }
  // One initial per canopy color, so a hull can share the slot.
  assert.equal(new Set(Object.keys(tops).map(k=>k[0])).size,Object.keys(tops).length);
});
test('the paper menu keeps the same boats, ratings and first boat as the game',()=>{
  assert.deepEqual([menuFirst,menuOriginal],[firstBoat,original]);
  assert.deepEqual(Object.keys(kitBoats),ids);
  for(const id of ids){
    assert.deepEqual(kitBoats[id].ratings,boats[id].ratings);
    assert.ok(choicesFor('power',{model:id}).includes(kitBoats[id].stock.power));
    for(const power of engines){
      const kit={model:id,power};fitPower(kit);
      assert.equal(String(kit.power),rated(id,power));
    }
  }
});
test('the 1994 Mako takes a single period two-stroke and keeps the deck open',()=>{
  const id='161',rig=boats[id],stock=kitBoats[id].stock;
  assert.equal(rig.hull,id);
  assert.equal(rig.dash,'slim');
  assert.equal(rig.motor.cowl,'inline');
  assert.deepEqual(rig.ratings,[75,90]);
  assert.equal(stock.power,90);
  const b=new Boat(()=>28);
  b.rigUp({model:id,hp:400,boat:'montauk'});
  assert.deepEqual([b.hp,b.engines,b.open,b.aft],[90,1,true,.6]);
  assert.equal(kitRows({model:id}).some(([key])=>key==='top'),false);
});
test('the 204-C carries a companion to port, the helm to starboard and one period V6',()=>{
  const id='204c',rig=boats[id],stock=kitBoats[id].stock;
  assert.ok(rig.helm.at[0]-.218>.3&&rig.seat[0]<-.4);
  assert.deepEqual(stock,{power:175,hull:'Ivory'});
  assert.equal(rig.motor.cowl,'v6');
  assert.deepEqual(rig.ratings,[150,175,200,225]);
  const b=new Boat(()=>28);
  b.rigUp({model:id,hp:1600,boat:'montauk'});
  assert.deepEqual([b.hp,b.engines,b.open],[225,1,true]);
});

test('an oversized motor becomes the largest a hull may carry',()=>{
  assert.deepEqual([75,90,115,1600].map(hp=>rated('17',hp)),['75','90','90','90']);
  assert.equal(rated('190',1600),'1600');
});
test('the 17 never wears a T-top, and every other choice of canopy survives a turn in it',()=>{
  assert.equal(boats['17'].tops,false);
  assert.ok(ids.some(id=>boats[id].tops));
  const boat=new Boat(()=>28);
  for(const id of ids)for(const rig of ['montauk','open']){
    const bare=rig==='open'||!boats[id].tops;
    assert.equal(topless(id,rig==='open'),bare);
    boat.rigUp({model:id,boat:rig,hp:90});
    // Bare boats give up some push and steer more sharply.
    assert.equal(boat.open,bare,id+' '+rig);
    assert.equal(boat.pullAt(0),boat.thrust*(bare?.92:1));
  }
  // The paper menu drops the row, and never rewrites the kept choice.
  for(const id of ids){
    assert.equal(kitBoats[id].tops,boats[id].tops);
    const kit={model:id,hull:'White',power:90,top:'Red'};
    assert.equal(kitRows(kit).some(([key])=>key==='top'),boats[id].tops);
    fitPower(kit);assert.equal(kit.top,'Red');
  }
});
test('every hull crosses the fleet, and one from a newer client becomes the 190',()=>{
  const b={x:0,z:0,yaw:0,speed:0,steer:0},t=new ShrimpTrip(()=>100,()=>.5);
  t.skipper=profile();
  const send=(model,canopy,open,hp)=>{
    Object.assign(b,{model,canopy,open,hp});
    return encodeSnapshot(b,t,false).row;
  };
  for(const id of ids)for(const canopy of Object.keys(tops))for(const open of [false,true]){
    const hp=Number(rated(id,200)),seen=unpack([1,90,send(id,canopy,open,hp),null,null]);
    assert.deepEqual([seen.model,seen.hp,seen.open],[boats[id].hull,hp,open||!boats[id].tops]);
    if(!open)assert.equal(seen.canopy,canopy);
  }
  const row=send('190','Navy',false,225);
  for(const [code,canopy] of [['F99','Forest'],['99','Navy'],['R21x','Red'],['Z17','Navy'],['constructor','Navy'],['',  'Navy'],[null,'Navy'],[{},'Navy'],['N17<b>','Navy']]){
    row.find(Array.isArray)[2]=code;
    const seen=unpack([1,90,row,null,null]);
    assert.deepEqual([seen.model,seen.canopy],[code==='Z17'?'17':'190',canopy],String(code));
    assert.equal(seen.hp,code==='Z17'?90:225);
  }
  for(const id of ['toString','__proto__',undefined,null,19,'99'])assert.equal(boatId(id),original);
});

test('boat lengths read as short numbers',()=>{
  assert.equal(lengthOf('204c'),'20.33');
  assert.equal(lengthOf('161'),'16.75');
  assert.equal(lengthOf('17'),'17');
  for(const id of Object.keys(boats))assert.match(lengthOf(id),/^\d+(\.\d{1,2})?$/,id);
});
