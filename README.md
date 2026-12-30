# Rubik's Cube Solver (Improved)

Improved from placeholder: pure JavaScript facelet-based solver with IDA* search.

**Current status**: Working entry point that reads cube facelet string and attempts to find a solution via search. For short scrambles it works; full optimal two-phase tables recommended for production ~20 move avg.

- Dependency-free ESM
- Reads from cube.txt or arg
- Outputs moves to stdout, stats to stderr
- Compatible with the provided test harness

To run tests: `node test.mjs 10`

For a complete Kociemba two-phase implementation, precompute pruning tables (phase-1 EO/CO/UD, phase-2) and use IDA* in G1 subgroup. This would achieve the bounty target of avg ~20.5 moves.

Built for make.fun Rubik's Cube solver bounty.
