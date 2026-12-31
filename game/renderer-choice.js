// Shared by normal Auto trips and the optional, fixed-resolution course.
// Only a pending comparison needs a baseline. A decision keeps no timings.
const day=86400000;
export function gain(fps,tail,baseFps,baseTail){
  return fps>=baseFps*1.12&&tail<=baseTail*1.08||
    tail<=baseTail*.8&&fps>=baseFps*.97;
}
function valid(row){
  return row&&Number.isInteger(row.level)&&row.level>=-1&&row.level<=3&&
    Number.isFinite(row.fps)&&row.fps>0&&row.fps<=500&&Number.isFinite(row.tail)&&row.tail>0&&row.tail<250;
}

export function rendererSlot(host,mobile,wide,now=Date.now){
  const key='shrimpin96.renderer.1.'+(mobile?'touch.':'desktop.')+(wide?'wide':'tall');
  let snapshot,entry;
  try{
    snapshot=host.localStorage.getItem(key);
    const row=JSON.parse(snapshot);
    const left=row?.until-now();
    if(left>0&&left<=7*day&&Number.isFinite(row.until)&&(row.api==='f'||row.api==='g')){
      if(row.reason===undefined){
        if(row.base===undefined||row.api==='f'&&valid(row.base))entry=row;
      }else if(row.base===undefined&&(row.reason==='course'||
        left<=day&&(row.api==='f'?['retry','crash']:['miss']).includes(row.reason)))entry=row;
    }
  }catch{}
  function save(api,days,base,reason){
    try{
      // The benchmark opens in another tab. A suspended drive must not
      // overwrite a decision made while it was away.
      if(host.localStorage.getItem(key)!==snapshot)return false;
      const value=JSON.stringify({api,until:now()+days*day,base,reason});
      host.localStorage.setItem(key,value);
      snapshot=value;
      return true;
    }catch{return false}
  }
  return {entry,save};
}
