import test from 'node:test';
import assert from 'node:assert/strict';
import {castLens,focusPull} from '../game/gpu/cast-focus.js';
import {look} from '../game/governor.js';

test('Fidelity moves focus only on release, then clears both planes for the strike',()=>{
  assert.equal(look('castfocus',{location:{search:'?looks=on'}}),false);
  for(const phase of ['ready','windup'])assert.equal(focusPull({phase,elapsed:2}),0);
  for(const [elapsed,want] of [[0,0],[.2,.5],[.4,1],[1.8,1]])assert.equal(focusPull({phase:'flight',elapsed}),want);
  assert.equal(focusPull({phase:'wait'}),1);
  const lens=castLens();
  for(const phase of ['bite','fight','kept','miss']){
    lens.compose({phase},null,{});
    assert.equal(lens.draw(null,{}),false);
  }
  lens.compose({phase:'wait'},null,{});lens.reset();
  assert.equal(lens.draw(null,{}),false);
});
