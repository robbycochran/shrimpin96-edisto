// This lives only in the online reporter. It never reads the local
// personal-best book. A new sharing segment starts with an empty list.
export const runLimit=20;

// The reader already identifies a session by the tail of this digest.
// Give the skipper a short way to find it without submitting a name.
export async function tripCode(id){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id));
  return Array.from(new Uint8Array(digest).slice(-4),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
}

export function missionLog({enabled,changed}){
  const runs=[];
  let omitted=0;
  function start(run,retry,hp){
    if(!enabled())return;
    const {id:course,kind,marks}=run.course;
    const count=kind==='sprint'?0:marks.length;
    if(course.length>48||count>96)return;
    const row={course,count,retry,hp,state:'running',tenths:0,hits:run.hits,fps:0,slow:0,stalls:0};
    if(runs.length===runLimit){runs.shift();omitted++}
    runs.push(row);
    changed();
    let frames=0,seconds=0;
    return {
      frame(delta){
        row.tenths=Math.min(2147483647,Math.round(run.elapsed*10));
        row.hits=run.hits;
        // Use the actual frame interval. The simulation clamps a late
        // frame to 85 ms and skips the menu and paused frames entirely.
        if(!(delta>0&&Number.isFinite(delta)))return;
        seconds+=delta;
        row.fps=Math.min(1000,Math.round(++frames/seconds));
        if(delta>.035)row.slow++;
        if(delta>=.25)row.stalls++;
      },
      finish(state){
        if(row.state!=='running'||!enabled())return;
        row.state=state;
        if(kind==='jump'&&state==='finished')row.distanceDm=run.distanceDm;
        if((kind==='shrimp'||kind==='ice')&&(state==='finished'||state==='empty'))row.caught=run.haul??run.score;
        // Ice Run scores in dollars. An empty net has nothing to sell.
        if(kind==='ice'&&state==='finished'&&run.haul)row.dollars=run.score;
        return changed();
      }
    };
  }
  function attach(report,limit){
    if(!runs.length)return;
    const part=report.missions={omitted,runs:runs.slice()};
    // Keep the newest attempts that fit alongside a full fault timeline.
    // All permitted strings are ASCII. Never trim the live log itself.
    while(part.runs.length&&JSON.stringify(report).length>limit){
      part.runs.shift();
      part.omitted++;
    }
    if(!part.runs.length)delete report.missions;
  }
  return {start,attach};
}
