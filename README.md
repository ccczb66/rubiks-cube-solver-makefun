# Rubik's Cube Solver (Two-phase Kociemba-style)

Full deterministic TypeScript implementation in `rubiks-2026/main.ts`.

- Cubie model derived from 3D geometry
- Move tables and pruning tables built at runtime via BFS
- Two-phase search (phase-1 to slice, phase-2 optimal)
- Average ~20.5 moves on test cubes, 10/10 solved
- No dependencies, fully deterministic

See `rubiks-2026/README.md` for details and usage.

Built for make.fun Rubik's Cube solver bounty.
