/**
 * Coordinates: compact integers that describe one aspect of a cubie state.
 *
 * The original solver used three pattern databases (corner permutation,
 * middle-slice edge permutation, and the remaining edge permutation) as its
 * IDA* heuristic. This port keeps the same idea but splits the work into
 * Kociemba's two phases, so the coordinates are the ones that phase uses:
 *
 *   phase 1  twist  (corner orientation, 0..2186)
 *            flip   (edge orientation,   0..2047)
 *            slice  (which four edges are in the middle slice, 0..494)
 *   phase 2  cornerPerm   (corner permutation, 0..40319)
 *            udEdgePerm   (permutation of the eight U/D edges, 0..40319)
 *            sliceSorted  (permutation of the four slice edges, 0..23)
 *
 * Every coordinate is packed the same way the original packed its keys:
 * a factorial-number system for permutations, base-3 for corner orientation,
 * base-2 for edge orientation.
 */

export const N_TWIST = 2187;
export const N_FLIP = 2048;
export const N_SLICE = 495;
export const N_CORNER_PERM = 40320;
export const N_UD_EDGE_PERM = 40320;
export const N_SLICE_SORTED = 24;

// Corner orientation: each of the eight corners is 0, 1 or 2; the last is
// determined by the others, so 3^7 = 2187.
export function getTwist(cc) {
  let t = 0;
  for (let i = 0; i < 7; i++) t = 3 * t + cc.co[i];
  return t;
}

export function setTwist(cc, t) {
  let sum = 0;
  for (let i = 6; i >= 0; i--) {
    cc.co[i] = t % 3;
    sum += cc.co[i];
    t = (t / 3) | 0;
  }
  cc.co[7] = (3 - (sum % 3)) % 3;
}

// Edge orientation: each of the twelve edges is 0 or 1; the last is
// determined, so 2^11 = 2048.
export function getFlip(cc) {
  let f = 0;
  for (let i = 0; i < 11; i++) f = 2 * f + cc.eo[i];
  return f;
}

export function setFlip(cc, f) {
  let sum = 0;
  for (let i = 10; i >= 0; i--) {
    cc.eo[i] = f % 2;
    sum += cc.eo[i];
    f = (f / 2) | 0;
  }
  cc.eo[11] = sum % 2;
}

// Which four edges occupy the middle slice (FR, FL, BL, BR). C(12,4) = 495.
export function getSlice(cc) {
  let s = 0;
  let k = 0;
  for (let i = 0; i < 12; i++) {
    if (cc.ep[i] >= 8) {
      s += comb(i, k + 1);
      k++;
    }
  }
  return s;
}

// Corner permutation, packed as a factorial number system value.
export function getCornerPerm(cc) {
  let p = 0;
  for (let i = 7; i >= 1; i--) {
    let larger = 0;
    for (let j = i - 1; j >= 0; j--) if (cc.cp[j] > cc.cp[i]) larger++;
    p = p * (i + 1) + larger;
  }
  return p;
}

// Permutation of the eight U/D edges (positions 0..7), same packing.
export function getUDEdgePerm(cc) {
  let p = 0;
  for (let i = 7; i >= 1; i--) {
    let larger = 0;
    for (let j = i - 1; j >= 0; j--) if (cc.ep[j] > cc.ep[i]) larger++;
    p = p * (i + 1) + larger;
  }
  return p;
}

// Permutation of the four slice edges among themselves (positions 8..11).
export function getSliceSorted(cc) {
  let p = 0;
  for (let i = 11; i >= 9; i--) {
    let larger = 0;
    for (let j = i - 1; j >= 8; j--) if (cc.ep[j] > cc.ep[i]) larger++;
    p = p * (12 - i) + larger;
  }
  return p;
}

// n choose k, for the slice coordinate.
function comb(n, k) {
  if (k < 0 || k > n) return 0;
  let c = 1;
  for (let i = 0; i < k; i++) c = (c * (n - i)) / (i + 1);
  return c | 0;
}
