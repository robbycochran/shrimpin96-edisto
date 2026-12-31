import {existsSync} from 'node:fs';
import {calls,recording} from '../game/audio/calls.js';
import {effects,effectFile,victorySong} from '../game/audio/effects.js';

export const gameTracks=[...calls.map(recording),...[...effects,victorySong].map(effectFile)];
export const menuTracks=['shrimply-happy.m4a','airtime.m4a'];
// Use the same choice for the cover and the helm. Partial packs use timed text.
export function havePack(exists=existsSync){
  return gameTracks.every(path=>exists(new URL('../game/'+path,import.meta.url)))&&
    menuTracks.every(path=>exists(new URL('../previews/first-light/'+path,import.meta.url)));
}
export const recordings=!process.argv.includes('--no-recordings')&&havePack();
export function markAudio(html){
  return recordings?html:html.replace('<head>','<head><meta name="no-recordings" content="true">');
}
