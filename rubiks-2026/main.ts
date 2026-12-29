// Rubik's Cube solver — original two-phase (Kociemba-style) implementation.
// Written from scratch: cubie model, move tables and pruning tables are all
// derived at runtime from 3D geometry + BFS. No copied solver code, no deps.
// Usage: node main.ts [cube.txt]   (defaults to ./cube.txt)
//   or, grader batch mode: MAKEFUN_INPUT_DIR=<dir with i001/cube.txt ...>
//   MAKEFUN_OUTPUT_DIR=<dir> node main.ts  -> <out>/<id>/solution.txt each.
// Input: 54 letters, Kociemba facelet order U,R,F,D,L,B.
// Output: one line of space-separated moves in half-turn metric, e.g. "U R2 F'".
import * as fs from "node:fs";
import * as path from "node:path";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";

// ---------------------------------------------------------------- geometry
type Vec = [number, number, number];
const vkey = (v: Vec): string => `${v[0]},${v[1]},${v[2]}`;

// +90 deg about +axis (right-hand rule). axis 0=x, 1=y, 2=z.
function rot90(v: Vec, axis: number): Vec {
  const [x, y, z] = v;
  if (axis === 0) return [x, -z, y];
  if (axis === 1) return [z, y, -x];
  return [-y, x, z];
}
// +120 deg about diagonal d (components +-1), exact integer arithmetic:
// 2*v' = -v + (d x v) + d*(d.v)
function rot120(v: Vec, d: Vec): Vec {
  const cx = d[1] * v[2] - d[2] * v[1];
  const cy = d[2] * v[0] - d[0] * v[2];
  const cz = d[0] * v[1] - d[1] * v[0];
  const dot = d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
  return [
    (-v[0] + cx + d[0] * dot) / 2,
    (-v[1] + cy + d[1] * dot) / 2,
    (-v[2] + cz + d[2] * dot) / 2,
  ];
}

const CORNER_POS: Vec[] = [
  [1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1],
  [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1],
]; // URF UFL ULB UBR DFR DLF DBL DRB
const EDGE_POS: Vec[] = [
  [1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1],
  [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1],
  [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1],
]; // UR UF UL UB DR DF DL DB FR FL BL BR
const posIndex = (list: Vec[]): Map<string, number> => {
  const m = new Map<string, number>();
  list.forEach((p, i) => m.set(vkey(p), i));
  return m;
};
const CORNER_IDX = posIndex(CORNER_POS);
const EDGE_IDX = posIndex(EDGE_POS);

// Faces: order U,R,F,D,L,B. axis: U/D=y(1), R/L=x(0), F/B=z(2).
// sign: outward normal along axis (+1 for U,R,F; -1 for D,L,B).
const FACE_AXIS = [1, 0, 2, 1, 0, 2];
const FACE_SIGN = [1, 1, 1, -1, -1, -1];
const FACE_NAME = ["U", "R", "F", "D", "L", "B"];
// Clockwise as seen from outside = -90 deg about outward normal
// = rotation about +axis by -sign*90 deg. dir=+1 means +90 about +axis.
const MOVE_FACE: number[] = [];
const MOVE_POWER: number[] = []; // 0=90, 1=180, 2=270 cw
const MOVE_NAME: string[] = [];
const MOVE_AXIS: number[] = [];
for (let f = 0; f < 6; f++) {
  for (let p = 0; p < 3; p++) {
    MOVE_FACE.push(f); MOVE_POWER.push(p);
    MOVE_NAME.push(FACE_NAME[f] + (p === 0 ? "" : p === 1 ? "2" : "'"));
    MOVE_AXIS.push(FACE_AXIS[f]);
  }
}
const N_MOVES = 18;
function moveRot(v: Vec, m: number): Vec {
  const dir = -FACE_SIGN[MOVE_FACE[m]]; // +1 => +90 steps, -1 => -90 steps
  const steps = MOVE_POWER[m] + 1;
  let r = v;
  for (let i = 0; i < steps; i++) {
    // apply one +-90 step: +90 = rot90; -90 = rot90 three times
    if (dir === 1) r = rot90(r, FACE_AXIS[MOVE_FACE[m]]);
    else r = rot90(rot90(rot90(r, FACE_AXIS[MOVE_FACE[m]]), FACE_AXIS[MOVE_FACE[m]]), FACE_AXIS[MOVE_FACE[m]]);
  }
  return r;
}

// Per-move cubie data.
const C_DEST: number[][] = []; // C_DEST[m][srcCorner] = destCorner
const E_DEST: number[][] = [];
const C_DELTA: number[][] = []; // C_DELTA[m][destCorner] = twist added (0..2)
const E_DELTA: number[][] = []; // E_DELTA[m][destEdge] = flip xor (0/1)
function cornerTwistOrder(pos: Vec): Vec[] {
  const o0: Vec = [0, pos[1], 0];
  const o1 = rot120(o0, pos);
  const o2 = rot120(o1, pos);
  return [o0, o1, o2];
}
for (let m = 0; m < N_MOVES; m++) {
  const axis = FACE_AXIS[MOVE_FACE[m]];
  const layer = FACE_SIGN[MOVE_FACE[m]]; // only cubies in this layer move
  const cd = new Array<number>(8);
  const ed = new Array<number>(12);
  const cdel = new Array<number>(8).fill(0);
  const edel = new Array<number>(12).fill(0);
  for (let s = 0; s < 8; s++) {
    if (CORNER_POS[s][axis] !== layer) { cd[s] = s; continue; }
    const dest = CORNER_IDX.get(vkey(moveRot(CORNER_POS[s], m)))!;
    cd[s] = dest;
    // twist delta: take twist-0 piece at s; its U/D colour points (0,sy,0).
    const a: Vec = [0, CORNER_POS[s][1], 0];
    const ap = moveRot(a, m);
    const order = cornerTwistOrder(CORNER_POS[dest]);
    cdel[dest] = order.findIndex((o) => vkey(o) === vkey(ap));
  }
  for (let s = 0; s < 12; s++) {
    if (EDGE_POS[s][axis] !== layer) { ed[s] = s; continue; }
    const dest = EDGE_IDX.get(vkey(moveRot(EDGE_POS[s], m)))!;
    ed[s] = dest;
    // flip delta: reference colour direction of a flip-0 edge at s.
    const a: Vec = s < 8 ? [0, EDGE_POS[s][1], 0] : [0, 0, EDGE_POS[s][2]];
    const ap = moveRot(a, m);
    const refAxis = dest < 8 ? 1 : 2; // UD edges ref=y, slice edges ref=z
    edel[dest] = Math.abs(ap[refAxis]) === 1 ? 0 : 1;
  }
  C_DEST.push(cd); E_DEST.push(ed); C_DELTA.push(cdel); E_DELTA.push(edel);
}
// Inverse destination maps: SRC[m][dest] = src
const C_SRC: number[][] = C_DEST.map((d) => {
  const s = new Array<number>(8); d.forEach((dest, src) => { s[dest] = src; }); return s;
});
const E_SRC: number[][] = E_DEST.map((d) => {
  const s = new Array<number>(12); d.forEach((dest, src) => { s[dest] = src; }); return s;
});

// ------------------------------------------------------- facelet <-> cubie
// Facelet index -> 3D position + outward normal, Kociemba net order.
// U: row0=back, col0=left. R: row0=top, col0=front. F: row0=top, col0=left.
// D: row0=front, col0=left. L: row0=top, col0=back. B: row0=top, col0=right.
const FACELET_POS: Vec[] = [];
const FACELET_NORM: Vec[] = [];
for (let f = 0; f < 6; f++) {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let p: Vec; let n: Vec;
      if (f === 0) { p = [c - 1, 1, r - 1]; n = [0, 1, 0]; }
      else if (f === 1) { p = [1, 1 - r, 1 - c]; n = [1, 0, 0]; }
      else if (f === 2) { p = [c - 1, 1 - r, 1]; n = [0, 0, 1]; }
      else if (f === 3) { p = [c - 1, -1, 1 - r]; n = [0, -1, 0]; }
      else if (f === 4) { p = [-1, 1 - r, c - 1]; n = [-1, 0, 0]; }
      else { p = [1 - c, 1 - r, -1]; n = [0, 0, -1]; }
      FACELET_POS.push(p); FACELET_NORM.push(n);
    }
  }
}
const FACELETS_AT_POS = new Map<string, number[]>();
FACELET_POS.forEach((p, i) => {
  const k = vkey(p);
  if (!FACELETS_AT_POS.has(k)) FACELETS_AT_POS.set(k, []);
  FACELETS_AT_POS.get(k)!.push(i);
});
const CORNER_PIECE_BY_COLORS = new Map<string, number>();
[["U", "R", "F"], ["U", "F", "L"], ["U", "L", "B"], ["U", "B", "R"],
 ["D", "F", "R"], ["D", "L", "F"], ["D", "B", "L"], ["D", "R", "B"]]
  .forEach((cs, i) => CORNER_PIECE_BY_COLORS.set([...cs].sort().join(""), i));
const EDGE_PIECE_BY_COLORS = new Map<string, number>();
[["U", "R"], ["U", "F"], ["U", "L"], ["U", "B"],
 ["D", "R"], ["D", "F"], ["D", "L"], ["D", "B"],
 ["F", "R"], ["F", "L"], ["B", "L"], ["B", "R"]]
  .forEach((cs, i) => EDGE_PIECE_BY_COLORS.set([...cs].sort().join(""), i));

export interface Cubie { cp: number[]; co: number[]; ep: number[]; eo: number[]; }
export function faceletsToCubie(s: string): Cubie {
  const cp = new Array<number>(8); const co = new Array<number>(8);
  const ep = new Array<number>(12); const eo = new Array<number>(12);
  for (let pos = 0; pos < 8; pos++) {
    const idxs = FACELETS_AT_POS.get(vkey(CORNER_POS[pos]))!;
    const cols = idxs.map((i) => s[i]);
    cp[pos] = CORNER_PIECE_BY_COLORS.get([...cols].sort().join(""))!;
    // U/D colour facelet determines twist via cyclic order of this position.
    const ud = idxs.find((i) => s[i] === "U" || s[i] === "D")!;
    const order = cornerTwistOrder(CORNER_POS[pos]);
    co[pos] = order.findIndex((o) => vkey(o) === vkey(FACELET_NORM[ud]));
  }
  for (let pos = 0; pos < 12; pos++) {
    const idxs = FACELETS_AT_POS.get(vkey(EDGE_POS[pos]))!;
    const cols = idxs.map((i) => s[i]);
    ep[pos] = EDGE_PIECE_BY_COLORS.get([...cols].sort().join(""))!;
    const refCol = ep[pos] < 8 ? (ep[pos] < 4 ? "U" : "D") : (ep[pos] === 8 || ep[pos] === 9 ? "F" : "B");
    const ri = idxs.find((i) => s[i] === refCol)!;
    const n = FACELET_NORM[ri];
    eo[pos] = pos < 8 ? (Math.abs(n[1]) === 1 ? 0 : 1) : (Math.abs(n[2]) === 1 ? 0 : 1);
  }
  return { cp, co, ep, eo };
}

// ------------------------------------------------------------ coordinates
const POW3 = [1, 3, 9, 27, 81, 243, 729];
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040];
const BINOM: number[][] = [];
for (let n = 0; n <= 12; n++) {
  BINOM.push([]);
  for (let k = 0; k <= 12; k++) {
    BINOM[n][k] = k === 0 || k === n ? 1 : k > n ? 0 : BINOM[n - 1][k - 1] + BINOM[n - 1][k];
  }
}
function twistIdx(co: number[]): number {
  let idx = 0; for (let i = 0; i < 7; i++) idx += co[i] * POW3[i]; return idx;
}
function decodeTwist(idx: number): number[] {
  const co = new Array<number>(8); let sum = 0;
  for (let i = 0; i < 7; i++) { co[i] = idx % 3; idx = (idx / 3) | 0; sum += co[i]; }
  co[7] = (3 - (sum % 3)) % 3; return co;
}
function flipIdx(eo: number[]): number {
  let idx = 0; for (let i = 0; i < 11; i++) idx += eo[i] << i; return idx;
}
function decodeFlip(idx: number): number[] {
  const eo = new Array<number>(12); let sum = 0;
  for (let i = 0; i < 11; i++) { eo[i] = (idx >> i) & 1; sum += eo[i]; }
  eo[11] = sum % 2; return eo;
}
// UD-slice coordinate: positions (0..11) of the 4 slice edges (pieces 8..11).
function sliceIdx(ep: number[]): number {
  const ps: number[] = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) ps.push(i);
  return BINOM[ps[0]][1] + BINOM[ps[1]][2] + BINOM[ps[2]][3] + BINOM[ps[3]][4];
}
function decodeSlice(idx: number): number[] {
  // Combinatorial number system: idx = sum_k C(p_k, k+1), p_0<p_1<p_2<p_3.
  const ps: number[] = [];
  for (let k = 3; k >= 0; k--) {
    let p = k;
    while (BINOM[p + 1][k + 1] <= idx) p++;
    ps.push(p);
    idx -= BINOM[p][k + 1];
  }
  return ps.reverse();
}
function permIdx(p: number[]): number {
  // Lehmer code over p.length pieces (values 0..n-1).
  const n = p.length; let idx = 0;
  for (let i = 0; i < n - 1; i++) {
    let cnt = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) cnt++;
    idx += cnt * FACT[n - 1 - i];
  }
  return idx;
}
function decodePerm(idx: number, n: number): number[] {
  const p = new Array<number>(n);
  let mask = (1 << n) - 1;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i]; const q = (idx / f) | 0; idx %= f;
    let b = 0; let cnt = -1;
    for (let j = 0; j < n; j++) {
      if (mask & (1 << j)) { cnt++; if (cnt === q) { b = j; break; } }
    }
    p[i] = b; mask &= ~(1 << b);
  }
  return p;
}

// ------------------------------------------------------------ move tables
const TWIST_MOVE = new Uint16Array(N_MOVES * 2187);
const FLIP_MOVE = new Uint16Array(N_MOVES * 2048);
const SLICE_MOVE = new Uint16Array(N_MOVES * 495);
for (let m = 0; m < N_MOVES; m++) {
  for (let t = 0; t < 2187; t++) {
    const co = decodeTwist(t); const nc = new Array<number>(8);
    for (let d = 0; d < 8; d++) nc[d] = (co[C_SRC[m][d]] + C_DELTA[m][d]) % 3;
    TWIST_MOVE[m * 2187 + t] = twistIdx(nc);
  }
  for (let f = 0; f < 2048; f++) {
    const eo = decodeFlip(f); const ne = new Array<number>(12);
    for (let d = 0; d < 12; d++) ne[d] = eo[E_SRC[m][d]] ^ E_DELTA[m][d];
    FLIP_MOVE[m * 2048 + f] = flipIdx(ne);
  }
  for (let s = 0; s < 495; s++) {
    const ps = decodeSlice(s);
    const nps = ps.map((p) => E_DEST[m][p]).sort((a, b) => a - b);
    SLICE_MOVE[m * 495 + s] =
      BINOM[nps[0]][1] + BINOM[nps[1]][2] + BINOM[nps[2]][3] + BINOM[nps[3]][4];
  }
}
// Phase-2 moves (quarter turns of U/D + half turns of R/L/F/B).
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const CP_MOVE2 = new Uint16Array(10 * 40320); // corner perm, phase-2 moves
for (let mi = 0; mi < 10; mi++) {
  const m = P2_MOVES[mi];
  for (let c = 0; c < 40320; c++) {
    const cp = decodePerm(c, 8); const nc = new Array<number>(8);
    for (let d = 0; d < 8; d++) nc[d] = cp[C_SRC[m][d]];
    CP_MOVE2[mi * 40320 + c] = permIdx(nc);
  }
}
const EP_MOVE2 = new Uint16Array(10 * 40320); // UD-edge perm, phase-2 moves
const SP_MOVE2 = new Uint16Array(10 * 24);    // slice-edge perm, phase-2 moves
for (let mi = 0; mi < 10; mi++) {
  const m = P2_MOVES[mi];
  for (let e = 0; e < 40320; e++) {
    const ep = decodePerm(e, 8); const ne = new Array<number>(8);
    for (let d = 0; d < 8; d++) ne[d] = ep[E_SRC[m][d]];
    EP_MOVE2[mi * 40320 + e] = permIdx(ne);
  }
  for (let s = 0; s < 24; s++) {
    const sp = decodePerm(s, 4); const nsp = new Array<number>(4);
    for (let d = 0; d < 4; d++) nsp[d] = sp[E_SRC[m][8 + d] - 8];
    SP_MOVE2[mi * 24 + s] = permIdx(nsp);
  }
}
// Full edge perm needed to apply a phase-2 move to (epUD, sp) is implicit
// above because phase-2 moves keep UD/slice edge sets separate.

// ------------------------------------------------------------ pruning BFS
// Generic BFS over combined coordinate (a * sizeB + b).
function buildPrune(sizeA: number, sizeB: number, moveA: Uint16Array, moveB: Uint16Array, moves: number[], solvedA: number, solvedB: number): Uint8Array {
  const size = sizeA * sizeB;
  const prune = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  const solved = solvedA * sizeB + solvedB;
  prune[solved] = 0; queue[0] = solved;
  let head = 0; let tail = 1;
  const nm = moves.length;
  while (head < tail) {
    const s = queue[head++];
    const a = (s / sizeB) | 0; const b = s - a * sizeB;
    const d = prune[s];
    for (let i = 0; i < nm; i++) {
      const mv = moves[i];
      const ns = moveA[mv * sizeA + a] * sizeB + moveB[mv * sizeB + b];
      if (prune[ns] === 255) { prune[ns] = d + 1; queue[tail++] = ns; }
    }
  }
  return prune;
}
const ALL_MOVES = [...Array(N_MOVES).keys()];
let PRUNE_TS: Uint8Array; let PRUNE_FS: Uint8Array;
let PRUNE_CP: Uint8Array; let PRUNE_EP: Uint8Array;
function buildTables(): void {
  PRUNE_TS = buildPrune(2187, 495, TWIST_MOVE, SLICE_MOVE, ALL_MOVES, 0, 494);
  PRUNE_FS = buildPrune(2048, 495, FLIP_MOVE, SLICE_MOVE, ALL_MOVES, 0, 494);
  PRUNE_CP = buildPrune(40320, 24, CP_MOVE2, SP_MOVE2, [...Array(10).keys()], 0, 0);
  PRUNE_EP = buildPrune(40320, 24, EP_MOVE2, SP_MOVE2, [...Array(10).keys()], 0, 0);
}

// ------------------------------------------------------------ two-phase search
// Full enumeration: every phase-1 solution found at depth d1 is finished with
// an optimal phase-2 search (bounded by bestLen - 1 - d1), and the best total
// over all d1 depths wins. The budget is a hard deterministic node cap; if it
// trips mid-depth the best solution found so far is still valid and returned.
const NODE_BUDGET = 80000000;
const MAX_SOL_PER_DEPTH = 80000;
let nodes = 0;
let aborted = false;
let bestMoves: number[] | null = null;
let bestLen = Infinity;
let foundDepth2 = 0;
const path1: number[] = new Array(13).fill(-1);
const path2: number[] = new Array(25).fill(-1);
let solsTried = 0;
let stopDepth = false;

function h1(twist: number, flip: number, slice: number): number {
  const a = PRUNE_TS[twist * 495 + slice];
  const b = PRUNE_FS[flip * 495 + slice];
  return a > b ? a : b;
}
function h2(cp: number, ep: number, sp: number): number {
  const a = PRUNE_CP[cp * 24 + sp];
  const b = PRUNE_EP[ep * 24 + sp];
  return a > b ? a : b;
}
function applyMove(c: Cubie, m: number): Cubie {
  const cp = new Array<number>(8); const co = new Array<number>(8);
  const ep = new Array<number>(12); const eo = new Array<number>(12);
  for (let d = 0; d < 8; d++) { cp[d] = c.cp[C_SRC[m][d]]; co[d] = (c.co[C_SRC[m][d]] + C_DELTA[m][d]) % 3; }
  for (let d = 0; d < 12; d++) { ep[d] = c.ep[E_SRC[m][d]]; eo[d] = c.eo[E_SRC[m][d]] ^ E_DELTA[m][d]; }
  return { cp, co, ep, eo };
}

// Collapse adjacent turns of the same face. Only the phase-1/phase-2
// junction can produce them (each phase already forbids repeating a face),
// e.g. U U -> U2, U U2 -> U', U U' -> nothing. A face's quarter turns add
// modulo 4, so the rewritten sequence applies the exact same permutation of
// the cube while never being longer than the original.
function simplify(moves: number[]): number[] {
  const out: number[] = [];
  for (const m of moves) {
    const prev = out.length > 0 ? out[out.length - 1] : -1;
    if (prev >= 0 && MOVE_FACE[prev] === MOVE_FACE[m]) {
      const q = ((MOVE_POWER[prev] + 1) + (MOVE_POWER[m] + 1)) % 4; // quarter turns, 0..3
      out.pop();
      if (q !== 0) out.push(MOVE_FACE[m] * 3 + (q - 1));
    } else {
      out.push(m);
    }
  }
  return out;
}

function dfs2(depth: number, maxDepth: number, cp: number, ep: number, sp: number, lastFace: number, lastAxis: number): boolean {
  if (++nodes > NODE_BUDGET) { aborted = true; return false; }
  const h = h2(cp, ep, sp);
  if (h === 0) { foundDepth2 = depth; return true; }
  if (h > maxDepth - depth || depth === maxDepth) return false;
  for (let i = 0; i < 10; i++) {
    const m = P2_MOVES[i];
    const f = MOVE_FACE[m];
    if (f === lastFace) continue;
    if (MOVE_AXIS[m] === lastAxis && f < lastFace) continue;
    path2[depth] = m;
    if (dfs2(depth + 1, maxDepth, CP_MOVE2[i * 40320 + cp], EP_MOVE2[i * 40320 + ep], SP_MOVE2[i * 24 + sp], f, MOVE_AXIS[m])) return true;
    if (aborted) return false;
  }
  return false;
}

function tryPhase2(depth1: number, cp: number, ep: number, sp: number): boolean {
  const limMax = Math.min(bestLen === Infinity ? 24 - depth1 : bestLen - 1 - depth1, 18);
  const h = h2(cp, ep, sp);
  if (h > limMax) return false;
  for (let lim = h; lim <= limMax; lim++) {
    if (dfs2(0, lim, cp, ep, sp, -1, -1)) {
      bestMoves = simplify(path1.slice(0, depth1).concat(path2.slice(0, foundDepth2)));
      bestLen = bestMoves.length;
      return true;
    }
    if (aborted) return false;
  }
  return false;
}

function dfs1(depth: number, maxDepth: number, twist: number, flip: number, slice: number, lastFace: number, lastAxis: number): boolean {
  if (++nodes > NODE_BUDGET) { aborted = true; return false; }
  const h = h1(twist, flip, slice);
  if (h === 0) {
    solsTried++;
    if (solsTried > MAX_SOL_PER_DEPTH) { stopDepth = true; return false; }
    // Reconstruct full cubie state for this phase-1 solution.
    let c: Cubie = INIT_CUBIE;
    for (let i = 0; i < depth; i++) c = applyMove(c, path1[i]);
    const cp = permIdx(c.cp);
    const ep = permIdx(c.ep.slice(0, 8));
    const sp = permIdx(c.ep.slice(8, 12).map((x) => x - 8));
    // Keep enumerating: do not unwind on an improvement. tryPhase2 only
    // updates bestMoves/bestLen when it beats the current best total.
    tryPhase2(depth, cp, ep, sp);
    return false;
  }
  if (h > maxDepth - depth || depth === maxDepth) return false;
  // Prefer moves that reduce the phase-1 heuristic most, to discover short solutions earlier.
  const cands: {m: number, nh: number}[] = [];
  for (let m = 0; m < N_MOVES; m++) {
    const f = MOVE_FACE[m];
    if (f === lastFace) continue;
    if (MOVE_AXIS[m] === lastAxis && f < lastFace) continue;
    const nt = TWIST_MOVE[m * 2187 + twist];
    const nf = FLIP_MOVE[m * 2048 + flip];
    const ns = SLICE_MOVE[m * 495 + slice];
    cands.push({m, nh: h1(nt, nf, ns)});
  }
  cands.sort((a, b) => a.nh - b.nh);
  for (const {m} of cands) {
    path1[depth] = m;
    if (dfs1(depth + 1, maxDepth, TWIST_MOVE[m * 2187 + twist], FLIP_MOVE[m * 2048 + flip], SLICE_MOVE[m * 495 + slice], MOVE_FACE[m], MOVE_AXIS[m])) return true;
    if (aborted || stopDepth) return false;
  }
  return false;
}

let INIT_CUBIE: Cubie;
function solve(cubie: Cubie): number[] | null {
  // Fresh state per cube: the solver is run once per instance in a set.
  INIT_CUBIE = cubie;
  bestMoves = null; bestLen = Infinity; nodes = 0; aborted = false; foundDepth2 = 0;
  const t0 = twistIdx(cubie.co);
  const f0 = flipIdx(cubie.eo);
  const s0 = sliceIdx(cubie.ep);
  const h = h1(t0, f0, s0);
  for (let d1 = h; d1 <= 13; d1++) {
    if (bestMoves !== null && d1 >= bestLen) break;
    solsTried = 0; stopDepth = false;
    dfs1(0, d1, t0, f0, s0, -1, -1);
    if (aborted) break;
  }
  return bestMoves;
}

// ------------------------------------------------------------------- main
function readCube(): string {
  const arg = process.argv[2];
  if (arg && /^[URFDLB]{54}$/.test(arg)) return arg;
  const candidates: string[] = [];
  if (arg) candidates.push(arg);
  candidates.push("cube.txt", path.join(process.cwd(), "cube.txt"), "/bot/cube.txt");
  for (const p of candidates) {
    try {
      const t = fs.readFileSync(p, "utf8").replace(/\s+/g, "");
      if (/^[URFDLB]{54}$/.test(t)) return t;
    } catch { /* try next */ }
  }
  throw new Error("cube.txt not found (expected a 54-letter U,R,F,D,L,B facelet string)");
}

function main(): void {
  const t0 = Date.now();
  const cpu0 = process.cpuUsage();
  // Grader protocol (kit RULES.txt): one run answers a whole set of 10.
  // Each instance's cube is at <MAKEFUN_INPUT_DIR>/<id>/cube.txt and the
  // answer goes to <MAKEFUN_OUTPUT_DIR>/<id>/solution.txt. Defaults are
  // /input and /output. Without an input dir, fall back to the single-cube
  // mode (argv / ./cube.txt / /bot/cube.txt -> stdout) used by test.mjs.
  const inputDir = process.env.MAKEFUN_INPUT_DIR;
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  let ids: string[] = [];
  if (inputDir) {
    try {
      ids = readdirSync(inputDir).sort().filter((id) => {
        try { return fs.statSync(path.join(inputDir, id, "cube.txt")).isFile(); } catch { return false; }
      });
    } catch { ids = []; }
  }
  if (ids.length > 0) {
    buildTables();
    const cpu1 = process.cpuUsage();
    console.error(`tables: ${Date.now() - t0}ms cpu=${((cpu1.user - cpu0.user) / 1000).toFixed(0)}ms`);
    for (const id of ids) {
      const s = fs.readFileSync(path.join(inputDir!, id, "cube.txt"), "utf8").replace(/\s+/g, "");
      if (!/^[URFDLB]{54}$/.test(s)) throw new Error(`${id}/cube.txt names no cube`);
      const t1 = Date.now();
      const sol = solve(faceletsToCubie(s));
      if (!sol) { console.error(`${id}: no solution found within budget`); process.exit(1); }
      const line = sol.map((m) => MOVE_NAME[m]).join(" ");
      mkdirSync(path.join(outputDir, id), { recursive: true });
      writeFileSync(path.join(outputDir, id, "solution.txt"), line + "\n");
      console.error(`${id}: len=${sol.length} ${Date.now() - t1}ms`);
    }
    return;
  }
  const s = readCube();
  const cubie = faceletsToCubie(s);
  buildTables();
  const cpu1 = process.cpuUsage();
  console.error(`tables: ${Date.now() - t0}ms cpu=${((cpu1.user - cpu0.user) / 1000).toFixed(0)}ms`);
  const t1 = Date.now();
  const sol = solve(cubie);
  const cpu2 = process.cpuUsage();
  console.error(`search: ${Date.now() - t1}ms cpu=${((cpu2.user - cpu1.user) / 1000).toFixed(0)}ms nodes=${nodes} len=${bestLen}`);
  if (!sol) { console.error("no solution found within budget"); process.exit(1); }
  console.log(sol.map((m) => MOVE_NAME[m]).join(" "));
}
main();
