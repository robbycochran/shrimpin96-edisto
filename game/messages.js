// A surface shows one line. A kind with a time expires. The rest stand
// for as long as the condition does. The highest rank has the line, and a
// standing condition wins a tie. Only outcomes and radio faults can wait.
const rules={
  idle:   {rank:0},
  damage: {rank:1},
  view:   {rank:2,ms:1700},
  info:   {rank:2,ms:2300},
  slow:   {rank:3},
  prompt: {rank:3,ms:2800},
  result: {rank:4,ms:3800,keep:true},
  chase:  {rank:5},
  radio:  {rank:6,ms:4700,keep:true},
  pot:    {rank:7},
  warning:{rank:8,ms:3900},
  mud:    {rank:9}
};
const wall={now:()=>performance.now(),set:(fn,ms)=>setTimeout(fn,ms),clear:id=>clearTimeout(id)};

export function notices(paint,clock=wall){
  // At most one entry per kind. A newer view replaces an older view.
  // Choose on events and expiry only, never from the renderer's frame loop.
  const pending=new Map(),standing=new Map();
  let timer,shown;
  function refresh(){
    const now=clock.now();
    if(timer!==undefined)clock.clear(timer);
    timer=undefined;
    let next;
    for(const item of standing.values())if(!next||item.rank>next.rank)next=item;
    for(const [kind,item] of pending){
      if(item.until<=now)pending.delete(kind);
      else if(!next||item.rank>next.rank||item.rank===next.rank&&!next.standing)next=item;
    }
    for(const [kind,item] of pending){
      if(item!==next&&!item.keep)pending.delete(kind);
    }
    // Reserve a short turn for each unread outcome behind a timed
    // warning. Never defer a deadline behind a standing condition.
    if(next&&!next.standing){
      next.reading=0;
      let after=next.until;
      for(const kind of ['radio','result']){
        const item=pending.get(kind);
        if(!item||item===next)continue;
        if(item.reading)item.until=Math.max(item.until,after+item.reading);
        after=Math.max(after,item.until);
      }
    }
    if(next!==shown){shown=next;paint(next)}
    if(next&&!next.standing)timer=clock.set(refresh,next.until-now);
  }
  function post(value,kind='info',duration){
    const rule=rules[kind],now=clock.now(),old=pending.get(kind);
    if(!value||old&&old.until>now&&old.value===value)return false;
    const life=duration??rule.ms;
    const notice={...rule,kind,value,until:now+life,reading:rule.keep?Math.min(1500,life):0};
    pending.delete(kind);
    pending.set(kind,notice);
    refresh();
    return shown===notice;
  }
  return {
    post,
    // Each owner has at most one standing condition and is the only one to
    // change it. Leave out the kind once the condition has passed.
    hold(owner,kind,value){
      const old=standing.get(owner);
      if(old?.kind===kind&&old?.value===value)return;
      if(kind)standing.set(owner,{kind,value,rank:rules[kind].rank,standing:true});
      else standing.delete(owner);
      refresh();
    },
    clear(){
      pending.clear();
      refresh();
    }
  };
}

// Keep transient feedback inside the surface that accepts the next input.
// A hidden view cancels its own timer. These nodes never take focus.
export function localNotices(node){
  return notices(message=>{
    node.textContent=message?.value??'';
    node.hidden=!message;
    if(message)node.dataset.kind=message.kind;
  });
}
