/** @import {Boat} from './drive.js' */
import {clamp} from './math.js';

// Damage and wreck progression constants.
// Three snags disable the outboard; severe impacts can also ignite (BURN) and
// eventually detonate (BLAST) before settling into a burnt-out hull (SPENT).
export const MAX_SNAGS = 3;
export const BURN = 1;
export const BLAST = 2;
export const SPENT = 3;

/** Seconds a burning hull stays in BURN before transitioning to BLAST. */
export const fuse = 2.65;

const BLAST_DURATION_SECONDS = 7.8;
const BURN_HEAT_THRESHOLD = 1.44;
const IMPACT_LOCKOUT_SECONDS = 0.91;
const IMPACT_FLASH_SECONDS = 0.18;

// Propeller grounding and shoal-wear constants.
const SILT_DECAY_PER_SECOND = 0.34;
const RAMP_EXIT_GRACE_RADIUS_SQ = 18 ** 2;
const PROP_AFT_OFFSET = 3.06;
const BASE_DRAFT_METERS = 0.72;
const SHALLOW_WARNING_MARGIN = 0.31;
const CREEK_BANK_CLEARANCE = 5;
const SHOAL_WEAR_THRESHOLD = 0.53;
const SHOAL_LOCKOUT_SECONDS = 3.8;

/**
 * Reset all damage, grounding, mud entrapment, and contact telemetry on a boat.
 * Called on initial spawn, full reset, and rescue repair.
 *
 * @param {Boat} b
 */
export function repair(b) {
  Object.assign(b, {
    rampExit: null,
    snags: 0,
    foulSmoke: 0,
    heat: 0,
    wreck: 0,
    wreckAge: 0,
    hitCause: '',
    rescueSide: 1,
    impactLock: 0,
    shoalWear: 0,
    shoalLock: 0,
    shallow: false,
    mud: 0,
    mudSide: 0,
    silt: 0,
    strikeX: 0,
    strikeZ: 0,
    strikeSpeed: 0,
    contactSpeed: 0,
    slideSpeed: 0,
    softContact: false
  });
}

/**
 * Register a collision or grounding strike against the boat.
 *
 * Speeds passed here are the *normal component* at a piling or bank, so a fast
 * parallel pass that brushes a dock is much less violent than a head-on hit.
 * Each valid strike adds one snag, accumulates hull heat, cancels any active
 * boost, and can escalate straight to BURN or BLAST at extreme speeds.
 *
 * @param {Boat} b
 * @param {'pot'|'bar'|'mud'|'impact'|string} kind
 * @param {number} speed Impact speed in m/s (normal component for shore/dock hits).
 */
export function strike(b, kind, speed) {
  if (b.disabled || b.boarded || speed < 0 || !Number.isFinite(speed)) return;

  const isPot = kind === 'pot';
  const isShoal = kind === 'bar';
  const isMud = kind === 'mud';

  // Hard impacts and mud strikes respect a short lockout and minimum speed
  // threshold so repeated keel contacts in the same bump don't stack snags.
  const minSpeed = isMud ? 27 : 10;
  if (!isPot && !isShoal && (b.impactLock > 0 || speed < minSpeed)) return;

  // Crab pots and sandbars jolt the crew directly along the hull's travel axis.
  if (isPot || isShoal) {
    b.crewMotion?.bump(0.62 * speed, Math.sign(b.speed), 0);
  }

  // Compute heat strain and extreme-blast threshold by hazard type.
  const strain = isPot
    ? (speed - 25) / 27
    : isShoal
      ? (speed - 14) / 28
      : isMud
        ? (speed - 24) / 19
        : (speed - 9) / 13;
  const blastSpeed = isPot ? 68 : isShoal ? 61 : isMud ? 64 : 38;
  const extreme = speed >= blastSpeed;
  const maxHeatGain = isPot && speed < 56 ? 0.71 : 2;

  b.heat += clamp(strain, 0, maxHeatGain);
  b.snags = Math.min(MAX_SNAGS, b.snags + 1);
  b.hitCause = kind;
  b.strikeSpeed = speed;
  b.impactLock = IMPACT_LOCKOUT_SECONDS;

  b.wreck = extreme ? BLAST : b.heat >= BURN_HEAT_THRESHOLD ? BURN : 0;
  if (b.wreck) {
    b.snags = MAX_SNAGS;
    b.wreckAge = 0;
  }

  b.impact = IMPACT_FLASH_SECONDS;
  b.foulSmoke = 1;
  b.jet = b.kick = b.boost = 0;

  // A disabled hull immediately loses helm control and bleeds off momentum;
  // non-fatal pot and bar strikes still knock off a chunk of forward speed.
  if (b.disabled) {
    b.speed = clamp(b.speed * 0.18, -1.8, 1.8);
    b.steer = b.throttle = b.yawRate = b.slip = 0;
  } else if (isPot || isShoal) {
    b.speed *= isPot ? 0.72 : 0.61;
  }
}

/**
 * Sample seabed depth under the propeller and accumulate shoal wear when the
 * lower unit drags across open flats or sandbars.
 *
 * Uses the same seabed model as the chart and water shader. Gentle idling,
 * trimming the outboard up, and switching to the electric bow motor all let a
 * skipper cross shallow flats without losing a propeller blade.
 *
 * @param {Boat} b
 * @param {number} dt Timestep in seconds.
 * @param {boolean} trolling Whether the electric bow trolling motor is active.
 */
export function ground(b, dt, trolling) {
  b.impactLock = Math.max(0, b.impactLock - dt);
  b.shoalLock = Math.max(0, b.shoalLock - dt);
  b.silt = Math.max(0, b.silt - dt * SILT_DECAY_PER_SECOND);

  // The chart grid can place the boat-ramp exit over a shallow bar at low tide.
  // Keep depth soundings and silt active, but withhold prop wear until the hull
  // backs past the 18 m grace radius or shifts into forward/trolling/flight.
  const exit = b.rampExit;
  if (
    exit &&
    (b.speed > 0 ||
      trolling ||
      b.airborne ||
      (b.x - exit.x) ** 2 + (b.z - exit.z) ** 2 >= RAMP_EXIT_GRACE_RADIUS_SQ)
  ) {
    b.rampExit = null;
  }

  b.shallow = false;
  if (b.disabled || !b.bed || b.airborne || b.air > 0.07 || trolling) return;

  // Locate the propeller aft of the hull origin.
  // World forward is (+sin(yaw), -cos(yaw)), so aft is (-sin(yaw), +cos(yaw)).
  const sn = Math.sin(b.yaw);
  const cs = Math.cos(b.yaw);
  const propOffset = PROP_AFT_OFFSET - (b.aft || 0);
  const propX = b.x - propOffset * sn;
  const propZ = b.z + propOffset * cs;

  // Trimming the motor up or getting on plane reduces effective propeller draft.
  const depth = b.bed.depth(propX, propZ);
  const draft = BASE_DRAFT_METERS - 0.39 * b.trim - 0.046 * clamp(b.speed / 11);
  const speed = Math.abs(b.speed);

  b.shallow = depth < draft + SHALLOW_WARNING_MARGIN;
  if (!b.shallow) {
    b.shoalWear = 0;
    return;
  }

  // Soft creek banks yield differently from open shoals and beaches.
  if (b.bed.bank(propX, propZ) < CREEK_BANK_CLEARANCE && !b.bed.beach(propX, propZ)) return;

  const load = clamp((draft - depth) * 7);
  if (load && speed > 0.85) {
    b.silt = Math.max(b.silt, 0.44 + 0.56 * load);
    b.strikeX = propX;
    b.strikeZ = propZ;

    if (!b.rampExit && !b.shoalLock && speed > 2.35) {
      b.shoalWear += dt * load * (speed + 1);
      if (b.shoalWear > SHOAL_WEAR_THRESHOLD) {
        strike(b, 'bar', speed);
        b.shoalLock = SHOAL_LOCKOUT_SECONDS;
        b.shoalWear = 0;
      }
    }
  } else {
    b.shoalWear = Math.max(0, b.shoalWear - dt * 2);
  }
}

/**
 * Settle the hull into soft pluff mud on a low-speed bank grounding instead of
 * ricocheting. Records which direction (`end`) buried the boat so throttling in
 * the opposite direction works it free.
 *
 * @param {Boat} b
 * @param {number} speed Normal contact speed in m/s.
 * @param {number} end Sign of travel (+1 bow-in, -1 stern-in).
 * @param {number} x World X of the mud contact.
 * @param {number} z World Z of the mud contact.
 */
export function bury(b, speed, end, x, z) {
  b.mud = Math.max(b.mud, clamp(0.34 + speed * 0.046));
  b.mudSide = end;
  b.strikeX = x;
  b.strikeZ = z;
  b.silt = 1;
}

/**
 * Whether the hull is stuck enough for the helm to say which way is out.
 *
 * @param {Boat} b
 * @returns {number} 1 to hold reverse, -1 to hold forward, 0 when free.
 */
export const mired = b => b.mud > 0.055 ? (b.mudSide < 0 ? -1 : 1) : 0;

/**
 * Apply heavy viscous drag while the hull is stuck in pluff mud and slowly work
 * the boat free when the skipper throttles away from the bank.
 *
 * @param {Boat} b
 * @param {number} power Throttle command in [-1, 1].
 * @param {number} dt Timestep in seconds.
 */
export function mudDrag(b, power, dt) {
  if (!b.mud) return;
  if (b.disabled || b.boarded) {
    b.mud = 0;
    return;
  }

  // Pulling opposite to `mudSide` frees the hull much faster; steering side to
  // side while pulling helps wiggle the keel loose.
  const pullingAway = power * b.mudSide < 0;
  const releaseRate = pullingAway ? (0.53 + 0.16 * Math.abs(b.steer)) * Math.abs(power) : 0.014;
  b.mud = Math.max(0, b.mud - dt * releaseRate);

  if (Math.abs(b.throttle) > 0.28) {
    b.silt = Math.max(b.silt, 0.87 * b.mud);
  }

  const drag = 1 - Math.exp(-dt * b.mud * (pullingAway ? 5.5 : 14));
  b.speed *= 1 - drag;
  b.slip *= 1 - drag;
}

/**
 * Advance the post-catastrophe wreck state machine:
 *   BURN --(fuse s)--> BLAST --(7.8 s)--> SPENT
 * Pauses while the boat is boarded by rescue/patrol.
 *
 * @param {Boat} b
 * @param {number} dt Timestep in seconds.
 */
export function tickWreck(b, dt) {
  if (!b.wreck || b.boarded) return;
  b.wreckAge += dt;
  if (b.wreck === BURN && b.wreckAge >= fuse) {
    b.wreck = BLAST;
    b.wreckAge -= fuse;
  }
  if (b.wreck === BLAST && b.wreckAge >= BLAST_DURATION_SECONDS) {
    b.wreck = SPENT;
  }
}
