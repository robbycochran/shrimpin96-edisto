// Channel centerline graph, collision-checked routing, trawler berthing, and
// chart autopilot controller.
import {jumps, clearFlight, approachCans} from './jumps.js';
import {dragAt} from './drive.js';
import {angle, clamp} from './math.js';
import {
  waypoints, beachJunction, oceanRun, soundRun, riverFork,
  dawhooRun, northRun, coosawRun, morganRun, coastWeight, UNIT, launch
} from './channel.js';
import {excursions} from './sites.js';
import {crabRun} from './fishing/pots.js';

// Navigation and autopilot tuning constants.
const ACTIVITY_RADIUS_METERS = 160;
const PASSAGE_SAMPLE_STEP_METERS = 5;
const MIN_ENDPOINT_CLEARANCE = 8;
const WAYPOINT_TRIM_DISTANCE = 9;
const BERTH_CLEARANCE_METERS = 11;
const BERTH_POT_MARGIN_SQ = 81; // 9 m squared
const POT_AVOID_LATERAL_METERS = 6;
const POT_CLEAR_OFFSET_METERS = 7;
const RAMP_LEAD_MAX_OFFSET = 6;
const RAMP_LEAD_CLEARANCE = 6;
const STUCK_TIMEOUT_SECONDS = 5;

// Build a rooted tree of channel-centerline nodes. Every branch attaches to an
// earlier node via `parent`, so any two points in the basin can connect by
// walking up to their lowest common ancestor.
const lane = [];

/** Append a sequence of `[x, z]` waypoints to the channel tree under `parent`. */
function branch(points, parent) {
  for (const [x, z] of points) {
    lane.push({x, z, parent});
    parent = lane.length - 1;
  }
}

// Pass on the channel side of the marina scow. The original centerline
// runs through its tender. Leave the chart and pickup locations alone.
branch(waypoints.with(11, [212 * UNIT, 96 * UNIT]), -1);
branch(oceanRun, beachJunction);
const endOfBeach = lane.length - 1;
branch(soundRun, waypoints.length);
const endOfSound = lane.length - 1;
branch(coosawRun, endOfSound);
branch(morganRun, endOfSound);
branch(dawhooRun, riverFork);
branch(northRun, endOfBeach);

const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);

/** World heading (radians, 0 = North / -z, clockwise positive) from `a` to `b`. */
const bearing = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);

/** Named shrimping grounds along the main creek and river channels. */
export const grounds = [
  [6, 'Big Bay Creek'],
  [18, 'South Edisto'],
  [26, 'Fenwick Cut'],
  [32, 'Ashepoo River'],
  [38, 'Mosquito Creek']
].map(([i, name]) => ({...lane[i], name, yaw: bearing(lane[i], lane[i + 1])}));

// Depart down the fairway. At a waterfront stop, `lookYaw` keeps the landmark
// framed until the first throttle input, independent of the hull heading.
export const places = [
  {...launch, name: 'Live Oak Landing'},
  {x: 207 * UNIT, z: 99 * UNIT, yaw: 5.47, lookYaw: 4.32, name: 'Pressley’s'},
  {x: 270 * UNIT, z: 386 * UNIT, yaw: 4.07, lookYaw: 5.59, name: 'Edisto Beach'},
  {...lane[waypoints.length - 1], yaw: 3.5, lookYaw: 4.63, name: 'B&B Seafood'},
  {x: -168 * UNIT, z: 85 * UNIT, yaw: 5.91, name: 'Pine Island'},
  {x: -779 * UNIT, z: 499 * UNIT, yaw: 5.46, name: 'Otter Island'}
];

/** All selectable chart destinations (grounds, landings, excursions, crab run, jumps). */
export const destinations = [...grounds, ...places, ...excursions, crabRun, ...jumps];

/**
 * Proximity factor in [0, 1] for how close `(x, z)` is to any named shrimping
 * ground (linearly tapering to 0 at 160 m).
 */
export function activity(x, z) {
  let near = 0;
  for (const ground of grounds) {
    near = Math.max(near, 1 - Math.hypot(ground.x - x, ground.z - z) / ACTIVITY_RADIUS_METERS);
  }
  return near;
}

/**
 * Check whether the straight line from `a` to `b` stays in safe water.
 * Samples every 5 m and requires wider clearance near open coast (`coastWeight`).
 */
function passage(a, b, clearance) {
  const steps = Math.ceil(distance(a, b) / PASSAGE_SAMPLE_STEP_METERS);
  // A low-speed final rescue approach can safely use a narrower stretch than
  // an offshore passage while still enforcing land and dock collision checks.
  const alongsideRescue = b.rescue && steps <= 13;
  for (let i = 1; i < steps; i++) {
    const x = a.x + (b.x - a.x) * i / steps;
    const z = a.z + (b.z - a.z) * i / steps;
    const required = alongsideRescue ? 8 : 9 + 13 * coastWeight(x, z);
    if (clearance(x, z) < required) return false;
  }
  return true;
}

/** Find the index of the nearest channel-tree node reachable in a clear straight line. */
function join(point, clearance) {
  const options = lane.map((node, i) => ({i, d: distance(point, node)})).sort((a, b) => a.d - b.d);
  return options.find(option => passage(point, lane[option.i], clearance))?.i;
}

/**
 * Plan a collision-checked route from `start` to `end`.
 * Returns either a direct leg `[end]` if the straight line is clear, or a
 * sequence of channel-centerline waypoints joining `start` and `end` through
 * their lowest common ancestor in `lane`. Returns `[]` if no safe route exists.
 */
export function course(start, end, clearance) {
  if (clearance(start.x, start.z) < MIN_ENDPOINT_CLEARANCE || clearance(end.x, end.z) < MIN_ENDPOINT_CLEARANCE) {
    return [];
  }
  if (passage(start, end, clearance)) return [end];

  const startNode = join(start, clearance);
  const endNode = join(end, clearance);
  if (startNode === undefined || endNode === undefined) return [];

  // Walk from each node up to the root, then strip the shared ancestor tail so
  // the lowest common junction appears exactly once.
  const chainToRoot = index => {
    const path = [];
    while (index >= 0) {
      path.push(lane[index]);
      index = lane[index].parent;
    }
    return path;
  };

  const left = chainToRoot(startNode);
  const right = chainToRoot(endNode);
  while (left.length > 1 && right.length > 1 && left.at(-2) === right.at(-2)) {
    left.pop();
    right.pop();
  }
  right.pop();

  const path = left.concat(right.reverse());
  if (distance(start, path[0]) < WAYPOINT_TRIM_DISTANCE) path.shift();
  if (path.length && distance(end, path.at(-1)) < WAYPOINT_TRIM_DISTANCE) path.pop();
  path.push(end);
  return path;
}

/**
 * Choose a clear berth alongside a working vessel (`v`) with room for its nets.
 * Spreads eight berths down opposite beams so multiple skippers can jump to
 * the same trawler without overlapping.
 *
 * When `from` is supplied (autopilot drive), approaches on the nearer beam to
 * avoid crossing the tow; when omitted (chart jump), keeps each `seat` on its
 * own bearing and adjusts radial distance if a crab pot occupies the spot.
 */
export function alongside(v, seat, clearance, pots = [], from) {
  let berthIndex = Math.max(0, seat - 1);
  if (from) {
    const across = (from.x - v.x) * Math.cos(v.yaw) + (from.z - v.z) * Math.sin(v.yaw);
    berthIndex = across >= 0 ? 3 : 2;
  }

  const radii = from ? [37, 27, 48, 20] : [37, 51, 29, 65];
  const attempts = from ? 8 : 1;
  for (const radius of radii) {
    for (let i = 0; i < attempts; i++) {
      const slot = (i + berthIndex) % 8;
      const side = slot % 2 ? 1 : -1;
      const angleOffset = v.yaw + side * (1.23 + Math.floor(slot / 2) * 0.37);
      const x = v.x + radius * Math.sin(angleOffset);
      const z = v.z - radius * Math.cos(angleOffset);
      if (clearance(x, z) < BERTH_CLEARANCE_METERS || pots.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < BERTH_POT_MARGIN_SQ)) {
        continue;
      }
      return {
        x,
        z,
        yaw: Math.atan2(v.x - x + Math.sin(v.yaw) * 5, z - v.z + Math.cos(v.yaw) * 5)
      };
    }
  }
}

/**
 * Compute a heading bias (radians) to steer around the nearest uncut crab pot
 * or channel marker directly ahead along `heading`. Keeps a moving-target route
 * from slicing across a string of floats, and any route off a marker's post.
 */
function clearFloats(boat, heading, reach, near) {
  const sn = Math.sin(heading);
  const cs = Math.cos(heading);
  let closestAhead = Math.min(reach, 39 + Math.max(0, boat.speed));
  let bend = 0;

  for (const pot of near) {
    if (pot.cut) continue;
    const dx = pot.x - boat.x;
    const dz = pot.z - boat.z;
    const along = dx * sn - dz * cs;
    const across = dx * cs + dz * sn;
    if (along <= 0 || along >= closestAhead || Math.abs(across) > POT_AVOID_LATERAL_METERS) continue;

    closestAhead = along;
    const lateralTarget = across < 0 ? POT_CLEAR_OFFSET_METERS + across : across - POT_CLEAR_OFFSET_METERS;
    bend = Math.atan2(lateralTarget, Math.max(along, 12));
  }
  return bend;
}

/**
 * Create the chart navigation & autopilot controller for the player's boat.
 * Handles destination selection, instant chart jumps (with tidal current lead
 * for jump ramps), dynamic replotting for moving targets, and helm output.
 */
export function pilot(boat, basin, trip, notify, arrive) {
  let target = grounds[0];
  let route = [];
  let stuck = 0;
  let lastDistance = 0;
  let replotTimer = 0;

  const preview = {x: 0, z: 0, yaw: 0};
  const flow = {};

  function cancel() {
    route = [];
    stuck = 0;
    lastDistance = 0;
  }

  /**
   * Offset a jump-ramp starting point and heading slightly upcurrent so cross-
   * current drift carries the boat cleanly through both approach cans and onto
   * the ramp lip. Used both for chart scenery preloading and actual departure.
   */
  function leadRamp(point) {
    const water = trip.currentAt?.(point.x, point.z, flow);
    if (!water) return;
    const cs = Math.cos(point.yaw);
    const sn = Math.sin(point.yaw);
    const run = distance(point, target.pad) - (approachCans[0] + approachCans[1]) / 2;
    // Estimate run-up time from rest to halfway between the pickups, allowing
    // for throttle lag and drag, then split compensation between position and yaw.
    const seconds = 1.2 * Math.sqrt(2 * run / boat.thrust);
    const offset = clamp((water.u * cs + water.v * sn) * seconds / 2, -RAMP_LEAD_MAX_OFFSET, RAMP_LEAD_MAX_OFFSET);
    const shiftedX = point.x - offset * cs;
    const shiftedZ = point.z - offset * sn;
    if (boat.clearance(shiftedX, shiftedZ) >= RAMP_LEAD_CLEARANCE) {
      point.x = shiftedX;
      point.z = shiftedZ;
      point.yaw -= Math.atan2(offset, run);
    } else {
      point.yaw -= Math.atan2(2 * offset, run);
    }
  }

  function approach() {
    if (!trip.currentAt || !jumps.includes(target)) return target;
    preview.x = target.x;
    preview.z = target.z;
    preview.yaw = bearing(target, target.pad);
    leadRamp(preview);
    return preview;
  }

  function stop(jumped = false) {
    boat.speed = boat.slip = boat.throttle = boat.yawRate = boat.steer = boat.climb = 0;
    if (target.pad) boat.yaw = bearing(boat, target.pad);
    if (jumped && jumps.includes(target)) leadRamp(boat);
    cancel();
    arrive(target);
  }

  /**
   * Commit to the selected target, either by instant chart `jump` or by
   * plotting an autopilot `course`. Returns `true` if navigation started.
   */
  function go(jump, reject = notify) {
    if (boat.airborne || boat.riding) {
      reject('Land first');
      return false;
    }
    if (trip.phase !== 'idle') {
      reject('Finish hauling first');
      return false;
    }
    if (target.track) {
      const point = target.track(jump ? null : boat);
      if (!point) return false;
      Object.assign(target, point);
      replotTimer = 0;
    }
    if (boat.clearance(target.x, target.z) < RAMP_LEAD_CLEARANCE) {
      reject('Choose deeper water');
      return false;
    }
    if (!jump) {
      const path = course(boat, target, basin.clearance);
      if (!path.length) {
        reject('No route · Try Jump');
        return false;
      }
      route = path;
      stuck = lastDistance = 0;
    }
    if (trip.active) trip.toggle(boat);
    if (jump) {
      clearFlight(boat);
      boat.yaw = target.yaw ?? bearing(boat, target);
      boat.x = target.x;
      boat.z = target.z;
      boat.boost = boat.jet = boat.kick = 0;
      stop(true);
    }
    return true;
  }

  /**
   * Periodically replot the route toward a moving target (`target.track`).
   * Keeps established channel legs at long range, then refreshes the final
   * approach every second once inside 155 m. Returns `false` if the route is lost.
   */
  function replotMovingTarget(dt) {
    if (!target.track || (replotTimer -= dt) > 0) return true;
    const point = target.track(boat);
    const currentMark = route.length > 1 ? route[0] : null;
    const path = point && course(currentMark || boat, point, basin.clearance);
    if (!path?.length) {
      cancel();
      notify('Lost approach · take the helm');
      return false;
    }
    Object.assign(target, point);
    route = currentMark ? [currentMark, ...path] : path;
    replotTimer = distance(boat, target) < 155 ? 1 : 12;
    return true;
  }

  /**
   * Compute `[throttle, steer]` helm commands for the current frame.
   * Manual throttle/steering or starting a cast immediately cancels autopilot.
   */
  function drive(dt, throttle, steering) {
    if (!route.length) return [throttle, steering];
    if (steering || throttle || trip.active) {
      cancel();
      return [throttle, steering];
    }
    if (!replotMovingTarget(dt)) return [0, 0];

    // Advance past intermediate waypoints once inside a speed-scaled capture radius.
    while (route.length > 1 && distance(boat, route[0]) < clamp(boat.speed * 1.6, 9, 34)) {
      route.shift();
    }

    const next = route[0];
    const distToNext = distance(boat, next);
    const ship = target.trawler;

    // If a trawler turns during arrival, settle on the current side instead of
    // chasing the assigned berth across its bow.
    if (ship && distance(boat, ship) < 40) {
      const across = (boat.x - ship.x) * Math.cos(ship.yaw) + (boat.z - ship.z) * Math.sin(ship.yaw);
      if (Math.abs(across) > 15) {
        stop();
        return [0, 0];
      }
    }
    if (route.length === 1 && distToNext < (ship ? 10 : 5)) {
      stop();
      return [0, 0];
    }

    // Desired heading: direct bearing + pot and marker avoidance - tidal crab angle,
    // damped by current yaw rate to prevent overshooting and circling the mark.
    const heading = bearing(boat, next);
    const floatBend = target.near && clearFloats(boat, heading, distToNext, target.near) ||
      clearFloats(boat, heading, distToNext, basin.markers ?? []);
    const speed = Math.max(0, boat.speed);
    const crossCurrent = boat.tidal ? boat.tidal.u * Math.cos(heading) + boat.tidal.v * Math.sin(heading) : 0;
    const crabAngle = Math.asin(clamp(crossCurrent / Math.max(speed, 2), -0.55, 0.55));
    const yawError = angle(heading + floatBend - crabAngle - boat.yaw - 0.36 * boat.yawRate);

    // Target speed profile: taper for remaining distance, rescue final leg,
    // sharp turns, and immediate collision danger ahead.
    let goalSpeed = Math.min(boat.top * 0.86, 21, Math.sqrt(2.7 * distToNext));
    if (target.rescue && route.length === 1 && distToNext < 65) goalSpeed = Math.min(goalSpeed, 6);
    goalSpeed = Math.min(goalSpeed, Math.max(1.75, 15 / (1 + 9 * Math.abs(yawError))));
    if (route.length === 1) goalSpeed = Math.min(goalSpeed, 0.39 * distToNext);
    if (Math.abs(yawError) > 1) goalSpeed = 1.94;

    const lookAhead = Math.max(5, speed * 0.8);
    if (boat.clearance(boat.x + Math.sin(boat.yaw) * lookAhead, boat.z - Math.cos(boat.yaw) * lookAhead) < 4) {
      goalSpeed = 0;
    }

    // Hand the helm back if the boat stops making progress or hits something.
    stuck = lastDistance && distToNext >= lastDistance - 0.055 * dt ? stuck + dt : 0;
    if (stuck > STUCK_TIMEOUT_SECONDS || boat.impact > 0) {
      cancel();
      notify('Course interrupted · take the helm');
      return [0, 0];
    }
    lastDistance = distToNext;

    const power = (dragAt(goalSpeed) + 2.6 * (goalSpeed - boat.speed)) / boat.pullAt(speed);
    return [clamp(power, -0.8, 1), clamp(yawError * 2.5, -1, 1)];
  }

  /** Total remaining route distance in meters from the boat's current position. */
  function remaining() {
    let total = 0;
    let from = boat;
    for (const waypoint of route) {
      total += distance(from, waypoint);
      from = waypoint;
    }
    return total;
  }

  return {
    cancel,
    drive,
    go,
    remaining,
    select(point) {
      cancel();
      target = point;
    },
    get approach() { return approach(); },
    get target() { return target; },
    get route() { return route; }
  };
}
