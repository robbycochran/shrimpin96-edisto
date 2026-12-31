import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {creditPaths,freshPaths,staticRules,v2Headers} from '../netlify/browser-headers.mjs';
import {recordings,menuTracks,markAudio} from './recordings.mjs';
import {verifySoloFile} from './solo-audit.mjs';
import {coverWords,coverFile} from '../previews/first-light/windows-ink.js';

// The cover uses a fixed set of menu assets. Never publish the surrounding reference material.
export const menuFiles=[
  'index.html','fresh.html','credits.html','credits.css','windows.js','windows-ink.js','windows.css','magazine.js','paper-cuts.js',...(recordings?menuTracks:[]),
  ...['landing','title','loadout','lowcountry','wake'].map(k=>'windows/'+k+'.webp'),
  ...['night','morning'].flatMap(k=>['tall','wide'].map(shape=>`daybreak/${k}-${shape}.webp`)),
  'icons/play.svg','icons/wheel.webp',...Object.keys(coverWords).flatMap(word=>['icons','words'].map(kind=>coverFile(kind,word))),
  'type/speaker.woff2','labels.js','plan.js','first-film.js','boats.png'
];

// The recorded film, where this checkout has one. See scripts/record-film.mjs.
function filmFiles(folder='previews/first-light/film/'){
  if(!existsSync(folder+'film.js'))return [];
  const {version}=JSON.parse(readFileSync(folder+'film.js','utf8').replace('export default ',''));
  return ['film.js',version+'/upright.mp4',version+'/sideways.mp4'];
}

// Every entry is local, including old online bookmarks.
export function startPath(query){
  if(query.has('benchmark'))return '/v2/water/index.html';
  if(query.has('solo')&&['nightwatch','whimbrels','rocket'].some(name=>query.has(name)))return '/v2/water/index.html';
  return '/v2/';
}
export const shortcut=(solo=true)=>`<script id="uiRoute">{
  const path=(${startPath})(new URLSearchParams(location.search),${solo});
  location.replace(path+location.search+location.hash);
}</script>`;

// The published / and /game/ only forward old links to the cover. The import
// map stays because the script policy of a release is read from this page.
export function doorway(template,{solo=true}={}){
  const keep=template.match(/<(?:meta (?:charset|name="(?:renderer|viewport|theme-color)")|link rel="(?:manifest|icon|apple-touch-icon)")[^>]*>/g);
  const [title]=template.match(/<title>.*?<\/title>/),[map]=template.match(/<script type="importmap">[\s\S]*?<\/script>/);
  const home=solo?'/v2/':'/v2/play/';
  return ['<!doctype html>','<html lang="en">','<head>',...keep,title+shortcut(solo),map,'</head>',
    `<body bgcolor="#102e39"><noscript><a href="${home}">Play Shrimpin’ ’96</a></noscript></body>`,'</html>',''].join('\n');
}

// Replays and phone timings drive the helm that players see, without the
// cover. Archives from before V2 only have the page at /game/.
export const helmPage='/v2/water/index.html';
export const replayPage=root=>existsSync(join(root,helmPage))?helmPage:'/game/index.html';

export function makeV2(template){
  const files=new Map();
  function add(name,data){
    verifySoloFile(name,data);
    files.set('v2/'+name,data);
  }
  for(const name of menuFiles){
    const bytes=readFileSync(join('previews/first-light',name));
    add(name,name==='index.html'?markAudio(bytes.toString()):name==='magazine.js'?bytes.toString().replace('./water/vendor/','/game/vendor/'):bytes);
  }
  for(const name of ['sounder.css','grip.webp','quadrant.svg'])add(name,readFileSync('game/'+name));
  const styles=['unit','waypoints','finder','pages','notices','radio','missions','launch','cooler','cards'].map(name=>readFileSync('game/finder/'+name+'.css','utf8'));
  add('finder.css',styles.join('\n'));
  for(const name of ['hand-mic.webp','truck-wheel.webp','truck-grip.webp'])add(name,readFileSync('game/finder/'+name));
  for(const name of ['logo-lettering.js','letter-show.js'])add(name,readFileSync('game/'+name));
  add('dock-192.png',readFileSync('game/dock-192.png'));
  add('first-light.webp',readFileSync('game/decals/first-light.webp'));
  add('panel.woff2',readFileSync('game/finder/panel.woff2'));
  // Two pairs of HTML wrappers share every asset, module and shader.
  // Different document paths let the server lock solo out of the radio
  // even when somebody edits the query string in an old bookmark.
  // Let boot.js import main.js once per navigation. WebKit can retain a
  // failed modulepreload across Retry. Chrome can refetch a failed eager
  // script in the same document before the player even taps the button.
  const water=markAudio(template).replace('<html lang="en">','<html lang="en" data-ui="v2">')
    .replace('<head>','<head><base href="/game/">')
    .replace('</head>','<meta name="helm" content="sounder"><link rel="modulepreload" href="gpu/panel.js"><link rel="stylesheet" href="/v2/sounder.css"><link rel="stylesheet" href="/v2/finder.css"></head>');
  add('water/index.html',water);
  const film=recordings?filmFiles():[];
  for(const name of film)add('film/'+name,readFileSync('previews/first-light/film/'+name));
  if(film.length)add('index.html',files.get('v2/index.html').toString().replace('<div id="early"','<div id="early" data-film'));
  const cover=files.get('v2/index.html').toString();
  // If the menu script itself fails, recovery must still work and must
  // never turn a private bookmark into an automatic room join.
  // Escape a broken Auto launch as well as a broken menu.
  const escape='/v2/water/index.html?solo&amp;renderer=webgl2';
  const recovery=cover.replace('id="reload">Retry</button>',`id="reload">Retry</button> · <a href="${escape}">Open helm solo</a>`);
  add('index.html',recovery);
  return files;
}

// Historical builds have a retired guide redirect at v2/index.html.
export function releaseRules(headers,root){
  const inner=join(root,'v2/water/index.html');
  return staticRules(headers,existsSync(inner)?readFileSync(join(root,'v2/index.html'),'utf8'):undefined,
    existsSync(join(root,'v2/play/index.html')));
}

// Serve the same document policies in the intercepted browser and in
// the loopback rollback test with its real browser cache.
export function documentHeaders(headers,root){
  const cover=join(root,'v2/index.html');
  const variants=existsSync(join(root,'v2/water/index.html'))&&v2Headers(headers,readFileSync(cover,'utf8'));
  return path=>{
    if(!variants||!path.startsWith('/v2/'))return headers;
    if(variants.fresh&&freshPaths.includes(path))return variants.fresh;
    if(variants.credits&&creditPaths.includes(path))return variants.credits;
    if(path.startsWith('/v2/play/water/'))return variants.fleet;
    if(path.startsWith('/v2/play/'))return variants.play;
    return path.startsWith('/v2/water/')?variants.water:variants.menu;
  };
}
