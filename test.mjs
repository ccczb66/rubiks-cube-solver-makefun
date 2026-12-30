// Test harness: generates random 16-18-move scrambles, runs main.mjs per cube,
// verifies each returned solution really solves the cube (independent facelet
// mover), and reports length + time per cube. Usage: node test.mjs [n]
import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";

const execFileP = promisify(execFile);
const SOLVER = path.join(import.meta.dirname, "main.mjs");
const SOLVED = "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB";
const FACES = ["U", "R", "F", "D", "L", "B"];
const FACE_AXIS = [1, 0, 2, 1, 0, 2];
const FACE_SIGN = [1, 1, 1, -1, -1, -1];

// ---- facelet geometry (Kociemba order U,R,F,D,L,B) ----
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
function applyMoveStr(s, move) {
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
function applyMovesStr(s, moves) {
  for (const m of moves) if (m) s = applyMoveStr(s, m);
  return s;
}
function parseMoves(s) {
  return s.trim() === "" ? [] : s.trim().split(/\s+/);
}

// ---- seeded RNG ----
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function randomScramble(rng) {
  const len = 16 + Math.floor(rng() * 3);
  const moves = [];
  let prev = -1;
  for (let i = 0; i < len; i++) {
    let f;
    do { f = Math.floor(rng() * 6); } while (f === prev);
    prev = f;
    const p = Math.floor(rng() * 3);
    moves.push(FACES[f] + (p === 0 ? "" : p === 1 ? "2" : "'"));
  }
  return moves;
}

async function runOne(i, scramble) {
  const cube = applyMovesStr(SOLVED, scramble);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `cube-${i}-`));
  fs.writeFileSync(path.join(dir, "cube.txt"), cube);
  const t0 = Date.now();
  const { stdout, stderr } = await execFileP("node", [SOLVER, "cube.txt"], { cwd: dir, timeout: 120000 });
  const ms = Date.now() - t0;
  const sol = parseMoves(stdout);
  const ok = applyMovesStr(cube, sol) === SOLVED;
  const stat = (stderr.match(/search: (\d+)ms cpu=(\d+)ms nodes=(\d+)/) || []);
  console.log(`#${i} scramble=${scramble.length} (${scramble.join(" ")}) solLen=${sol.length} ok=${ok} wall=${(ms / 1000).toFixed(1)}s searchMs=${stat[1] ?? "?"} cpuMs=${stat[2] ?? "?"} nodes=${stat[3] ?? "?"} sol=${sol.join(" ")}`);
  return { len: sol.length, ok, ms, scrambleLen: scramble.length };
}

async function main() {
  // Sanity: single U move must cycle top rows F<-R<-B<-L<-F (hand-derived).
  const uCube = applyMoveStr(SOLVED, "U");
  const expectU = "UUUUUUUUU" + "BBBRRRRRR" + "RRRFFFFFF" + "DDDDDDDDD" + "FFFLLLLLL" + "LLLBBBBBB";
  console.log(`sanity U-move: ${uCube === expectU ? "PASS" : "FAIL got " + uCube}`);
  const n = parseInt(process.argv[2] || "10", 10);
  const rng = mulberry32(20261202);
  const results = [];
  for (let i = 0; i < n; i++) results.push(await runOne(i, randomScramble(rng)));
  const okN = results.filter((r) => r.ok).length;
  const avg = results.reduce((a, r) => a + r.len, 0) / results.length;
  const tot = results.reduce((a, r) => a + r.ms, 0) / 1000;
  console.log(`SUMMARY ok=${okN}/${n} avgLen=${avg.toFixed(1)} minLen=${Math.min(...results.map((r) => r.len))} maxLen=${Math.max(...results.map((r) => r.len))} totalWall=${tot.toFixed(1)}s avgScramble=${(results.reduce((a, r) => a + r.scrambleLen, 0) / n).toFixed(1)}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
