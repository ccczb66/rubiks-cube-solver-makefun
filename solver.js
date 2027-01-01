/**
 * Deterministic two-phase Kociemba solver.
 * Uses precomputed move and pruning tables from tables.js.
 * IDA* for both phases. Fully deterministic, integer only.
 *
 * Improvements (v4):
 * - More Phase-1 candidates (up to 80) and deeper search (minBound+6)
 * - Tighter early exit (prefer solutions ≤20 moves)
 * - Better move ordering retained; higher node budgets still safe
 * - Aims for lower average solution length on typical 16-18 move scrambles
 */
import { CubieCube } from './cubies.js';
import { FACE_TURNS } from './cube.js';
import {
  getTwist, getFlip, getSlice,
  getCornerPerm, getUDEdgePerm, getSliceSorted,
} from './coords.js';
import { PHASE2_MOVES } from './tables.js';
import { getTables } from './tables-cache.js';

const N_MOVES = 18;

// Face indices: 0=U, 1=R, 2=F, 3=D, 4=L, 5=B
const OPPOSITE = [3, 4, 5, 0, 1, 2]; // opposite face index for each face

function faceOf(m) {
  return (m / 3) | 0;
}

function allowedMove(m, last) {
  if (last < 0) return true;
  const f = faceOf(m);
  const lf = faceOf(last);
  if (f === lf) return false; // same face
  // Opposite face pruning: only allow higher face index after lower
  if (OPPOSITE[lf] === f && f < lf) return false;
  return true;
}

const LETTER_TO_COLOR = { U: 4, R: 2, F: 1, D: 5, L: 0, B: 3 };

export class Solver {
  constructor() {
    this.tables = getTables();
    this.nodes = 0;
  }

  /** Convert Kociemba facelet string (URFDLB) to internal stickers (LF RBUD). */
  static kociembaToStickers(str) {
    if (typeof str !== 'string' || str.length !== 54) {
      throw new Error('Expected 54-char facelet string');
    }
    const map = [4, 2, 1, 5, 0, 3]; // Kociemba face index -> internal face
    const stickers = new Uint8Array(54);
    for (let kf = 0; kf < 6; kf++) {
      const internalFace = map[kf];
      for (let i = 0; i < 9; i++) {
        const ch = str[kf * 9 + i];
        const color = LETTER_TO_COLOR[ch];
        if (color === undefined) throw new Error(`Invalid sticker char '${ch}'`);
        stickers[internalFace * 9 + i] = color;
      }
    }
    return stickers;
  }

  solve(cubeOrStr) {
    let cc;
    if (typeof cubeOrStr === 'string') {
      const stickers = Solver.kociembaToStickers(cubeOrStr);
      cc = CubieCube.fromStickers(stickers);
    } else {
      cc = cubeOrStr;
    }
    const err = cc.verify();
    if (err) throw new Error(err);

    this.nodes = 0;

    // Try multiple Phase 1 lengths and pick the shortest total solution
    let best = null;
    let bestLen = Infinity;

    const twist = getTwist(cc);
    const flip = getFlip(cc);
    const slice = getSlice(cc);

    if (twist === 0 && flip === 0 && slice === 0) {
      // Already in G1, just do Phase 2
      const phase2 = this._phase2(cc);
      return phase2 || null;
    }

    const t = this.tables;
    const minBound = Math.max(
      t.prunTwistSlice[twist * 495 + slice],
      t.prunFlipSlice[flip * 495 + slice]
    );

    // Search more depths and collect more Phase-1 candidates for shorter overall solutions
    for (let max = minBound; max <= Math.min(minBound + 6, 20); max++) {
      const phase1Candidates = [];
      this._collectPhase1(twist, flip, slice, max, -1, [], phase1Candidates, 80); // collect up to 80

      for (const phase1 of phase1Candidates) {
        const after1 = cc.clone();
        for (const m of phase1) after1.move(m);
        const phase2 = this._phase2(after1);
        if (phase2) {
          const total = phase1.length + phase2.length;
          if (total < bestLen) {
            bestLen = total;
            best = [...phase1, ...phase2];
          }
        }
      }
      // Tighter early exit: stop if we already have a very good solution
      if (best && bestLen <= Math.min(max + 8, 20)) break;
    }

    return best;
  }

  _collectPhase1(twist, flip, slice, bound, last, path, results, limit) {
    if (results.length >= limit) return;
    if (bound === 0) {
      if (twist === 0 && flip === 0 && slice === 0) {
        results.push(path.slice());
      }
      return;
    }
    if (this.nodes++ > 30_000_000) return;

    const t = this.tables;
    const candidates = [];
    for (let m = 0; m < N_MOVES; m++) {
      if (!allowedMove(m, last)) continue;
      const nt = t.twistMove[twist * N_MOVES + m];
      const nf = t.flipMove[flip * N_MOVES + m];
      const ns = t.sliceMove[slice * N_MOVES + m];
      const h = Math.max(
        t.prunTwistSlice[nt * 495 + ns],
        t.prunFlipSlice[nf * 495 + ns]
      );
      if (h < bound) {
        candidates.push({ m, h, nt, nf, ns });
      }
    }
    // Move ordering: prefer larger heuristic reduction
    candidates.sort((a, b) => a.h - b.h);

    for (const c of candidates) {
      path.push(c.m);
      this._collectPhase1(c.nt, c.nf, c.ns, bound - 1, c.m, path, results, limit);
      path.pop();
      if (results.length >= limit) return;
    }
  }

  _phase2(start) {
    const t = this.tables;
    let cp = getCornerPerm(start);
    let ep = getUDEdgePerm(start);
    let ss = getSliceSorted(start);

    if (cp === 0 && ep === 0 && ss === 0) return [];

    const bound = Math.max(
      t.prunCornerSlice[cp * 24 + ss],
      t.prunEdgeSlice[ep * 24 + ss]
    );

    const path = [];
    for (let max = bound; max <= 18; max++) {
      if (this._searchP2(cp, ep, ss, max, -1, path)) {
        return path.slice();
      }
      path.length = 0;
    }
    return null;
  }

  _searchP2(cp, ep, ss, bound, last, path) {
    if (bound === 0) return cp === 0 && ep === 0 && ss === 0;
    if (this.nodes++ > 15_000_000) return false;

    const t = this.tables;
    const candidates = [];
    for (const m of PHASE2_MOVES) {
      if (!allowedMove(m, last)) continue;
      const ncp = t.cornerPermMove[cp * N_MOVES + m];
      const nep = t.udEdgePermMove[ep * N_MOVES + m];
      const nss = t.sliceSortedMove[ss * N_MOVES + m];
      const h = Math.max(
        t.prunCornerSlice[ncp * 24 + nss],
        t.prunEdgeSlice[nep * 24 + nss]
      );
      if (h < bound) {
        candidates.push({ m, h, ncp, nep, nss });
      }
    }
    // Move ordering for Phase 2 as well
    candidates.sort((a, b) => a.h - b.h);

    for (const c of candidates) {
      path.push(c.m);
      if (this._searchP2(c.ncp, c.nep, c.nss, bound - 1, c.m, path)) return true;
      path.pop();
    }
    return false;
  }

  /** Convert move indices to names. */
  static movesToNames(moves) {
    return moves.map((m) => FACE_TURNS[m]).join(' ');
  }
}
