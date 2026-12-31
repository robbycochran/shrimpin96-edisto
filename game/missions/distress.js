import {KNOTS} from '../drive.js';

// Peer-to-peer rescue protocol carried inside the public boat snapshot.
// Each skipper owns their own boat: only the disabled skipper can confirm a
// volunteer or a repair, and a fresh event id binds both ends across retries
// and seat reuse.

const WAIT_SEC=30;
const LIMIT_SEC=90;
const FRESH_MS=3.5*1000;
const ALONGSIDE_FRESH_MS=1250;
const DROP_GRACE_SEC=6;
const RECEIPT_TTL_SEC=5;
const MIN_ALONGSIDE_RANGE=3;

const MAX_EVENT_ID=4294967295;
const MAX_SEAT=8;
const DECI_SCALE=10;

const JUMP_DISTANCES=[42,32,23];
const APPROACH_DISTANCES=[9,10,8];
const APPROACH_RAYS=16;
const MIN_CLEARANCE=9;
const CORRIDOR_START=7;
const CORRIDOR_STEP=2;
const POT_EXTRA_TAIL=4;
const POT_BUFFER_SQ=4.5**2;

export const REACH=16;
export const IDLE=5/KNOTS;
export const CLEAR=4;

const isEventId=n=>Number.isSafeInteger(n)&&n>0&&n<=MAX_EVENT_ID;
const isSeat=n=>Number.isInteger(n)&&n>0&&n<=MAX_SEAT;
const inIntRange=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const nextNonce=()=>crypto.getRandomValues(new Uint32Array(1))[0]||1;
const toDeciseconds=seconds=>Math.max(0,Math.floor(DECI_SCALE*seconds));
const isReadySignal=signal=>signal?.kind==='ready'||signal?.kind==='saved';
const matchesHandshake=(party,signal)=>
  signal?.key===party.key&&signal.other===party.other&&signal.reply===party.reply;

export const range=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const rangeText=m=>m>=1000?(m*.001).toFixed(1)+' km':Math.round(m)+' m';

// ---------------------------------------------------------------------------
// Wire signal decoding & freshness
// ---------------------------------------------------------------------------

// Older clients ignore this optional tail of the snapshot. Reject unknown or
// malformed variants without dropping an otherwise valid boat or its radio.
export function readSignal(data){
  if(!Array.isArray(data))return;
  const [kind,key,other,reply,age,left,progress,side]=data;
  if(kind==='ready'&&data.length===1)return {kind};
  if(!isEventId(key))return;
  if(kind==='sos'&&data.length===8&&
    inIntRange(age,0,LIMIT_SEC*DECI_SCALE)&&
    inIntRange(left,0,LIMIT_SEC*DECI_SCALE)&&
    inIntRange(progress,0,CLEAR*DECI_SCALE)&&
    (side===1||side===-1)&&
    ((isSeat(other)&&isEventId(reply))||(other===0&&reply===0&&progress===0))){
    return {kind,key,other,reply,age:age/DECI_SCALE,left:left/DECI_SCALE,progress:progress/DECI_SCALE,side};
  }
  if(!isSeat(other)||!isEventId(reply))return;
  if(kind==='help'&&data.length===5&&typeof age==='boolean'){
    return {kind,key,other,reply,working:age};
  }
  if(kind==='saved'&&data.length===4)return {kind,key,other,reply};
}

export function liveSignal(peer,now=performance.now()){
  if(!Number.isFinite(peer?.seen)||now-peer.seen>FRESH_MS)return;
  return peer.target.signal;
}

export function isCall(peer,now){
  return liveSignal(peer,now)?.kind==='sos';
}

// ---------------------------------------------------------------------------
// Rendezvous approach solver
// ---------------------------------------------------------------------------

// Find a clear approach corridor for the final metres. Chart jump stops
// outside the rescue radius; assisted helm finishes alongside the casualty.
export function rendezvous(target,clearance,pots,jump,from){
  const {x,z,yaw}=target;
  const bearing=from&&!jump?Math.atan2(x-from.x,from.z-z):yaw;
  for(const dist of jump?JUMP_DISTANCES:APPROACH_DISTANCES){
    for(let i=0;i<APPROACH_RAYS;i++){
      const angle=bearing+(i%2?-1:1)*Math.ceil(i*.5)*Math.PI/8;
      const u=Math.sin(angle),v=-Math.cos(angle);
      const pos={x:x-u*dist,z:z-v*dist,yaw:angle};
      if(clearance(pos.x,pos.z)<MIN_CLEARANCE)continue;

      let clear=true;
      for(let t=CORRIDOR_START;t<dist;t+=CORRIDOR_STEP){
        if(clearance(x-t*u,z-t*v)<MIN_CLEARANCE){clear=false;break}
      }
      if(!clear)continue;

      // Stop clear of intact crab pots along the corridor. A pot already cut
      // by the other skipper can still be intact in our local simulation.
      const fouled=pots.some(pot=>{
        if(pot.cut)return false;
        const t=Math.max(CORRIDOR_START,Math.min(dist+POT_EXTRA_TAIL,(x-pot.x)*u+(z-pot.z)*v));
        return (x-pot.x-t*u)**2+(z-pot.z-t*v)**2<POT_BUFFER_SQ;
      });
      if(fouled)continue;
      return pos;
    }
  }
}

// ---------------------------------------------------------------------------
// Peer-to-peer rescue state machine
// ---------------------------------------------------------------------------

// The local game clock freezes on the pause screen; network freshness uses
// monotonic real time so a stale snapshot cannot finish a rescue.
export class Distress {
  constructor(boat,random=nextNonce){
    this.boat=boat;
    this.random=random;
    this.reset();
  }

  reset(){
    this.call=this.aid=this.receipt=null;
    this.skip=new Map();
  }

  get live(){return this.room?.state==='live'||this.room?.state==='retrying'}
  get seat(){return this.room?.seat||0}
  get peers(){return this.room?.peers}
  peer(seat){return this.live?this.peers.get(seat):undefined}

  wire(paused){
    const {call,aid,receipt}=this;
    if(call){
      return [
        'sos',call.key,call.other,call.reply,
        toDeciseconds(call.elapsed),
        toDeciseconds(call.limit-call.elapsed),
        toDeciseconds(call.progress),
        call.side,
      ];
    }
    if(aid)return ['help',aid.key,aid.to,aid.reply,!paused];
    if(receipt)return ['saved',receipt.key,receipt.other,receipt.reply];
    return this.boat.disabled?null:['ready'];
  }

  fire(side,now){
    this.reset();
    if(!this.live||!this._hasReadyPeer(now))return false;
    this.call={key:this.random(),side,other:0,reply:0,elapsed:0,limit:WAIT_SEC,progress:0};
    return true;
  }

  available(peer,now){
    const signal=liveSignal(peer,now);
    return !!(this.live&&signal?.kind==='sos'&&!signal.other&&signal.left>0&&!this.boat.disabled);
  }

  nearest(now){
    if(!this.live||this.boat.disabled)return;
    let pick;
    let bestDist=Infinity;
    for(const peer of this.peers.values()){
      if(!this.available(peer,now)||this.skip.get(peer.seat)===peer.target.signal.key)continue;
      const dist=range(this.boat,peer.target);
      if(dist<bestDist){bestDist=dist;pick=peer}
    }
    return pick;
  }

  volunteer(peer,now){
    if(this.aid||!this.available(peer,now))return false;
    this.receipt=null;
    this.aid={key:peer.target.signal.key,to:peer.seat,other:this.seat,reply:this.random(),confirmed:false};
    return true;
  }

  dismiss(peer){
    if(this.aid)this.skip.set(this.aid.to,this.aid.key);
    else if(isCall(peer))this.skip.set(peer.seat,peer.target.signal.key);
    this.aid=null;
  }

  // A stale, busy, or departing helper releases the slot. The original
  // deadline can only be extended once and can never exceed LIMIT_SEC.
  advance(dt,now=performance.now()){
    if(this.receipt&&(this.receipt.ttl-=dt)<=0)this.receipt=null;
    if(this.aid)return this._advanceAid(now);
    if(this.call)return this._advanceCall(dt,now);
  }

  _hasReadyPeer(now){
    for(const peer of this.peers.values()){
      if(isReadySignal(liveSignal(peer,now)))return true;
    }
    return false;
  }

  _advanceAid(now){
    const {aid}=this;
    const peer=this.peer(aid.to);
    const signal=liveSignal(peer,now);
    if(this.seat===aid.other&&signal?.kind==='saved'&&matchesHandshake(aid,signal)){
      this.aid=null;
      return {saved:peer};
    }
    if(this.seat!==aid.other||this.boat.disabled||signal?.kind!=='sos'||signal.key!==aid.key||
      (signal.other&&!matchesHandshake(aid,signal))||(aid.confirmed&&!signal.other)){
      this.aid=null;
      return {ended:true};
    }
    if(matchesHandshake(aid,signal))aid.confirmed=true;
  }

  _advanceCall(dt,now){
    const {call}=this;
    call.elapsed+=dt;

    const isHelperCandidate=peer=>{
      const signal=liveSignal(peer,now);
      return signal?.kind==='help'&&signal.key===call.key&&signal.other===this.seat&&!peer.target.active;
    };

    let helper=this.peer(call.other);
    if(call.other&&(!isHelperCandidate(helper)||helper.target.signal.reply!==call.reply)){
      helper=null;
      call.other=call.reply=call.progress=0;
      call.limit=Math.min(LIMIT_SEC,Math.max(WAIT_SEC,call.elapsed+DROP_GRACE_SEC));
    }

    if(!helper&&this.live){
      // Tie-break simultaneous answers by distance and then berth seat number.
      let bestDist=Infinity;
      for(const peer of this.peers.values()){
        if(!isHelperCandidate(peer))continue;
        const dist=range(this.boat,peer.target);
        if(!helper||dist<bestDist||(dist===bestDist&&peer.seat<helper.seat)){
          helper=peer;
          bestDist=dist;
        }
      }
      if(helper){
        call.other=helper.seat;
        call.reply=helper.target.signal.reply;
        call.limit=LIMIT_SEC;
      }
    }

    if(helper){
      const target=helper.target;
      const dist=range(this.boat,target);
      const alongside=dist>=MIN_ALONGSIDE_RANGE&&dist<=REACH&&
        Math.abs(target.speed)<=IDLE&&target.signal.working&&
        now-helper.seen<=ALONGSIDE_FRESH_MS&&this.room.state==='live';
      call.progress=alongside?call.progress+dt:0;
      if(call.progress>=CLEAR){
        this.receipt={key:call.key,other:call.other,reply:call.reply,ttl:RECEIPT_TTL_SEC};
        this.call=null;
        return {rescuer:helper};
      }
    }

    if(!this.live||call.elapsed>=call.limit||(!helper&&!this._hasReadyPeer(now))){
      this.call=null;
      return {backup:true};
    }
  }
}
