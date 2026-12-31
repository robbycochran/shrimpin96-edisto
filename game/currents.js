// Tidal current at a prediction station, independent of tide height and
// weather. Bearings point toward flow. Game axes are east (+x), south (+z).
import {reference,stations} from './current-data.js';
export {stations};

const count=reference.length/2;
const speed=i=>reference[2*i+1];

export function eventTime(station,i){
  // A slack time uses the correction for the *coming* current. The
  // final padding event has no successor, so look back across slack.
  const v=speed(i);
  const direction=v||speed(i+1)||-speed(i-1);
  const side=direction>0?station.flood:station.ebb;
  return (reference[2*i]+(v?side.peakMin:side.slackMin))*60000;
}

// Interpolate slack → peak → slack with quarter-sines. A double peak
// stays on the same side of zero. Pass a reusable result in a hot loop.
export function stationCurrent(station,ms,out={}){
  let lo=0,hi=count-1;
  if(!Number.isFinite(ms)||ms<eventTime(station,lo)||ms>=eventTime(station,hi))
    throw RangeError('Outside the current prediction window');
  while(hi-lo>1){
    const mid=(lo+hi)>>1;
    if(eventTime(station,mid)<=ms)lo=mid;else hi=mid;
  }
  const a=speed(lo),b=speed(hi);
  out.previous=eventTime(station,lo);
  out.next=eventTime(station,hi);
  const t=(ms-out.previous)/(out.next-out.previous);
  const v=a===0?b*Math.sin(t*Math.PI/2):b===0?a*Math.cos(t*Math.PI/2):
    a+(b-a)*(.5-.5*Math.cos(t*Math.PI));
  const side=v>0?station.flood:station.ebb;
  out.phase=v===0?'slack':v>0?'flood':'ebb';
  out.knots=Math.abs(v)*side.ratio/100;
  out.bearing=v===0?null:side.bearing;
  const mps=out.knots*1852/3600,radians=side.bearing*Math.PI/180;
  out.u=v===0?0:mps*Math.sin(radians);
  out.v=v===0?0:-mps*Math.cos(radians);
  return out;
}

// Each clock has its own offsets. Reject times outside the intersection
// before touching the cached frame, even when the clock jumps backwards.
const start=Math.max(...stations.map(s=>eventTime(s,0)));
const end=Math.min(...stations.map(s=>eventTime(s,count-1)));

export function sampler(field,predict=stationCurrent){
  const frame=stations.map(()=>({}));
  let tick;
  return (x,z,ms,out={})=>{
    if(!Number.isFinite(ms)||ms<start||ms>=end)return null;
    const second=Math.floor(ms/1000);
    if(second!==tick){
      for(let i=0;i<stations.length;i++)predict(stations[i],second*1000,frame[i]);
      tick=second;
    }
    return field.velocity(x,z,frame,out);
  };
}
