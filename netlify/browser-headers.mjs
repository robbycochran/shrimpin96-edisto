// Shared by the local preview, the release builder and the landing function.
// A site permission never starts capture. The mic stays off until tapped.
import {createHash} from 'node:crypto';


const permissions=mic=>'camera=(), geolocation=(), microphone=('+mic+'), fullscreen=(self), payment=()';
export const protections={
  'X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'DENY',
  'Referrer-Policy':'no-referrer',
  'Permissions-Policy':permissions('')
};

export const apiHeaders={...protections,'Cache-Control':'no-store',
  'Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'"};

function hash(source){
  return "'sha256-"+createHash('sha256').update(source.replace(/\r\n?/g,'\n')).digest('base64')+"'";
}
function mapHash(html){
  // Hash the bytes between the tags after resolving Three's deployed path.
  // Both play entries share one map. The graphics test has a separate one.
  const maps=[...html.matchAll(/<script type="importmap">([\s\S]*?)<\/script>/g)];
  if(maps.length!==1)throw Error('Expected one inline import map');
  return hash(maps[0][1]);
}

export function browserHeaders(html,{experiment}={}){
  const hashes=experiment?[mapHash(html),mapHash(experiment)]:[mapHash(html)];
  const route=html.match(/<script id="uiRoute">([\s\S]*?)<\/script>/);
  if(route)hashes.push(hash(route[1]));
  return {...protections,'Permissions-Policy':permissions(''),'Content-Security-Policy':[
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    "form-action 'self'",
    "script-src 'self' "+hashes.join(' '),
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "worker-src 'self'",
    "connect-src 'self'"
  ].join('; ')};
}

export const creditPaths=['/v2/credits','/v2/credits.html'];
export const freshPaths=['/v2/fresh','/v2/fresh.html'];
// The script in fresh.html. A test compares it, because the functions that use
// this file can't read that page.
export const freshScript="'sha256-YSO8njvdLCMDaLUHqdclKjvJpY1ChSNznEsbWBoR8Xs='";
export function v2Headers(headers,cover){
  const solo={...protections,'Permissions-Policy':permissions('')};
  const scripts=[...cover.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>hash(m[1]));
  const styles=[...cover.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m=>hash(m[1]));
  const policy='Content-Security-Policy';
  const menu={...solo,[policy]:[
      "default-src 'self'","base-uri 'none'","object-src 'none'","frame-ancestors 'none'",
      "frame-src 'self'","form-action 'none'","script-src 'self' "+scripts.join(' '),
      "style-src 'self' "+styles.join(' '),"img-src 'self' data: blob:",
      // The recorded intro, which the page fetches before it plays.
      ...cover.includes('id="early"')?["media-src 'self' blob:"]:[]
    ].join('; ')};
  const fleet={...headers,'X-Frame-Options':'SAMEORIGIN',[policy]:headers[policy]
    .replace("frame-ancestors 'none'","frame-ancestors 'self'")};
  return {
    menu, fleet,
    // Older releases have no credits page. Keep their header manifests
    // byte-for-byte identical when a rollback trial reconstructs them.
    credits:cover.includes('id="creditsPage"')?{
      ...solo,'X-Frame-Options':'SAMEORIGIN',[policy]:[
        "default-src 'none'","base-uri 'none'","form-action 'none'","frame-ancestors 'self'",
        "style-src 'self'","font-src 'self'","img-src 'self'"
      ].join('; ')
    }:null,
    // Safari starts a new process on the way into this page and out of it.
    fresh:cover.includes('/v2/fresh.html#')?{
      ...solo,'Cross-Origin-Opener-Policy':'same-origin',
      [policy]:"default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; script-src "+freshScript
    }:null,
    play:{...menu,'Permissions-Policy':headers['Permissions-Policy'],
      [policy]:menu[policy].replace("base-uri 'none'","base-uri 'self'")},
    water:{...fleet,'Permissions-Policy':permissions(''),
      [policy]:fleet[policy].replace(/connect-src [^;]+/,"connect-src 'self'")}
  };
}

export function staticRules(headers,cover,hasPlay=false){
  const block=(path,values)=>[path,...Object.entries(values).map(([key,value])=>'  '+key+': '+value)];
  const manifest=['/game/dock.webmanifest','  Content-Type: application/manifest+json',''];
  if(!cover)return [...block('/*',headers),...manifest].join('\n');
  const {menu,water,play,fleet,credits,fresh}=v2Headers(headers,cover);
  const common={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
  const paths=(urls,values)=>urls.flatMap(path=>block(path,Object.fromEntries(
    Object.entries(values).filter(([key])=>!Object.hasOwn(common,key)))));
  return [
    ...block('/*',common),
    ...paths(['/','/index','/index.html','/game/*','/sw.js'],headers),
    ...paths(['/v2','/v2/','/v2/index','/v2/index.html'],menu),
    ...credits?paths(creditPaths,credits):[],
    ...fresh?paths(freshPaths,fresh):[],
    ...paths(['/v2/water/*'],water),
    ...hasPlay?paths(['/v2/play','/v2/play/','/v2/play/index','/v2/play/index.html'],play):[],
    ...hasPlay?paths(['/v2/play/water/*'],fleet):[],
    ...manifest
  ].join('\n');
}
