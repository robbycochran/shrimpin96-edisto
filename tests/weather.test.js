import test from 'node:test';
import assert from 'node:assert/strict';
import {Weather,squall,findSpout} from '../game/weather.js';
import {surfaceAt,encodeBank,motion} from '../game/swell.js';
import {Boat} from '../game/drive.js';
import {launch} from '../game/channel.js';

const open=()=>240;
const ocean={x:1050,z:11550,yaw:3.6};
function advance(w,seconds,b=ocean){
  for(let i=0;i<seconds*60;i++)w.step(b,1/60);
}
test('changing skies pass through clear, a shower, a squall and recovery independent of the trip clock',()=>{
  const w=new Weather(open);
  assert.equal(w.label,'Clear');
  for(const t of [0,45,108,212,315,366,538])assert.equal(squall(t),squall(t+540));
  advance(w,110);
  assert.equal(w.label,'Light rain');
  const drizzle=w.rain;
  advance(w,65);assert.equal(w.label,'Clear');
  advance(w,135);
  assert.equal(w.label,'Waterspout');
  assert.ok(w.rain>drizzle&&w.wet>.8&&w.vortex.power>.85);
  const flow={u:0,v:0,wind:0,clarity:.8};
  w.apply(flow);
  assert.ok(flow.wind>.68&&flow.clarity<.68&&flow.v<0);
  advance(w,220);
  assert.equal(w.label,'Clear');
  assert.equal(w.vortex,null);
  assert.ok(w.rain===0&&w.wet<.01&&w.sea===0);
});
test('thunder follows each flash once with range-dependent delay and the next trip cancels pending sound',()=>{
  const w=new Weather(open);
  w.select('thunder');
  let peak=0,peals=0;
  for(let i=0;i<600;i++){
    w.step(launch,1/60);peak=Math.max(peak,w.flash);
    assert.equal(w.vortex,null);
    if(w.thunder){
      peals++;
      const late=w.time-w.bolt.time-w.bolt.range/343;
      assert.ok(late>=0&&late<1/60);
      w.step(launch,0);assert.equal(w.thunder,0);
    }
  }
  assert.ok(peak>.91);assert.equal(peals,1);
  advance(w,.2);
  assert.ok(w.bolt);w.recenter();
  assert.equal(w.bolt,null);assert.equal(w.flash,0);
  w.select('clear');advance(w,10);assert.equal(w.label,'Clear');
});
test('spray ring has clearance and wanders independently, even in a narrow creek',()=>{
  const d=x=>28-Math.abs(x);
  assert.equal(findSpout(ocean,()=>-5),null);
  const b={x:0,z:0,yaw:0},w=new Weather(d);
  w.select('spout');advance(w,6,b);
  const z=w.vortex.z;
  b.yaw=Math.PI;
  for(let i=0;i<1500;i++){
    w.step(b,.04);
    const v=w.vortex;
    assert.ok(d(v.x)>v.radius*1.27);
  }
  assert.ok(Math.abs(z-w.vortex.z)>4);
  w.select('rain');advance(w,6,b);assert.equal(w.vortex,null);
});
const decodeBank=value=>(value-48)*.4;
test('signed bank distances keep the full swell ramp, including low water at the marsh',()=>{
  for(let x=-18;x<=71;x+=.17)assert.ok(Math.abs(x-decodeBank(encodeBank(x)))<=.201);
  const amplitude=(p,d,storm)=>{
    let total=0;
    for(let i=0;i<600;i++)total+=surfaceAt(p.x,p.z,i/15,d,storm)**2;
    return Math.sqrt(total/600);
  };
  assert.equal(amplitude(launch,90,0),0);
  assert.equal(amplitude(ocean,0,1),0);
  assert.ok(amplitude(ocean,90,1)>amplitude(ocean,90,0));
  assert.ok(amplitude(ocean,90,0)>amplitude(launch,90,1));
  assert.ok(amplitude(launch,90,1)>amplitude(launch,6,1)*15);
});
test('breaking seas lift, roll and slam a planing hull without runaway motion at low frame rates',()=>{
  for(const fps of [12,25,60,120]){
    const run=(storm,hp)=>{
      const b=new Boat(open,ocean);b.rigUp({hp});
      let impacts=0,air=0,speed=0,heel=0;
      for(let f=0;f<fps*35;f++){
        const dt=1/fps,t=f*dt;
        b.advance(dt,t,1,0);motion(b,t,200,dt,storm);
        assert.ok(Number.isFinite(b.swell+b.vent+b.surge+b.bank+b.resistance));
        assert.ok(b.swell>=b.floatState.h-.236&&b.swell<=b.floatState.h+1.041);
        assert.ok(Math.abs(b.surge)<=.47&&Math.abs(b.bank)<=.45);
        speed+=b.speed;heel+=Math.abs(b.bank);
        if(b.slam>.1)impacts++;
        if(b.vent>.05)air++;
      }
      return {impacts,air,speed,heel};
    };
    const calm=run(0,150),stormRun=run(1,150),quad=run(1,1600);
    assert.ok(stormRun.speed<calm.speed&&stormRun.heel>calm.heel);
    assert.ok(stormRun.impacts&&quad.impacts&&quad.air);
  }
});

test('the same wave train steepens over the shelf and spills on a shallow bar',()=>{
  const {x,z}=ocean;
  const energy=depth=>{
    let sum=0;
    for(let i=0;i<480;i++)sum+=surfaceAt(x,z,i/15,210,1,()=>depth)**2;
    return Math.sqrt(sum/480);
  };
  const offshore=energy(18);
  assert.ok(energy(6)>offshore*1.06);
  assert.ok(energy(.5)<offshore*.13);
  const b={x,z,yaw:0,speed:0};
  const depth=(_x,v)=>2+.18*(v-z);
  for(let i=0;i<60;i++){
    const t=i/10;
    motion(b,t,210,0,1,null,null,depth);
    const bow=surfaceAt(x,z-2.21,t,210,1,depth),stern=surfaceAt(x,z+2.33,t,210,1,depth);
    assert.ok(Math.abs(b.surge-.86*Math.atan((bow-stern)/4.54))<1e-6);
  }
});

test('a squall moves northwest past a fixed boat and only alternate strong cells spin up',()=>{
  const w=new Weather(open),s={mode:'auto',x:ocean.x,z:ocean.z,since:900,from:0};
  w.sample(ocean,270,s);
  const first={...w.cell};
  w.sample(ocean,310,s);
  assert.ok(w.cell.x<first.x&&w.cell.z<first.z);
  assert.ok(w.vortex&&w.sea>.8&&w.rain>.7);
  const here={...w.cell};
  w.sample({...ocean,x:ocean.x+4800},310,s);
  assert.deepEqual(w.cell,here);
  assert.equal(w.rain,0);assert.equal(w.sea,0);
  assert.equal(w.label,'Clear');
  w.sample(ocean,850,s);
  assert.equal(w.vortex,null);assert.ok(w.sea>.8&&w.rain>.7);
  assert.equal(w.label,'Thunderstorm');
});

test('solo holds a manual storm over the same water after a jump, with slow deck drying',()=>{
  const w=new Weather(open);w.select('rain');advance(w,17);
  const spot=w.local;
  assert.ok(w.wet>.5&&w.rain>.1);
  advance(w,1,{...ocean,z:ocean.z-3200});
  assert.equal(w.local,spot);assert.equal(w.rain,0);
  assert.ok(w.wet>.4);
  advance(w,75,{...ocean,z:ocean.z-3200});
  assert.ok(w.wet<.01);
  advance(w,1);
  assert.ok(w.rain>.1);
});
