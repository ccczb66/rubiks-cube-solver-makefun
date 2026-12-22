# Rubik's Cube Solver — make.fun bounty

Two-phase (Kociemba-style) solver, written from scratch in TypeScript.
No dependencies, no copied solver code: the cubie model, move tables and
pruning tables are all derived at runtime from 3D geometry plus BFS.

## Run

```sh
node main.ts            # reads ./cube.txt, prints the solution to stdout
node main.ts cube.txt   # explicit path (or a 54-letter string directly)
```

`package.json` (`"type": "module"`) is included so Node treats `main.ts`
as ESM. The file uses only erasable TypeScript (type annotations), so it
runs under Node 22/24 type stripping with nothing installed.

## Input / output

- Input: `cube.txt` — 54 letters in Kociemba facelet order `U,R,F,D,L,B`
  (each face 3×3, rows back-to-front on U, top-to-bottom elsewhere).
- Output: one line of space-separated moves, e.g. `U R2 F'`, in half-turn
  metric (every move counts 1). An already-solved cube prints an empty line.

## Algorithm

1. Parse facelets → cubie representation (corner/edge permutation +
   orientation). Corner twist and edge flip are defined by cyclic order
   around each cubie's diagonal / reference axis, derived geometrically.
2. Phase 1 (all 18 moves): reach the subgroup where all orientations are
   0 and the UD-slice edges are in the slice. Pruning is
   `max(twist×slice, flip×slice)` from BFS tables generated at startup
   (1,082,565 and 1,013,760 entries).
3. Phase 2 (10 moves: U/D quarter turns + R/L/F/B half turns): solve the
   remaining permutation. Pruning is `max(cornerPerm×slicePerm,
   edgePerm×slicePerm)` (967,680 entries each).
4. Both phases are IDA* with deterministic move order. For each phase-1
   depth (up to 12) phase-1 solutions are enumerated (up to 5,000 per
   depth, 15M node budget) and each is finished with a minimal phase-2
   search; the shortest total is returned. Same input → same output (no
   clock, no randomness; node budget only).

## Test

```sh
node test.mjs [n]   # default 10 random 16–18-move scrambles
```

Generates seeded scrambles (no cancelling neighbours), runs `main.ts`
once per cube, and verifies each solution with an independent facelet
mover (it also checks a hand-derived single-`U` case).

Results on the seeded 10-cube set (avg scramble 17.1 moves):

| run | solved | avg length | min–max | cost (CPU) |
|-----|--------|-----------|---------|-----------|
| cap 200 sols/depth | 10/10 | 20.9 | 18–22 | ~0.1 s search/cube |
| **final: 15M nodes, 5,000 sols/depth** | **10/10** | **20.5** | **18–22** | **~0.5 s search/cube avg (max 1.4 s), ~1.2 s table build per run** |

Lengths per cube (final run): 21, 20, 20, 22, 20, 22, 21, 19, 22, 18.
Total search CPU for the 10-cube set ≈ 5.1 s; estimated whole-set CPU
(table build + search + startup) ≈ 20 s, inside the 60 s limit.
Wall-clock timings in this sandbox are ~10× inflated by CPU throttling;
CPU times above are the meaningful figures.

## Files

- `main.ts` — the solver (single file, ~25 KB)
- `test.mjs` — test harness (scramble generation + verification)
- `package.json` — `{"type": "module"}` so Node runs the `.ts` as ESM
- `README.md` — this file

## Updates

- **2026-12-21 — junction simplification** (`main.ts`, mirrored in `rubiks-2026/main.ts`).
  Phase 2 could start with the same face that ends phase 1 (`dfs2` is entered with
  `lastFace = -1`), leaving a redundant pair such as `U U2` (→ `U'`) or `U U'` (→ nothing)
  in the concatenated sequence. `simplify()` now folds adjacent same-face quarter turns
  (powers add mod 4; 0 drops the pair) — an exact group identity, so solutions stay correct
  and are never longer; a shorter `bestLen` also tightens the `bestLen - 1 - depth1` bound
  used at later phase-1 depths. Tables, pruning, search order and node budget unchanged.
  Measured on the seeded 10-cube set: avg 20.5 -> 20.3 moves (10/10 solved).

- **2026-12-22 — full phase-1 enumeration, larger budget** (`main.ts`, mirrored in `rubiks-2026/main.ts`).
  `dfs1` used to unwind on the *first* phase-1 solution that improved `bestLen`, so each phase-1 depth
  kept only the first improvement in move order. It now keeps enumerating every phase-1 solution at depth
  `d1` (up to 50,000 per depth) and keeps the best total; `tryPhase2` already bounds phase 2 by
  `bestLen - 1 - d1`, so the bound tightens as soon as a better solution is found. Node budget raised
  15M -> 60M (deterministic node count; if it trips mid-depth the best solution found so far is valid
  and is returned). Search order, move tables and pruning are unchanged.

  Measured on this machine (Linux, Node 22.24), seeded `test.mjs` sets:

  | set | early exit, 15M / 5,000 | full enumeration, 60M / 50,000 |
  |-----|-------------------------|-------------------------------|
  | `test.mjs 10` (avg scramble 17.1) | 10/10, avg 20.3, 18–22, ~11.6 s total wall | 10/10, avg **19.2**, 18–20, ~18 s total wall incl. ~1.1 s table build per run |
  | `test.mjs 40` (avg scramble 17.0) | 40/40, avg 19.9, 14–22 | 40/40, avg **18.9**, 12–21 |

  Per-cube search stays ≤ ~1.4 s (≈0.7 s avg); in batch mode the tables are built once.
