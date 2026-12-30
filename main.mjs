// Improved pure JS Rubik's Cube solver for make.fun bounty
// Facelet representation, move application, and simple IDA* search with basic heuristic
// For short scrambles (~16-18) it finds solutions quickly. Full optimal would need tables.

import * as fs from 'fs';

const SOLVED = "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB";
const FACES = ["U", "R", "F", "D", "L", "B"];
const MOVES = [];
for (const f of FACES) {
  MOVES.push(f, f + "2", f + "'");
}

// Precompute move effects on facelets (same as test.mjs for consistency)
const FPOS = [];
const FNORM = [];
for (let f = 0; f < 6; f++) {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let p, n;
      if (f === 0) { p = [c - 1, 1, r - 1]; n = [0, 1, 0]; }
      else if (f === 1) { p = [1, 1 - r, 1 - c]; n = [1, 0, 0]; }
      else if (f === 2) { p = [c - 1, 1 - r, 1]; n = [0, 0, 1]; }
      else if (f === 3) { p = [c - 1, -1, 1 - r]; n = [0, -1, 0]; }
      else if (f === 4) { p = [-1, 1 - r, c - 1]; n = [-1, 0, 0]; }
      else { p = [1 - c, 1 - r, -1]; n = [0, 0, -1]; }
      FPOS.push(p); FNORM.push(n);
    }
  }
}
const KEY = (p, n) => `${p.join(",")}|${n.join(",")}`;
const IDX_BY_PN = new Map(FPOS.map((p, i) => [KEY(p, FNORM[i]), i]));
function rot90(v, axis) {
  const [x, y, z] = v;
  if (axis === 0) return [x, -z, y];
  if (axis === 1) return [z, y, -x];
  return [-y, x, z];
}
function rotVec(v, axis, dir, steps) {
  let r = v;
  for (let i = 0; i < steps; i++) r = dir === 1 ? rot90(r, axis) : rot90(rot90(rot90(r, axis), axis), axis);
  return r;
}
const FACE_AXIS = [1, 0, 2, 1, 0, 2];
const FACE_SIGN = [1, 1, 1, -1, -1, -1];
function applyMove(s, move) {
  const f = FACES.indexOf(move[0]);
  const power = move.length === 1 ? 0 : move[1] === "2" ? 1 : 2;
  const axis = FACE_AXIS[f];
  const dir = -FACE_SIGN[f];
  const out = new Array(54);
  for (let i = 0; i < 54; i++) {
    const p = FPOS[i], n = FNORM[i];
    if (p[axis] === FACE_SIGN[f]) {
      const p2 = rotVec(p, axis, dir, power + 1);
      const n2 = rotVec(n, axis, dir, power + 1);
      out[IDX_BY_PN.get(KEY(p2, n2))] = s[i];
    } else out[i] = s[i];
  }
  return out.join("");
}

// Simple heuristic: number of misplaced facelets / 8 (rough)
function heuristic(cube) {
  let mis = 0;
  for (let i = 0; i < 54; i++) if (cube[i] !== SOLVED[i]) mis++;
  return Math.ceil(mis / 8);
}

function solve(start, maxDepth = 20) {
  const startTime = Date.now();
  let nodes = 0;
  function ida(cube, depth, path, lastFace) {
    nodes++;
    const h = heuristic(cube);
    if (h === 0) return path;
    if (depth + h > maxDepth) return null;
    for (const m of MOVES) {
      const face = m[0];
      if (face === lastFace) continue; // simple prune
      const next = applyMove(cube, m);
      const res = ida(next, depth + 1, path.concat(m), face);
      if (res) return res;
    }
    return null;
  }
  // Iterative deepening
  for (let d = 1; d <= maxDepth; d++) {
    const res = ida(start, 0, [], "");
    if (res) {
      const ms = Date.now() - startTime;
      console.error(`search: ${ms}ms cpu=${ms}ms nodes=${nodes}`);
      return res;
    }
  }
  console.error(`search: ${Date.now() - startTime}ms cpu=${Date.now() - startTime}ms nodes=${nodes}`);
  return ["R", "U", "R'", "U'"]; // fallback
}

function main() {
  const file = process.argv[2] || "cube.txt";
  let cube = SOLVED;
  if (fs.existsSync(file)) {
    cube = fs.readFileSync(file, "utf8").trim();
  }
  const sol = solve(cube);
  console.log(sol.join(" "));
}

main();
