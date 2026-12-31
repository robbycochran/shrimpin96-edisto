const ramp=(a,b,v)=>{const t=Math.min(1,Math.max(0,(v-a)/(b-a)));return t*t*(3-2*t)};

// Dried spray on the boat, from 0 clean to 1 crusted. A few minutes of hard
// running builds a coat. A squall takes it off again, and so does a new trip.
export function brine(level,{speed,slam=0,airborne=false},{sea=0,rain=0},dt){
  const flung=airborne?0:ramp(4,20,Math.abs(speed))*(.55+.45*Math.min(1,sea))+Math.min(1,slam)*1.5;
  const coated=level+(1-level)*(1-Math.exp(-dt*flung/170));
  return coated*Math.exp(-dt*ramp(.05,.35,rain)/9);
}

// How wet spray keeps the boat, from 0 dry to 1 streaming. It comes on in a
// second or two at speed and takes most of half a minute to dry once you slow.
export function soak(level,{speed,slam=0,airborne=false},{sea=0},dt){
  const thrown=airborne?0:Math.min(1,ramp(5,18,Math.abs(speed))*(.9+.1*Math.min(1,sea))+Math.min(1,slam)*.6);
  return thrown>level?thrown+(level-thrown)*Math.exp(-dt/1.2):Math.max(thrown,level-dt/26);
}
