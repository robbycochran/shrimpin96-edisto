// Compare normal Performance trips, never two devices on the same frame.
// The quality controller owns the current trip. A decision here can
// only change the first backend we try on a later launch.
import {gain,rendererSlot} from '../renderer-choice.js';

const day=86400000;
const smooth=({fps,tail})=>fps>=50&&tail<=22;
const stressed=sample=>sample.level>=2||sample.fps<47||sample.tail>25;
function better(candidate,base){
  if(smooth(candidate)!==smooth(base))return smooth(candidate);
  if(smooth(candidate))return candidate.level<base.level;
  return gain(candidate.fps,candidate.tail,base.fps,base.tail);
}

// Phones and tablets always use WebGL 2. WebGPU stays an explicit choice in
// the address for tests and the benchmark. Ignore any older saved choice.
function touchRenderer(){
  let started,message;
  return {
    requested:'f',
    mount(){
      message=started?'Graphics resumed on WebGL 2.':'Auto uses WebGL 2 on phones and tablets.';
      started=true;
    },
    crashed(){},
    explain:()=>message
  };
}

export function autoRenderer(host,mobile,now=Date.now){
  if(mobile)return touchRenderer();
  const wide=()=>host.innerWidth>host.innerHeight;
  const landscape=wide();
  const initial=rendererSlot(host,false,landscape,now);
  const {entry,save}=initial;
  let previous,message;
  const name=api=>api==='g'?'WebGPU':'WebGL 2';
  const unsaved=()=>name(previous)+' is active. This browser could not save the comparison.';
  const saved=entry?.reason==='miss'?undefined:entry,requested=saved?.api??'g';
  function mount(actual){
    // One retry of a lost device says little about steady speed. Remember
    // an actual change after loss, or a failed GL-first start, for a day.
    const prior=previous;
    previous=actual;
    if(prior||actual!==requested){
      message=prior?'Graphics resumed on '+name(actual)+'.':name(requested)+' was unavailable. Using '+name(actual)+'.';
      if(prior&&prior!==actual||!prior&&requested==='f')save(actual,1);
      // Missing WebGPU once may be transient. Only count an attempt
      // where the shared GL device actually started in its place.
      if(!prior&&requested==='g'){
        const repeat=entry?.reason==='miss';
        if(save(repeat?'f':'g',1,undefined,repeat?'retry':'miss')&&repeat){
          message+=' Auto will try WebGL 2 first for a day.';
        }
      }
      return;
    }
    if(entry?.reason==='miss')save('g',0); // a successful start breaks the streak
    if(saved&&!saved.base){
      if(saved.reason==='course')message='Using '+name(actual)+' from the benchmark on this device.';
      else if(saved.reason==='retry')message='Using WebGL 2 after two WebGPU starts fell back.';
      else if(saved.reason==='crash')message='Using WebGL 2 after the game stopped on WebGPU.';
      else message='Using the saved '+name(actual)+' choice for this screen orientation.';
      return;
    }
    // Spend this comparison once. A short, interrupted or capped GL
    // trial must not leave a phone on an unproven backend indefinitely.
    message=saved?'Trying WebGL 2. Auto compares this drive with WebGPU on Performance.':
      'WebGPU is available. Auto learns while you drive on Performance.';
    const reset=saved&&save('g',1);
    const rows=[];
    let slot=initial,view=landscape,settle=4,done=false,skip=false;
    return (fps,tail,level,capped,measuredWide=landscape)=>{
      if(done||wide()!==measuredWide||host.document?.hidden||capped)return;
      if(view!==measuredWide){
        // The phone may turn after the menu. Start a fresh WebGPU
        // baseline, never a comparison against a different screen.
        // Leave any pending trial or winner for that view untouched.
        view=measuredWide;
        rows.length=0;
        settle=4;
        slot=view===landscape?initial:rendererSlot(host,false,view,now);
        skip=view!==landscape&&!!(saved||slot.entry);
      }
      if(skip)return;
      if(settle>0){settle--;return}
      rows.push({fps,tail,level});
      if(rows.length<12)return;
      // Keep watching quiet starts. A later busy creek can expose a
      // sustained limit that never appeared at the landing.
      if(!saved&&rows.filter(stressed).length<9){rows.shift();return}
      done=true;
      const median=field=>rows.map(row=>row[field]).sort((a,b)=>a-b)[5];
      const result={fps:median('fps'),tail:median('tail'),level:median('level')};
      if(saved){
        if(better(result,saved.base)){
          message=save('f',7)?'WebGL 2 won the comparison. Saved for one week.':unsaved();
        }else message=reset?'WebGL 2 is active. Auto kept WebGPU for the next launch.':unsaved();
        return;
      }
      const orientation=view?'landscape':'portrait';
      message=slot.save('f',1,result)?
        'Frame rate or detail fell on WebGPU. Auto can try WebGL 2 if you restart in '+orientation+' within a day.':unsaved();
    };
  }
  // The frame loop has stopped for good. This may be a simulation bug, but
  // repeating it on the same device is the worse guess. A stop on WebGL 2
  // changes nothing, so two bad drives cannot bounce between backends.
  // The fault belongs to the device, so cover both orientations.
  function crashed(){
    if(previous!=='g')return;
    const today=[landscape,!landscape].map(view=>{
      const slot=rendererSlot(host,false,view,now),kept=slot.entry;
      // Leave a WebGL 2 decision alone if it already outlasts the day.
      if(kept?.api==='f'&&!kept.base&&kept.until>=now()+day)return true;
      return slot.save('f',1,undefined,'crash');
    });
    message=today.every(Boolean)?'The game stopped on WebGPU. Auto will try WebGL 2 first for a day.':unsaved();
  }
  return {requested,mount,crashed,explain:()=>message};
}
