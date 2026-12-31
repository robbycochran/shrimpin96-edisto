import {url,apikey,productionHost,productionOrigin} from '../game/fleet/estuary.js';

// Inspect every emitted file, even after a module is renamed or split.
// Errors should identify the offending file without printing its contents.
if([url,apikey,productionHost,productionOrigin].some(value=>value!=='')){
  throw Error('Standalone mode requires empty service configuration');
}
// Only a complete solo package also rejects the fleet entry.
export function verifySoloFile(name,bytes,{isolated=false}={}){
  if(/\.(?:html|js|json|css|webmanifest)$|_headers$/.test(name)&&/(?:\.supabase\.co\b|sb_(?:publishable|secret)_)/i.test(bytes)){
    throw Error('Playtest configuration in static solo file '+name);
  }
  if(!isolated)return;
  if(name.startsWith('v2/play/')||name.endsWith('.html')&&/<iframe\b[^>]*\sdata-fleet(?:[\s=>])/i.test(bytes)){
    throw Error('Fleet entry in static solo file '+name);
  }
}
