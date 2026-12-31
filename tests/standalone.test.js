import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {havePack,recordings,gameTracks,menuTracks} from '../scripts/recordings.mjs';
import {verifySoloFile} from '../scripts/solo-audit.mjs';
import {preview} from '../server.mjs';

test('incomplete recordings fall back together',()=>{
  assert.ok(havePack(()=>true));
  for(const name of [...gameTracks,...menuTracks]){
    assert.equal(havePack(file=>!file.pathname.endsWith('/'+name)),false,name);
  }
});

test('solo audit rejects hosted configuration and multiplayer entry points',()=>{
  assert.doesNotThrow(()=>verifySoloFile('game/config.js',''));
  assert.throws(()=>verifySoloFile('game/config.js','https://example.supabase.co'));
  assert.throws(()=>verifySoloFile('game/config.js','sb_publishable_example'));
  assert.throws(()=>verifySoloFile('v2/play/index.html','',{isolated:true}));
  assert.throws(()=>verifySoloFile('v2/index.html','<iframe data-fleet>',{isolated:true}));
});

test('source preview always enters solo and both pages select the same audio',async t=>{
  const server=preview(0);
  t.after(()=>server.close());
  await once(server,'listening');
  const get=path=>fetch('http://127.0.0.1:'+server.address().port+path,{redirect:'manual'});
  assert.equal((await get('/?online')).headers.get('location'),'/v2/?online');
  for(const path of ['/v2/play/','/v2/play/water/','/v2/visit.js','/api/play','/.env']){
    assert.equal((await get(path)).status,404,path);
  }
  for(const path of ['/v2/','/v2/water/']){
    const res=await get(path);
    assert.equal(res.status,200);
    assert.match(res.headers.get('permissions-policy'),/microphone=\(\)/);
    assert.doesNotMatch(res.headers.get('content-security-policy'),/https?:/);
    const html=await res.text();
    assert.equal(html.includes('name="no-recordings"'),!recordings);
    assert.doesNotMatch(html,/<iframe\b[^>]*\sdata-fleet(?:[\s=>])/i);
  }
  for(const path of ['/v2/'+menuTracks[0],'/game/'+gameTracks[0]]){
    const response=await get(path);
    assert.equal(response.status,recordings?200:404);
    await response.body.cancel();
  }
});
