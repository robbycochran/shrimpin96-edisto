import test from 'node:test';
import assert from 'node:assert/strict';
import {wildlifeCamera} from '../game/camera.js';

function setup(){
  const calls=[],log=name=>()=>{calls.push(name)};
  let active=false;
  const camera={open(){active=true;calls.push('open')},close(){active=false;calls.push('close')},
    key:log('key'),compose:log('compose'),capture:log('capture'),fitFinder:()=>5,bank:null,get active(){return active}};
  const {promise,resolve,reject}=Promise.withResolvers();
  let fetches=0;
  const lens=wildlifeCamera({leave:log('leave')},()=>{fetches++;return promise},text=>{calls.push(text)});
  return {lens,calls,arrive:()=>resolve({fieldCamera:()=>camera}),fail:()=>reject(Error('offline')),
    get fetches(){return fetches}};
}
const settle=()=>new Promise(done=>{setImmediate(done)});

test('the wildlife camera is inert until it loads and then opens at once',async()=>{
  const now=setup(),{lens}=now;
  lens.compose(.1,0);lens.capture();
  assert.equal(lens.fitFinder(),0);
  assert.equal(lens.bank,null);
  assert.equal(lens.active,false);
  void lens.load();void lens.load();
  assert.equal(now.fetches,1);
  now.arrive();await settle();
  assert.deepEqual(now.calls,[],'loading ahead opens nothing');
  lens.open();
  assert.equal(lens.active,true);
  assert.equal(lens.fitFinder(),5);
  assert.deepEqual(now.calls,['open']);
});

test('an early tap holds the helm until the camera arrives and Escape gives it back',async()=>{
  const now=setup(),{lens}=now;
  lens.open();lens.open();
  assert.equal(lens.active,true);
  lens.key({type:'keydown',key:'Escape',preventDefault(){}});
  assert.equal(lens.active,false);
  assert.deepEqual(now.calls,['leave']);
  lens.open();
  now.arrive();await settle();
  assert.deepEqual(now.calls,['leave','open'],'only the tap still waiting opens it');
  assert.equal(now.fetches,1);
});

test('a stalled download says so, gives the helm back and lets a later tap wait again',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const now=setup(),{lens}=now,sorry='The camera didn’t load. Try again';
  lens.open();
  t.mock.timers.tick(400);
  assert.deepEqual(now.calls,['Camera loading']);
  t.mock.timers.tick(4600);
  assert.equal(lens.active,false);
  assert.deepEqual(now.calls,['Camera loading','leave',sorry]);
  now.calls.length=0;
  lens.open();
  now.arrive();await settle();
  assert.deepEqual(now.calls,['open']);
  t.mock.timers.tick(9000);
  assert.deepEqual(now.calls,['open'],'no late message');
});

test('a late arrival opens nothing, and a failed download reports once',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const late=setup();
  late.lens.open();
  t.mock.timers.tick(5000);
  late.calls.length=0;
  late.arrive();await settle();
  assert.deepEqual(late.calls,[]);
  const now=setup();
  now.lens.open();
  now.fail();await settle();
  assert.deepEqual(now.calls,['leave','The camera didn’t load. Try again']);
  t.mock.timers.tick(9000);
  assert.equal(now.calls.length,2);
  now.lens.open();
  assert.equal(now.fetches,2,'the next tap asks again');
});
