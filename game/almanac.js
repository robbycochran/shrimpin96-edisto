import {tides} from './predictions.js';
import {numbers} from './packed.js';

// Minutes and millimetres in turn. scripts/pack.mjs explains the differences.
export const extremes=[];
{
  const minutes=numbers(tides.minutes,45),heights=numbers(tides.heights,45);
  const at=i=>i<0?0:extremes[i],step=i=>at(i)-at(i-2);
  for(let i=0;i<tides.count*2;i+=2){
    extremes.push(at(i-2)+step(i-8)+minutes.signed(),
      at(i-3)+at(i-7)-at(i-11)+heights.signed());
  }
  minutes.end();heights.end();
}
const rad=Math.PI/180;
const sin=d=>Math.sin(d*rad),cos=d=>Math.cos(d*rad);
const zone=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const eastern=ms=>zone.format(ms).replace(' ','T');
export function toUTC(local){
  const target=Date.parse(local+'Z');
  let t=target;
  for(let i=0;i<3;i++)t+=target-Date.parse(eastern(t)+'Z');
  return t;
}

export function tideAt(ms){
  const t=ms/60000;
  let lo=0,hi=extremes.length/2-1;
  while(hi-lo>1){
    const m=(hi+lo)>>1;
    if(extremes[m*2]<=t)lo=m;else hi=m;
  }
  const i=lo*2,from=extremes[i],to=extremes[i+2],a=extremes[i+1]/1000,b=extremes[i+3]/1000;
  const phase=Math.PI*Math.min(1,Math.max(0,(t-from)/(to-from)));
  return {level:a+(b-a)*(.5-.5*Math.cos(phase)),flow:(a-b)*.29*Math.sin(phase),
    next:to*60000,high:b>a,nextLevel:b};
}

// Low-order solar and lunar series. Positions are east, up, south in
// Three.js coordinates, with lunar parallax for an observer at sea level.
export function skyAt(ms,lat=32.5,lon=-80.33){
  const d=ms/86400000-10957.5;
  const ob=23.4393-.00000036*d,lst=280.46061837+360.98564736629*d+lon;
  function local(lambda,beta,parallax=0){
    const ex=cos(lambda)*cos(beta),ey=sin(lambda)*cos(beta),ez=sin(beta);
    const y=ey*cos(ob)-ez*sin(ob),z=ey*sin(ob)+ez*cos(ob);
    const u=ex*cos(lst)+y*sin(lst);
    const p=[y*cos(lst)-ex*sin(lst),u*cos(lat)+z*sin(lat)-parallax,u*sin(lat)-z*cos(lat)];
    const len=Math.hypot(...p);
    return p.map(v=>v/len);
  }
  const g=357.529+.98560028*d;
  const sun=local(280.459+.98564736*d+1.915*sin(g)+.02*sin(2*g),0);
  const l=218.31645+13.17639648*d,m=134.9634+13.06499295*d;
  const f=93.2721+13.22935024*d,e=297.8502+12.19074912*d;
  const lambda=l+6.289*sin(m)+1.274*sin(2*e-m)+.658*sin(2*e)+.214*sin(2*m)
    -.186*sin(g)-.114*sin(2*f)+.059*sin(2*e-2*m)+.057*sin(2*e-g-m)
    +.053*sin(2*e+m)+.046*sin(2*e-g)+.041*sin(m-g)-.035*sin(e)-.031*sin(m+g);
  const beta=5.128*sin(f)+.28*sin(m+f)+.277*sin(m-f)+.173*sin(2*e-f)
    +.055*sin(2*e-m+f)+.046*sin(2*e-m-f)+.033*sin(2*e+f)+.017*sin(2*m+f);
  const moon=local(lambda,beta,6378/(385001-20905*cos(m)-3699*cos(2*e-m)-2956*cos(2*e)));
  const lit=.5-.5*sun.reduce((s,v,i)=>s+v*moon[i],0);
  const elevation=Math.asin(sun[1])/rad;
  const index=elevation< -4?4:sun[0]<0&&elevation<13?3:elevation<6?0:elevation<18&&sun[0]>0?1:2;
  return {sun,moon,lit,index,elevation};
}
export function timeAtAltitude(day,rising,degrees){
  let a=toUTC(day+(rising?'T04:00':'T14:00')),b=a+8*3600000;
  for(let i=0;i<17;i++){
    const m=(a+b)/2;
    if((skyAt(m).elevation<degrees)===rising)a=m;else b=m;
  }
  return Math.round(a/60000)*60000;
}

export const first='2025-01-02',last='2028-12-30';
export function lightTime(day,index){
  return index===4?toUTC(day+'T22:00'):index===2?toUTC(day+'T12:00'):
    timeAtAltitude(day,index!==3,index===1?10:3.6);
}
export class TripClock {
  constructor(){
    const day=eastern(Date.now()).slice(0,10);
    this.ms=timeAtAltitude(day<first||day>last?'2026-12-17':day,true,3.6);
    this.rate=12;
    this.limit=toUTC(last+'T23:59');
  }
  advance(dt){
    this.ms=Math.min(this.limit,this.ms+dt*this.rate*1000);
    if(this.ms===this.limit)this.rate=0;
  }
  cycle(){
    const day=eastern(this.ms).slice(0,10);
    const next=(skyAt(this.ms).index+1)%5;
    this.ms=lightTime(day,next);
  }
}
