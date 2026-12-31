import test from 'node:test';
import assert from 'node:assert/strict';

test('without recordings, all calls can be captioned with the motor enabled',async()=>{
  globalThis.window={addEventListener(){}};
  globalThis.document={hidden:false,addEventListener(){},head:{querySelector:name=>name==='meta[name="no-recordings"]'}};
  const {effectBank}=await import('../game/audio/effects.js');
  const {soundscape}=await import('../game/audio/audio.js');
  const {callText,calls}=await import('../game/audio/calls.js');
  let fetches=0,words;
  const bank=effectBank({},null,()=>{fetches++});
  await bank.prepareSong();
  assert.equal(fetches,0);
  const game=soundscape({caption:(_,line)=>{words=line}});
  assert.ok(game.enabled&&game.captions);
  for(const call of calls){
    assert.equal(game.say(call,'Radio'),true);
    assert.equal(words,callText[call]);
    game.say('');
    assert.equal(game.calling,false);
  }
  game.toggleCaptions();
  assert.equal(game.captions,false);
});
