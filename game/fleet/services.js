import {url,productionOrigin,landing} from './estuary.js';
import {recall,remember} from '../platform.js';

// The solo artifact ships an empty endpoint. A host or query parameter
// can only narrow the policy chosen at build time.
// The live playtest is the only hosted origin with managed admission.
// A preview or an explicit solo trip cannot be upgraded with ?online.
// Loopback previews join only by choice or for the isolated browser tests.
export function servicesFor({hostname='',origin,search='',pathname=''}={},fleetFrame=false){
  const params=new URLSearchParams(search);
  // The shortcut can begin navigation before the previous page stops.
  const inPlay=pathname.startsWith('/v2/play/water/')&&fleetFrame&&params.has('paper');
  const managed=origin===productionOrigin&&!params.has('solo');
  // Timed drives never enter a room or report play. The explicit submit
  // button follows the same host and solo policy as ordinary feedback.
  if(url&&params.has('benchmark'))return {fleet:false,managed:false,autoJoin:false,alerts:false,feedback:managed,reporting:false};
  if(!url||(pathname.startsWith('/v2/')&&!inPlay)||params.get('ui')==='v2')
    return {fleet:false,managed:false,autoJoin:false,alerts:false,feedback:false,reporting:false};
  const local=hostname==='127.0.0.1'||hostname==='localhost'||hostname==='[::1]';
  const fleet=!params.has('solo')&&(local||managed);
  return {
    fleet,managed,autoJoin:managed||(fleet&&params.has('online')),
    alerts:managed,feedback:managed,reporting:managed
  };
}
export const services=servicesFor(globalThis.location,!!globalThis.frameElement?.hasAttribute('data-fleet'));

// The cover can plan a solo trip after it has loaded the fleet game. Loading
// the game a second time for that filled a phone's memory. This page changes
// over instead, before its boat has left. Read `services` when it's needed,
// and use onServices for anything already running.
const hosted={...services},watchers=[];
export const onServices=changed=>{watchers.push(changed)};
export function sailAlone(on){
  Object.assign(services,hosted,on&&{fleet:false,managed:false,autoJoin:false,alerts:false,reporting:false});
  // A graphics restart loads this address again, and must come back the same.
  const here=new URL(location.href);
  if(on)here.searchParams.set('solo','');else here.searchParams.delete('solo');
  history.replaceState(history.state,'',here);
  for(const changed of watchers)changed();
}

// Retry-After may be a delay in seconds or an HTTP date. Keep an explicit
// upper limit on the UI timer. Reopening the radio never retries by itself.
export function retryTime(header,now=Date.now()){
  const value=header?.trim()||'';
  const until=/^\d+$/.test(value)?now+Number(value)*1000:Date.parse(value);
  return Math.min(now+86400000,Number.isFinite(until)&&until>now?until:now+60000);
}

// Compiling shaders can freeze the page for longer than a request may take.
// The timer then fires before a reply that is already here. When it wakes
// late, give the request its full time again.
export function deadline(ms){
  const controller=new AbortController();
  let timer;
  (function wait(){
    const due=performance.now()+ms;
    timer=setTimeout(()=>performance.now()-due>1000?wait():controller.abort(),ms);
  })();
  return {signal:controller.signal,clear:()=>clearTimeout(timer)};
}

// One id for this device, shared by joining the fleet and by join alerts.
let id;
function device(){
  if(!id)id=recall('edisto-device')||crypto.randomUUID();
  remember('edisto-device',id);return id;
}
export async function post(action,fields={}){
  const res=await fetch(landing,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,device:device(),...fields}),signal:deadline(5000).signal});
  if(!res.ok){
    /** @type {Error & {closed?:boolean,retry?:number}} */
    const error=Error('Landing unavailable');
    // The deploy closed the fleet on purpose. Not an outage to retry.
    if(res.status===503)error.closed=(await res.json().catch(()=>null))?.closed===true;
    if(res.status===429||res.headers.has('Retry-After'))error.retry=retryTime(res.headers.get('Retry-After'));
    throw error;
  }
  return res.json();
}

// Only the local preview uses a direct admission. Never replace a denied
// or failed managed join with a second request to the database.
export function admission(ticket,pose,localJoin){
  if(!services.fleet)return null;
  return services.managed?post('join',{ticket,pose}):localJoin();
}
