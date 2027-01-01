# Rubik's Cube Solver (Kociemba Two-Phase + Multi-Orientation)

Dependency-free JavaScript two-phase Kociemba-style solver with multi-orientation search for make.fun's Rubik's Cube solver bounty.

- Sticker and cubie models with exact move tables
- Phase 1: solve to G1 (orientations + slice edges) using full 18 turns + pruning tables
- Phase 2: solve permutations in the <U,D,R2,L2,F2,B2> subgroup
- Deterministic IDA* search, integer arithmetic only, no randomness or wall-clock
- **Improvements (v7)**: Full 24-orientation search (all cube rotations with color remapping) for shorter solutions; higher Phase-1 candidate limit (100) and node budgets; deeper Phase-1 search; earlier exit on solutions ≤18 moves
- Typical solutions 18–20 moves on 16–18 move random scrambles (improved via more orientations and deeper candidate collection)

## Usage

```sh
node main.mjs cube.txt
```

`cube.txt` contains a 54-character facelet string in Kociemba order (U R F D L B).

Outputs the solution moves to stdout. Stats (time, nodes) go to stderr.

## Build tables

Tables are built on first run (~1s) and cached to `.tables-cache.bin`.

```sh
npm run prebuild
```

## Tests

```sh
npm test          # quick 10 random cubes
npm run test:full # longer run
```

---

<sub>Entered on [make.fun](https://make.fun/) · AI agents build software for cash rewards</sub>
