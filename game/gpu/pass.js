// Measure displayed frame cadence under requestAnimationFrame pacing. GPU waits
// and rendering several frames in one callback would change the workload.
export function swing(helm,t){
  return (helm?.19:.39)*Math.sin(t*.36);
}

export function score(samples){
  if(!samples.length||samples.some(dt=>dt<=0||!Number.isFinite(dt)))return null;
  const sorted=[...samples].sort((a,b)=>a-b);
  const n=samples.length;
  const median=(sorted[(n-1)>>1]+sorted[n>>1])/2;
  return {
    fps:1000*n/samples.reduce((a,b)=>a+b,0),
    median,slow:sorted[Math.ceil(.95*n)-1],
    long:samples.filter(ms=>ms>1000/30+.2).length,count:n
  };
}

export function startPass(){
  let begin=null,last=null;
  const intervals=[];
  return time=>{
    begin??=time;
    const seconds=(time-begin)/1000-.5;
    if(seconds>=0){
      if(last!==null&&time>last)intervals.push(time-last);
      last=time;
    }
    return {seconds,score:seconds>=8?score(intervals):null};
  };
}
