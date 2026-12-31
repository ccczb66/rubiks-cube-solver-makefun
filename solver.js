/**
 * Deterministic two-phase Kociemba solver.
 * Uses precomputed move and pruning tables from tables.js.
 * IDA* for both phases. Fully deterministic, integer only.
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

function sameFace(m1, m2) {
  return (m1 / 3 | 0) === (m2 / 3 | 0);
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
    const phase1 = this._phase1(cc);
    if (!phase1) return null;

    const after1 = cc.clone();
    for (const m of phase1) after1.move(m);

    const phase2 = this._phase2(after1);
    if (!phase2) return null;

    return [...phase1, ...phase2];
  }

  _phase1(start) {
    const t = this.tables;
    let twist = getTwist(start);
    let flip = getFlip(start);
    let slice = getSlice(start);

    if (twist === 0 && flip === 0 && slice === 0) return [];

    const bound = Math.max(
      t.prunTwistSlice[twist * 495 + slice],
      t.prunFlipSlice[flip * 495 + slice]
    );

    const path = [];
    for (let max = bound; max <= 20; max++) {
      if (this._searchP1(twist, flip, slice, max, -1, path)) {
        return path.slice();
      }
      path.length = 0;
    }
    return null;
  }

  _searchP1(twist, flip, slice, bound, last, path) {
    if (bound === 0) return twist === 0 && flip === 0 && slice === 0;
    if (this.nodes++ > 5_000_000) return false;

    const t = this.tables;
    for (let m = 0; m < N_MOVES; m++) {
      if (last >= 0 && sameFace(m, last)) continue;
      const nt = t.twistMove[twist * N_MOVES + m];
      const nf = t.flipMove[flip * N_MOVES + m];
      const ns = t.sliceMove[slice * N_MOVES + m];
      const h = Math.max(
        t.prunTwistSlice[nt * 495 + ns],
        t.prunFlipSlice[nf * 495 + ns]
      );
      if (h < bound) {
        path.push(m);
        if (this._searchP1(nt, nf, ns, bound - 1, m, path)) return true;
        path.pop();
      }
    }
    return false;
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
    if (this.nodes++ > 2_000_000) return false;

    const t = this.tables;
    for (const m of PHASE2_MOVES) {
      if (last >= 0 && sameFace(m, last)) continue;
      const ncp = t.cornerPermMove[cp * N_MOVES + m];
      const nep = t.udEdgePermMove[ep * N_MOVES + m];
      const nss = t.sliceSortedMove[ss * N_MOVES + m];
      const h = Math.max(
        t.prunCornerSlice[ncp * 24 + nss],
        t.prunEdgeSlice[nep * 24 + nss]
      );
      if (h < bound) {
        path.push(m);
        if (this._searchP2(ncp, nep, nss, bound - 1, m, path)) return true;
        path.pop();
      }
    }
    return false;
  }

  /** Convert move indices to names. */
  static movesToNames(moves) {
    return moves.map((m) => FACE_TURNS[m]).join(' ');
  }
}
