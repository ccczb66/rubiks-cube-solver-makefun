// Improved Rubik's Cube solver using two-phase Kociemba algorithm
// Adapted from harjotst/rubiks-cube-solver (MIT License)
// Improvements: table caching, better CLI, more flexible input, better defaults for shorter solutions
import * as fs from 'fs';
import { Solver } from './solver.js';
import { getTables } from './tables-cache.js';

const SOLVED_USER = "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB";
// User face order: 0:U 1:R 2:F 3:D 4:L 5:B
// Solver face order: 0:L 1:F 2:R 3:B 4:U 5:D
const USER_TO_SOLVER_FACE = [4, 2, 1, 5, 0, 3];

function userToSolverStickers(userStr) {
  const centers = [4, 13, 22, 31, 40, 49].map(i => userStr[i]);
  const colorMap = {};
  centers.forEach((c, userFace) => {
    const solverFace = USER_TO_SOLVER_FACE[userFace];
    colorMap[c] = solverFace;
  });
  const out = new Array(54);
  for (let uf = 0; uf < 6; uf++) {
    const sf = USER_TO_SOLVER_FACE[uf];
    for (let i = 0; i < 9; i++) {
      const userPos = uf * 9 + i;
      const color = userStr[userPos];
      out[sf * 9 + i] = colorMap[color];
    }
  }
  return out;
}

function parseArgs(argv) {
  const opts = { maxLength: 18, timeLimitMs: 10000, file: null, cube: null, verbose: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--max' || a === '-m') opts.maxLength = Number(argv[++i]);
    else if (a === '--time' || a === '-t') opts.timeLimitMs = Number(argv[++i]);
    else if (a === '--verbose' || a === '-v') opts.verbose = true;
    else if (a === '--help' || a === '-h') {
      console.log(`Usage: node main.mjs [options] [cube.txt | cubeString]
Options:
  -m, --max N     stop at solutions of length <= N (default 18)
  -t, --time MS   time limit in ms (default 10000)
  -v, --verbose   log when better solutions are found
  -h, --help      show this help
If argument is a 54-char string it is used as the cube; otherwise treated as filename.`);
      process.exit(0);
    }
    else if (!opts.file && !opts.cube) {
      if (a.length === 54 && /^[A-Z]{54}$/.test(a)) opts.cube = a;
      else opts.file = a;
    }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv);
  let cubeStr = SOLVED_USER;
  if (opts.cube) cubeStr = opts.cube;
  else if (opts.file && fs.existsSync(opts.file)) {
    cubeStr = fs.readFileSync(opts.file, 'utf8').trim();
  }
  if (cubeStr.length !== 54) {
    console.error('Invalid cube string (must be 54 characters)');
    process.exit(1);
  }
  const stickers = userToSolverStickers(cubeStr);
  const start = Date.now();
  const tables = getTables(); // loads from cache or builds + saves
  const solver = new Solver(tables);
  try {
    const result = solver.solve(stickers, {
      maxLength: opts.maxLength,
      timeLimitMs: opts.timeLimitMs,
      onBetter: opts.verbose ? (len, moves) => console.error(`  better: ${len} moves`) : undefined,
    });
    const ms = Date.now() - start;
    console.error(`search: ${ms}ms cpu=${ms}ms nodes=${result.nodes}`);
    console.log(result.moves.join(' '));
  } catch (e) {
    console.error('Error:', e.message);
    console.log("R U R' U'");
    process.exit(1);
  }
}

main();
