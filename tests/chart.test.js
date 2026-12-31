import test from 'node:test';
import {canopyMap,sunshine,lighting} from '../game/sky.js';
import {onBar,eastBank} from '../game/big-bay.js';
import {horizon} from '../game/shore/horizon.js';
import {plants} from '../game/gpu/plants.js';
import {oysterBanks} from '../game/shore/oysters.js';
import {atOak,oakU,oakV,oakVerge,oakClearance,landingPier,staging} from '../game/shore/live-oak.js';
import {bankAt,beyondBanks,openBed} from '../game/bank.js';
import {bankTiles,prepareTiles,prepareBankArt} from '../game/shore/vegetation.js';
import {treeOutline} from '../game/shore/woodland.js';
import {scarpBudget} from '../game/shore/bank-details.js';
import {cutBankAt,cutLift} from '../game/cut-bank.js';
import {grassClearance} from '../game/shore/cordgrass.js';
import {WOODS,MARSH,BUILT,BARE} from '../game/cover.js';
import {atMarina,marinaUV,walkways,fingers,berths,restaurant,slipClearance} from '../game/shore/marina.js';
import {atPoint,pointUV,pointClearance,tiedUp,jetties,rampLevel,parking,pointHomes,yardTrees} from '../game/shore/point.js';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createHash} from 'node:crypto';
import {coastAssets} from '../scripts/coast-assets.mjs';
import {loadCoast} from '../game/load-coast.js';
import {chartAsset} from '../scripts/chart-asset.mjs';
import {packRuns} from '../scripts/pack.mjs';
import {shoreGrid,packShore,shoreReader} from '../game/shore-grid.js';
import {makeBasin,chartDepth,launch,RES,SIZE,CELL,placeName,mix,randomSeed} from '../game/basin.js';
import {roughenShore} from '../game/shore-grid.js';
import {ranges,beacons} from '../game/soundings.js';
import {groins,strandLength,oceanFront,rocksClearance} from '../game/strand.js';
import {UNIT,maxOffset,tideReach,beachAt,waypoints,soundRun,idleReach,inMarina,slipway} from '../game/channel.js';
import {aids,routes} from '../game/traffic.js';
import {Boat} from '../game/drive.js';
import {skyAt,eastern,timeAtAltitude,tideAt,toUTC,TripClock} from '../game/almanac.js';
import {exposure,motion,surfAt,surfaceAt,waterRadius} from '../game/swell.js';
import {buildBed,sampleBottom} from '../game/depth.js';
import {conditions,bottomAt,depthSpan,decodeBottom,soundings} from '../game/tide.js';
import {makeSea} from '../game/sea.js';
import {ShrimpTrip,HAUL,TOSS,FLIGHT} from '../game/fishing/shrimp.js';
import {deadfalls} from '../game/shore/bank-details.js';
import {strandShade,span} from '../game/shore/strand-shade.js';
import {beachTrails,pathEdge} from '../game/shore/lots.js';

const basin=makeBasin();
test('stationary chart work yields after a costly tile and resumes at the next one',()=>{
  const pending=new Map(),queue=Array.from({length:22},(_,i)=>[i,i,-i]);
  let time=0,ms=2;
  const build=(x,z)=>{time+=ms;return {x,z}};
  const stage=()=>prepareTiles(pending,queue,build,true,()=>time);
  stage();
  assert.deepEqual([...pending.keys()],[21,20,19]);
  ms=8;stage();
  assert.equal(pending.size,4);
  assert.deepEqual(pending.get(18),{x:18,z:-18});
  ms=0;stage();
  assert.equal(pending.size,20,'a coarse clock must still yield');
  stage();
  assert.equal(pending.size,22);
  assert.equal(queue.length,0);
  prepareTiles(pending,queue,build,true,()=>assert.fail('no clock for an empty queue'));
});

test('First Light prepares five shadowed tiles at a time without using the chart clock',()=>{
  const pending=new Map(),queue=Array.from({length:7},(_,i)=>[i,i,-i]);
  const trees=[],field={tree:(x,z)=>trees.push([x,z])};
  const make=(x,z)=>({trees:[[x,z],[x+1,z]],ground:x%2?new T.BoxGeometry():null});
  const step=()=>prepareTiles(pending,queue,make,true,()=>assert.fail('no timer during the opening'),field);
  step();
  assert.deepEqual([...pending.keys()],[6,5,4,3,2]);
  assert.ok(pending.get(5).ground.boundingSphere);
  assert.equal(pending.get(6).ground,null);
  assert.deepEqual(trees,[...pending.values()].flatMap(c=>c.trees));
  step();step();
  assert.equal(queue.length,0);
  assert.equal(pending.size,7);
  assert.deepEqual(trees,[...pending.values()].flatMap(c=>c.trees));
});

test('driving keeps the two-tile lookahead without reading a timer',()=>{
  const pending=new Map(),queue=[[1,4,3],[2,7,1],[3,8,9]];
  prepareTiles(pending,queue,(x,z)=>[x,z],false,()=>assert.fail('no clock while underway'));
  assert.deepEqual([...pending],[[3,[8,9]],[2,[7,1]]]);
  assert.deepEqual(queue,[[1,4,3]]);
});

test('an older boot module without paint leaves bank textures to plantBanks',async()=>{
  const art=await prepareBankArt({stage:()=>assert.fail('No parallel art phase')});
  assert.equal(art,undefined);
});
test('mixed releases accept the old chart and prevent old readers from treating packed rows as runs',async()=>{
  const moduleURL=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
  const packed=moduleURL(chartAsset());
  const chart=await import(packed);
  assert.equal(typeof chart.depthRows,'string');
  assert.deepEqual(chart.beacons,beacons);
  // The default source here is the raw array shipped by older releases.
  assert.deepEqual(chartDepth(undefined,chart.depthRows),chartDepth());
  // Older basin.js imports ranges by name. Fail at module linking so
  // startup can offer a retry instead of rendering an invalid map.
  await assert.rejects(import(moduleURL("import {ranges} from '"+packed+"'")),SyntaxError);
});
test('release depth runs and transferred grids preserve every cell, dock and seabed byte',()=>{
  const raw=chartDepth(),packed=packRuns(raw,RES,8);
  const bands=chartDepth(undefined,packed);
  assert.deepEqual(bands,raw);
  assert.throws(()=>chartDepth(undefined,packed.slice(0,-8)),/Incomplete/);
  const grid=shoreGrid(bands);
  const bed=makeSea(basin).bed.data;
  const packedBed=buildBed(grid,sampleBottom(soundings));
  const data=structuredClone({...grid,bed:packedBed},{transfer:[grid.field.buffer,grid.depth.buffer,packedBed.buffer]});
  const restored=makeBasin(data);
  assert.deepEqual(restored.field,basin.field);
  assert.ok(data.depth.every((band,i)=>restored.cellBand(i)===band&&basin.cellBand(i)===band));
  assert.deepEqual(restored.shore.lots,basin.shore.lots);
  assert.deepEqual(restored.shore.piers,basin.shore.piers);
  const sea=makeSea(restored,data.bed);
  assert.equal(sea.bed.data,data.bed);
  assert.deepEqual(sea.bed.data,bed);
});
test('the coast packed for the page keeps every shore, house and seabed byte within a hair',()=>{
  const field=packShore(basin.field),shoreAt=shoreReader(field);
  let far=0,near=0,crossed=0;
  for(let i=0;i<field.length;i++){
    const d=basin.field[i],off=Math.abs(shoreAt(i)-d);
    if(off>far)far=off;
    if(Math.abs(d)<20&&off>near)near=off;
    if(Math.sign(shoreAt(i))!==Math.sign(d))crossed++;
  }
  assert(far<.02&&near<.004,far+' '+near);
  assert.equal(crossed,0,'land and water stay where they were');
  const packed=makeBasin({...shoreGrid(chartDepth()),field});
  assert.equal(field.BYTES_PER_ELEMENT,2);
  assert.equal(packed.shore.lots.length,basin.shore.lots.length);
  assert(packed.shore.lots.every((lot,i)=>Math.hypot(lot.x-basin.shore.lots[i].x,lot.z-basin.shore.lots[i].z)<.01));
  // A lost graphics device rebuilds the bank channel from the packed grid.
  const {bed}=makeSea(packed),whole=bed.data.slice();
  bed.trim();bed.restore();
  assert.ok(Buffer.from(bed.data.buffer).equals(Buffer.from(whole.buffer)));
});
test('the seabed drops its bank channel after the upload and rebuilds every byte',()=>{
  const {bed}=makeSea(basin),whole=bed.data.slice();
  const places=Array.from({length:400},(_,i)=>[(i%20-9.6)*170,((i/20|0)-9.6)*170]);
  const look=()=>[places.map(([x,z])=>bed.bottom(x,z)),places.map((_,i)=>bed.cellBottom(i*9001))];
  const before=look();
  bed.trim();bed.trim();
  assert.equal(bed.data.length,RES*RES);
  assert.deepEqual(look(),before);
  bed.restore();bed.restore();
  assert.ok(Buffer.from(bed.data.buffer).equals(Buffer.from(whole.buffer)));
  assert.deepEqual(look(),before);
});
test('the baked coast keeps all float bits, water bands, seabed texels and pier placement',async t=>{
  const assets=new Map();
  const files=coastAssets((file,packed)=>assets.set(file,packed));
  // Regressing to gzip of the noisy float field costs about 28 MB.
  assert(files.north.bytes+files.south.bytes<basin.field.byteLength/8);
  const requests=[];
  t.mock.method(globalThis,'fetch',async(url,{integrity})=>{
    const name=url.pathname.split('/').pop(),packed=assets.get(name);
    requests.push(name);
    assert.equal(integrity,'sha256-'+createHash('sha256').update(packed).digest('base64'));
    return new Response(packed);
  });
  const result=await loadCoast(files,RES*RES,60000,()=>{});
  assert.deepEqual(requests,['coast-depth.bin','coast-bed.bin','coast-north.bin','coast-south.bin']);
  assert(result?.field);
  assert(Buffer.from(result.field.buffer).equals(Buffer.from(basin.field.buffer)));
  assert.ok(result.depth.every((band,i)=>band===basin.cellBand(i)));
  assert.deepEqual(result.bed,makeSea(basin).bed.data);
  const placed=makeBasin(result);
  assert.deepEqual(placed.shore.lots,basin.shore.lots);
  assert.deepEqual(placed.shore.piers,basin.shore.piers);
});
test('regional coverage, dock clearances and nominal channel widths',()=>{
  assert.equal(ranges.reduce((s,n)=>s+(n>>3),0),RES*RES);
  assert.ok(SIZE>37000&&beacons.length>=73);
  assert.ok(basin.shore.piers.length>30);
  for(const p of basin.shore.piers){
    assert.ok(basin.clearance(p.x-p.dx*p.length,p.z-p.dz*p.length)<.1);
  }
  let width=0;
  for(const sign of [1,-1]){
    for(let x=0;basin.distance(launch.x+sign*x,launch.z)>0&&x<300;x++)width++;
  }
  assert.ok(width>=130&&width<169);
});
test('Bennett’s Point course clears fixed piers, markers and banks via Fenwick Cut',()=>{
  for(let i=1;i<waypoints.length;i++){
    const [x,z]=waypoints[i-1],[u,v]=waypoints[i];
    for(let j=0;j<=100;j++){
      const a=x+j*(u-x)/100,b=z+j*(v-z)/100;
      assert.ok(basin.clearance(a,b)>6);
      for(const p of aids)assert.ok(Math.hypot(a-p.x,b-p.z)>6);
    }
  }
  for(const [,speed,path] of routes){
    const curve=new T.CatmullRomCurve3(path.map(([x,z])=>new T.Vector3(x,0,z)),true);
    for(const p of speed?curve.getSpacedPoints(180):curve.points)assert.ok(basin.clearance(p.x,p.z)>11);
  }
});
test('idle advisory begins exactly abeam of B5 and ends beyond the marina',()=>{
  const p=aids.find(a=>a.label==='B5');
  for(const [x,z] of [[p.x,p.z],idleReach[0]]){
    assert.equal(inMarina(x,z-.1),false);
    assert.equal(inMarina(x,z+.1),true);
  }
  assert.equal(inMarina(launch.x,launch.z),false);
  waypoints.forEach(([x,z],i)=>assert.equal(inMarina(x,z),i>=6&&i<=13));
  const [x,z]=idleReach.at(-1);
  assert.equal(inMarina(x+.1,z),true);
  assert.equal(inMarina(x-.1,z),false);
});
test('the marina never overrides throttle, reverse, wake speed or power-ups',()=>{
  for(const power of [-1,1])for(const boost of [0,4.5]){
    const inside=new Boat(()=>100,{x:174*UNIT,z:79*UNIT,yaw:0});
    const outside=new Boat(()=>100,{x:0,z:0,yaw:0});
    for(const b of [inside,outside]){
      b.rigUp({hp:250});b.boost=boost;
      for(let i=0;i<240;i++)b.advance(1/60,i/60,power,0);
    }
    assert.ok(inMarina(inside.x,inside.z));
    assert.equal(inside.throttle,outside.throttle);
    assert.equal(inside.speed,outside.speed);
    assert.ok(Math.abs(inside.speed)>3.9);
  }
});
test('NOAA Edisto Marina and USNO Edisto on 17 Dec 2026, plus summer time conversion',()=>{
  const day='2026-12-17',low=toUTC(day+'T07:10'),pred=tideAt(low);
  assert.ok(Math.abs(pred.level-.317)<.003);
  assert.equal(eastern(pred.next),day+'T13:25');
  assert.equal(eastern(timeAtAltitude(day,true,-.833)),day+'T07:17');
  assert.equal(eastern(timeAtAltitude(day,false,-.833)),day+'T17:18');
  const sky=skyAt(toUTC(day+'T12:28'));
  assert.ok(Math.abs(sky.lit-.55)<.01&&Math.abs(sky.moon[1])<.02);
  assert.equal(toUTC('2026-06-20T12:00'),Date.UTC(2026,5,20,16));
  const clock=new TripClock();clock.ms=low;clock.rate=60;clock.advance(1);
  assert.equal(clock.ms,low+60000);
  assert.ok(conditions(0,0,0,()=>6,0,pred).depth<conditions(0,0,0,()=>54,0,pred).depth);
  assert.ok(tideAt(low+6000000).flow<0);
});
test('exposed Sound gives way to Atlantic swells and calm inside water',()=>{
  const b={...launch};assert.equal(exposure(b.x,b.z),0);
  b.z=11000;assert.equal(exposure(b.x,b.z),1);
  motion(b,12,150);assert.ok(Number.isFinite(b.surge+b.bank+b.swell)&&b.surge!==0);
  motion(b,12,0);assert.equal(b.swell,0);
});

test('the Atlantic swell strengthens offshore on both sides of Edisto State Park',()=>{
  for(const [x,z] of [[290,376],[890,-114],[1300,-459],[1828,-809]]){
    let prior=0;
    for(const offset of [40,225,410,595]){
      const east=x*UNIT,south=(z+offset)*UNIT;
      assert.ok(basin.distance(east,south)>65);
      const weight=exposure(east,south);
      assert.ok(weight>prior);
      prior=weight;
    }
    assert.ok(prior>.96);
  }
});

test('Sentinel habitats line up with the rendered channel grid in world metres',()=>{
  for(const [u,v,cover] of [[394,-36,MARSH],[446,-34,WOODS],[442,-39,BUILT],[200,342,BARE]]){
    const x=u*UNIT,z=v*UNIT;
    assert.equal(basin.habitat(x,z),cover);
    assert.ok(basin.distance(x,z)<0);
  }
  assert.ok(bankAt(basin,394*UNIT,-36*UNIT).reeds>.8);
  assert.ok(bankAt(basin,446*UNIT,-34*UNIT).land>.85);
  assert.equal(bankAt(basin,slipway.x+14,slipway.z).reeds,0);
  assert.equal(basin.clearance(slipway.x-8,slipway.z),0);
  // The CPU depth readout must sample the same cell as the GPU bathymetry.
  for(let j=3;j<RES;j+=57)for(let i=9;i<RES;i+=31){
    const x=(i+.5)*SIZE/RES-SIZE/2,z=(j+.5)*SIZE/RES-SIZE/2;
    assert.equal(basin.habitat(x,z),basin.cover(j*RES+i));
    assert.equal(basin.band(x,z),basin.cellBand(j*RES+i));
  }
});
test('five marina fingers point into the creek, with solid slips and clear fairways',()=>{
  assert.equal(fingers.length,5);
  for(const [u,v] of fingers){
    const tip=atMarina(u,v);
    assert.ok(basin.distance(...tip)>20);
    assert.equal(basin.clearance(...tip),0);
    assert.ok(basin.clearance(...atMarina(u,v+7))>4);
  }
  for(const b of berths)assert.equal(basin.clearance(...atMarina(b.u,b.v)),0);
  for(const [u,v,a,b] of walkways)assert.equal(slipClearance(...atMarina((u+a)/2,(v+b)/2)),0);
});
test('Bennett’s Point fish house is ashore and both shrimpers have water under the stern',()=>{
  assert.ok(basin.distance(...atPoint(0,0))< -10);
  assert.ok(rampLevel(14)>0&&rampLevel(39)<-.86);
  for(const {u,v,len,beam} of tiedUp){
    const middle=atPoint(u,v);
    assert.equal(pointClearance(...middle),0);
    for(const x of [u-len*.5,u,u+len*.5]){
      assert.ok(basin.distance(...atPoint(x,v-beam*.5))>6);
      assert.ok(basin.clearance(...atPoint(x,v+beam*.5+9))>6);
    }
  }
  for(const [a,b,x,z] of jetties)assert.equal(pointClearance(...atPoint((a+x)/2,(b+z)/2)),0);
  assert.ok(basin.clearance(...waypoints.at(-1))>17);
});
test('rendering and collision agree in each wharf frame',()=>{
  for(const [world,local] of [[atPoint,pointUV],[atMarina,marinaUV]]){
    for(const [u,v] of [[18.23,4.1],[-42,83.16],[17,-31.48]]){
      const [a,b]=local(...world(u,v));
      assert.ok(Math.hypot(u-a,v-b)<1e-8);
    }
  }
  assert.equal(slipClearance(...atMarina(restaurant.u,restaurant.v+17)),0);
  for(const {u,v} of berths){
    const gap=Math.min(...walkways.map(([a,b,c,d,w])=>Math.hypot(
      u-Math.max(Math.min(a,c),Math.min(u,Math.max(a,c))),
      v-Math.max(Math.min(b,d),Math.min(v,Math.max(b,d))))-w/2));
    assert.ok(gap>1.6&&gap<3.5);
  }
});

test('barrier island beaches follow the aerial and leave the inland marsh undisturbed',()=>{
  assert.ok(strandLength>7500&&strandLength<7580);
  for(let s=150;s<strandLength-140;s+=17){
    const {x,z,dx,dz}=oceanFront(s);
    assert.ok(Math.abs(basin.distance(x,z))<16);
    assert.ok(Math.abs(Math.hypot(dx,dz)-1)<1e-8);
    assert.ok(beachAt(x,z));
    assert.equal(placeName(x,z),'Edisto Beach');
    assert.equal(bankAt(basin,x,z).reeds,0);
    assert.ok(basin.distance(x+55*dx,z+55*dz)<-28);
    assert.ok(basin.distance(x-55*dx,z-55*dz)>35);
    assert.ok(basin.clearance(x-55*dx,z-55*dz)>16);
  }
  for(const [x,z] of waypoints)assert.equal(beachAt(x,z),false);
  for(const [u,v] of [[258,890],[-781,990],[1828,-170]]){
    assert.ok(!beachAt(u*UNIT,v*UNIT));
    assert.equal(surfAt(u*UNIT,v*UNIT,1,0,1),0);
    assert.ok(exposure(u*UNIT,v*UNIT)>0);
  }
  for(const [x,z] of [[-770,489],[-377,223],[871,-93]])assert.ok(beachAt(x*UNIT,z*UNIT));
  for(const l of basin.shore.lots){
    assert.ok(basin.distance(l.x+l.dx*l.setback,l.z+l.dz*l.setback)<-11);
  }
});
test('rock armour meets the beach, with a clear course around the ends',()=>{
  assert.equal(groins.length,34);
  for(const {x,z,dx,dz,span:groinSpan,radius} of groins){
    assert.ok(basin.distance(x+dx*14,z+dz*14)<0);
    const a=x-dx*groinSpan,b=z-dz*groinSpan;
    assert.ok(basin.distance(a,b)>3);
    assert.ok(basin.clearance(a,b)<=0);
    assert.ok(Math.abs(rocksClearance(a,b)+radius)<1e-7);
    assert.ok(basin.clearance(a-dx*17,b-dz*17)>12);
    assert.ok(basin.clearance(a+10*dz,b-10*dx)>1);
  }
});
test('at both tides the dry beach, shoaling water and sounder use the same slope',()=>{
  const {x,z,dx,dz}=oceanFront(3460);
  for(const level of [.36,1.17,1.62]){
    const height=(1.17-level)*.61;
    const reach=tideReach(height,x,z);
    assert.ok(Math.abs(bankAt(basin,x,z,-reach).y+height)<1e-6);
    const u=x-28*dx,v=z-28*dz;
    const p=conditions(0,u,v,basin.distance,0,{level},5);
    assert.ok(Math.abs(p.depth-(basin.distance(u,v)-reach)*.04625/.61)<1e-7);
  }
});
test('local depths follow the B5 reef, marsh, sand and ramps without opening flooded hazards',()=>{
  const sea=makeSea(basin),boat={x:launch.x,z:launch.z},trip={};
  sea.bind(boat,trip,{sea:0},{seconds:0});
  const x=2564,z=740,bank=bankAt(basin,x,z);
  assert.ok(bank.reef);
  const low=tideAt(toUTC('2026-11-04T09:55'));
  const offset=sea.setTide(low.level);
  const depth=trip.depthAt(x,z);
  assert.ok(depth>.07&&depth<.09&&sea.bed.bottom(x,z)+low.level<0);
  assert.equal(depth,-bank.y-offset);
  assert.equal(boat.bed.depth(x,z),depth);
  assert.equal(sea.canFlow(x,z),true);
  assert.ok(sea.clearance(x,z)<1);
  assert.ok(trip.depthAt(2560,736)<0);
  const {x:u,z:v}=oceanFront(3460);
  assert.ok(Math.abs(boat.bed.gap(u,v)-basin.distance(u,v)+offset/.04625)<1e-6);
  assert.ok(Math.abs(boat.bed.gap(boat.x,boat.z)-basin.distance(boat.x,boat.z)+offset/.185)<1e-6);
  const lane=trip.depthAt(...atOak(0,16));
  assert.ok(lane>1);
  assert.equal(sea.canFlow(...atOak(0,5)),false);
  for(const time of ['07:47','10:39','12:33','16:03']){
    const p=tideAt(toUTC('2026-11-04T'+time)),h=sea.setTide(p.level);
    assert.equal(trip.depthAt(...atOak(0,16)),lane);
    assert.ok(sea.canFlow(...atOak(0,16)));
    const [a,b]=atPoint(40,27);
    assert.ok(Math.abs(trip.depthAt(a,b)+rampLevel(27)+h)<1e-8);
    assert.equal(conditions(0,a,b,basin.distance,0,p,0,0,sea.depthAt).depth,Math.max(.1,trip.depthAt(a,b)));
  }
  assert.ok(trip.depthAt(2560,736)>0);
  assert.ok(sea.clearance(2560,736)<0);
  assert.equal(sea.canFlow(2560,736),false);
});

test('the incoming surf lifts the hull and the direction of the shore controls pitch and roll',()=>{
  const {x,z}=oceanFront(3341);
  const sea=u=>u-x+21-4;
  const b={x,z,yaw:Math.PI/2,speed:0};
  let max=0,min=0,pitch=0,roll=0;
  for(let i=0;i<220;i++){
    const t=i/24;
    assert.equal(surfAt(launch.x,launch.z,t,12),0);
    assert.equal(surfAt(x,z,t,68),0);
    motion(b,t,sea(x,z),0,0,null,sea);
    const sample=(s,a)=>surfaceAt(x+s,z+a,t,sea(x+s,z+a));
    const target=Math.atan((sample(2.21,0)-sample(-2.33,0))/4.54)*.86;
    assert.ok(Math.abs(b.surge-target)<1e-6);
    max=Math.max(max,b.swell);min=Math.min(min,b.swell);
    pitch=Math.max(pitch,Math.abs(b.surge));
    roll=Math.max(roll,Math.abs(b.bank));
  }
  assert.ok(max-min>.39&&pitch>.059&&pitch>roll*2);
});

test('the landing bounds end at the ramp even on a fast northbound run off Edisto Beach',()=>{
  assert.equal(basin.clearance(slipway.x-8,slipway.z),0);
  const boat=new Boat(basin.clearance,{x:5451,z:slipway.z+115,yaw:0});
  boat.rigUp({hp:1600});
  boat.speed=44;
  for(let i=0;i<260;i++){
    boat.advance(.05,i*.05,1,0);
    assert.equal(boat.impact,0);
    if(boat.z<slipway.z-32)break;
  }
  assert.ok(boat.z<slipway.z-32);
});

test('Live Oak shoulders meet the landing without burying the ramp at low tide',()=>{
  for(const side of [-1,1]){
    for(let k=0;k<=31;k+=.5){
      const pavement=bankAt(basin,...atOak(2.12+side*(k<18.3?4.28:8.71),-k));
      assert.ok(pavement.y+.86<.982+Math.min(18.24,k)*Math.tan(.144));
      assert.equal(pavement.reeds,0);
    }
    assert.ok(bankAt(basin,...atOak(2.12+side*7,-10)).reeds>.3);
    assert.ok(bankAt(basin,...atOak(2.12+side*9.36,-24)).y>2.4);
  }
});

test('Live Oak pier, launch lanes and parking area share one aerial frame',()=>{
  for(const [u,v] of [[0,0],[41,29],[staging.x,staging.z]]){
    assert.ok(Math.abs(u-oakU(...atOak(u,v)))<1e-9);
    assert.ok(Math.abs(v-oakV(...atOak(u,v)))<1e-9);
  }
  for(const [u,v,endU,endV] of landingPier){
    const path=atOak((u+endU)*.5,(v+endV)*.5);
    assert.ok(oakClearance(...path)<0&&basin.clearance(...path)<=0);
  }
  for(const lane of [0,4.24]){
    assert.equal(oakClearance(...atOak(lane,8.9)),0);
    assert.ok(basin.clearance(...atOak(lane,19))>3);
  }
  for(let k=-6;k<=8;k++){
    assert.ok(oakVerge(staging.x,k-staging.z)<-4);
  }
});

test('the B5 fork keeps both channels wet and a low bar between the residences and the lane',()=>{
  for(const [u,v] of [[385,103],[400,52],[402,106],[412,100],[425,90],[435,75],[456,59],[467,38],[490,8]]){
    assert.ok(basin.distance(u*UNIT,v*UNIT)>9);
  }
  assert.ok(basin.distance(410*UNIT,93*UNIT)<-22);
  const x=392*UNIT,z=113*UNIT,bank=bankAt(basin,x,z);
  assert.ok(onBar(x,z)&&bank.reef);
  assert.ok(basin.clearance(x,z)<-4);
  assert.equal(bank.reeds,0);
  assert.ok(bank.y>0&&bank.y<.23);
  const row=basin.shore.piers.filter(l=>l.x>388*UNIT&&l.z>0);
  assert.equal(row.length,eastBank.length);
  for(const p of row){
    assert.ok(Math.abs(basin.distance(p.x,p.z))<1);
    const offset=p.length+3.57;
    assert.ok(basin.distance(p.x-offset*p.dx,p.z-offset*p.dz)>9);
  }
});

test('distant trees upload only when the active strip changes',()=>{
  const prior=globalThis.document,scene=new T.Group();
  const ctx={save(){},restore(){},translate(){},rect(){},clip(){},beginPath(){},
    fill(){},moveTo(){},lineTo(){},fillRect(){},drawImage(){}};
  let update;
  try{
    globalThis.document={createElement:()=>({getContext:()=>ctx})};
    update=horizon(scene,basin,{image:{width:512}},plants);
  }finally{
    if(prior===undefined)delete globalThis.document;else globalThis.document=prior;
  }
  const geo=scene.getObjectByName('Distant wooded shore').geometry;
  const stand=geo.attributes.stand;
  assert.notEqual(stand.usage,T.DynamicDrawUsage);
  update(launch.x,launch.z);
  assert.ok(geo.instanceCount>0);
  const first=stand.version;
  stand.clearUpdateRanges();
  update(launch.x,launch.z);
  assert.equal(stand.version,first);
  assert.deepEqual(stand.updateRanges,[]);
  // Soft edges also write depth, so every stand goes behind the next.
  const ordered=x=>{
    let reach=Infinity;
    for(let i=0;i<geo.instanceCount;i++){
      const d=Math.hypot(stand.getX(i)-x,stand.getY(i)-launch.z);
      assert.ok(d<reach+.2,'stand '+i+' is drawn after a nearer one');
      reach=d;
    }
  };
  ordered(launch.x);
  // Stay in one bucket: a short run keeps the order, a longer one sorts again.
  const width=32*CELL,way=launch.x/width%1<.5?1:-1;
  update(launch.x+40*way,launch.z);
  assert.equal(stand.version,first);
  update(launch.x+70*way,launch.z);
  assert.equal(stand.version,first+1);
  ordered(launch.x+70*way);
  stand.clearUpdateRanges();
  update(launch.x+1000,launch.z);
  assert.equal(stand.version,first+2);
  assert.deepEqual(stand.updateRanges,[{start:0,count:4*geo.instanceCount}]);
});

test('a capped oyster population keeps both halves of a dense bar populated on desktop and touch',()=>{
  for(const touch of [false,true]){
    let samples=0;
    const coast={...basin,distance(x,z){samples++;return basin.distance(x,z)}};
    const group=new T.Group(),paint=oysterBanks(group,coast,touch);
    const matrix=new T.Matrix4();
    const visit=()=>{
      paint({x:391*UNIT,z:109*UNIT});
      let east=0,west=0,triangles=0;
      for(const part of group.children){
        triangles+=part.count*part.geometry.index.count/3;
        for(let i=0;i<part.count;i++){
          part.getMatrixAt(i,matrix);
          const x=matrix.elements[12],z=matrix.elements[14];
          if(onBar(x,z))x>392*UNIT?east++:west++;
        }
      }
      assert.ok(east>480&&west>480);
      assert.ok(triangles<(touch?70000:160000));
      return [east,west,triangles];
    };
    const first=visit();
    const versions=()=>group.children.map(part=>part.instanceMatrix.version);
    const before=versions();
    for(const part of group.children)if(part.visible){
      const attr=part.instanceMatrix;
      assert.notEqual(attr.usage,T.DynamicDrawUsage);
      assert.deepEqual(attr.updateRanges,[{start:0,count:16*part.count}]);
    }
    visit();
    assert.deepEqual(versions(),before);
    paint(launch);
    assert.deepEqual(visit(),first);
    // Prepare the same reef out of sight. Its placement and GPU uploads
    // at the current landing must stay unchanged until the camera cuts.
    paint(launch);
    const current=versions(),next={x:391*UNIT,z:109*UNIT};
    for(let i=0;i<40;i++)paint(launch,next);
    assert.deepEqual(versions(),current);
    samples=0;
    paint(next,next);
    assert.equal(samples,1,'arrival checks the range without rebuilding staged shell beds');
    assert.deepEqual(visit(),first);
  }
});

test('Bennett’s Point keeps both sides of the working yard clear of the public ramp',()=>{
  assert.ok(pointHomes.length>=5&&yardTrees.length>16);
  for(const [u,v] of parking){
    assert.ok(Math.abs(u-40)>8);
    const p=atPoint(u,v);
    assert.ok(basin.distance(...p)<-9);
    const yard=bankAt(basin,...p);
    assert.ok(yard.slips&&yard.reeds===0&&yard.y<.9);
  }
  for(const [x,z] of yardTrees)assert.ok(basin.distance(x,z)<0);
});

test('sun azimuth moves the bank shadow the same distance on touch and desktop',()=>{
  const prior=sunshine.clone(),origin=lighting.canopyOrigin.value.clone(),saved=lighting.shadows.value;
  try{
    for(const n of [768,1024]){
      const grid=canopyMap(n);
      grid.center(1333,-1420);
      grid.rooftop(1333,-1420,1,0,7,6,11);
      for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]]){
        sunshine.set(a,.14,b).normalize();
        assert.equal(grid.update(1333-47*a,-1420-47*b),0);
        assert.equal(grid.update(1333+47*a,-1420+47*b),1);
        assert.equal(grid.update(1333-104*a,-1420-104*b),1);
      }
      grid.center(-3100,-5702);
      assert.equal(grid.update(-3100,-5702),1);
    }
  }finally{
    sunshine.copy(prior);lighting.canopyOrigin.value.copy(origin);lighting.shadows.value=saved;
  }
});

test('preparing bank shadows leaves the live texture alone and even an early cut matches a full sweep',()=>{
  const prior=sunshine.clone(),origin=lighting.canopyOrigin.value.clone(),saved=lighting.shadows.value;
  try{
    const grid=canopyMap(128),texture=lighting.shadows.value;
    const stamp=field=>{
      field.rooftop(1344,-512,1,0,38,27,12);
      field.tree(1290,-524,75,32);
    };
    const light=new T.Vector3(-.71,.3,.45).normalize();
    for(const rows of [17,128]){
      sunshine.set(.8,.16,-.4).normalize();
      grid.center(0,0);grid.rooftop(0,0,1,0,25,14,11);grid.update(0,0);
      const visible=texture.image.data.slice(),version=texture.version;
      const pending=grid.stage(1344,-512);
      stamp(pending);pending.project(light,rows);
      assert.deepEqual(texture.image.data,visible);
      assert.equal(texture.version,version);
      assert.deepEqual(lighting.canopyOrigin.value.toArray(),[0,0]);
      sunshine.copy(light);
      grid.center(1344,-512,pending);grid.update(1344,-512);
      const shaded=texture.image.data.slice();
      assert.ok(shaded.some(Boolean));
      assert.equal(lighting.shadows.value,texture);
      grid.center(1344,-512);stamp(grid);grid.update(1344,-512);
      assert.deepEqual(texture.image.data,shaded);
    }
  }finally{
    sunshine.copy(prior);lighting.canopyOrigin.value.copy(origin);lighting.shadows.value=saved;
  }
});

test('wild beaches bend around both points and give way to wooded or open marsh behind the spit',()=>{
  for(const [u,v] of [[-930,325],[-916,456],[-873,498],[-720,472],[-587,414],
    [-535,362],[-485,283],[-487,241],[-414,226],[-334,212],[-258,192],
    [-236,157],[-218,122],[-169,77],[-129,27],[-98,-14]]){
    const x=u*UNIT,z=v*UNIT;
    assert.ok(Math.abs(basin.distance(x,z))<10,'waterline '+[u,v]);
    assert.ok(beachAt(x,z),'sand '+[u,v]);
  }
  const woods=bankAt(basin,-780*UNIT,471*UNIT),grass=bankAt(basin,-390*UNIT,208*UNIT);
  assert.ok(woods.land>.8&&woods.reeds<.2&&woods.y>1);
  assert.ok(grass.reeds>.8&&grass.land<.1&&grass.y<.8);
  // A positive surge reaches further up the sand. A breaker should
  // periodically wet the last metre and leave the higher beach dry.
  const x=-873*UNIT,z=498*UNIT;
  const levels=Array.from({length:80},(_,i)=>surfAt(x,z,i*.125,-1));
  assert.ok(Math.max(...levels)>.06&&Math.min(...levels)<.02);
  assert.equal(surfAt(x,z,1,-6),0);
});

test('both branches behind the Fish Creek hook stay connected at low water',()=>{
  const fork=[-260.3,147.9];
  const channels=[
    [[-209.3,134.3],[-226.5,133.1],[-236.4,132.4],[-245.9,133.1],[-252.7,135.5],
      [-258.5,141.7],fork,[-274.5,141.4],[-286.5,130.6],[-287,123],
      [-278.5,114.8],[-266.8,104.6],[-255.4,102.5],[-245.9,101.5],[-241.9,94.4]],
    [fork,[-260,156.8],[-260.6,163.3],[-267.1,167.3],[-277.2,166.4],
      [-281.2,171],[-278.8,178.5],[-270.5,184.9],[-275.1,193.9]]
  ];
  for(const path of channels)for(let j=1;j<path.length;j++){
    const [u,v]=path[j-1],[a,b]=path[j];
    for(let k=0;k<=50;k++){
      const x=(u+(a-u)*k/50)*UNIT,z=(v+(b-v)*k/50)*UNIT;
      assert.ok(basin.clearance(x,z)-tideReach(.86,x,z)>2.9);
      assert.ok(basin.band(x,z)>=2);
    }
  }
  assert.equal(surfAt(fork[0]*UNIT,fork[1]*UNIT,10,6),0);
  assert.ok(basin.distance(-245*UNIT,157*UNIT)<-22);
});

test('offshore sand streaks shoal the same chart and sounder without blocking the channel',()=>{
  for(const [u,v] of [[-279,245],[-344,274],[-376,292],[-552,418],[-487,442]]){
    const x=u*UNIT,z=v*UNIT,band=basin.band(x,z),d=basin.distance(x,z);
    const floor=bottomAt(d,band,x,z);
    assert.equal(band,2);
    assert.ok(d>90&&floor>.08&&floor<.45);
    for(const level of [.12,1.6]){
      const metres=conditions(0,x,z,basin.distance,0,{level},band).depth;
      assert.ok(Math.abs(metres-level-floor)<1e-6);
    }
    assert.equal(bottomAt(d,4,x,z),5.7);
  }
});

test('driftwood stays attached to its tile and uses fewer triangles on touch',()=>{
  const stations=[[-1100,.95,540,7,.27,2,342],[-1108,.4,556,6,1.55,1,491]];
  const sizes=[true,false].map(mobile=>{
    const pos=[0,0,0],color=[0,0,0],uv=[0,0],index=[],shade=[];
    deadfalls(stations,mobile,pos,color,uv,index,shade);
    assert.equal(pos.length,color.length);
    assert.equal(uv.length*3,pos.length*2);
    assert.ok(pos.every(Number.isFinite));
    assert.ok(shade.length>7*16&&shade.length%7===0);
    assert.ok(shade.every(Number.isFinite));
    assert.ok(shade.some((h,i)=>i%7===2&&h>4));
    assert.ok(index.every(i=>i>0&&i<pos.length/3));
    return index.length/3;
  });
  assert.ok(sizes[0]<sizes[1]&&sizes[1]<2600);
});

test('nearby branch shadows track the sun, survive a tile crossing and clear after Jump',()=>{
  for(const mobile of [true,false]){
    const {texture,origin,update}=strandShade(mobile);
    const {data,width}=texture.image,scale=width/span;
    const sample=x=>data[Math.floor(width/2+(x-origin.x)*scale)+width*width/2];
    const light=new T.Vector3(1,.5,0).normalize();
    const tiles=[{ix:0,iz:0,shade:[16,0,0,16,0,5,.24]}];
    update(15,0,light,tiles);
    assert.ok(sample(10)>80&&sample(22)===0);
    const version=texture.version;
    update(15.8,0,light,tiles);
    assert.equal(texture.version,version);
    const prior=sample(10);
    update(17,0,light,tiles);
    assert.equal(sample(10),prior);
    light.x*=-1;
    update(17,0,light,tiles);
    assert.ok(sample(10)===0&&sample(22)>80);
    update(-604,0,light,tiles);
    assert.ok(data.every(c=>c===0));
    texture.dispose();
  }
});

test('footpaths cross dune tiles and exclude the inland row and creek docks',()=>{
  const paths=beachTrails(basin.shore.lots,128);
  const front=new Set([...paths.values()].flat());
  assert.deepEqual(front,new Set(basin.shore.lots.filter(l=>!l.creek&&!l.rear)));
  for(const l of front){
    const s=l.setback-6;
    const x=l.x+l.dx*s,z=l.z+l.dz*s;
    const near=paths.get(Math.floor(x/128)*512+Math.floor(z/128));
    assert.ok(near.includes(l));
    assert.ok(pathEdge(near,x,z)<.2);
    assert.ok(pathEdge([l],x+6*l.dz,z-6*l.dx)>3);
  }
});

test('the water grid resolves the hull, the surf and the horizon in both directions',()=>{
  assert.equal(waterRadius(0),0);
  assert.ok(waterRadius(1)>1500);
  for(let i=1;i<=116;i++){
    const r=waterRadius(i/116),step=r-waterRadius((i-1)/116);
    assert.equal(waterRadius(-i/116),-r);
    assert.ok(step>0);
    if(r<3)assert.ok(step<.17);
    if(r<55)assert.ok(step<3);
    if(r<80)assert.ok(step<5);
  }
});

test('Sound shoals, channel and Atlantic shelf resolve within one broad ENC class',()=>{
  const sea=makeSea(basin),{data,bottom,cellBottom}=sea.bed;
  assert.equal(data.length,RES*RES*2);
  const trip=new ShrimpTrip(basin.clearance,()=>.88,()=>.4);
  const boat=new Boat(basin.clearance,launch),world={seconds:2},weather={sea:.7};
  sea.bind(boat,trip,weather,world);
  assert.equal(boat.rollers,sea.rollers);
  const x=737.2,z=1257.1;
  assert.equal(bottom(1145.35,804.22),-1);
  assert.ok(Math.abs(bottom(-120.9,18.2)-6.154894394463666)<1e-10);
  assert.ok(Math.abs(bottom(x,z)-7.247231242603636)<1e-10);
  for(const level of [.12,1,2.04]){
    trip.flow.level=level;
    const height=sea.setTide(level);
    const gap=basin.distance(x,z)-tideReach(height,x,z);
    assert.equal(boat.bed.bank(x,z),Math.min(gap,basin.distance(x,z)));
    assert.equal(boat.bed.gap(boat.x,boat.z),basin.distance(boat.x,boat.z)-tideReach(height,boat.x,boat.z));
    assert.equal(boat.bed.depth(x,z),bottom(x,z)+level);
    assert.equal(boat.levelAt(x,z),surfaceAt(x,z,2,gap,.7,trip.depthAt));
    assert.equal(sea.gap(x,z),gap);
    assert.equal(cellBottom(4917),decodeBottom(data[2*4917+1]));
  }
  // Drop, cast and lift using the very same tide and sounder data,
  // before creating any texture, canvas or renderer.
  const ms=Date.parse('2026-11-04T15:35:00Z');
  sea.setTide(tideAt(ms).level);
  trip.flow=conditions(0,boat.x,boat.z,basin.distance,0,tideAt(ms),basin.band(boat.x,boat.z),ms,sea.depthAt);
  assert.equal(boat.bed.depth(boat.x,boat.z),trip.flow.depth);
  const wait=dt=>trip.update(boat,trip.now+dt,dt);
  trip.toggle(boat);
  trip.act(boat,trip.now);wait(TOSS+.2);wait(10);
  trip.act(boat,trip.now);wait(FLIGHT+trip.sink);
  trip.act(boat,trip.now);wait(HAUL+.12);
  assert.deepEqual(trip.latestHaul,{number:1,before:0,caught:30,stored:30});
  sea.rollers.reset();
  assert.equal(trip.total,30);
  assert.equal(sea.bed.data,data);
  for(const [u,v,low,high] of [
    [-280,344,.09,.5],[-779,999,11,13],[290,990,4,5.7],[1300,-90,3.6,5],[600,1150,5.8,7]
  ]){
    const px=u*UNIT,pz=v*UNIT;
    assert.equal(basin.band(px,pz),2);
    const floor=bottom(px,pz);
    assert.ok(floor>low&&floor<high,'depth at '+[u,v]+' is '+floor);
    for(const level of [.25,1.8]){
      sea.setTide(level);
      const flow=conditions(0,px,pz,basin.distance,0,{level},2,0,sea.depthAt);
      assert.equal(flow.depth,floor+level);
    }
  }
  // A hard cutoff at the elevation offset used to make nearly 3 km
  // of the Otter course read as a single depth, even away from bars.
  let prior,spanAtDepth=0;
  for(let i=1;i<soundRun.length;i++){
    const [sx,sz]=soundRun[i-1],dx=soundRun[i][0]-sx,dz=soundRun[i][1]-sz;
    const length=Math.hypot(dx,dz);
    for(let s=0;s<length;s+=5){
      const reading=(3.28084*bottom(sx+dx*s/length,sz+dz*s/length)).toFixed(1);
      spanAtDepth=reading===prior?spanAtDepth+5:0;
      assert.ok(spanAtDepth<500);
      prior=reading;
    }
  }
  // GPU filtering and the boat's depth probe agree at both cell centres
  // and corners across the region.
  const cellSpan=SIZE/RES;
  for(let j=56;j<RES-1;j+=97)for(let i=23;i<RES-1;i+=47){
    const cx=(i+.5)*cellSpan-SIZE/2,cz=(j+.5)*cellSpan-SIZE/2,k=(j*RES+i)*2+1;
    const read=n=>decodeBottom(data[n]);
    assert.ok(Math.abs(read(k)-bottom(cx,cz))<1e-7);
    const corner=decodeBottom((data[k]+data[k+2]+data[k+2*RES]+data[k+2*RES+2])*.25);
    assert.ok(Math.abs(corner-bottom(cx+cellSpan*.5,cz+cellSpan*.5))<1e-7);
    if(data[k]>0&&data[k]<255){
      const bed=bottomAt(basin.field[j*RES+i],basin.band(cx,cz),cx,cz);
      assert.ok(Math.abs(bed-read(k))<=depthSpan*(data[k]+.25)/(255*255)+.00001);
    }
  }
  for(const px of [-SIZE/2,SIZE/2])for(const pz of [-SIZE/2,SIZE/2])assert.ok(Number.isFinite(bottom(px,pz)));
});

test('dense tile seeds preserve every unsigned step through overflow',()=>{
  for(const start of [0,1,-1,-2147483648,2147483647,4294967295,553.9]){
    const next=randomSeed(start);
    assert.equal(next.state(),start);
    let value=start;
    for(let i=0;i<16384;i++){
      value=Math.imul(1664525,value)+1013904223>>>0;
      assert.equal(next(),value/4294967296);
      assert.equal(next.state(),value);
    }
  }
});

test('row-by-row bank noise preserves the full grid and the positions of the next docks',()=>{
  for(const side of [1,12,43,90]){
    const expected=new Float32Array(side*side).fill(-.7),actual=expected.slice();
    const before=randomSeed(8326),after=randomSeed(8326);
    for(const [cellSize,amount] of [[38,.56],[17,.34],[7,.23],[3,.16],[1,.12]]){
      // Small copy of the original whole-grid calculation, including the
      // unused bottom right corner. Test both even and partial final cells.
      const count=Math.ceil(side/cellSize)+1;
      const grid=Float32Array.from({length:count*count},()=>before()*2-1);
      for(let y=0;y<side;y++)for(let x=0;x<side;x++){
        const i=Math.floor(y/cellSize)*count+Math.floor(x/cellSize);
        const f=x%cellSize/cellSize,u=f*f*(3-2*f),g=y%cellSize/cellSize,v=g*g*(3-2*g);
        const top=mix(grid[i],grid[i+1],u),bottom=mix(grid[i+count],grid[i+count+1],u);
        expected[y*side+x]+=amount*mix(top,bottom,v);
      }
      roughenShore(actual,side,after,cellSize,amount);
      assert.deepEqual(actual,expected,'side '+side+', span '+cellSize);
    }
    assert.equal(after(),before(),'next waterfront sample on a '+side+'-cell chart');
  }
});

test('offshore tile rejection protects interior islands, support cells and the chart edge',()=>{
  // Locate a 128 m tile just inside the chart. Include every source cell
  // reached by bilinear interpolation along the outside rows.
  const x=2*CELL-SIZE/2,z=3*CELL-SIZE/2;
  const field=new Float32Array(16*RES).fill(35);
  const clear=()=>beyondBanks(field,x,z,128);
  assert.equal(clear(),true);
  for(const [col,row] of [[1,2],[5,6],[12,2],[1,13],[12,13]]){
    const i=col+row*RES;
    for(const value of [-1,0,33.8,34,NaN]){
      field[i]=value;
      assert.equal(clear(),false);
    }
    field[i]=35;
  }
  assert.equal(beyondBanks(field,-SIZE/2,z,128),false);
  assert.equal(beyondBanks(field,SIZE/2-128,z,128),false);
  assert.equal(beyondBanks(null,x,z,128),false);
});

test('offshore shortcuts agree with every detailed bed sample around the launch and Sound',()=>{
  let empty=0,kept=0;
  for(const [x,z] of [[launch.x,launch.z],[0,6500],[2664,15],[4620,4900]]){
    for(let j=-7;j<7;j++)for(let i=-7;i<7;i++){
      if(Math.hypot(i+.5,j+.5)>7.2)continue;
      const a=128*(Math.round(x/128)+i),b=128*(Math.round(z/128)+j);
      if(!beyondBanks(basin.field,a,b,128)){kept++;continue}
      empty++;
      for(let dz=0;dz<=128;dz+=4)for(let dx=0;dx<=128;dx+=4){
        const u=a+dx,v=b+dz;
        const bed=bankAt(basin,u,v);
        if(bed.y!==openBed||bed.strand||bed.land||bed.sand||bed.reeds||basin.distance(u,v)<34){
          assert.fail('lost bank at '+u+', '+v);
        }
      }
    }
  }
  assert.ok(empty>0&&kept>0);
});

// A cell the shore runs through is rebuilt where a cut bank stands.
const walled=(x,z)=>{
  const at=[[0,0],[4,0],[0,4],[4,4]].map(([u,v])=>[x-u,z-v]);
  const dry=at.filter(q=>basin.distance(...q)<0).length;
  return dry>0&&dry<4&&at.some(q=>cutBankAt(basin,...q)>0);
};

test('prefetched banks own their vertices and faces through a beach and an offshore jump',()=>{
  const groundMaterial=new T.MeshBasicMaterial(),grass=groundMaterial.clone(),tree=grass.clone();
  for(const mobile of [false,true]){
    const pick=bankTiles(basin,mobile,{groundMaterial,grass,tree,banks:true});
    const tile=pick(20,5),shore=tile.ground;
    const original=shore.clone(),seed=tile.seedbed.slice();
    const bone=pick(86,-38).ground;
    assert.ok(bone.attributes.position.count>33*33,'Boneyard includes the deadfalls');
    assert.equal(bone.attributes.foreshore.count,bone.attributes.position.count);
    assert.equal(bone.attributes.color.count,bone.attributes.position.count);
    assert.ok(bone.index.array.some(k=>k>=33*33));
    assert.ok(bone.index.array.every(k=>k<bone.attributes.position.count));
    assert.equal(pick(0,40).ground,null);
    pick(22,-2);
    assert.deepEqual(tile.seedbed,seed);
    assert.deepEqual(shore.index.array,original.index.array);
    for(const key in shore.attributes)assert.deepEqual(shore.attributes[key].array,original.attributes[key].array);
    // Without batches the tile carries the local mesh directly. Both
    // cameras pack the same source samples into their own pages.
    const direct=bankTiles(basin,mobile,{groundMaterial,grass,tree,banks:false})(20,5);
    assert.equal(direct.ground,null);
    const mesh=direct.group.children.find(m=>m.material===groundMaterial);
    assert.deepEqual(mesh.geometry.index.array,shore.index.array);
    for(const key in shore.attributes)assert.deepEqual(mesh.geometry.attributes[key].array,shore.attributes[key].array);
    const indices=[];
    for(let j=0;j<33;j++)for(let i=0;i<33;i++){
      const n=i+j*33,x=20*128+i*4,z=5*128+j*4,d=-basin.distance(x,z);
      const {y,sand,land,reeds,strand}=bankAt(basin,x,z,d);
      const {position,color}=shore.attributes;
      assert.deepEqual([position.getX(n),position.getY(n),position.getZ(n)],[x,Math.fround(Math.max(y,d>0&&d<10?cutLift(x,z,d,cutBankAt(basin,x,z)):y)),z]);
      assert.deepEqual([color.getX(n),color.getY(n),color.getZ(n)],[sand,land,reeds].map(Math.fround));
      const bare=[[4,0],[0,4],[4,4]].some(([u,v])=>-basin.distance(x-u,z-v)> -6);
      if(i&&j&&(d> -9||strand||bare)&&!walled(x,z))indices.push(n-34,n-1,n,n,n-33,n-34);
    }
    assert.deepEqual(shore.index.array.subarray(0,indices.length),new Uint16Array(indices));
    const rest=shore.index.array.subarray(indices.length);
    assert.ok(!rest.length||rest.some(k=>k>=33*33),'the rest is the cut bank');
    // The sky showed through two gaps in this bank at a spring low.
    const creek=pick(19,5).ground,faces=new Set();
    for(let k=2;k<creek.index.count;k+=6)faces.add(creek.index.getX(k));
    for(let j=1;j<33;j++)for(let i=1;i<33;i++){
      const high=Math.max(...[[0,0],[4,0],[0,4],[4,4]].map(([u,v])=>bankAt(basin,19*128+i*4-u,5*128+j*4-v).y));
      if(high> -maxOffset&&!walled(19*128+i*4,5*128+j*4))assert.ok(faces.has(i+j*33),'a gap in the bank at '+[i,j]);
    }
  }
});

test('torn marsh fits the existing ground and grass layers and stays clear of the bow',()=>{
  const grass=new T.MeshBasicMaterial(),tree=grass.clone(),groundMaterial=grass.clone();
  const materials={grass,tree,groundMaterial,banks:true};
  const {vertices,indices,limit}=scarpBudget;
  for(const mobile of [false,true]){
    const pick=bankTiles(basin,mobile,materials),tile=pick(20,-2),g=tile.ground;
    // Same bed and plant cover, with the habitat gate closed.
    const plain=bankTiles({...basin,habitat:()=>WOODS},mobile,materials)(20,-2);
    const base=plain.ground.attributes.position.count,start=plain.ground.index.count;
    const {position}=g.attributes;
    const count=(position.count-base)/vertices;
    assert.ok(Number.isInteger(count)&&count>0&&count<=limit);
    assert.ok(base>33*33,'the wall comes before the torn blocks');
    assert.equal(g.index.count,start+count*indices);
    assert.deepEqual(g.index.array.subarray(0,start),plain.ground.index.array);
    for(const [key,a] of Object.entries(g.attributes)){
      assert.equal(a.count,position.count);
      assert.deepEqual(a.array.subarray(0,base*a.itemSize),plain.ground.attributes[key].array);
      assert.ok(a.array.every(Number.isFinite));
    }
    assert.deepEqual(tile.seedbed,plain.seedbed);
    assert.deepEqual(tile.trees,plain.trees);
    assert.deepEqual(tile.shade,plain.shade);
    assert.deepEqual(tile.group.children.map(m=>m.material),plain.group.children.map(m=>m.material));
    assert.equal(tile.tufts.length,plain.tufts.length+count);
    for(const {x,z} of tile.tufts.slice(-count)){
      assert.ok(!beachAt(x,z)&&grassClearance(basin,x,z)>5);
    }
    for(let i=base;i<position.count;i++){
      assert.ok(basin.distance(position.getX(i),position.getZ(i))<=1.12);
    }
    const read=i=>new T.Vector3().fromBufferAttribute(position,g.index.getX(i));
    for(let i=start;i<g.index.count;i+=3){
      const first=base+Math.floor((i-start)/indices)*vertices;
      for(const k of g.index.array.subarray(i,i+3))assert.ok(k>=first&&k<first+vertices);
      assert.ok(new T.Triangle(read(i),read(i+1),read(i+2)).getArea()>0);
    }
    // A later tile can reuse the scratch storage without rewriting this one.
    pick(21,-4);
    const direct=bankTiles(basin,mobile,{...materials,banks:false})(20,-2);
    const copy=direct.group.children.find(m=>m.material===groundMaterial).geometry;
    assert.deepEqual(g.index.array,copy.index.array);
    for(const key in g.attributes)assert.deepEqual(g.attributes[key].array,copy.attributes[key].array);
  }
});

test('no treetop reaches past the sphere its tile is culled by',()=>{
  const grass=new T.MeshBasicMaterial(),tree=grass.clone();
  const pick=bankTiles(basin,true,{grass,tree,banks:true});
  let wider=0;
  // On these the tallest pines stand more than 18 m past the outer roots.
  for(const at of [[-43,13],[-12,-45],[43,-11],[22,-2]]){
    const {geometry}=pick(at[0],at[1]).group.children.find(m=>m.material===tree);
    const {position,shape}=geometry.attributes,{center,radius}=geometry.boundingSphere;
    const roots=geometry.clone();
    roots.computeBoundingSphere();
    wider+=+(radius>roots.boundingSphere.radius+18.01);
    for(let i=0;i<position.count;i+=4){
      const out=Math.hypot(position.getX(i)-center.x,position.getZ(i)-center.z)+Math.abs(shape.getX(i))/2;
      for(const h of [0,shape.getY(i)])
        assert.ok(Math.hypot(out,position.getY(i)+h-center.y)<radius+.001,`${at}: tree ${i/4}`);
    }
  }
  assert.ok(wider,'no tile here tests a tall crown');
});

test('low growth is skipped only behind other woods, not behind marsh',()=>{
  const grass=new T.MeshBasicMaterial(),tree=grass.clone();
  const pick=bankTiles(basin,true,{grass,tree,banks:true});
  const low=(u,v)=>{
    let count=0;
    const i=Math.floor(u*UNIT/128),j=Math.floor(v*UNIT/128);
    for(const [a,b] of [[0,0],[1,0],[0,1],[-1,0],[0,-1]]){
      const mesh=pick(i+a,j+b).group.children.find(m=>m.material===tree);
      if(!mesh)continue;
      const {position,shape}=mesh.geometry.attributes;
      for(let k=0;k<position.count;k+=4){
        const d=-basin.distance(position.getX(k),position.getZ(k));
        count+=+(d>45&&d<62&&shape.getZ(k)<3&&shape.getY(k)<8.7);
      }
    }
    return count;
  };
  const marsh=low(427,-66),woods=low(-76.14,-784.24);
  assert.ok(marsh>3*woods&&marsh>40,`${marsh} north of the landing, ${woods} in the thick woods`);
});

test('reeds and tree cards retain each plant’s four matching corners and winding',()=>{
  const grass=new T.MeshBasicMaterial(),tree=grass.clone();
  const pick=bankTiles(basin,true,{grass,tree,banks:true});
  const {group,trees}=pick(22,-2);
  assert.deepEqual(group.children.map(m=>m.material),[grass,tree]);
  for(const mesh of group.children){
    const {index,attributes:{position,shape,uv}}=mesh.geometry;
    assert.equal(position.count,shape.count);
    assert.equal(position.count,uv.count);
    if(mesh.material===tree)assert.equal(position.count,trees.length*4);
    const bound=mesh.geometry.boundingSphere.clone();
    mesh.geometry.computeBoundingSphere();
    mesh.geometry.boundingSphere.radius+=18;
    assert.ok(bound.equals(mesh.geometry.boundingSphere));
    for(let i=0;i<position.count;i+=4){
      const first=i/4*6;
      assert.deepEqual(Array.from(index.array.subarray(first,first+6)),[i,i+1,i+3,i,i+3,i+2]);
      const corners=mesh.material===tree?treeOutline[shape.getZ(i)]:[0,0,1,0,0,1,1,1];
      assert.deepEqual(uv.array.subarray(i*2,i*2+8),new Float32Array(corners));
      for(const {array,itemSize:k} of [position,shape]){
        const start=i*k;
        for(let j=1;j<4;j++)assert.deepEqual(array.subarray(start,start+k),array.subarray(start+j*k,start+(j+1)*k));
      }
    }
  }
});
