import {clamp} from './math.js';

// Spring-damper inertial balance model for the skipper (helm) and passenger.
// Positive `forward` folds over the console; positive `side` leans starboard.
// The helm has two handholds (stiffer, faster recovery); the passenger has
// greater travel. Each head rides on a secondary spring behind the ribs.
const GRAVITY = 9.81;
const SOLVER_HZ = 120;
const BUMP_LOCK_SECONDS = .24;
const IMPULSE_TTL_SECONDS = .54;

// Compact 1-byte crew-reaction wire range: 64..223 (10 kinds x 16 power steps).
// Kinds 0..7 are 45-degree collision sectors; 8 is boost/acceleration; 9 is landing.
const IMPULSE_CODE_BASE = 64;
const IMPULSE_CODE_LIMIT = 224;
const KIND_ACCEL = 8;
const KIND_REENTRY = 9;

const HELD_STIFFNESS = 212;
const HELD_DAMPING = 19;
const FREE_STIFFNESS = 168;
const FREE_DAMPING = 14;
const KNEE_STIFFNESS = 225;
const KNEE_DAMPING = 18;
const HEAD_STIFFNESS = 322;
const HEAD_DAMPING = 22;

class Body {
  reset(){
    this.forward = this.side = this.knees = this.nod = this.tilt = 0;
    this.vf = this.vs = this.vk = this.vn = this.vt = 0;
  }

  kick(forward,side,up){
    this.vf = clamp(this.vf+forward,-23,23);
    this.vs = clamp(this.vs+side,-24,24);
    this.vk = clamp(this.vk+up,-16,22);
  }

  // Integrate torso lean, knee compression, and lagged head nod/tilt over `count` substeps.
  respond(count,h,fold,lateral,knee,held){
    const stiffness = held?HELD_STIFFNESS:FREE_STIFFNESS;
    const damping = held?HELD_DAMPING:FREE_DAMPING;
    for(let i = 0;i<count;i++){
      this.vf += h*(stiffness*(fold-this.forward)-damping*this.vf);
      this.vs += h*(stiffness*(lateral-this.side)-damping*this.vs);
      this.vk += h*(KNEE_STIFFNESS*(knee-this.knees)-KNEE_DAMPING*this.vk);
      this.forward = clamp(this.forward+h*this.vf,-1,1);
      this.side = clamp(this.side+h*this.vs,-1,1);
      this.knees = clamp(this.knees+h*this.vk,0,1);
      this.vn += h*(HEAD_STIFFNESS*(this.forward-this.nod)-HEAD_DAMPING*this.vn);
      this.vt += h*(HEAD_STIFFNESS*(this.side-this.tilt)-HEAD_DAMPING*this.vt);
      this.nod += h*this.vn;
      this.tilt += h*this.vt;
    }
  }
}

/**
 * Tracks crew reaction springs (`this` for passenger, `this.helm` for skipper)
 * driven by hull acceleration, buoyancy pitch/roll/heave, landings, and impacts,
 * and encodes impulses into a single byte for multiplayer snapshots.
 */
export class CrewMotion extends Body {
  constructor(){
    super();
    this.helm = new Body();
    this.reset();
  }

  reset(){
    super.reset();
    this.helm.reset();
    this.lock = this.previous = this.code = this.timer = 0;
    this.land = this.jet = this.boost = 0;
    this.speed = this.slip = undefined;
    this.along = this.across = this.lift = 0;
    this.brace = this.lean = 0;
  }

  // Record a hull impact. Locked briefly so multiple keel probes don't double-fire.
  bump(speed,forward,side,soft=false){
    if(speed<1.8||this.lock>0)return;
    const load = clamp((speed-.9)/(soft?16:12));
    const sector = Math.round(Math.atan2(side,forward)*4/Math.PI)&7;
    this.impulse(sector,load,forward,side);
    this.lock = BUMP_LOCK_SECONDS;
  }

  // Apply an instantaneous impulse to both bodies and stage its 1-byte wire code.
  impulse(kind,power,x,z){
    if(kind===KIND_ACCEL){x = -.88;z = 0}
    if(kind===KIND_REENTRY){x = .58;z = 0}
    const up = power*(kind===KIND_ACCEL?9:kind===KIND_REENTRY?21:17);
    this.kick(23*power*x,23*power*z,up);
    this.helm.kick(23*power*x,23*power*z,up);
    this.code = IMPULSE_CODE_BASE+kind*16+Math.round(power*15);
    this.timer = IMPULSE_TTL_SECONDS;
  }

  // Replay an impulse byte received from a peer snapshot exactly once per transition.
  receive(code){
    if(code&&code!==this.previous&&code>=IMPULSE_CODE_BASE&&code<IMPULSE_CODE_LIMIT){
      const kind = (code-IMPULSE_CODE_BASE)>>4;
      const angle = kind*Math.PI/4;
      this.impulse(kind,(code&15)/15,Math.cos(angle),Math.sin(angle));
      if(kind<KIND_ACCEL)this.lock = BUMP_LOCK_SECONDS;
    }
    this.previous = code||0;
  }

  step(b,dt,station='aft'){
    if(!(dt>0))return;
    if(b.boarded||b.wreck>=2){
      this.reset();
      return;
    }
    this.lock = Math.max(0,this.lock-dt);
    this.timer = Math.max(0,this.timer-dt);
    if(!this.timer)this.code = 0;

    // Trigger one-shot impulses on wave re-entry or sudden throttle/boost surge.
    const land = b.landKick||0, jet = b.jet||0, boost = b.boost||0;
    if(land>this.land+.07)this.impulse(KIND_REENTRY,land);
    else if((jet>.21&&this.jet<=.21)||(jet&&boost>this.boost+.15))this.impulse(KIND_ACCEL,.85+.15*jet);
    this.land = land;
    this.jet = jet;
    this.boost = boost;

    // Differentiate signed velocity in the turning boat frame (m/s^2).
    // Spawns, flights, and locked collisions must not inject a second velocity jolt.
    const speed = b.speed||0, slip = b.slip||0, yaw = b.yawRate||0;
    const driving = !this.lock&&!b.airborne&&this.speed!==undefined;
    const along = driving?(speed-this.speed)/dt-yaw*slip:0;
    const across = driving?(slip-this.slip)/dt+yaw*speed:0;
    this.speed = b.airborne?undefined:speed;
    this.slip = slip;
    const follow = 1-Math.exp(-21*dt);
    this.along += follow*(clamp(along,-12,12)-this.along);
    this.across += follow*(clamp(across,-14,14)-this.across);

    // Sample vertical acceleration at the passenger station and helm from the
    // last buoyancy step: heave + angular acceleration x deck lever arm.
    const f = b.airborne?null:b.floatState;
    const heave = f?.ay||0, pitch = f?.ap||0, roll = f?.ar||0;
    const bow = station==='bow', sit = station==='forward'&&!b.disabled;
    const up = heave+(bow?1.86:sit?1.04:-1.78)*pitch+(bow?0:sit?.11:.38)*roll;
    const seat = heave-.98*pitch-.07*roll;
    this.lift += follow*(clamp(up,-GRAVITY,2*GRAVITY)-this.lift);

    // Momentum leads the voluntary brace; crew ease back toward upright under
    // sustained thrust or a steady turn, with small overshoot on throttle release.
    const surge = b.surge||0, bank = b.bank||0;
    const fore = this.along/GRAVITY, side = this.across/GRAVITY;
    const adapt = 1-Math.exp(-3.1*dt);
    this.brace += adapt*(fore-this.brace);
    this.lean += adapt*(side-this.lean);
    const support = clamp(this.brace,Math.min(0,fore)-.18,Math.max(0,fore)+.18);
    const recoil = clamp(-.94*fore+.79*support,-.58,.68);
    const sway = clamp(-.72*side+.51*this.lean,-.55,.55);
    const nod = clamp(1.45*surge+.16*(f?.p||0)+.016*pitch,-.5,.5);
    const tilt = clamp(1.58*bank+.18*(f?.r||0)+.018*roll,-.55,.55);

    // Pre-bend knees ahead of an airborne splashdown and through wave slams.
    const brace = b.airborne?clamp((.6-(b.air||0)/Math.max(.1,-b.vy))/.47)*clamp(-b.vy*.37):0;
    const wave = clamp((b.slam||0)-land);
    const knee = .46*brace+.36*wave+.26*Math.abs(recoil)+.2*Math.abs(sway);
    const fold = .27*brace+.3*wave+nod;
    const lateral = tilt+clamp((b.roll||0)*.46,-.19,.19);

    const count = Math.ceil(dt*SOLVER_HZ), h = dt/count;
    this.respond(count,h,fold+recoil,lateral+sway,knee+.42*clamp(up/GRAVITY),false);
    this.helm.respond(count,h,fold+.92*recoil,lateral+.77*sway,knee+.34*clamp(seat/GRAVITY),true);
  }
}
