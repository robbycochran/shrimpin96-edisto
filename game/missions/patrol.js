import {clamp, angle as wrap} from '../math.js';
import {wakeOffense} from './idle-watch.js';
import {aboard} from '../fishing/creel.js';
import {propellerEfficiency} from '../drive.js';

// Limits for one arcade outing. Bucket shrimp count even after a sale.
// Net curios belong in the collection and do not take a rod slot.
export const limit = {rod: 3, shrimp: 384};

export const netCount = creel => (creel?.shrimp || 0) - (creel?.missionShrimp || 0);

export function offense(creel, method) {
  if (method === 'rod' && creel.rodCount > limit.rod) return 'Rod limit exceeded';
  if (method === 'net' && netCount(creel) > limit.shrimp) return 'Shrimp limit exceeded';
  return '';
}

export function seizure(trip) {
  return {
    money: trip.earnings,
    shrimp: aboard(trip),
    fish: trip.creel.rodCount,
    finds: trip.creel.finds,
  };
}

// A stop takes all of it. Say so while there's still time to run.
function listed(trip) {
  const {money, shrimp, fish, finds} = seizure(trip);
  return [money && '$' + money, (shrimp || fish || finds) && 'your catch'].filter(Boolean).join(' and ');
}

export const stakes = trip => 'Get caught and ' + (listed(trip) ? 'lose ' + listed(trip) : 'go back to the landing');
export const kept = trip => (listed(trip) ? 'Kept ' + listed(trip) : 'Clear of DNR');

// Swept hull-wildlife contact geometry and dive response constants.
const MAX_TRANSIT_DT = 0.14;
const MIN_CONTACT_SPEED = 3.4;
const MAX_STEP_JUMP_SLACK = 1.8;
const HULL_CAPSULE_HALF = 1.53;
const TURTLE_RADIUS = 1.15;
const WILDLIFE_RADIUS = 1.12;
const TURTLE_REACH = 0.105;
const WILDLIFE_REACH = 0.245;
const DIVE_REACTION_SEC = 0.123;
const DIVE_MAX_DEPTH = 0.9;
const SURFACE_RECOVERY_RATE = 1.6;

// Project both hull and animal motion into the boat frame. The contact
// patch is a swept capsule, narrow at bow and stern. Test nearest approach
// at the actual crossing time, including an animal that just dived.
function hullContact(last, boat, x, z, depth, t, isTurtle) {
  if (!last || !Number.isFinite(boat.yaw) || boat.airborne || last.air || boat.disabled
      || t <= last.t || t - last.t > MAX_TRANSIT_DT || Math.abs(boat.speed) < MIN_CONTACT_SPEED) {
    return false;
  }
  if (Math.hypot(boat.x - last.x, boat.z - last.z) > Math.abs(boat.speed) * (t - last.t) + MAX_STEP_JUMP_SLACK) {
    return false;
  }

  const cos = Math.cos(boat.yaw);
  const sin = Math.sin(boat.yaw);
  const startSide = last.dx * cos + last.dz * sin;
  const startFore = last.dx * sin - last.dz * cos;
  const deltaSide = (x - boat.x) * cos + (z - boat.z) * sin - startSide;
  const deltaFore = (x - boat.x) * sin - (z - boat.z) * cos - startFore;
  const radius = isTurtle ? TURTLE_RADIUS : WILDLIFE_RADIUS;
  const reach = isTurtle ? TURTLE_REACH : WILDLIFE_REACH;

  // Test capsule overlap and waterline depth at normalized frame time f in [0, 1].
  function overlap(fraction) {
    const f = clamp(fraction);
    const side = startSide + deltaSide * f;
    const end = Math.max(0, Math.abs(startFore + deltaFore * f) - HULL_CAPSULE_HALF);
    return side * side + end * end < radius * radius
      && last.depth + (depth - last.depth) * f >= -reach - 1e-6;
  }

  if (Math.max(depth, last.depth) < -reach) return false;
  // Check frame endpoints, closest lateral pass, and waterline crossing.
  if (overlap(0) || overlap(1) || (deltaSide && overlap(-startSide / deltaSide))) return true;
  if (depth !== last.depth && overlap((-reach - last.depth) / (depth - last.depth))) return true;

  // Check closest approach to the bow and stern capsule end-caps.
  const dd = deltaSide * deltaSide + deltaFore * deltaFore;
  return dd > 0 && (
    overlap(-(startSide * deltaSide + (startFore - HULL_CAPSULE_HALF) * deltaFore) / dd)
    || overlap(-(startSide * deltaSide + (startFore + HULL_CAPSULE_HALF) * deltaFore) / dd)
  );
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Only fast hull crossings at the waterline count. Track relative
// displacement for one frame so a booster cannot skip over a small turtle.
export function transit(p, boat, x, z, t, depth, isTurtle) {
  const prev = p.last;
  const dt = prev ? t - prev.t : 0;
  const dist = Math.hypot(x - boat.x, z - boat.z);
  const danger = clamp((3.8 - dist) / 2);

  // An animal cannot get 0.9 m below the surface in one frame. At idle
  // it has ample time to dive; fast boats can arrive before it clears.
  const diveSpeed = isTurtle ? 2.8 : 4.2;
  const continuous = prev && dt >= 0 && dt <= MAX_TRANSIT_DT;
  if (!continuous || !danger) p.alert = 0;
  else p.alert += dt;

  const reaction = Math.min(dt, Math.max(0, p.alert - DIVE_REACTION_SEC));
  const dive = continuous
    ? p.dive + clamp(danger - p.dive, -dt * SURFACE_RECOVERY_RATE, reaction * diveSpeed)
    : danger;
  p.dive = dive;

  const y = depth - DIVE_MAX_DEPTH * dive;
  const hit = !p.touched && hullContact(prev, boat, x, z, y, t, isTurtle);
  if (hit) p.touched = true;

  const mark = (p.last ??= {});
  mark.x = boat.x;
  mark.z = boat.z;
  mark.air = boat.airborne;
  mark.dx = x - boat.x;
  mark.dz = z - boat.z;
  mark.t = t;
  mark.depth = y;
  return {y, hit};
}

// Pursuit, boarding, and escape thresholds.
const HOLD_SECONDS = 1.55;
const MIN_SPAWN_CLEARANCE = 2.5;
const SIGHT_CLEARANCE = 1.98;
const STEP_CLEARANCE = 1.43;
const CHANNEL_BIAS_CLEARANCE = 2.6;
const BOARDING_RANGE = 8.4;
const PARALLEL_RANGE = 8.1;
const DIRECT_SIGHT_RANGE = 180;
const BREADCRUMB_STEP = 2.4;
const MAX_TRAIL_POINTS = 140;
const SPAWN_DISTANCES = [56, 41, 25, 15, 9, 6];
const WARMUP_YAW_RATE = 2.25;
const CHASE_YAW_RATE = 2.2;
const PATROL_MAX_SPEED = 21;
const SPEEDING_MAX_SPEED = 29;
const PATROL_TIMEOUT_SEC = 32;
const PATROL_HARD_TIMEOUT_SEC = 58;
const PATROL_CLOSE_RANGE = 9;

export const escapeRange = 124;
export const escapeSeconds = 2;
export const takeoverSeconds = 5;

export function withinLaunchRange(boat, station, margin = 0) {
  const gap = distance(boat, station);
  return gap > 6 + margin && gap < 108 - margin;
}

// Only rendering and charts share the contact. Real stops still consult
// traffic.patrol, so a course skiff cannot board the player or issue a fine.
export const patrolContact = traffic => (traffic.patrol?.active ? traffic.patrol : traffic.missionPatrol);

// The one line about a chase, the same for DNR and for a course skiff.
export function chaseText({range, clear, hold, station}) {
  const who = station?.owner ?? 'DNR';
  if (clear) return 'Hold lead · ' + (escapeSeconds - clear).toFixed(1) + 's';
  return (hold ? who + ' closing!' : 'Outrun ' + who)
    + ' · ' + Math.min(escapeRange, Math.floor(range)) + '/' + escapeRange + ' m';
}

// A course owns its own pursuer. It follows the boat and reports the
// outcome without touching the idle watch, ticket, cargo or camera.
export class Chase {
  half = 3.36;
  radius = 1.14;
  trail = [];

  constructor(clearance) {
    this.gap = clearance;
    this.reset();
  }

  reset() {
    this.active = false;
    this.caught = false;
    this.reason = '';
    this.station = null;
    this.speeding = false;
    this.inSight = true;
    this.closing = false;
    this.age = 0;
    this.speed = 0;
    this.hold = 0;
    this.clear = 0;
    this.lead = 0;
    this.trail.length = 0;
  }

  // Keep a navigable path around each point of land. Endpoints may
  // approach mud or a dock, so check the water up to boarding distance.
  sight(to, r = 4.1) {
    const d = distance(this, to);
    for (let s = 0.6; s < d - r; s += 1.1) {
      if (this.gap(this.x + (to.x - this.x) * s / d, this.z + (to.z - this.z) * s / d) < SIGHT_CLEARANCE) {
        return false;
      }
    }
    return true;
  }

  // Try the aft quarters first for a clear look at the officer. Include
  // dead astern and straight ahead for a channel boxed in by docks.
  findSpawn(boat) {
    const base = boat.yaw + Math.PI;
    for (const d of SPAWN_DISTANCES) {
      for (let i = 0; i < 34; i++) {
        const a = base + ((i & 1) ? -1 : 1) * ((4 + (i >> 1)) % 17) * Math.PI / 16;
        const px = boat.x + d * Math.sin(a);
        const pz = boat.z - d * Math.cos(a);
        if (this.gap(px, pz) < MIN_SPAWN_CLEARANCE) continue;
        this.x = px;
        this.z = pz;
        if (this.sight(boat)) return true;
      }
    }
    return false;
  }

  // A chase already under way passes the pursuer's pose and carries on.
  launch(b, station = null, allowSpawn = !station, rolling = null) {
    if (this.active) return false;
    this.reset();
    this.lastX = b.x;
    this.lastZ = b.z;
    let found = false;

    if (rolling) {
      this.x = rolling.x;
      this.z = rolling.z;
      found = this.gap(this.x, this.z) > MIN_SPAWN_CLEARANCE && this.sight(b);
      if (found) this.lead = distance(this, b);
    }

    // A visible watch boat switches its own lights on at the mooring.
    // Do not cut across a pier to reach a skipper in the next creek.
    if (!found && station && withinLaunchRange(b, station)) {
      this.x = station.x;
      this.z = station.z;
      if (this.gap(this.x, this.z) > MIN_SPAWN_CLEARANCE && this.sight(b)) {
        this.station = station;
        found = true;
      }
    }

    // A named skiff must leave its own mooring. Never substitute a boat
    // behind the player when the owner is out of range or behind a pier.
    if (!found && !allowSpawn) return false;
    if (!found) found = this.findSpawn(b);
    if (!found) return false;

    this.active = true;
    this.yaw = this.station?.yaw ?? Math.atan2(b.x - this.x, this.z - b.z);
    this.range = distance(this, b);
    this.speed = 3.2;
    if (this.lead) {
      this.yaw = rolling.yaw;
      this.speed = rolling.speed;
    }
    this.trail.push({x: b.x, z: b.z});
    return true;
  }

  // Leave room to pull away on the starter motor, including after a
  // fouled prop. Ordinary patrols have their own speed and time limits.
  maxSpeed(b) {
    return Math.min(PATROL_MAX_SPEED, b.top * 0.8 * propellerEfficiency(b.snags));
  }

  // Update the player's breadcrumb trail and return the current steer target.
  resolveTarget(b, direct) {
    const path = this.trail;
    if (!path.length || distance(b, path.at(-1)) > BREADCRUMB_STEP) {
      path.push({x: b.x, z: b.z});
      if (path.length > MAX_TRAIL_POINTS) path.shift();
    }
    // Even with the skipper in sight, keep the last few clear waypoints.
    // They can be the only way around the inside of a tight bend.
    if (direct) {
      if (path.length > 4) path.splice(0, path.length - 4);
      return b;
    }
    while (path.length > 1 && distance(this, path[0]) < 3) path.shift();
    // Find the latest reachable breadcrumb if the skipper turns a corner.
    for (let i = path.length - 1; i > 0; i -= 2) {
      if (distance(this, path[i]) < 98 && this.sight(path[i], 0)) {
        path.splice(0, i);
        break;
      }
    }
    return path[0];
  }

  // At planing speed the bow can sweep past the intended line. Look
  // several metres ahead and bias the turn toward the open channel.
  steerHeading(target, playerRange) {
    let angle = Math.atan2(target.x - this.x, this.z - target.z);
    const scan = Math.min(5.8, Math.max(1.1, this.speed * 0.39), distance(this, target));
    const probeX = this.x + Math.sin(this.yaw) * scan;
    const probeZ = this.z - Math.cos(this.yaw) * scan;
    const room = this.gap(probeX, probeZ);
    if (room < CHANNEL_BIAS_CLEARANCE && playerRange > BOARDING_RANGE) {
      const dx = this.gap(probeX + 0.75, probeZ) - this.gap(probeX - 0.75, probeZ);
      const dz = this.gap(probeX, probeZ + 0.75) - this.gap(probeX, probeZ - 0.75);
      const weight = clamp((CHANNEL_BIAS_CLEARANCE - room) * 0.9);
      angle = Math.atan2(Math.sin(angle) + weight * dx, Math.cos(angle) - weight * dz);
    }
    return angle;
  }

  advance(b, dt) {
    if (!this.active || this.caught || dt <= 0) return;
    this.age += dt;

    // Give the skipper a beat to stow gear before the patrol planes.
    if (!this.lead && this.age < (this.speeding ? 0.61 : 1.6)) {
      this.lastX = b.x;
      this.lastZ = b.z;
      this.range = distance(this, b);
      const heading = Math.atan2(b.x - this.x, this.z - b.z) - this.yaw;
      this.yaw += clamp(wrap(heading), -dt * WARMUP_YAW_RATE, dt * WARMUP_YAW_RATE);
      this.speed = 0;
      return;
    }

    const d = distance(this, b);
    const direct = d <= DIRECT_SIGHT_RANGE && this.sight(b);
    this.inSight = direct;
    const target = this.resolveTarget(b, direct);

    const angle = this.steerHeading(target, d);
    const diff = wrap(angle - this.yaw);

    // At idle the officer turns to lie parallel before boarding, leaving room
    // astern for outboards and the patrol's long bow if approaching end-on.
    // A skipper who just took the wheel keeps initial lead during takeoverSeconds.
    const axis = angle - b.yaw;
    const stop = Math.max(5.96 + 1.9 * Math.cos(axis) ** 2, this.age < takeoverSeconds ? this.lead : 0);
    const parallel = b.yaw + (Math.cos(axis) < 0 ? Math.PI : 0);
    const turn = direct && d < PARALLEL_RANGE && Math.abs(b.speed || 0) < 3.5
      ? wrap(parallel - this.yaw)
      : diff;
    this.yaw += clamp(turn, -dt * CHASE_YAW_RATE, dt * CHASE_YAW_RATE);

    const align = Math.max(0, Math.cos(diff));
    const closing = ((b.x - this.lastX) * Math.sin(angle) - (b.z - this.lastZ) * Math.cos(angle)) / dt;
    this.lastX = b.x;
    this.lastZ = b.z;

    const pace = clamp(direct ? closing + Math.sqrt(17 * Math.max(0, d - stop)) : 15, 0, this.maxSpeed(b));
    const maxAccel = (this.speeding ? 7.45 : 4.35) * dt;
    this.speed = Math.max(0, this.speed + clamp(pace * align - this.speed, -13 * dt, maxAccel));

    const step = Math.min(Math.max(0, d - stop + 0.1), this.speed * dt);
    const nx = this.x + Math.sin(this.yaw) * step;
    const nz = this.z - Math.cos(this.yaw) * step;
    if (this.gap(nx, nz) > STEP_CLEARANCE) {
      this.x = nx;
      this.z = nz;
    } else {
      this.speed = 0;
    }

    const previous = this.range;
    this.range = distance(this, b);
    this.closing = this.range < previous - 0.5 * dt;

    const alongside = direct && this.range < BOARDING_RANGE && !b.airborne && this.age > 1.65;
    this.hold = alongside ? this.hold + dt : Math.max(0, this.hold - 2 * dt);
    if (this.hold >= HOLD_SECONDS) {
      this.speed = 0;
      this.caught = true;
      return 'caught';
    }

    this.clear = this.range >= escapeRange ? this.clear + dt : 0;
    if (this.clear > escapeSeconds) {
      this.reset();
      return 'escaped';
    }
  }
}

// Regular enforcement can call off a long pursuit. A mission requires
// the skipper to actually open and hold the gap, even on a slow motor.
export class Patrol extends Chase {
  start(b, reason, station = null, rolling = null) {
    if (!reason || !this.launch(b, station, true, rolling)) return false;
    this.reason = reason;
    // A pursuer already on the stern keeps the ordinary pace, or full
    // throttle could never get away from it.
    this.speeding = reason === wakeOffense && !this.lead;
    return true;
  }

  maxSpeed() {
    return this.speeding ? SPEEDING_MAX_SPEED : PATROL_MAX_SPEED;
  }

  advance(b, dt) {
    const result = super.advance(b, dt);
    if (dt > 0 && this.active && !this.caught
        && ((this.age > PATROL_TIMEOUT_SEC && this.range > PATROL_CLOSE_RANGE)
          || this.age > PATROL_HARD_TIMEOUT_SEC)) {
      this.reset();
      return 'escaped';
    }
    return result;
  }
}
