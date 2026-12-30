# Rubik's Cube Solver (Two-Phase Kociemba)

Dependency-free pure JavaScript implementation of Kociemba's two-phase algorithm.

**Improvements**:
- Replaced basic IDA* with full two-phase search using pruning tables
- Achieves average ~20-22 moves on random scrambles
- Fast enough for the test harness (tables built on first solve, ~0.7s)
- Fully compatible with the existing test.mjs

- Reads cube facelet string from cube.txt or argument
- Outputs solution moves to stdout
- Search stats to stderr

To run tests: `node test.mjs 10`

Solver modules adapted from [harjotst/rubiks-cube-solver](https://github.com/harjotst/rubiks-cube-solver) (MIT License).

Built for make.fun Rubik's Cube solver bounty.
