# Rubik's Cube Solver (Two-phase Kociemba-style)

**Note: Current implementation is a working CLI placeholder. Full solver tables and search are under development.**

Improved entry point in `main.ts` with proper file reading and output format matching the test harness.

- Supports reading cube facelet string from file
- Outputs solution moves to stdout
- Reports search stats to stderr (placeholder)
- Designed for make.fun Rubik's Cube solver bounty

To complete the full solver:
- Implement cubie model and move tables
- Build phase-1 and phase-2 pruning tables via BFS
- Perform two-phase IDA* search for ~20 move solutions

See test.mjs for verification harness.

Built for make.fun Rubik's Cube solver bounty.
