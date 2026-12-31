// Loopback-only preview. Keep personal reference material, credentials,
// archived prototypes and documentation outside the public file tree.
import {recordings} from './scripts/recordings.mjs';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {browserHeaders,protections,v2Headers} from './netlify/browser-headers.mjs';
import {readFile,realpath} from 'node:fs/promises';
import {existsSync,realpathSync,readFileSync} from 'node:fs';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {documentHeaders,makeV2,startPath} from './scripts/ui-v2.mjs';

const game=fileURLToPath(new URL('./game/',import.meta.url));
// A source trial can pick up another worktree on the default port even
// when main.js is identical. Keep local paths out of the HTTP response.
export const sourceTag=createHash('sha256').update(realpathSync(game)).digest('hex');
const three=fileURLToPath(new URL('./node_modules/three/',import.meta.url));
const prefix='/node_modules/three/';
let tidalGrid,cover;
const types=new Map(Object.entries({
  '.txt':'text/plain','.webmanifest':'application/manifest+json','.html':'text/html','.css':'text/css','.woff2':'font/woff2',
  '.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.m4a':'audio/mp4','.mp4':'video/mp4','.webp':'image/webp','.jpg':'image/jpeg'
}));

// WebKit probes the song and the recorded film with a two-byte request before it will play them.
// Seeking to rejoin the film after unmuting also needs byte ranges.
function send(req,res,headers,type,body){
  res.setHeader('Content-Type',type);
  res.setHeader('Cache-Control','no-store');
  if(type==='audio/mp4'||type==='video/mp4'){
    res.setHeader('Accept-Ranges','bytes');
    const size=body.length;
    const range=req.method==='GET'&&/^bytes=(\d*)-(\d*)$/i.exec(req.headers.range);
    if(range&&(range[1]||range[2])){
      const start=range[1]?Number(range[1]):Math.max(0,size-Number(range[2]));
      const end=range[1]&&range[2]?Math.min(size-1,Number(range[2])):size-1;
      if(start>end)return res.writeHead(416,{...headers,'Content-Range':'bytes */'+size}).end();
      res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);
      res.statusCode=206;
      body=body.subarray(start,end+1);
    }
    res.setHeader('Content-Length',body.length);
  }
  res.writeHead(res.statusCode,headers);
  res.end(req.method==='HEAD'?undefined:body);
}

async function serve(req,res,release,pathname,policy){
  try{
    const name=decodeURIComponent(pathname??new URL(req.url,'http://127.0.0.1').pathname);
    if(!release&&!recordings&&name.endsWith('.m4a'))throw Error();
    const vendor=!release&&name.startsWith(prefix);
    const file=name.slice(vendor?prefix.length:1)+(name.endsWith('/')?'index.html':'');
    if(!release&&name==='/loading.webp'&&['GET','HEAD'].includes(req.method)){
      const body=await (cover??=import('./scripts/loading-art.mjs').then(m=>m.loadingArt()));
      res.writeHead(200,{...protections,'Content-Type':'image/webp','Cache-Control':'no-store'});
      res.end(req.method==='HEAD'?undefined:body);
      return;
    }
    if(!release&&!vendor&&file==='tidal-grid.bin'&&['GET','HEAD'].includes(req.method)){
      const body=await (tidalGrid??=import('./scripts/current-asset.mjs').then(m=>m.currentAsset()));
      res.writeHead(200,{...protections,'Content-Type':'application/octet-stream','Cache-Control':'no-store'});
      res.end(req.method==='HEAD'?undefined:body);
      return;
    }
    const outfit=/^castaways\/(biscuit|earl|slick)(-shirt)?(\.glb(\.bin)?|-mobile\.glb\.bin)$/.test(file);
    const specimen=/^specimens\/(dolphin|gator|eagle|turtle)\.glb$/.test(file);
    const type=file==='missions.json'||release&&file==='release.json'?'application/json':
      specimen||outfit&&file.endsWith('.glb')?'model/gltf-binary':
      file==='reef/shells.bin'?'application/octet-stream':
      release&&(outfit||/^(tidal-grid|coast-(depth|bed|north|south))\.bin$/.test(file))?'application/octet-stream':types.get(extname(file));
    if(!['GET','HEAD'].includes(req.method)||!type||file.split('/').some(s=>!s||s.startsWith('.')))throw Error();
    if(vendor&&!(file.endsWith('.js')&&/^(build|examples\/jsm)\//.test(file)))throw Error();
    const root=release||(vendor?three:game);
    const path=await realpath(resolve(root,file));
    if(!path.startsWith(root)||path.includes(sep+'.',root.length-1))throw Error();
    const body=await readFile(path);
    if(!release&&file==='main.js'&&req.method==='HEAD'&&req.headers['x-shrimpin-trial']==='source'){
      res.setHeader('X-Shrimpin-Source',sourceTag);
    }
    const headers=type==='text/html'?policy??browserHeaders(body.toString()):protections;
    send(req,res,headers,type,body);
  }catch{
    res.writeHead(404).end('Not found');
  }
}

// The interactive source preview uses the same V2 wrapper as the release.
// Assemble its small cover library in memory instead of building another site.
function sourcePreview(){
  const template=readFileSync(game+'index.html','utf8');
  const files=makeV2(template);
  files.set('v2/magazine.js',files.get('v2/magazine.js').replace('/game/vendor/','/game/node_modules/'));
  const policies=v2Headers(browserHeaders(template),files.get('v2/index.html').toString());
  return (req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    const name=url.pathname;
    const entry=['/','/index.html','/game','/game/','/game/index.html'].includes(name);
    if(entry){
      const target=startPath(url.searchParams);
      res.writeHead(302,{Location:target+url.search});return res.end();
    }
    if(name==='/v2'){res.writeHead(302,{Location:'/v2/'+url.search});return res.end()}
    if(name.startsWith('/v2/')){
      const key=name.slice(1)+(name.endsWith('/')?'index.html':'');
      const body=files.get(key),type=types.get(extname(key));
      if(!body||!type||!['GET','HEAD'].includes(req.method)){res.writeHead(404);return res.end()}
      const headers=key==='v2/credits.html'?policies.credits:key==='v2/fresh.html'?policies.fresh:
        key.startsWith('v2/play/water/')?policies.fleet:
        key.startsWith('v2/water/')?policies.water:key==='v2/play/index.html'?policies.play:
        key==='v2/index.html'?policies.menu:protections;
      return send(req,res,headers,type,body);
    }
    return serve(req,res,undefined,name.startsWith('/game/')?name.slice(5):name);
  };
}
// A packaged V2 page loads its modules from /game/, like the deployed site.
function releasePreview(site,release){
  const v2=resolve(site,'v2/water/index.html');
  if(!existsSync(v2))return (req,res)=>serve(req,res,release);
  const root=realpathSync(resolve(site,'v2'))+sep;
  const headers=documentHeaders(browserHeaders(readFileSync(release+'index.html','utf8')),site);
  return (req,res)=>{
    const {pathname}=new URL(req.url,'http://127.0.0.1');
    if(pathname.startsWith('/v2/'))return serve(req,res,root,pathname.slice(3),headers(pathname));
    return serve(req,res,release,pathname.startsWith('/game/')?pathname.slice(5):pathname);
  };
}
// A phone's proxy needs another kind of server. See scripts/phone-server.mjs.
export function preview(port=4173,site,create=createServer){
  // An archived trial must load its own Three build and game modules.
  // Only its public game and v2 folders are ever mounted, even on loopback.
  let release;
  if(site){
    release=realpathSync(resolve(site,'game'))+sep;
    const {build}=JSON.parse(readFileSync(release+'release.json'));
    if(!/^[a-f0-9]{8}$/.test(build)||!readFileSync(release+'index.html','utf8').includes('name="build" content="'+build+'"'))
      throw Error('Release ID does not match the game');
  }
  return create(release?releasePreview(site,release):sourcePreview()).listen(port,'127.0.0.1');
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const server=preview(Number(process.env.PORT||4173));
  server.once('listening',()=>console.log('Shrimpin’ ’96  http://127.0.0.1:'+server.address().port+'/'));
}
