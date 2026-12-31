// Shared, map-agnostic scalar math and deterministic PRNG helpers.
// Zero imports and browser-global free so simulation, worker, server,
// and rendering modules can use them without pulling in coastline data.

/**
 * Clamp `v` to the closed interval `[lo, hi]` (defaults to `[0, 1]`).
 * @param {number} v
 * @param {number} [lo=0]
 * @param {number} [hi=1]
 * @returns {number}
 */
export const clamp = (v, lo=0, hi=1) => Math.max(lo, Math.min(hi, v));

// Linear interpolation from `a` to `b` by factor `t`.
export const mix = (a, b, t) => a + (b-a)*t;

/**
 * Frame-rate-independent exponential smoothing from `a` toward `b`.
 * @param {number} a
 * @param {number} b
 * @param {number} rate
 * @param {number} dt
 * @returns {number}
 */
export const damp = (a, b, rate, dt) => mix(a, b, 1-Math.exp(-rate*dt));

/**
 * Wrap a radian angle into `[-Math.PI, Math.PI]`.
 * @param {number} a
 * @returns {number}
 */
export const angle = a => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Deterministic 32-bit LCG (Numerical Recipes constants) yielding `[0, 1)`.
 * A dense tile can draw thousands of samples; the single `Uint32Array` slot
 * wraps each update so both checkpoints and fractions remain unsigned.
 * @param {number} seed
 * @returns {(() => number) & {state: () => number}}
 */
export function randomSeed(seed) {
  const state = new Uint32Array(1);
  state[0] = seed;
  let started = false;
  const next = () => {
    started = true;
    state[0] = Math.imul(1664525, state[0])+1013904223;
    return state[0]/4294967296;
  };
  // Before the first draw callers can still read the original seed.
  next.state = () => started ? state[0] : seed;
  return next;
}
