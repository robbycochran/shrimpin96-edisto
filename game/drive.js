// @ts-check
// Core boat physics, propulsion, steering, trim, and keel-collision simulation.
//
// World coordinate convention:
//   - +x is East, -z is North.
//   - yaw = 0 faces North (forward vector = (+sin(yaw), -cos(yaw))).
//   - Positive yaw turns clockwise (starboard); starboard beam = (+cos(yaw), +sin(yaw)).
//   - `speed` (surge) and `slip` (sway) are water-relative velocities in m/s.
//   - `groundMotion` adds the active tidal set (u, v) to produce ground velocity.
import {CrewMotion} from './deck-load.js';
import {speedLimit} from './fleet/pose.js';
import {clamp, damp} from './math.js';
import {clearFlight, rampMotion} from './jumps.js';
import {boats, boatId, rated, topless} from './boats.js';
import {MAX_SNAGS, strike, repair, ground, bury, mudDrag, tickWreck} from './impacts.js';

/** Available outboard horsepower ratings (400+ hp are multi-engine 400 hp rigs). */
export const engines = [75, 90, 115, 150, 175, 200, 225, 250, 400, 800, 1200, 1600];

/** Bimini / T-top canopy color palette (hex RGB). */
export const tops = {Navy: 0x0a2044, Canvas: 0xd5c5a2, Forest: 0x234a37, Red: 0x932e25};

/** Format an engine rating for HUD/loadout labels (e.g. "150 hp" or "4 × 400 hp"). */
export const motorName = hp => hp >= 400 ? (hp / 400) + ' × 400 hp' : hp + ' hp';

/** Reference top speed (m/s) for the stock 150 hp rig (~58 knots). */
export const TOP = 30;
const topSpeed = hp => TOP * Math.pow(hp / 150, 0.42);

/** Conversion factor from meters per second to knots. */
export const KNOTS = 3600 / 1852;

/** Conversion factor from meters to feet. */
export const FEET = 3.28084;

/** Default spawn heading in radians (roughly NNE down Big Bay Creek). */
export const INITIAL_HEADING = 0.43;

/** Duration of a full boost charge in seconds. */
export const boostDuration = 4.5;

/** Peak speed attainable under boost, clamped to the fleet speed cap. */
export const boostTop = top => Math.min(speedLimit, top * 1.48);

/** Remaining propeller thrust factor after `snags` strikes (18% loss per snag). */
export const propellerEfficiency = (snags = 0) => 1 - 0.18 * snags;

/**
 * Hydrodynamic hull drag (m/s²) at water-relative speed `m` (m/s).
 * Effective drag peaks at the transition to planing (~13 m/s); above that,
 * reduced wetted area lets arcade-speed rigs coast down progressively.
 */
export const dragAt = m => m * (0.072 + 0.0117 * m) / (1 + 0.070 * Math.max(0, m - 13));

// Arrival drop-in animation constants (short drop onto the water surface + one damped bob).
const DROP_HEIGHT = 0.146;
const GRAVITY = 9.81;
const DROP_FALL_TIME = Math.sqrt(2 * DROP_HEIGHT / GRAVITY);
const SETTLE_DURATION = 1.15;

// Longitudinal & collision tuning constants.
const REVERSE_SPEED_LIMIT = -4.2;
const BOW_PROBE_RADIUS = 1.26;
const HULL_PROBE_RADIUS = 1.46;
const GRADIENT_STEP_METERS = 0.45;
const HARD_REBOUND_FACTOR = 1.12;
const SOFT_CONTACT_MARGIN = 0.32;

/**
 * Return the tidal current acting on the boat, or `null` when the hull is not
 * floating freely in the stream (disabled, boarded, airborne, on a ramp, or stuck in mud).
 *
 * @param {Boat} b
 */
function activeTide(b) {
  return b.disabled || b.boarded || b.airborne || b.riding || b.mud || b.linedUp ? null : b.tidal;
}

/**
 * Compute world-frame ground velocity by combining water-relative surge/slip
 * with the active tidal set (and drift current when disabled).
 *
 * Mutates and returns `b.groundMotion` to avoid per-substep allocations.
 * The hull, trailer, and instruments share this velocity, and collision
 * resolution uses `setX`/`setZ` to convert post-impact velocity back to the
 * water frame. Rescue supplies its own drift at the tow line.
 *
 * @param {Boat} b
 * @param {{u:number,v:number,turn?:number}|null} [tide]
 */
function groundVelocity(b, tide = activeTide(b)) {
  const out = b.groundMotion;
  const sn = Math.sin(b.yaw);
  const cs = Math.cos(b.yaw);
  out.sn = sn;
  out.cs = cs;
  out.setX = tide ? tide.u * b.setScale : 0;
  out.setZ = tide ? tide.v * b.setScale : 0;
  out.x = sn * b.speed + cs * b.slip + out.setX + (b.disabled ? b.currentX : 0);
  out.z = -cs * b.speed + sn * b.slip + out.setZ + (b.disabled ? b.currentZ : 0);
  return out;
}

/**
 * Magnitude of the boat's current ground velocity in m/s.
 *
 * @param {Boat} b
 */
export function groundSpeed(b) {
  const v = groundVelocity(b);
  return Math.hypot(v.x, v.z);
}

/**
 * Extra camera field-of-view kick (degrees) during boost.
 * Lets the initial surge settle into a wider FOV; disabled under reduced motion
 * while keeping physical hull pitch intact.
 *
 * @param {Boat} boat
 * @param {boolean} reduced
 */
export function boostLens(boat, reduced) {
  if (reduced || !boat.jet) return 0;
  const onset = clamp((boostDuration - boat.boost) * 4);
  return 4.9 * boat.kick + 2.4 * boat.jet * onset;
}

/**
 * Advance the post-teleport drop-in bob: a brief free-fall from `DROP_HEIGHT`
 * onto the water surface followed by one damped oscillation matching both
 * position and velocity at contact. Purely visual (independent of jumps/score).
 *
 * @param {Boat} b
 * @param {number} dt
 */
function settle(b, dt) {
  const t = b.arrival += dt;
  if (t >= SETTLE_DURATION) {
    b.arrival = -1;
    b.settleY = 0;
    return;
  }
  if (t < DROP_FALL_TIME) {
    b.settleY = DROP_HEIGHT - 0.5 * GRAVITY * t * t;
    return;
  }
  const sinceContact = t - DROP_FALL_TIME;
  if (t - dt < DROP_FALL_TIME) {
    b.slam = Math.max(b.slam, 0.32);
    b.crewMotion.impulse(9, 0.24);
  }
  b.settleY = -GRAVITY * DROP_FALL_TIME / 14 * Math.sin(sinceContact * 14) * Math.exp(-7 * sinceContact);
}

/**
 * Visual bow-rise curve as the hull climbs over its own bow wave (~10 knots)
 * and levels out onto plane. Purely visual — speed, grip, and steering never read it.
 *
 * @param {Boat} b
 * @param {boolean} trolling
 */
function overTheHump(b, trolling) {
  if (trolling || b.airborne || b.riding || b.disabled) return 0;
  const v = Math.max(0, b.speed);
  const push = clamp(b.throttle);
  return 0.085 * push * Math.exp(-(((v - 4.9) / 2.7) ** 2)) - 0.024 * clamp((v - 7) / 6);
}

/**
 * Simulated player boat: holds rig specs, water-relative kinematics, trim,
 * jump/flight state, damage/grounding state, and visual attitude.
 */
export class Boat {
  constructor(clearance, home = {x: 0, z: 0, yaw: INITIAL_HEADING}) {
    this.home = home;
    /** @type {{sn?:number,cs?:number,x?:number,z?:number,setX?:number,setZ?:number}} */
    this.groundMotion = {};
    /** @type {{x:number,z:number}|null} */
    this.rampExit = null;
    this.crewMotion = new CrewMotion();
    // Landing rebound dip/nod and ramp lateral tip state.
    this.dip = this.nod = this.tip = this.tipSpeed = this.tipSide = 0;
    // Extra bow lift while the hull climbs over its bow wave onto plane.
    this.climbing = 0;
    /** @type {{since:number,fall:number,nose:number,energy:number,sweep?:number,slope?:number}|null} */
    this.landing = null;
    /**
     * Optional rocket motor override when equipped.
     * @type {{trim:number,afloat:(v:number,net:number,top:number)=>number|undefined,aloft:(v:number)=>number}|null}
     */
    this.rocket = null;
    this.rigUp({});
    this.clearance = clearance;
    this.reset();
  }

  /**
   * Configure hull model, outboard rating, canopy, trim mode, and handling gains.
   *
   * @param {{hp?:number|string,canopy?:string,trim?:string,helm?:number|string,troll?:number|string,boat?:string,model?:string}} rig
   */
  rigUp({hp = 150, canopy = 'Navy', trim = 'auto', helm = 1, troll = 1.55, boat = 'montauk', model = '190'}) {
    this.autoTrim = trim === 'auto';
    this.model = boatId(model);
    // How far forward of the 190's transom the outboard hangs.
    this.aft = boats[this.model].aft;
    this.hp = Number(rated(model, hp));
    this.engines = Math.max(1, Math.floor(this.hp / 400));
    this.canopy = canopy;
    this.top = topSpeed(this.hp);
    this.thrust = 5.98 * Math.pow(this.hp / 150, 0.31);
    this.helm = Number(helm);
    this.troll = Number(troll);
    // A boat without a top, by choice or by birth, trades a little thrust for
    // quicker steering. The 17 always drives this way.
    this.open = topless(this.model, boat === 'open');
  }

  /**
   * Gross outboard thrust (m/s²) available at forward speed `m` (m/s).
   * Net torque tapers with shaft speed so reaching the last 20% of top speed
   * takes longer than climbing out of the hole.
   *
   * @param {number} m
   */
  pullAt(m) {
    return this.thrust * (this.open ? 0.92 : 1) * (0.16 + 0.84 * Math.pow(1 - clamp(m / this.top), 1.4)) + dragAt(m);
  }

  /** True once accumulated strikes have disabled the outboard. */
  get disabled() {
    return this.snags >= MAX_SNAGS;
  }

  /**
   * Prepare the hull for a teleport / chart jump: clear wave and crew state,
   * and start the brief surface drop-in animation unless reduced motion is set.
   *
   * @param {boolean} [reduced=false]
   */
  dropIn(reduced = false) {
    this.climbing = 0;
    this.rampExit = null;
    // A chart jump changes the water and velocity under both feet; forget that
    // load before the new landing, even if a cast holds time.
    this.crewMotion.reset();
    Object.assign(this, {floatState: null, surge: 0, swell: 0, bank: 0, vent: 0, slam: 0});
    this.arrival = reduced ? -1 : 0;
    this.settleY = reduced ? 0 : DROP_HEIGHT;
    this.linedUp = false;
  }

  /**
   * Level the hull cleanly when anchoring for a cast haul, so a prior turn,
   * wave, or arrival bounce does not stay frozen at the bait pole.
   */
  settleAtAnchor() {
    this.dropIn(true);
    this.heave = this.rock = this.roll = this.pitch = 0;
  }

  /** Return the boat to its home berth with fresh gear, clean hull, and zero motion. */
  reset() {
    /** @type {{u:number,v:number,turn?:number}|null} */
    this.tidal = null;
    // Taking the wheel on the film's run at a ramp: the current waits until
    // the visitor steers or jumps, or it would carry them onto the ramp's edge.
    this.linedUp = false;
    this.setScale = 1;
    this.arrival = -1;
    this.settleY = 0;
    repair(this);
    clearFlight(this);
    this.tip = this.tipSpeed = this.tipSide = this.climbing = 0;
    this.crewMotion.reset();
    this.record = this.lastJump = this.landings = 0;
    this.launchKind = this.lastKind = this.launchRamp = this.lastRamp = '';
    this.pounding = this.coolOff = this.hitTimer = this.deckWet = this.salt = this.spray = 0;
    Object.assign(this, {
      ...this.home,
      currentX: 0, currentZ: 0,
      boarded: false, flareAge: -1, towSpeed: 0,
      yawRate: 0, steer: 0,
      cans: 0, pantry: [],
      boost: 0, kick: 0, jet: 0,
      slam: 0, resistance: 0, leeway: 0, gust: 0, vent: 0, floatState: null,
      surge: 0, swell: 0, bank: 0,
      trim: 0.08, plow: 0, highBow: 0,
      speed: 0, slip: 0, throttle: 0, climb: 0,
      roll: 0, rock: 0, pitch: 0, heave: 0, impact: 0
    });
  }

  /**
   * Advance the boat by one display frame (`dt` seconds).
   * Substeps propulsion, steering, ramps, and keel collisions at >=100 Hz
   * (scaling higher at arcade speeds) so a dropped frame cannot tunnel through a dock.
   *
   * @param {number} dt Frame timestep in seconds.
   * @param {number} time Elapsed trip time in seconds.
   * @param {number} power Throttle input in [-1, 1].
   * @param {number} wheel Steering input in [-1, 1].
   * @param {boolean} [trolling=false] Whether the electric bow trolling motor is active.
   * @param {string} [ride='aft'] Crew stance ('aft' or 'bow').
   */
  advance(dt, time, power, wheel, trolling = false, ride = 'aft') {
    this.prevX = this.x;
    this.prevZ = this.z;
    this.contactSpeed = this.slideSpeed = 0;
    this.softContact = false;
    this.coolOff = Math.max(0, this.coolOff - dt);
    this.pounding *= Math.exp(-dt * 5.6);

    // Planing factor ramps from 0 at 3 m/s to 1 at 10 m/s; trim extremes cause
    // bow plowing (trim < 0.44) or high-bow porpoising drag (trim > 0.72).
    const plane = clamp((this.speed - 3) / 7);
    if (this.autoTrim) this.trim = damp(this.trim, 0.08 + 0.51 * plane, 2.3, dt);
    this.plow = plane * clamp((0.44 - this.trim) / 0.36);
    this.highBow = plane * clamp((this.trim - 0.72) / 0.28);

    tickWreck(this, dt);

    const substeps = Math.ceil(dt * Math.max(100, Math.abs(this.speed) * 2.1));
    for (let i = 0; i < substeps; i++) {
      this.integrate(dt / substeps, power, wheel, trolling);
    }

    this._updateHullAttitude(dt, time, trolling, ride);
  }

  /**
   * Execute a single fixed-sized physics substep.
   *
   * @param {number} dt Substep duration in seconds.
   * @param {number} power Throttle input in [-1, 1].
   * @param {number} wheel Steering input in [-1, 1].
   * @param {boolean} trolling Whether the electric bow trolling motor is active.
   */
  integrate(dt, power, wheel, trolling) {
    if (Math.abs(wheel) > 0.05 || power < 0 || trolling || this.airborne) this.linedUp = false;
    this.impact = Math.max(0, this.impact - dt);
    this.foulSmoke = Math.max(0, this.foulSmoke - dt * 0.71);
    if (this.disabled) {
      power = wheel = 0;
      trolling = false;
      this.throttle = 0;
      this.boost = 0;
    }

    const bonus = this._stepHelmAndBoost(dt, power, wheel, trolling);
    // Capture pre-step speed magnitude so drag, steering, and drift all see
    // the same speed snapshot within this substep.
    const prevSpeed = this.speed;
    const prevAbsSpeed = Math.abs(prevSpeed);

    this._stepLongitudinalSpeed(dt, power, trolling, bonus, prevSpeed, prevAbsSpeed);
    const tide = this._stepHeadingAndSlip(dt, power, trolling, prevAbsSpeed);

    const velocity = groundVelocity(this, tide);
    this.x += velocity.x * dt;
    this.z += velocity.z * dt;

    rampMotion(this, dt, trolling);
    this._resolveKeelCollisions(velocity, trolling);
  }

  /**
   * Damp throttle/steer inputs and advance boost charge.
   * A full charge waits until the outboard is pulling forward — backing off a
   * pole or trolling cannot waste it — and runs continuously once fired.
   *
   * @param {number} dt
   * @param {number} power
   * @param {number} wheel
   * @param {boolean} trolling
   * @returns {number} Active boost factor in [0, 1].
   */
  _stepHelmAndBoost(dt, power, wheel, trolling) {
    this.throttle = damp(this.throttle, power, power === 0 ? 8 : 5.4, dt);
    this.steer = damp(this.steer, wheel, wheel === 0 ? 8 : 5.8, dt);

    const waitingToFire = this.boost === boostDuration && (trolling || power <= 0 || this.throttle <= 0);
    if (!waitingToFire) this.boost = Math.max(0, this.boost - dt);

    const bonus = trolling || waitingToFire ? 0 : clamp(this.boost);
    this.jet = bonus * clamp(this.throttle * 1.66);
    return bonus;
  }

  /**
   * Advance forward/reverse water speed across outboard thrust, planing/wave drag,
   * reverse braking, optional rocket motor, electric bow trolling motor, coasting
   * friction, airborne air-drag, and seabed/mud drag.
   *
   * @param {number} dt
   * @param {number} power
   * @param {boolean} trolling
   * @param {number} bonus
   * @param {number} prevSpeed
   * @param {number} prevAbsSpeed
   */
  _stepLongitudinalSpeed(dt, power, trolling, bonus, prevSpeed, prevAbsSpeed) {
    const top = (this.top + (boostTop(this.top) - this.top) * bonus) * (1 - 0.145 * this.snags);

    let thrust = this.throttle * (this.throttle < 0 ? 3.4 : this.pullAt(Math.max(0, prevSpeed)) + bonus * (15 + 0.15 * this.top));
    if (!trolling) thrust *= (1 - 0.69 * this.vent) * propellerEfficiency(this.snags);
    // Extra braking authority when reversing against forward motion.
    if (thrust * prevSpeed < 0) thrust *= 1.65 + 0.81 * clamp((prevSpeed - 20) / 22);

    const drag = Math.sign(prevSpeed) * dragAt(prevAbsSpeed) * (1 + 0.54 * this.plow + 0.46 * this.highBow + 1.31 * this.resistance);

    // A rocket motor answers with its own acceleration while it burns, and until
    // the water has slowed the hull back down. See rocket.js.
    const shove = this.rocket?.afloat(prevSpeed, thrust - drag, top);
    this.speed = shove === undefined
      ? clamp(prevSpeed + (thrust - drag) * dt, REVERSE_SPEED_LIMIT, top)
      : clamp(prevSpeed + shove * dt, REVERSE_SPEED_LIMIT, speedLimit);

    // Electric bow trolling motor regulates speed directly through the water.
    if (trolling) this.speed = damp(prevSpeed, power * (power < 0 ? 0.73 : 1) * this.troll, 2.2, dt);

    // Gentle static coasting decay at idle so the hull settles to a true stop.
    if (!trolling && !power && Math.abs(this.throttle) < 0.01) {
      this.speed = Math.sign(this.speed) * Math.max(0, Math.abs(this.speed) - 0.38 * dt);
    }
    if (this.boarded) this.speed = this.towSpeed;
    if (this.airborne) {
      this.speed = this.rocket ? Math.min(speedLimit, prevSpeed + this.rocket.aloft(prevSpeed) * dt) : prevSpeed * Math.exp(-0.021 * dt);
    }

    if (this.rampExit && power > 0) this.rampExit = null;
    ground(this, dt, trolling);
    mudDrag(this, power, dt);
    this.climb = damp(this.climb, clamp((this.speed - prevSpeed) / (dt * 5), -0.46, 1), 3, dt);
  }

  /**
   * Advance heading (`yaw`, `yawRate`), tidal set scaling, and lateral `slip`.
   *
   * @param {number} dt
   * @param {number} power
   * @param {boolean} trolling
   * @param {number} prevAbsSpeed
   * @returns {{u:number,v:number,turn?:number}|null} Active tidal vector for this substep.
   */
  _stepHeadingAndSlip(dt, power, trolling, prevAbsSpeed) {
    // Rudder-like turn rate at displacement speed transitioning to a wider arc on plane.
    const turn = trolling
      ? (this.open ? 0.63 : 0.49) * Math.tanh(this.speed * 1.37)
      : 1.04 * Math.tanh(this.speed * 0.37) / (1 + 0.038 * prevAbsSpeed);

    // Bow motor spends unused thrust countering current while fishing (`holdTide`).
    // Full power releases the assist; a strong tide can still overpower it.
    const tide = activeTide(this);
    const assist = tide && trolling && this.holdTide
      ? clamp(this.troll * (1 - Math.abs(power)) / Math.max(0.001, Math.hypot(tide.u, tide.v)))
      : 0;
    this.setScale = 1 - assist;

    const twist = tide?.turn ? tide.turn * this.setScale / (1 + prevAbsSpeed * 0.5) : 0;

    // In the air, steering banks the hull and bends the flight path; at quad
    // speeds the arc widens so a short tap remains controllable.
    this.yawRate = this.airborne
      ? damp(this.yawRate, Math.min(0.53, 16 / Math.max(1, prevAbsSpeed)) * this.steer, 6.7, dt)
      : damp(this.yawRate, turn * this.helm * this.steer * (this.open && !trolling ? 1.16 : 1) + twist, 4.6, dt);
    this.yaw += this.yawRate * dt;

    // Electric bow drive counters crosswind leeway while working a bait pole.
    const drift = trolling ? 0 : this.leeway * clamp(prevAbsSpeed * 0.45);
    if (!this.airborne) this.slip = damp(this.slip, -this.yawRate * this.speed * 0.24 + drift, 4.2, dt);

    return tide;
  }

  /**
   * Probe three overlapping circles along the keel (amidships, bow, stern) against
   * the basin clearance field. Pushes the hull out of banks/docks, cancels inward
   * momentum while preserving tangential slide, handles soft pluff-mud burial vs
   * hard piling rebound, and converts resolved ground velocity back to the water frame.
   *
   * @param {{sn?:number,cs?:number,x?:number,z?:number,setX?:number,setZ?:number}} velocity
   * @param {boolean} trolling
   */
  _resolveKeelCollisions(velocity, trolling) {
    const {sn, cs, setX, setZ} = velocity;
    let vx = velocity.x;
    let vz = velocity.z;

    for (const offset of [0, 1.85, this.aft - 1.9]) {
      const probeX = this.x + sn * offset;
      const probeZ = this.z - cs * offset;
      const clearance = this.clearance(probeX, probeZ);
      const radius = offset > 0 ? BOW_PROBE_RADIUS : HULL_PROBE_RADIUS;
      if (clearance >= radius) continue;

      // Outward normal from finite differences of the signed clearance field.
      let nx = this.clearance(probeX + GRADIENT_STEP_METERS, probeZ) - this.clearance(probeX - GRADIENT_STEP_METERS, probeZ);
      let nz = this.clearance(probeX, probeZ + GRADIENT_STEP_METERS) - this.clearance(probeX, probeZ - GRADIENT_STEP_METERS);
      const length = Math.hypot(nx, nz) || 1;
      nx /= length;
      nz /= length;

      // Depenetrate the hull along the shore normal.
      this.x += nx * (radius - clearance);
      this.z += nz * (radius - clearance);

      const inwardDot = vx * nx + vz * nz;
      if (inwardDot < 0) {
        if (inwardDot < -1.8) this.impact = 0.18;
        const soft = this.bed && this.bed.bank(probeX, probeZ) <= radius + SOFT_CONTACT_MARGIN;

        // Record the strongest pre-rebound contact of the frame across all keel probes.
        if (-inwardDot > this.contactSpeed) {
          this.contactSpeed = -inwardDot;
          this.slideSpeed = Math.abs(vx * nz - vz * nx);
          this.softContact = !!soft;
        }

        this.crewMotion.bump(-inwardDot, cs * nz - sn * nx, -(cs * nx + sn * nz), soft);

        if (soft && -inwardDot > 0.62) {
          bury(this, -inwardDot, Math.sign(this.speed) || 1, probeX, probeZ);
          vx = (vx - nx * inwardDot) * 0.51;
          vz = (vz - nz * inwardDot) * 0.51;
        } else {
          const rebound = soft ? 1 : HARD_REBOUND_FACTOR;
          vx -= nx * inwardDot * rebound;
          vz -= nz * inwardDot * rebound;
        }

        // Convert post-collision ground velocity back into the water-relative frame.
        const relX = vx - setX;
        const relZ = vz - setZ;
        this.speed = (sn * relX - cs * relZ) * 0.93;
        this.slip = (cs * relX + sn * relZ) * 0.89;
        this.yawRate += clamp((nx * cs + nz * sn) * offset * (-inwardDot) * 0.032, -0.24, 0.24);

        if (this.bed && !trolling) strike(this, soft ? 'mud' : 'impact', -inwardDot);
        if (this.disabled) clearFlight(this);
      }
    }
  }

  /**
   * Update visual hull attitude once per rendered frame: boost squat/kick,
   * heave, roll (inward turn heel or airborne bank), pitch, hump-climb, crew
   * inertia, and gentle idle rock.
   *
   * @param {number} dt
   * @param {number} time Elapsed trip time in seconds.
   * @param {boolean} trolling
   * @param {string} ride Crew ride stance ('aft' or 'bow').
   */
  _updateHullAttitude(dt, time, trolling, ride) {
    // Brief stern squat and a damped return on boost onset; power holds for the
    // full boost while the hull settles back onto plane after the initial hit.
    const age = boostDuration - this.boost;
    const kick = this.kick = this.jet * (1 - Math.exp(-age * 14)) * Math.exp(-age * 2.75) * Math.cos(4.55 * age);

    const speedRatio = Math.abs(this.speed) / this.top;
    const swell = time * 1.54 + this.z * 0.31 + this.x * 0.22;
    if (this.arrival >= 0) settle(this, dt);

    this.heave = this.settleY + 0.028 * Math.sin(swell) + 0.012 * Math.cos(time * 2.7 + this.x * 0.68)
      + 0.133 * speedRatio - 0.092 * this.plow + 0.255 * kick;

    const targetHeel = this.airborne ? -0.31 * this.steer : clamp(-0.22 * this.yawRate * this.speed / 9, -0.412, 0.412);
    this.roll = damp(this.roll, targetHeel, this.airborne ? 6.1 : 4, dt);

    const targetPitch = 0.06 * speedRatio - 0.111 * this.plow + 0.079 * this.highBow + 0.08 * this.climb
      + 0.009 * Math.sin(swell) + 0.006 * Math.sin(time * 2.4 + this.z * 0.61)
      + 0.291 * kick + (this.rocket?.trim ?? 0);
    this.pitch = damp(this.pitch, targetPitch, 4 + 3 * this.jet, dt);

    this.climbing = damp(this.climbing, overTheHump(this, trolling), 2.8, dt);
    this.crewMotion.step(this, dt, trolling ? 'bow' : ride);
    this.rock = 0.012 * Math.sin(0.95 * time + this.x * 0.46) + 0.006 * Math.sin(swell * 1.48);
  }
}
