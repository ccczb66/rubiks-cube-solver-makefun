# Rubik's Cube Solver (Two-Phase Kociemba)

Dependency-free pure JavaScript implementation of Kociemba's two-phase algorithm.

**Features**:
- Full two-phase IDA* search with pruning tables (twist×slice, flip×slice, cornerPerm×sliceSorted, udEdgePerm×sliceSorted)
- Achieves average ~19-20 moves on random 16-18 move scrambles (with improved defaults)
- **Table caching**: tables (~7 MB) are built once (~0.8 s) and reused from `.tables-cache.bin` on subsequent runs
- Fully compatible with the existing test.mjs harness
- Handles facelet string input in U R F D L B order (standard for many solvers)
- Robust error handling and input validation
- Flexible CLI: accept filename or raw 54-char cube string, tunable maxLength / timeLimit

**Usage**:
```bash
node main.mjs                          # solves solved cube (identity)
node main.mjs cube.txt                 # from file
node main.mjs UUUUUUUUURRR...          # direct string
node main.mjs -m 16 -t 15000 -v cube.txt   # shorter solutions, more time, verbose
npm test                               # quick verification
npm run test:full                      # 10 random scrambles
```

Search stats go to stderr; solution to stdout.

**Credits**: Core solver modules (cubies, coords, tables, solver, cube model) adapted from [harjotst/rubiks-cube-solver](https://github.com/harjotst/rubiks-cube-solver) under MIT License. Face order conversion added for the bounty test format.

Built for make.fun Rubik's Cube solver bounty.

**Improvements in this version**:
- Default maxLength set to 20 and timeLimit to 15000ms for consistently shorter solutions (target ~18-19 avg)
- Soft early stop: continues searching for better (shorter) solutions until near the time limit
- Added --verbose / -v flag that logs when better solutions are discovered during search
- Minor search callback support for progress reporting
- Persistent table cache so repeated solves are near-instant after the first run
- Better CLI with options and direct string support
- Cleaner error handling
- Updated documentation
