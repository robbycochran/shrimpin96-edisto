import test from 'node:test';
import assert from 'node:assert/strict';
import {castBuffers,netSounds,shrimpCue,texture,soundBank} from '../game/fishing/net-sounds.js';
import {HAUL,FLIGHT,TOSS,SWING,netCue,waterTouch} from '../game/fishing/shrimp.js';

test('the local launch, water touches, lift and return sound once per crossing',()=>{
  assert.equal(netCue({phase:'net',elapsed:SWING},0),undefined);
  for(const fps of [12,24,30,60,90,120,144]){
    const heard=[];
    for(const [phase,duration] of [['bait',TOSS],['net',FLIGHT+1.8],['hauling',HAUL]]){
      for(let i=1;i/fps<=duration;i++){
        const step={phase,elapsed:i/fps};
        const cue=netCue(step,1/fps);
        if(cue)heard.push(cue);
        assert.equal(netCue(step,0),undefined);
      }
    }
    assert.deepEqual(heard,['cake','swing','spread','drain','tray']);
  }
  assert.equal(netCue({phase:'net',elapsed:waterTouch('net')},1/60),'spread');
  assert.equal(netCue({phase:'idle',elapsed:waterTouch('net')},1/60),undefined);
});

test('count the new pour, with distinct textures starting at 1, 2, 10 and 50',()=>{
  assert.deepEqual([0,1,2,9,10,49,50,72,101].map(shrimpCue),
    [undefined,'shrimp','handful','handful','pour','pour','bucket','bucket','bucket']);
});

test('the worker only synthesizes short cast, splash and retrieve sounds',()=>{
  const bank=soundBank();
  assert.deepEqual(bank.map(([key])=>key),['cake','swing','flick','spread','drain','tray']);
  assert.ok(bank.reduce((n,[,samples])=>n+samples.byteLength,0)<300*1024);
  for(const [key,a] of bank){
    assert.ok(a.length<24000&&a.length>1200);
    assert.ok(a.every(s=>Number.isFinite(s)&&Math.abs(s)<.57));
    assert.ok(a.some(s=>Math.abs(s)>.07));
    assert.ok(Math.abs(a.at(-1))<1e-6);
    assert.deepEqual(a,texture(key));
  }
});

test('a slow jump download falls back to the warm flick without doubling a recorded splash',()=>{
  const heard=[],fallback=[];
  const ctx={createBufferSource:()=>({connect(){},playbackRate:{},start(){fallback.push(this.buffer)}})};
  const play=netSounds(ctx,null,clip=>{heard.push(clip);return clip==='shrimpIn'},kind=>kind);
  play('shrimpOut');
  play('shrimpIn');
  assert.deepEqual(heard,['shrimpOut','shrimpIn']);
  assert.deepEqual(fallback,['flick']);
});

test('cooler impacts use only the local clips, even if a file is unavailable',()=>{
  const heard=[];
  const play=netSounds({},null,(...args)=>{heard.push(args);return false},assert.fail);
  play(undefined);play('ice',0);
  assert.equal(heard.length,0);
  for(const cue of ['ice','canOnIce','fishOnIce','fishOnFish'])play(cue);
  for(const n of [1,2,10,50])play(shrimpCue(n),n);
  assert.deepEqual(heard.map(args=>args[0]),['ice-shift','can-ice','fish-ice','fish-fish',
    'shrimp','handful','pour','bucket']);
  for(const [,level,delay,speed] of heard){
    assert.ok(level>0&&level<1);
    assert.equal(delay,0);
    assert.ok(speed>=.95&&speed<=1.05);
  }
});

test('small pours end between the last stored shrimp and the next tap',()=>{
  for(let count=2;count<=9;count++){
    let take;
    const play=netSounds({},null,(...args)=>{take=args},assert.fail);
    play(shrimpCue(count),count);
    const [clip,,,speed,duration,fade]=take;
    assert.equal(clip,'handful');
    assert.equal(speed,1);
    assert.ok(duration-fade>(count-1)*.155);
    assert.ok(duration<count*.155);
  }
});

test('an early cast and a late worker share the same samples and play once',()=>{
  const heard=[],copies=[];
  const context={
    currentTime:0,
    createBuffer(channels,n,rate){
      assert.equal(channels,1);assert.equal(rate,24000);
      return {copyToChannel(s){assert.equal(s.length,n);copies.push(s);this.samples=s}};
    },
    createBufferSource(){
      return {connect(){},playbackRate:{},start(){heard.push(this.buffer.samples)}};
    }
  };
  let receive;
  const buffers=castBuffers(context,fn=>{receive=fn});
  const play=netSounds(context,{},assert.fail,buffers);
  play('spread');
  assert.equal(heard.length,1);
  const bank=soundBank();
  assert.equal(bank.length,new Map(bank).size);
  for(const [key,pcm] of bank)receive(key,pcm);
  assert.equal(heard.length,1,'preparing samples must be silent');
  assert.equal(copies.length,bank.length,'do not replace the early buffer');
  assert.deepEqual(heard[0],new Map(bank).get('spread'));
  play('spread');play('cake');
  assert.equal(copies.length,bank.length);
  assert.equal(heard[0],heard[1]);
  assert.equal(heard[2],new Map(bank).get('cake'));
});
