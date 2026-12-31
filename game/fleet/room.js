import {encodeSnapshot,unpack} from './snapshot.js';
import {Lines} from './lines.js';
import {launch} from '../basin.js';
import {url,apikey} from './estuary.js';
import {services,admission,deadline} from './services.js';

export {unpack};

// Take one page per poll, including join retries and the final leave.
// Inspection of the encoded bytes alone never changes the next page.
export function packet(b,trip,stopped,signal,world){
  const {row,nextPole}=encodeSnapshot(b,trip,stopped,signal,world);
  if(nextPole!==undefined)trip.nextPole=nextPole;
  return row;
}
export function slip(seat,home=launch){
  // Keep berth four east of the first boost on the straight run from the ramp.
  const [dx,dz]=[[0,0],[-12,12],[-24,5],[6,19],[-32,21],[-21,19],[-4,30],[-14,31]][seat-1];
  return {...home,x:home.x+dx,z:home.z+dz};
}
// Enter the fleet once the boat is afloat. A boat taken from the film waits,
// because the fleet's shared hour and weather would replace the scene's.
export function fleetEntry(room,{fleet,underway,joining}){
  let entered=!fleet,waiting=false,begun=false;
  function enter(){
    if(underway())begun=true;
    if(entered||!underway())return;
    entered=true;waiting=false;
    if(room.online){joining();room.start()}else room.solo();
  }
  return {
    enter,
    launch(){if(underway())begun=true;if(!waiting)enter()},
    // Between a solo plan and a fleet one, until the first departure.
    alone(on){fleet=!on;entered=on;waiting=false},
    get begun(){return begun},
    keepScene(){
      begun=true;
      if(!fleet)return;
      // A skipper who already chose to go solo stays solo.
      if(entered&&(room.state==='solo'||room.state==='closed'))return;
      room.solo();
      entered=false;waiting=true;
    },
    leaveScene(){waiting=false}
  };
}
export function connect({boat,trip,stopped,status,arrive,report,distress,underway,world}){
  const peers=new Map(),lines=new Lines(trip);
  let seat=0,state='solo',ticket,version=0,timer,missed=0,wantsOnline=false;
  let lastInput=Date.now();
  const activity=()=>{lastInput=Date.now()};
  for(const event of ['keydown','pointerdown','wheel'])window.addEventListener(event,activity,{passive:true});
  let retry=0;
  function set(next){
    state=next;
    status(state,seat,peers,retry);
  }
  async function request(endpoint,body,closing=false,id=ticket){
    const limit=deadline(5200);
    try{
      const response=await fetch(endpoint,{method:'POST',headers:{apikey,'Content-Type':'application/json'},
        body:JSON.stringify({ticket_id:id,...body}),
        signal:limit.signal,keepalive:closing,referrerPolicy:'no-referrer',credentials:'omit'});
      if(!response.ok)throw Error('Radio unavailable');
      return await response.json();
    }finally{limit.clear()}
  }
  const snapshot=()=>packet(boat,trip,stopped(),distress?.(),world.wire(performance.now()));
  const rpc=action=>request(url,{action,pose:snapshot()},action==='leave');
  const signal=(channel,talking,outgoing)=>request(url.replace(/edisto$/,'vhf'),{channel,talking,outgoing},!channel);
  function stop(){
    version++;clearTimeout(timer);
    if(ticket&&seat)rpc('leave').catch(()=>{});
    ticket=null;seat=0;missed=0;peers.clear();world.leave();lines.clear();
  }
  function solo(){
    wantsOnline=false;stop();set('solo');
  }
  function start(){
    if(!services.fleet||Date.now()<retry)return;
    retry=0;
    stop();wantsOnline=true;activity();
    if(document.hidden){set('away');return}
    ticket=crypto.randomUUID();set('joining');sync(version);
  }
  async function sync(id){
    // Count inactivity from the end of a long assisted drive.
    if(Math.abs(boat.speed)>=.1)activity();
    if(Date.now()-lastInput>300000){
      solo();report('Radio','Idle · Tap Radio to rejoin');return;
    }
    const before=performance.now(),joining=!seat,attempt=ticket;
    try{
      const reply=seat?await rpc('move'):await admission(ticket,snapshot(),()=>id===version?rpc('join'):null);
      if(id!==version){
        // A player can choose solo while the first join is in flight.
        // Release an accepted late seat using its own tab ticket.
        if(joining&&Number.isInteger(reply?.seat)){
          request(url,{action:'leave',pose:snapshot()},true,attempt).catch(()=>{});
        }
        return;
      }
      if(reply==='full'){stop();set('full');return}
      if(reply==='expired'){start();return}
      if(!Number.isInteger(reply?.seat)||reply.seat<1||reply.seat>8||!Array.isArray(reply.boats))throw Error('No room');
      const now=performance.now(),seen=new Set();
      missed=0;
      const joined=!seat;
      seat=reply.seat;
      for(const row of reply.boats){
        const p=unpack(row);
        if(!p||p.seat===seat)continue;
        seen.add(p.seat);
        let b=peers.get(p.seat);
        if(!b){
          b={seat:p.seat,x:p.x,z:p.z,yaw:p.yaw,half:2.62,velocity:0};
          peers.set(p.seat,b);
        }
        b.target=p;b.received=now-Math.min((now-before)/2,210);
        b.seen=now-Math.max(0,row[1])-(now-before)/2;
      }
      for(const k of peers.keys())if(!seen.has(k))peers.delete(k);
      world.sync(seat,peers,now,now-before,underway());
      if(joined){
        // A guest can launch on the opposite tide from the local preview.
        // Apply the host clock before choosing the first berth.
        if(world.guest)world.sample(now);
        arrive(seat);
      }
      lines.sync(seat,peers,now);
      set('live');
      const working=trip.active||boat.airborne||boat.riding||[...peers.values()].some(v=>v.target.active||v.target.work?.air);
      const moving=working||boat.disabled||Math.abs(boat.speed)>.1||
        [...peers.values()].some(v=>Math.abs(v.target.speed)>.1||v.target.signal?.kind==='sos');
      const cadence=joined?90:peers.size?(working?185:moving?280:720):1200;
      timer=setTimeout(()=>sync(id),Math.max(45,cadence-(performance.now()-before)));
    }catch(error){
      if(id!==version)return;
      retry=error?.retry||0;
      // The deployment is closed for this session, including on resume.
      if(error?.closed){wantsOnline=false;stop();set('closed');return}
      if(++missed>=3||!seat){stop();set('offline');return}
      set('retrying');timer=setTimeout(()=>sync(id),800);
    }
  }
  function suspend(){
    if(!wantsOnline||!ticket)return;
    stop();set('away');
  }
  function resume(){
    if(state==='away'&&wantsOnline&&!document.hidden)start();
  }
  window.addEventListener('pagehide',suspend);
  window.addEventListener('pageshow',resume);
  document.addEventListener('visibilitychange',()=>document.hidden?suspend():resume());
  return {peers,signal,start,solo,activity,get online(){return services.autoJoin},get seat(){return seat},get state(){return state}};
}
