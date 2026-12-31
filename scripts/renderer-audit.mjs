import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';

// Classic left the game with its menu choice. Recognize an archived build
// that still ships it from that control, never the directory or a missing file.
const oldUI=/<option\b[^>]*\bvalue\s*=\s*["']?r\b/i;
export function sharedOnly(root){
  const entry=resolve(root,'game/index.html');
  return existsSync(entry)&&!oldUI.test(readFileSync(entry,'utf8'));
}

// An archived release can default to Auto and still ship the Classic escape.
export function autoDefault(root){
  const entry=resolve(root,'game/index.html');
  return sharedOnly(root)||existsSync(entry)&&readFileSync(entry,'utf8').includes('<meta name="renderer" content="auto">');
}

// Inspect every emitted file, even after a module is renamed or split.
const oldRuntime=/\b(?:routes|classic(?:-water|-weather|-plants)?|standalone|three\.module)\.js\b|\bthree\/webgl\b/;
export function verifySharedFile(name,bytes){
  if(name==='game/fluid.js'||oldRuntime.test(name)||
    /\.(js|html)$/.test(name)&&oldRuntime.test(bytes)||
    name.endsWith('.html')&&oldUI.test(bytes)){
    throw Error('Classic dependency in '+name);
  }
}
