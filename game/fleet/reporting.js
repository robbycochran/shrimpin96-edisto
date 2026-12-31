// One replaceable snapshot per open page. There is no offline spool,
// persistent identifier or request to read back the owner's data.
import {firstEvent,snapshot,validSnapshot,limit} from './play-report.js';
import {isIssue} from '../journal.js';
import {retryTime} from './services.js';
import {missionLog,tripCode} from '../missions/mission-report.js';
import {play} from './estuary.js';

// Flush cadence and backoff bounds (milliseconds).
const HEARTBEAT_MS=60000;
const INITIAL_DELAY_READY_MS=350;
const INITIAL_DELAY_BOOT_MS=3500;
const REQUEST_TIMEOUT_MS=12000;
const BUSY_RETRY_MS=1500;
const INITIAL_BACKOFF_MS=10000;
const MAX_BACKOFF_MS=300000;
const MAX_INFLIGHT_NORMAL=1;
const MAX_INFLIGHT_URGENT=3;

const MISSION_MIN_DELAY_MS=350;
const MISSION_GAP_MS=5000;
const PROMPT_MIN_DELAY_MS=90;
const PROMPT_GAP_MS=1200;
const MILESTONE_MIN_DELAY_MS=750;
const MILESTONE_GAP_MS=10000;

const URGENT_EVENTS=new Set(['close','background','retry']);
const PROMPT_EVENTS=new Set(['restored','ready','resume','connection']);
const MILESTONE_EVENTS=new Set(['catch','sold','full','blast','rescue']);

export function reporting(log,{
  form,allowed,send=fetch,now=Date.now,uuid=()=>crypto.randomUUID(),
  later=setTimeout,cancel=clearTimeout,budget={remaining:3},
}){
  let active=true,current,id,first,sequence,timer,deadline,backoff=0,retryAt=0,last=0;
  const requests=new Map();
  let missions,code;

  function stop(){
    active=false;
    cancel(timer);
    for(const [controller,watchdog] of requests){
      cancel(watchdog);
      controller.abort();
    }
    requests.clear();
  }

  function restart(){
    current=log.current;
    id=uuid();
    first={};
    sequence=0;
    const session=current;
    code=undefined;
    missions=missionLog({
      enabled:()=>active&&log.current===session&&allowed(),
      changed(){
        plan(Math.max(MISSION_MIN_DELAY_MS,last+MISSION_GAP_MS-now()));
        return code;
      },
    });
    tripCode(id).then(value=>{
      if(active&&current===session)code=value;
    }).catch(()=>{});
    for(const entry of current.log)firstEvent(first,entry);
  }

  function mission(run,retry,hp){
    if(!active)return;
    if(current!==log.current)restart();
    return missions.start(run,retry,hp);
  }

  function plan(ms){
    if(!active)return;
    const when=Math.max(now()+ms,retryAt);
    if(timer!=null&&when>=deadline)return;
    cancel(timer);
    deadline=when;
    timer=later(()=>{
      timer=null;
      void flush();
    },Math.max(0,when-now()));
  }

  async function flush(urgent=false){
    if(!active||!allowed()){stop();return}
    if(now()<retryAt){plan(retryAt-now());return}
    if(requests.size>=(urgent?MAX_INFLIGHT_URGENT:MAX_INFLIGHT_NORMAL)){
      plan(BUSY_RETRY_MS);
      return;
    }

    cancel(timer);
    timer=null;
    const controller=new AbortController();
    const watchdog=later(()=>controller.abort(),REQUEST_TIMEOUT_MS);
    requests.set(controller,watchdog);

    let serial,session;
    try{
      log.checkpoint();
      if(log.current!==current)restart();
      session=id;
      serial=++sequence;
      const report=snapshot(current,{id,seq:serial,form,first});
      missions.attach(report,limit);
      const body=JSON.stringify(report);
      if(!validSnapshot(report)||body.length>limit){stop();return}

      last=now();
      const result=await send(play,{
        method:'POST',
        credentials:'omit',
        redirect:'error',
        headers:{'Content-Type':'application/json'},
        signal:controller.signal,
        keepalive:true,
        body,
      });
      if(!active||id!==session||serial!==sequence)return;
      if(result.ok){
        backoff=retryAt=0;
      }else if(result.status===429){
        retryAt=retryTime(result.headers.get('retry-after'),now());
      }else if(result.status>=400&&result.status<500){
        stop();
        return;
      }else{
        throw Error();
      }
    }catch{
      if(!active||id!==session||serial!==sequence)return;
      backoff=backoff?Math.min(MAX_BACKOFF_MS,backoff*2):INITIAL_BACKOFF_MS;
      retryAt=now()+backoff;
    }finally{
      cancel(watchdog);
      requests.delete(controller);
    }

    if(active&&current.status==='open')plan(retryAt?retryAt-now():HEARTBEAT_MS);
  }

  // Only three issue-triggered sends per page, even after turning sharing
  // off and on. Ordinary heartbeats still carry the latest counters.
  function incident(){
    if(budget.remaining<=0)return;
    budget.remaining--;
    if(current.status==='failed')void flush(true);
    else plan(Math.max(PROMPT_MIN_DELAY_MS,last+PROMPT_GAP_MS-now()));
  }

  function note(item){
    if(!active)return;
    if(current!==log.current)restart();
    firstEvent(first,item);
    const [,kind]=item;
    if(isIssue(kind)){
      incident();
    }else if(URGENT_EVENTS.has(kind)){
      // A tab can disappear before an ordinary fetch resolves. Later sequence
      // numbers win on the server even if the earlier write finishes last.
      void flush(true);
    }else if(PROMPT_EVENTS.has(kind)){
      plan(Math.max(PROMPT_MIN_DELAY_MS,last+PROMPT_GAP_MS-now()));
    }else if(MILESTONE_EVENTS.has(kind)){
      plan(Math.max(MILESTONE_MIN_DELAY_MS,last+MILESTONE_GAP_MS-now()));
    }
  }

  restart();
  if(current.status==='failed')incident();
  else plan(current.startup?INITIAL_DELAY_READY_MS:INITIAL_DELAY_BOOT_MS);

  return {
    note,
    stop,
    mission,
    get code(){return active&&current===log.current&&allowed()?code:undefined},
  };
}
