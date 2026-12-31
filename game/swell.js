/** @import {WaveHull} from '../types/injected.js' */
import {clamp,damp} from './math.js';
import {boats,boatId} from './boats.js';
import {moulds} from './hull.js';
import {UNIT,coastWeight} from './channel.js';

const GRAVITY = 9.81;

// Ten directional wave components: [kx, kz, amplitude] in rad/m and metres.
// Modes 0–3 are longer Atlantic swell trains; 4–9 are shorter local wind seas.
// Shared with GPU shaders so hull motion and displaced water stay locked.
export const modes = [
  [.123,.246,.65],[.262,.184,.38],[-.081,.393,.226],[.516,.343,.12],
  [.035,.32,.37],[.277,.38,.244],[.596,.15,.157],[-.352,.669,.111],
  [.047,1.29,.074],[1.43,.983,.047]
].map(([x,z,a],i)=>{
  const k = Math.hypot(x,z);
  return {x,z,k,a,omega:Math.sqrt(GRAVITY*k),wind:i>=4};
});

const smoothstep = v => {
  v = clamp(v);
  return v*v*(3-2*v);
};

// Open-water exposure in [0, 1]: 0 in sheltered creeks, 1 offshore.
// Follows the coast northeast past the state park while capping the diagonal
// across the broad inlet so the lee stays calmer.
export function exposure(x,z){
  const east = x/UNIT;
  const limit = 1388+.66*Math.max(0,east-2460);
  return smoothstep((z/UNIT+clamp(east*.8,0,limit)-417)/797);
}

// Preserve signed distances through the full 65 m fetch range, even after
// tidal drawdown. 48 codes inland cover a full grid-cell diagonal.
export {encodeBank} from './depth.js';

// World metres for the signed radial coordinates of the boat-centred water mesh:
// dense near the hull, dedicated mid-band for 20–80 m breakers, sparse to horizon.
export const waterRadius = v => 15*v+43*v**3+142*v**7+1398*v**35;

// Scratch pair shared by waveAmplitudes() to avoid per-sample allocations.
let ampSwell = 0, ampWind = 0;

// Shoaling heuristic: estimate significant wave height from both trains,
// steepen on the shelf and dissipate excess height over shallow flats.
function waveAmplitudes(x,z,bankDist,storm,depthAt){
  const sea = exposure(x,z);
  const swell = sea*smoothstep(bankDist/65)*(1+.18*storm);
  const wind = storm*(.49+.51*sea)*smoothstep(bankDist/58);
  if(!depthAt||!(swell+wind)){
    ampSwell = swell;
    ampWind = wind;
    return;
  }
  const ratio = (2.28*swell+1.46*wind)/Math.max(.1,depthAt(x,z));
  const factor = Math.min(1+.16*smoothstep((ratio-.21)/.47),.78/ratio);
  ampSwell = swell*factor;
  ampWind = wind*Math.min(1,factor);
}

// Second-order Stokes-like superposition across all ten directional modes.
function superposeWaves(x,z,t,swell,wind){
  let height = 0;
  for(let i = 0;i<modes.length;i++){
    const {x:kx,z:kz,k,a,omega,wind:isWind} = modes[i];
    const amp = a*(isWind?wind:swell);
    if(amp===0)continue;
    const s = Math.sin(x*kx+z*kz+omega*t);
    height += amp*(s-.5*k*amp*(1-2*s*s));
  }
  return height;
}

// Nearshore breaking surf and beach swash along exposed sandy beaches.
// Refracts the final wavelengths along shore contours so hull probes,
// displaced water mesh and foam bands share one phase.
export function surfAt(x,z,t,bankDist,storm=0){
  if(bankDist<=-5||bankDist>=65)return 0;
  const coast = coastWeight(x,z);
  if(!coast)return 0;
  const runup = smoothstep(bankDist/7)*(1-smoothstep((bankDist-23)/42));
  const phase = .401*bankDist+1.98*t+.76*Math.sin(.078*x-.047*z+.44*t)+.24*Math.sin(.105*z+.272*t);
  const group = .84+.21*Math.sin(.028*x-.013*z+.438*t+.076*bankDist)+.14*Math.sin(.078*z-.274*t);
  const s = Math.sin(phase), c = Math.cos(phase);
  const crossing = Math.sin(.516*bankDist+2.35*t+.088*z-.143*x);
  // Final bore runs up the wet beach and drains back; Pine & Otter sit partly sheltered.
  const swash = smoothstep((bankDist+5)/3)*(1-smoothstep(bankDist/6))*(.31+.68*s+.17*crossing);
  const crest = runup*(s+.215*(2*s*s-1)-.28*s*c+.26*crossing);
  return coast*(x<0?.78:1)*(.246+.15*storm)*group*(crest+.63*swash);
}

// Combined open-water wave + nearshore surf surface elevation (metres).
export function surfaceAt(x,z,t,bankDist,storm=0,depthAt){
  waveAmplitudes(x,z,bankDist,storm,depthAt);
  return superposeWaves(x,z,t,ampSwell,ampWind)+surfAt(x,z,t,bankDist,storm);
}

// Scale hull wave-probe offsets from each model's lofted stations in hull.js
// so the console stays centred and roll gain scales inversely with beam.
const footprints = Object.fromEntries(Object.entries(boats).map(([id,{hull,aft}])=>{
  const {stations} = moulds[hull];
  const bow = 2.21*(-stations.at(-1)[0]/3.01);
  const stern = 2.33*(stations[0][0]/2.84);
  const side = 1.03*(Math.max(...stations.map(row=>row[1]))/1.192);
  return [id,{bow,stern,side,span:bow+stern,heel:.389*(1.03/side),leg:3.04-aft}];
}));

// Integrate heave, pitch and roll over substeps (>=120 Hz) with separate
// buoyancy stiffness, free-fall gravity above crests, and reserve-buoyancy
// bounds so fast rigs never sink through a wave or lock aloft.
function stepBuoyancy(b,f,dt,plane,trim,support,nose,bank){
  const steps = Math.max(1,Math.ceil(dt*120)), step = dt/steps;
  const surfaceRate = clamp((support-f.h)/dt,-5.2,5.2);
  const v0 = f.v, p0 = f.p, r0 = f.r;
  const stiffness = 100+54*plane;
  let impact = 0;

  for(let i = 1;i<=steps;i++){
    const u = i/steps;
    const h = f.h+(support-f.h)*u;
    const targetPitch = f.nose+(nose-f.nose)*u;
    const targetRoll = f.bank+(bank-f.bank)*u;
    const immersion = h-b.swell;
    const strike = surfaceRate-f.v;
    const force = stiffness*immersion+18*(surfaceRate*.64-f.v);

    if(!f.inAir&&immersion<-.341&&force<-GRAVITY)f.inAir = true;
    if(f.inAir&&immersion>=-.076){
      impact = Math.max(impact,clamp((strike-1.04)*.236)*(.22+.78*plane));
      f.inAir = false;
    }

    const accel = f.inAir?-GRAVITY:clamp(force,-12.7,33);
    f.v = clamp(f.v+step*accel,-7.5,3.14);
    b.swell += step*f.v;

    // Reserve buoyancy keeps the support plane above the chines after a steep
    // re-entry and bounds extreme arcade-rig flights at low frame rates.
    if(b.swell<h-.235){
      impact = Math.max(impact,plane*clamp(strike/6));
      b.swell = h-.235;
      f.v = Math.max(f.v,.62*surfaceRate);
      f.inAir = false;
    }else if(b.swell>h+1.04){
      b.swell = h+1.04;
      f.v = Math.min(0,f.v);
    }

    const crestLift = clamp(strike*.014,-.025,.042)*plane*trim;
    f.p += ((targetPitch+crestLift-b.surge)*(f.inAir?46:169)-17*f.p)*step;
    f.r += ((targetRoll-b.bank)*104-12*f.r)*step;
    b.surge = clamp(b.surge+f.p*step,-.39,.47);
    b.bank = clamp(b.bank+f.r*step,-.45,.45);
  }

  // Average accelerations over actual substeps so crew motion feels wake hits
  // without re-sampling the water surface.
  f.ay = (f.v-v0)/dt;
  f.ap = (f.p-p0)/dt;
  f.ar = (f.r-r0)/dt;
  f.h = support;
  f.nose = nose;
  f.bank = bank;
  f.x = b.x;
  f.z = b.z;
  return impact;
}

/**
 * Evaluate wave-induced hull motion (heave, pitch, roll, wave drag, leeway,
 * propeller ventilation and hull-slap impacts) for one frame.
 * @param {WaveHull} b
 */
export function motion(b,t,d,dt=0,storm=0,vortex=null,distanceAt=null,depthAt=null,model=b.model){
  // Copy immediately: per-probe surfaceAt() calls below overwrite the shared pair.
  waveAmplitudes(b.x,b.z,d,storm,depthAt);
  const swell = ampSwell, wind = ampWind;
  const surf = d<69&&d>0&&coastWeight(b.x,b.z)>0;
  const sinYaw = Math.sin(b.yaw), cosYaw = Math.cos(b.yaw);
  const speed = Math.abs(b.speed||0), plane = clamp((speed-2)/12);

  let gust = 0, across = 0;
  if(vortex){
    const dx = b.x-vortex.x, dz = b.z-vortex.z, dist = Math.hypot(dx,dz);
    gust = vortex.power*(1-smoothstep(dist/(vortex.radius*6.8)));
    across = (dx*sinYaw-dz*cosYaw)/Math.max(1,dist);
  }
  b.gust = gust;
  b.slam = (b.slam||0)*Math.exp(-6.4*dt);
  b.hitTimer = Math.max(0,(b.hitTimer||0)-dt);
  b.resistance = 0;
  b.leeway = 0;

  const crossing = b.rollers?.near.length>0;
  if(!swell&&!wind&&!gust&&!surf&&!crossing){
    b.surge = b.bank = b.swell = b.vent = 0;
    b.floatState = null;
    return;
  }

  const probeWater = (along,side)=>{
    const x = b.x+along*sinYaw+side*cosYaw;
    const z = b.z-along*cosYaw+side*sinYaw;
    const bankDist = distanceAt?distanceAt(x,z):d;
    const wave = (!surf&&!depthAt)?superposeWaves(x,z,t,swell,wind):surfaceAt(x,z,t,bankDist,storm,depthAt);
    return wave+(crossing?b.rollers.height(x,z)*smoothstep(bankDist/3):0);
  };

  const hull = footprints[boatId(model)];
  const bow = probeWater(hull.bow,0);
  const stern = probeWater(-hull.stern,0);
  const keel = probeWater(0,0);
  const port = probeWater(0,-hull.side);
  const starboard = probeWater(0,hull.side);

  // Five-point wave plane: lift over short crests with the planing surface,
  // shift pressure aft under power and reduce reserve lift when trimmed down.
  const heel = (starboard-port)*hull.heel;
  const pitch = Math.atan((bow-stern)/hull.span);
  const flat = (bow+stern)*.25+(port+starboard)*.1+keel*.3;
  const support = flat+Math.max(0,keel-flat)*.43+plane*.047*Math.max(0,stern-bow);
  const trim = 1-.57*(b.plow||0);
  const nose = clamp(pitch*(.86+.21*plane*trim),-.34,.41);
  const bank = clamp(heel+.069*storm*Math.sin(b.yaw+2.74)+gust*across*.25,-.42,.42);
  const pounding = Math.abs(pitch)*.47+Math.max(0,pitch)*1.17;
  b.resistance = clamp(.037*swell+storm*(.16*wind+.04)+pounding*(1.12-.45*trim)+gust*.66,0,1);
  b.leeway = gust*across*2.08+storm*wind*Math.sin(b.yaw+2.74)*.38;

  // Reset spring state on first sample, zero dt, or after a >8 m map jump.
  const f = b.floatState;
  if(!dt||!f||Math.hypot(b.x-f.x,b.z-f.z)>8){
    b.floatState = {x:b.x,z:b.z,v:0,p:0,r:0,ay:0,ap:0,ar:0,h:support,nose,bank,inAir:false};
    b.swell = support;
    b.surge = nose;
    b.bank = bank;
    b.vent = 0;
    return;
  }

  const impact = stepBuoyancy(b,f,dt,plane,trim,support,nose,bank);

  // Measure lower-unit clearance above the water to drive propeller ventilation.
  const legAltitude = b.swell+(b.heave||0)-hull.leg*((b.pitch||0)+b.surge)-probeWater(-hull.leg,0);
  b.vent = damp(b.vent,plane*smoothstep((legAltitude-.38)/.49),14,dt);
  b.slam = Math.max(b.slam,impact);

  if(impact&&speed>2&&!b.hitTimer){
    // Apply one speed penalty per hull slap so fast displays do not compound drag.
    b.speed *= 1-impact*(.038+.057*(b.plow||0));
    b.pounding = Math.max(b.pounding||0,impact);
    b.hitTimer = .29;
  }
  // Glancing bow crest produces a smaller, sustained spray pulse.
  b.slam = Math.max(b.slam,.53*plane*clamp((bow-b.swell-hull.bow*b.surge-.19)*2));
}
