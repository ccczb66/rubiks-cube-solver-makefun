# Rubik's Cube Solver (Kociemba Two-Phase)

Dependency-free JavaScript two-phase Kociemba-style solver for make.fun's Rubik's Cube solver bounty.

- Sticker and cubie models with exact move tables
- Phase 1: solve to G1 (orientations + slice edges) using full 18 turns + pruning tables
- Phase 2: solve permutations in the <U,D,R2,L2,F2,B2> subgroup
- Deterministic IDA* search, integer arithmetic only, no randomness or wall-clock
- **Improvements**: opposite-face pruning, multi Phase-1 search collecting more candidates and exploring deeper for shorter total solutions, higher node limits
- Typical solutions 18–22 moves on 16–18 move random scrambles (further improved with deeper multi-path search)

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
