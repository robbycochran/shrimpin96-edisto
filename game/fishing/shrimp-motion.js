// The Field Atlas escape in experiments/shrimp-atlas/shared.js and
// specimen.js. Keep the experiment standalone. Times are simulation
// seconds, with zero at the start of the response, not at takeoff.
function smooth(a,b,t){
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return u*u*(3-2*u);
}
function curl(t){
  return smooth(.13,.215,t)*(1-smooth(.215,.4,t));
}
// Seconds between neighbouring joints. The atlas specimen is stiffer.
const whip=.012;
const bends=[.24,.49,.64,.63,.52,.22];
export function escapePose(t){
  const power=smooth(.13,.215,t);
  return {
    curl:curl(t),
    fan:smooth(.08,.15,t)*(1-smooth(.21,.31,t)),
    recoil:(.7*power+.3*smooth(.2,.52,t))*(1-smooth(.7,1.55,t))
  };
}
export function jointBend(t,i){
  return -bends[i]*curl(t-whip*(i-2));
}

// Give the tail one more flick as it meets the creek. It starts with the
// first contact, while the middle of the body is still above the surface.
const contact=.04;
export function entryBend(t,i){
  return -.62*bends[i]*jelly(t+contact-.004*i,57,13);
}
// Fraction of extra length. Reach out of the water on the power stroke,
// relax in the air, then bunch up and rebound on the way back in.
export function jumpStretch(t,landing){
  return .15*smooth(.13,.19,t)*(1-smooth(.2,.31,t))-.2*jelly(t-landing+contact,57,13);
}

// A soft body keeps its volume. Flatten whichever local axes point up in
// the world and spread the others. The three factors multiply to one.
export function squish(out,q,scale,amount){
  const k=1-amount;
  const up=[2*(q.x*q.y+q.w*q.z),1-2*(q.x*q.x+q.z*q.z),2*(q.y*q.z-q.w*q.x)];
  const [x,y,z]=up.map(n=>scale*k**(1.5*n*n-.5));
  return out.set(x,y,z);
}
// The pose gpu/limber.js bends a shrimp into, eight numbers each: curl,
// side bend, paddle phase and liveliness, then the drag on its loose ends
// in its own axes and the swell left by a landing. Drag arrives in world axes.
export function limber(out,i,quat,quirk,{curl:tuck=0,side=0,phase=0,life=0,x=0,y=0,z=0,swell=0}){
  const lie=(quirk*7.13)%1,k=8*i;
  // Some lie nearly straight and some are balled up. A limp body also
  // settles over whatever is under it, so its ends hang a little.
  out[k]=-.95+2.6*quirk+tuck;
  out[k+1]=1.7*(lie-.5)+side;
  out[k+2]=phase+44*quirk;
  out[k+3]=life;
  const sag=y-.05;
  // Turn the world drag by the inverse of the animal's rotation.
  const {x:a,y:b,z:c,w}=quat;
  const tx=2*(c*sag-b*z),ty=2*(a*z-c*x),tz=2*(b*x-a*sag);
  out[k+4]=x+w*tx+(-b*tz+c*ty);
  out[k+5]=sag+w*ty+(-c*tx+a*tz);
  out[k+6]=z+w*tz+(-a*ty+b*tx);
  out[k+7]=swell;
}
// Damped wobble from rest. The first peak is near .73 with the defaults.
export function jelly(t,rate=34,damping=7){
  return t>0?Math.exp(-damping*t)*Math.sin(rate*t):0;
}

// Integrate the patch solver's tail-first burst (swarm.js) analytically
// so slow motion, a seek and a dropped frame all give the same position.
// The leap adds a ballistic vertical component in metres above the water.
export const takeoff=.17;
export function shrimpJump(t,lift){
  const air=t-takeoff,flight=2*lift/9.81;
  const u=Math.max(0,Math.min(1,air/.32));
  return {
    ...escapePose(t),
    distance:1.45*.32/3*(1-(1-u)**3),
    height:Math.max(0,air*(lift-4.905*air)),
    landing:takeoff+flight
  };
}
