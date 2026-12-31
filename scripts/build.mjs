// Build only the browser dependency graph and known public media.
// Reference photos, previous trip guides and development notes stay outside.
import {createHash} from 'node:crypto';
import {buildCrew} from './crew-assets.mjs';
import {mkdirSync,readFileSync,readdirSync} from 'node:fs';
import {preserveRetired,retiredSplashes,writeAsset} from './build-output.mjs';
import {dirname,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifySoloFile} from './solo-audit.mjs';
import {verifySharedFile} from './renderer-audit.mjs';
import {addons,checkThreeVersion,gameImports,gpuAddons,isGameModule} from './browser-imports.mjs';
import {recordings,gameTracks} from './recordings.mjs';
import {plates} from '../game/fishing/fish-atlas.js';
import {decals} from '../game/crew/skipper.js';
import {readCourses} from '../game/missions/missions.js';
import {browserHeaders,staticRules} from '../netlify/browser-headers.mjs';
import {coastAssets} from './coast-assets.mjs';
import {chartAsset} from './chart-asset.mjs';
import {currentAsset} from './current-asset.mjs';
import {loadingArt} from './loading-art.mjs';
import {stripComments} from './strip-comments.mjs';
import {doorway,makeV2} from './ui-v2.mjs';

process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const lock=JSON.parse(readFileSync('package-lock.json','utf8'));
let three;
try{
  const installed=JSON.parse(readFileSync('node_modules/three/package.json','utf8'));
  checkThreeVersion(lock,installed);
  three=installed.version;
}catch(error){
  console.error(error.code==='ENOENT'?'Missing Three.js. Run npm ci --ignore-scripts before building.':error.message);
  process.exit(1);
}
const solo=true;
const output=resolve(recordings?'dist/solo':'dist/solo-no-recordings','game');
console.log(recordings?'Original recordings enabled':'Using captions and synthesized audio');
const included=new Set();
const passThrough="self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));";
const worker=passThrough;
function emit(path,data=readFileSync('game/'+path)){
  if(!/^[\w./-]+$/.test(path)||path.includes('..')||path.startsWith('/'))throw Error(path);
  const file=resolve(output,path);
  mkdirSync(dirname(file),{recursive:true});
  const body=path.startsWith('vendor/')&&path.endsWith('.js')
    ?stripComments(typeof data==='string'?data:data.toString('utf8'),{label:path})
    :data;
  writeAsset(file,body);included.add(path);
}
const coast=coastAssets(emit);
function module(path){
  if(included.has(path))return;
  if(!isGameModule(path))throw Error('Unexpected module '+path);
  const source=path==='soundings.js'?chartAsset():
    path==='coast-files.js'&&coast?'export const coastFiles='+JSON.stringify(coast)+';\n':
    readFileSync('game/'+path,'utf8');
  emit(path,source);
  for(const child of gameImports(path,source))module(child);
}
// boot.js owns startup recovery and dynamically imports the game, local
// history and reporting. The worklet and workers also load through
// URLs. Keep each root, including those imported by a fallback.
// buildCrew publishes the optional outfit worker separately.
module('boot.js');
module('audio/outboard.js');
module('sculpt-worker.js');
module('shore-worker.js');
module('fishing/net-worker.js');
emit('tidal-grid.bin',currentAsset());
const catalog=readFileSync('game/missions.json');
readCourses(JSON.parse(catalog));
emit('missions.json',catalog);
// Painted titles and their lettering load after the helm is up.
for(const name of ['knewave.woff2','knewave-OFL.txt','gull.webp','redfish.webp','salt.webp','feathers.webp'])emit('finder/'+name);
if(recordings)for(const path of gameTracks)emit(path);
// The creek trial keeps its own page. boot.js reaches the game adapters.
module('gpu/boot.js');
emit('gpu/look.css');
const gpu=readFileSync('game/gpu/index.html','utf8').replaceAll('./node_modules/three/','./vendor/three/');
emit('captain.svg');
emit('loading.webp',await loadingArt());
for(const name of ['pit','tank','rust'])for(const kind of ['','-orm','-normal'])emit('rocket/'+name+kind+'.webp');
emit('eyecup.webp');
emit('teak.webp');
emit('labels/snacks.webp');
emit('labels/tobacco.webp');emit('labels/tobacco-grain.webp');
emit('reef/shells.webp');
emit('reef/shells-relief.webp'); emit('reef/shells-small.webp'); emit('reef/shells-relief-small.webp');
emit('reef/shells.bin');
for(const kind of ['dolphin','gator','eagle','turtle']){
  emit('specimens/'+kind+'.glb');
  for(const path of ['specimens/','specimens/mobile/','specimens/small/'])
    for(const suffix of ['','-normal','-rough'])emit(path+kind+suffix+'.webp');
}
emit('trees/crowns.webp');emit('trees/crowns-lean.webp');
emit('finder/panel.woff2');
for(const key of [...Object.keys(plates),'shell'])emit('catch/'+key+'.webp');
for(const {src} of Object.values(decals))if(src)emit(src);
// The menu, the help page and the benchmark show the title without the boat.
emit('decals/first-light.webp');
for(const name of ['original','baked','barbeque','chilee','hickory'])emit('labels/'+name+'.jpg');
const crewPack='<meta name="crew-mobile" content="balanced">'+
  (solo?'<meta name="crew-models" content="gzip">':'');
// A warm launch starts its lookup without waiting on the worker manifest.
const coastTag=coast?'<meta name="coast" content="'+coast.key+'" data-seed="'+coast.seed+'">':'';
let common=readFileSync('game/index.html','utf8')
  .replaceAll('./node_modules/three/','./vendor/three/')
  .replace('</head>',crewPack+coastTag+'</head>');
const v2=makeV2(common);
// Let boot.js own the game imports. A speculative preload can survive a
// failed navigation in WebKit, and a redirect does not need the game.
const template=doorway(common,{solo});
// A linked stylesheet is a browser entry point too. Do not rely on a
// second hand-maintained list that can leave a working local UI unstyled.
for(const [tag] of common.matchAll(/<link\b[^>]+>/gi)){
  if(!/\brel=["']stylesheet["']/i.test(tag))continue;
  const path=tag.match(/\bhref=["']((?:[\w-]+\/)?[\w-]+\.css)["']/)?.[1];
  if(!path)throw Error('Expected a local stylesheet in '+tag);
  emit(path);
}
for(const path of ['dock-180.png','dock-192.png','dock-512.png','dock.webmanifest','bait-binder.svg'])emit(path);
// Outfit files are requested only for selected seats.
await buildCrew(emit,solo);
for(const name of ['crew/crew-faces','crew/crew-prints']){
  emit(name+'.webp');
  emit(name+'.png');
}
for(const file of ['LICENSE','build/three.core.js',
  'build/three.webgpu.js','build/three.tsl.js',
  ...[...addons,...gpuAddons].map(path=>'examples/jsm/'+path)]){
  emit('vendor/three/'+file,readFileSync('node_modules/three/'+file));
}
const rules=staticRules(browserHeaders(template,{solo,experiment:gpu}),v2.get('v2/index.html').toString(),v2.has('v2/play/index.html'));
const hash=createHash('sha256').update(rules);
// Hash both unversioned templates in place so only the final pages reach disk.
const pages=new Map([['gpu/index.html',gpu],['index.html',template]]);
for(const name of [...included,...pages.keys()].sort())hash.update(name).update(pages.get(name)??readFileSync(resolve(output,name)));
for(const name of [...v2.keys()].sort())hash.update(name).update(v2.get(name));
hash.update(worker).update(three);
const build=hash.digest('hex').slice(0,8);
const html=template.replace('<head>', '<head><meta name="build" content="'+build+'">');
emit('gpu/index.html',gpu.replace('<head>', '<head><meta name="build" content="'+build+'">'));
emit('index.html',html);emit('release.json',JSON.stringify({build,three}));
const root=dirname(output);
writeAsset(resolve(root,'index.html'),html.replace('<head>', '<head><base href="/game/">'));
// Retire the old guide workers without touching unrelated local data.
mkdirSync(resolve(root,'v2'),{recursive:true});
writeAsset(resolve(root,'_headers'),rules);
writeAsset(resolve(root,'sw.js'),worker);
writeAsset(resolve(root,'v2/sw.js'),passThrough);
for(const [name,data] of v2){
  const file=resolve(root,name);
  mkdirSync(dirname(file),{recursive:true});
  writeAsset(file,name.endsWith('.html')?data.toString().replace('<head>', '<head><meta name="build" content="'+build+'">'):data);
}
const expected=new Set(['_headers','index.html','v2/index.html','sw.js','v2/sw.js',...v2.keys(),...[...included].map(n=>'game/'+n)]);
const retired=retiredSplashes('v2/');
retired.set('game/mark.svg',['ecbe7ce43a7a6d2230e7450f283a9248d48d26f11296152458b6b206303fcb6c']);
// Recognize exact copies from older local builds. Keep them outside the site.
retired.set('game/shrimpin.svg',['c44828672254a5fdeca5373b1ed1c639e51b218e0701d18788b30d58955267eb']);
retired.set('v2/shrimpin.svg',['115170a64ab66eab3e77ff40b53c3c871ac864db2eabd814bf15cdee3eb18429']);
for(const dir of ['game/finder/','v2/type/']){
  retired.set(dir+'anton.woff2',['23aab0b2692a0c89eb7997d3c7cf5bda41276d6cd4ab6cc0edc3edfcece32b09']);
  retired.set(dir+'anton-OFL.txt',['9267baca92b7a7ce9db6dd9e6cc32c9fe3ddf1ac96e421d5f87c5746b9089d6a']);
}
retired.set('v2/type/dmsans.woff2',['468d56b6b25b05b70190b6c233d773f6f1770e8579827ce022a57f03fa8002fb']);
retired.set('v2/type/dmsans-OFL.txt',['7ec15e79c59bc14b86436a17e5eb7926b46cbcaeb08e1a7e6c110b415e6eb2a2']);
const preserve=preserveRetired(root,retired);
for(const entry of readdirSync(root,{recursive:true,withFileTypes:true})){
  if(entry.isDirectory())continue;
  const name=relative(root,resolve(entry.parentPath,entry.name));
  if(!expected.has(name)&&preserve(name,entry))continue;
  if(!expected.has(name)||!entry.isFile())throw Error('Review unexpected file in site build '+name);
  const bytes=readFileSync(resolve(root,name));
  verifySharedFile(name,bytes);
  if(solo)verifySoloFile(name,bytes,{isolated:true});
}
console.log('Release',build,'·',expected.size,'public files ready at',root);
