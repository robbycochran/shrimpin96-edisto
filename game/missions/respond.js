import {Distress,REACH,IDLE,CLEAR,isCall,range,rangeText,rendezvous} from './distress.js';
import {angle,clamp,damp} from '../math.js';
import {el,toast} from '../hud.js';

const put=(node,s)=>{if(node.textContent!==s)node.textContent=s};

// A distant rescue uses the same jump and assisted helm as the chart.
// A jump deliberately leaves the final approach to the player.
export function responseDesk(boat,traffic,audio,{prepare,steer,cancel,steering}){
  const calls=traffic.calls=new Distress(boat);
  const card=el('aidCard'),action=el('aidAction'),exit=el('aidCancel');
  const arrow=el('aidArrow'),heading=el('aidTitle'),detail=el('aidDetail');
  let shown=null,mode=null;
  const heard=new Map();
  function answer(peer,reject){
    if(!calls.available(peer)||!prepare(reject))return false;
    return calls.volunteer(peer);
  }
  function go(peer,jump,reject){
    if(!isCall(peer)||(!calls.aid&&!calls.available(peer)))return false;
    if(!calls.aid&&!answer(peer,reject))return false;
    const a=calls.aid;
    if(a.key!==peer.target.signal.key||a.to!==peer.seat)return false;
    // A chart tap can both volunteer and request a trip. Wait for the
    // caller to choose us before moving the boat in a close race.
    if(!a.confirmed){a.request=jump;return true}
    const target=rendezvous(peer.target,boat.clearance,traffic.pots.all,jump,boat);
    if(!target){
      const explain=reject??toast;
      explain('No clear approach · steer alongside','prompt');
      return false;
    }
    return steer({...target,name:'SOS · '+peer.target.badge.name,rescue:peer.target.signal.key},jump,reject);
  }
  function act(){
    if(!shown||!isCall(shown)||card.hidden)return;
    if(mode==='answer')answer(shown);
    else if(mode==='helm')cancel();
    else if(mode==='jump'||mode==='approach')go(shown,mode==='jump');
  }
  action.onclick=act;
  exit.onclick=()=>{
    calls.dismiss(shown);cancel();hide();
  };
  function hide(){
    card.hidden=true;shown=null;mode=null;
  }
  function reset(){
    hide();heard.clear();framing=lastKey=0;
  }
  function update(result){
    if(result?.ended||result?.saved){
      cancel();hide();
      if(result.saved){
        audio.chirp();
        toast('Rescue complete · '+result.saved.target.badge.name+' back under power','result');
      }else toast('Rescue call closed');
    }
    const a=calls.aid;
    const peer=a?calls.peer(a.to):calls.nearest();
    if(boat.disabled||!isCall(peer)){
      if(shown)hide();
      return;
    }
    const target=peer.target,s=target.signal;
    if(a?.confirmed&&a.request!==undefined){
      const jump=a.request;a.request=undefined;
      go(peer,jump);
    }
    if(!a&&heard.get(peer.seat)!==s.key){heard.set(peer.seat,s.key);audio.chirp()}
    shown=peer;if(card.hidden)card.hidden=false;
    const d=range(boat,target),distance=rangeText(d);
    const progress=s.progress>0&&!!a;
    const bearing=Math.atan2(peer.x-boat.x,boat.z-peer.z)-boat.yaw;
    arrow.style.transform='rotate('+bearing+'rad)';
    let next='',label='',top='SOS · '+distance,sub=target.badge.name;
    if(!a){
      next='answer';label='Answer';
    }else if(!a.confirmed){
      top='Answering · '+distance;
    }else if(progress){
      top=distance+' · Stay close';
      sub='Freeing prop · '+Math.ceil(CLEAR-s.progress)+'s';
    }else if(d<=REACH){
      top='Rescue · '+distance;
      sub=d<3?'Give them room':Math.abs(boat.speed)>IDLE?'Slow to 5 kt':'Hold alongside';
    }else{
      top=distance+' · '+Math.ceil(s.left)+'s left';
      if(steering()){next='helm';label='Take helm'}
      else if(d>64){next='jump';label='Jump near'}
      else{next='approach';label='Close in'}
    }
    if(mode!==next){
      mode=next;action.hidden=!next;put(el('aidVerb'),label);
      exit.setAttribute('aria-label',a?'Stop helping':'Dismiss rescue call');
    }
    const phase=progress?'clearing':a?'responding':'sos';
    if(card.dataset.phase!==phase)card.dataset.phase=phase;
    put(heading,top);put(detail,sub);
  }
  // The helper's own T-top normally hides the line. Once tied up, look
  // a little across the two boats. Cache the side so tiny heading changes
  // don't swing the camera back and forth across the bow.
  let framing=0,lastKey=0,pan=0,dx=0,dz=0;
  function compose(camera,aim,dt,enabled){
    if(!enabled){framing=lastKey=0;return}
    const aid=calls.aid;
    const p=aid?.confirmed&&calls.peer(aid.to);
    const tied=p?.target?.signal?.progress>0&&Math.abs(boat.speed)<=IDLE;
    if(!tied&&framing<.001){lastKey=0;return}
    const phone=clamp(1.4-camera.aspect);
    if(tied){
      dx=(p.x-boat.x)*.43;dz=(p.z-boat.z)*.43;
      if(lastKey!==aid.key){
        let axis=angle(Math.atan2(dx,-dz)-boat.yaw);
        if(Math.abs(axis)>Math.PI/2)axis=angle(axis+Math.PI);
        pan=axis-(axis>0?1:-1)*(1.06-.76*phone);
        lastKey=aid.key;
      }
    }
    framing=damp(framing,tied?1:0,tied?2.45:4.2,dt);
    const k=framing*framing*(3-2*framing);
    const pos=camera.position,x=pos.x-boat.x,z=pos.z-boat.z;
    const scale=1+k*(.43+.33*phone),c=Math.cos(k*pan),s=Math.sin(k*pan);
    pos.x=boat.x+dx*k+(x*c-z*s)*scale;
    pos.z=boat.z+dz*k+(x*s+z*c)*scale;
    pos.y+=k*(3.4+3.2*phone);
    aim.x+=dx*k;aim.z+=dz*k;aim.y-=.61*k;
  }
  return traffic.response={go,update,act,hide,reset,compose,get caller(){return shown}};
}
