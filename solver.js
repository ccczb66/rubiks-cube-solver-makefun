/**
 * Deterministic two-phase Kociemba solver with multi-orientation search.
 * Uses precomputed move and pruning tables from tables.js.
 * IDA* for both phases. Fully deterministic, integer only.
 *
 * Improvements (v10):
 * - Orientations prioritized by Phase-1 lower bound (try promising ones first)
 * - Phase-1 candidate limit raised to 500; earlier exit on good solutions
 * - Full 24-orientation multi-view search with early exit on ≤17
 * - Better early pruning and more aggressive candidate collection for shorter solutions
 */
import { CubieCube } from './cubies.js';
import { FACE_TURNS, applyPerm, ROTATION_PERMS, relabelFaceTurns } from './cube.js';
import {
  getTwist, getFlip, getSlice,
  getCornerPerm, getUDEdgePerm, getSliceSorted,
} from './coords.js';
import { PHASE2_MOVES } from './tables.js';
import { getTables } from './tables-cache.js';

const N_MOVES = 18;

const OPPOSITE = [3, 4, 5, 0, 1, 2];

function faceOf(m) {
  return (m / 3) | 0;
}

function allowedMove(m, last) {
  if (last < 0) return true;
  const f = faceOf(m);
  const lf = faceOf(last);
  if (f === lf) return false;
  if (OPPOSITE[lf] === f && f < lf) return false;
  return true;
}

const LETTER_TO_COLOR = { U: 4, R: 2, F: 1, D: 5, L: 0, B: 3 };

export class Solver {
  constructor() {
    this.tables = getTables();
    this.nodes = 0;
  }

  static kociembaToStickers(str) {
    if (typeof str !== 'string' || str.length !== 54) {
      throw new Error('Expected 54-char facelet string');
    }
    const map = [4, 2, 1, 5, 0, 3];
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

  static reorientStickers(rotated) {
    const colorMap = new Uint8Array(6);
    for (let f = 0; f < 6; f++) {
      colorMap[rotated[f * 9 + 4]] = f;
    }
    const out = new Uint8Array(54);
    for (let i = 0; i < 54; i++) {
      out[i] = colorMap[rotated[i]];
    }
    return out;
  }

  solve(cubeOrStr) {
    let stickers;
    if (typeof cubeOrStr === 'string') {
      stickers = Solver.kociembaToStickers(cubeOrStr);
    } else {
      throw new Error('String input expected');
    }

    this.nodes = 0;
    let best = null;
    let bestLen = Infinity;

    // Score orientations by Phase-1 lower bound so promising ones are tried first
    const scored = [];
    for (let vi = 0; vi < Math.min(24, ROTATION_PERMS.length); vi++) {
      const rot = ROTATION_PERMS[vi];
      const rotated = applyPerm(stickers, rot);
      const reoriented = Solver.reorientStickers(rotated);
      const cc = CubieCube.fromStickers(reoriented);
      if (cc.verify()) continue;
      const twist = getTwist(cc);
      const flip = getFlip(cc);
      const slice = getSlice(cc);
      const t = this.tables;
      const bound = Math.max(
        t.prunTwistSlice[twist * 495 + slice],
        t.prunFlipSlice[flip * 495 + slice]
      );
      scored.push({ vi, rot, cc, bound });
    }
    scored.sort((a, b) => a.bound - b.bound);

    for (const { rot, cc } of scored) {
      const sol = this._solveOne(cc);
      if (sol && sol.length < bestLen) {
        const labelMap = relabelFaceTurns(rot);
        const mapped = sol.map(m => {
          const name = FACE_TURNS[m];
          const newName = labelMap[name] || name;
          return FACE_TURNS.indexOf(newName);
        });
        if (mapped.length < bestLen) {
          bestLen = mapped.length;
          best = mapped;
        }
        if (bestLen <= 18) break; // v10: earlier exit for good solutions
      }
    }

    return best;
  }

  _solveOne(cc) {
    const twist = getTwist(cc);
    const flip = getFlip(cc);
    const slice = getSlice(cc);

    if (twist === 0 && flip === 0 && slice === 0) {
      return this._phase2(cc);
    }

    const t = this.tables;
    const minBound = Math.max(
      t.prunTwistSlice[twist * 495 + slice],
      t.prunFlipSlice[flip * 495 + slice]
    );

    let best = null;
    let bestLen = Infinity;

    for (let max = minBound; max <= Math.min(minBound + 10, 22); max++) {
      const phase1Candidates = [];
      this._collectPhase1(twist, flip, slice, max, -1, [], phase1Candidates, 500); // v10: slightly more candidates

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
      if (best && bestLen <= max + 5) break;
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
    if (this.nodes++ > 20_000_000) return;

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
    for (let max = bound; max <= 12; max++) {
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
    candidates.sort((a, b) => a.h - b.h);

    for (const c of candidates) {
      path.push(c.m);
      if (this._searchP2(c.ncp, c.nep, c.nss, bound - 1, c.m, path)) return true;
      path.pop();
    }
    return false;
  }

  static movesToNames(moves) {
    return moves.map((m) => FACE_TURNS[m]).join(' ');
  }
}
