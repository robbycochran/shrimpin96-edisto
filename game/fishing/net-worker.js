import {soundBank} from './net-sounds.js';

const voices=soundBank();
self.postMessage(voices,voices.map(([,samples])=>samples.buffer));
