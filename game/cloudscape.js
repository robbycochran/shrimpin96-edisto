import {randomSeed} from './math.js';
import {ease,greenness} from './marsh-weather.js';

// Which fair-weather clouds stand around the horizon, and how grown they are.
// Worked out from the shared clock alone, so every player sees one sky and a
// held or fast clock needs nothing special. The pattern follows this coast:
// summer sun builds clouds inland from late morning and towers by mid
// afternoon, while the sea breeze keeps the ocean side open. Overnight and
// early on the few there are stand offshore. Winter clouds stay low.
// An art model, not a forecast.
const hour=3600000,day=24*hour,west=5.355*hour;
const chance=(a,b)=>randomSeed((Math.imul(a+1,2654435761)^Math.imul(b+1,1597334677))>>>0||1);
// The most puffs the sky can hold. Both of the shader's arrays fit WebGL 2.
export const limit=300;
const sites=[...Array(6).fill(true),...Array(20).fill(false)];

export function mood(ms){
  const local=ms-west,today=Math.floor(local/day),h=(local-today*day)/hour;
  const summer=greenness(ms),damp=chance(today,977)();
  const heat=ease(8.5,14,h)*(1-ease(17.5,21,h));
  // About one day in six is left open.
  const open=ease(.1,.24,damp);
  const amount=open*(.24+.3*damp+heat*(.1+.34*summer));
  return {summer,heat,amount,tower:heat*ease(.25,.8,summer)*(.35+.65*damp)};
}

export function cloudscape(ms){
  const clouds=[];
  sites.forEach((big,k)=>{
    const fixed=chance(k,31),life=(big?2.4+1.4*fixed():1+.9*fixed())*hour;
    const turn=ms/life+fixed(),cycle=Math.floor(turn),age=turn-cycle,born=ms-age*life;
    const random=chance(cycle,k),then=mood(born+.3*life);
    let bearing=(k+random())*2.399963;
    const inland=-Math.SQRT1_2*(Math.sin(bearing)+Math.cos(bearing));
    const side=1+inland*then.summer*(1.5*then.heat-.6);
    if(random()>then.amount*side)return;
    // A light southwesterly carries them along.
    bearing+=(ms-born)*1.2e-7*Math.cos(bearing-.8);
    const up=ease(0,.42,age),fade=ease(.6,1,age);
    const tower=big?then.tower:0;
    const wide=(big?.17+.13*random():.07+.11*random())*(.35+.65*up)*(1+.2*fade);
    const full=wide*((big?.22+.95*tower:.32)+.25*random());
    clouds.push({bearing,wide,high:full*(.3+.7*ease(.05,.5,age)),base:(big?.05:.026)+.02*random(),
      size:ease(0,.12,age),fade,lean:(random()-.5)*.8,far:big?.35:.55+.45*random(),
      many:big?Math.round(11+7*tower):7,seed:Math.floor(random()*1e6)});
  });
  // The far ones first, so a near tower stands in front.
  return clouds.sort((a,b)=>b.far-a.far);
}

// Each cloud is a heap of round puffs on one flat base. Angles in radians.
export function heap({bearing,wide,high,size,lean,many,base,seed,fade},each){
  const random=randomSeed(seed+1);
  // The shader wears every puff away as the cloud fades. Draw them in at the
  // same rate, or a big cloud comes apart into a ring of loose ones.
  const hold=(1-fade)**.7;
  // Two broad ones fill the middle of anything tall.
  const add=(a,lift,r)=>{
    a=core+(a-core)*hold;
    each(Math.sin(a),Math.cos(a),base+(Math.max(0,high-r)*lift+r*.2)*hold,r,a);
  };
  const tall=Math.min(1,high/wide),core=bearing+wide*lean;
  add(core,.32,size*high*.3*tall);
  add(core,.62,size*high*.23*tall);
  for(let i=0;i<many;i++){
    const t=(i+.5)/many*2-1+(random()-.5)*.25;
    const crown=Math.max(0,1-Math.abs(t-lean)**1.4);
    // Every third puff sits on the floor for a flat base. The others stack up
    // to the crown and gather over the middle, so none hangs loose beside it.
    const lift=i%3===1?0:crown*(.2+.8*((i*.618+random()*.2)%1));
    const r=size*Math.max(wide*(.15+.16*crown*(.5+.7*random())),high*.2*crown)*(lift?1-.25*lift:1.2);
    const reach=Math.min(r,high*.62),a=bearing+wide*(lean+(t-lean)*(1-.6*lift*tall));
    add(a,lift,reach);
  }
}
