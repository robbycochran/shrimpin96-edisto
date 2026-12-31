// On a slow phone the film starts before all of its shaders are in. The song
// keeps its clock. At each cut, the next shot plays if what it still needs can
// be in within a moment. If not, one that is ready plays instead, from its start.
// Without anything missing this changes nothing.
//
// `shots(cycle)` lists the film's shots in order, with the times loading looked
// at. `wait(time)` guesses how many seconds the picture at one of them needs.
const moment=1;
export function filmPlan({shots,length,wait,barred=()=>false,settled=()=>true}){
  const shown=new Map(),proven=new Set();
  let slot,given,play=null,before=0,next;
  // Every time through has the same shots, a little longer or shorter. What each
  // still needs is kept under its times in the first one.
  const first=shots(0);
  const within=(i,most)=>!barred(first[i])&&wait(first[i].start)<=most&&first[i].frames.every(t=>wait(t)<=most);
  // Loading didn't look at every shot. One it left out can only stand in
  // once it has played whole, or when nothing at all is on its way.
  const sure=i=>within(i,0)&&(first[i].frames.length>0||proven.has(i)||settled());
  function where(t){
    const cycle=Math.floor(Math.max(0,t)/length),list=shots(cycle),s=t-cycle*length;
    let i=list.length-1;
    while(i>0&&list[i].start>s)i--;
    return {cycle,list,i};
  }
  // The one not seen for longest, or never. Of those, the one that just went by.
  function standIn({list,i},but,played=false){
    let best;
    for(const [j,shot] of list.entries()){
      if(j===but||j===i||!sure(j)||played&&!proven.has(j))continue;
      const seen=shown.get(j)??-Infinity,ahead=(j-i+list.length)%list.length;
      if(!best||seen<best.seen||seen===best.seen&&ahead>best.ahead)best={j,shot,seen,ahead};
    }
    return best;
  }
  function start(at,j,t,own){
    const shot=at.list[j];
    // Seen from its first frame, so it counts as proven if nothing is missing.
    play={j,shot,own,cycle:at.cycle,from:t,whole:!own||t-at.cycle*length<shot.start+.35};
    shown.set(j,t);
    const after=(at.i+1)%at.list.length;
    next=(within(after,moment)?at.list[after]:standIn(at,j)?.shot??at.list[after]).place;
  }
  const lengthOf=shot=>shot.end-shot.start;
  return {
    // Where in the film the picture is, `t` seconds into the song.
    at(t){
      const at=where(t),id=at.cycle*at.list.length+at.i;
      if(t<before-.5)play=null;
      before=t;
      const cut=id!==slot,done=play&&(play.own?cut:t-play.from>=lengthOf(play.shot));
      slot=id;
      if(done&&play.whole)proven.add(play.j);
      if(!play||cut||done){
        // A shot that failed isn't tried again before its next time round.
        const ready=given!==id&&within(at.i,moment);
        const other=ready?null:cut&&play&&!done?play:standIn(at,play?.j)??standIn(at);
        if(!other)start(at,at.i,t,true);
        else if(other!==play)start(at,other.j,t,false);
      }
      return play.own?t:play.cycle*length+play.shot.start+t-play.from;
    },
    // Something was missing in the frame just drawn. True if there is another
    // shot to draw over it, which only a shot's very first frame can ask for.
    swap(){
      // The frame behind the cover.
      if(!play)return false;
      play.whole=false;
      if(before>play.from||play.second||within(play.j,moment))return false;
      if(play.own)given=slot;
      const at=where(before),found=standIn(at,play.j,true);
      if(!found)return false;
      start(at,found.j,before,false);
      return play.second=true;
    },
    // Where the shot after this one is. Its shore can be built meanwhile.
    get next(){return next},
    get standingIn(){return !!play&&!play.own},
    // What is missing from the shot on screen counts from its start.
    get key(){return play?first[play.j].start:undefined}
  };
}
