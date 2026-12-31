import {aboard} from '../fishing/creel.js';
import {places,grounds} from '../pilot.js';
import {excursions} from '../sites.js';
import {pointUV} from './point.js';
import {oakClearance} from './live-oak.js';
import {soundRun} from '../channel.js';
import {recall,remember} from '../platform.js';

// Use the chart approach for the view, but point the bow west along the
// bank. Following the chart's sightline would run onto the sand.
const bank=excursions.find(p=>p.name==='Deveaux Bank');
export const starts=[
  places[0],places[1],{...places[3],name:'Bennett’s Point'},grounds[2],
  excursions.find(p=>p.name==='Dawhoo Bridge'),places[2],
  {name:'St. Helena Sound',x:soundRun[6][0],z:soundRun[6][1],yaw:1.77},
  {...bank,yaw:-Math.PI/2,lookYaw:bank.yaw,
    // The near flat dries out. At low tide use the deeper swale south
    // of the colony and head west-southwest along it.
    lowWater:{below:.34,x:bank.x,z:bank.z+555,yaw:-1.95}}
];
export function startPosition(port,seat,level=1){
  const start=starts[port],low=start.lowWater;
  const {x,z,yaw}=low&&level<low.below?low:start;
  if(seat<=1)return {x,z,yaw};
  const a=(seat-2)*Math.PI*2/7;
  return {x:x+16*Math.sin(a),z:z+16*Math.cos(a),yaw};
}

// Only the two playable trailer ramps. Use their approach water, not the
// boat's home port or a nearby chart label. Keep the B&B sale available.
export function trailerPort({x,z,speed}){
  if(Math.abs(speed)>2.5)return;
  if(oakClearance(x,z)<=20)return 0;
  const p=pointUV(x,z);
  if(p&&Math.abs(p[0]-40)<=20&&p[1]>=10&&p[1]<=68)return 2;
}

// Arcade dollars. The market is in front of the fish house and extends
// along the public dock just past the tied boats at Bennett's Point.
export function atWharf(b){
  const p=pointUV(b.x,b.z);
  return !!p&&p[0]>=-54&&p[0]<=84&&p[1]>5&&p[1]<=87;
}
export const price=count=>count*3;
const key='shrimpin96.fishhouse';
export function earnings(){
  const n=Number(recall(key));
  return Number.isSafeInteger(n)&&n>0?n:0;
}
export function forfeit(t){
  t.earnings=0;
  if(t.creel)t.creel.supper=null;
  remember(key,'0');
}
// Four times the stock cooler, about what a few good throws bring up.
const firstLoad=192;
// A scale ticket is a keepsake for this outing. Only a paid return sale
// changes the order. The bucket, quota and wallet have their own rules.
function deliver(creel,quantity,paid){
  const previous=creel.supper;
  if(!previous){
    if(creel.shrimp===quantity&&quantity<=firstLoad)creel.supper={paid,left:6,first:true};
  }else if(previous.left){
    creel.supper={paid,left:Math.max(0,previous.left-quantity),first:false};
  }
}
export function supperNote(trip){
  const ticket=trip.creel?.supper;
  if(!ticket)return '';
  if(!ticket.left)return 'Supper filled';
  const need=ticket.left-aboard(trip);
  return need>0?need+' short for supper':'Ready for B&B';
}
export function sell(b,t,supper=false){
  if(!atWharf(b)||b.disabled||Math.abs(b.speed)>2.5||t.phase!=='idle'||!t.total)return 0;
  const quantity=aboard(t),paid=price(quantity);
  t.creel?.sell();
  t.earnings=(t.earnings||0)+paid;
  remember(key,String(t.earnings));
  t.total=0;t.won=false;t.finishedAt=t.latestHaul=t.lastCatch=null;
  if(supper&&t.creel)deliver(t.creel,quantity,paid);
  return paid;
}
