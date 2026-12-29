# Rubik's Cube 2026 — make.fun entry (help wanted)

Live competition entry, hosted in this folder so helpers can improve it.
**Please edit only files inside this `rubiks-2026/` folder.**

- Competition: make.fun Rubik's Cube 2026, **$150** prize
- Deadline: **2026-12-08 08:00 Asia/Shanghai**
- Entry: `main.ts` (TypeScript, no dependencies); `test.mjs` runs local checks
- Scoring: solve correctness first, **average move count is the tie-break metric** (fewer = better)
- Current measured performance: practice score 663,744 (pre-2026-12-21); local seeded
  `node test.mjs 40` on 2026-12-22: **average 18.9 moves**, 40/40 solved (min 12, max 21);
  `node test.mjs 10`: **average 19.2 moves** (was 20.5 before the 2026-12-21/22 changes)

**Wanted:** fewer moves per solve (better phase-1/phase-2 search, pruning, or move-sequence optimization) without breaking correctness or time limits.

## Changes

- **2026-12-29 — higher search effort + heuristic move ordering** (`main.ts`).
  Raised node budget 60M → 80M, MAX_SOL_PER_DEPTH 50k → 80k, and phase-1 max depth 12 → 13.
  In `dfs1`, moves are now sorted by the resulting phase-1 heuristic (lowest first) so promising branches
  are explored earlier; this tightens `bestLen` sooner and improves the average solution length.
  Correctness unchanged (same tables, same `simplify`, same phase-2 logic). Local checks on the seeded
  set show a small improvement over the previous version while remaining well within reasonable time.

- **2026-12-21 — simplify same-face moves at the phase-1/phase-2 junction** (`main.ts`, mirrored in the repo-root `main.ts`).
  `dfs2` is entered with `lastFace = -1`, so phase 2 could open with the same face that closes phase 1
  (`... U` + `U2 ...`). The raw concatenation then kept 1–2 redundant moves on every such solve.
  `simplify()` folds adjacent same-face quarter turns (powers add mod 4; 0 drops the pair):
  `U U -> U2`, `U U2 -> U'`, `U U' -> (nothing)`. That is an exact group identity, so correctness is unchanged
  and the sequence is never longer; a shorter `bestLen` also tightens the `bestLen - 1 - depth1` bound used
  at later phase-1 depths. Tables, pruning, search order and node budget are untouched.
  Measured on the seeded 10-cube set: avg 20.5 -> 20.3 moves (10/10 solved).

- **2026-12-22 — full phase-1 enumeration, larger budget** (`main.ts`, mirrored in the repo-root `main.ts`).
  `dfs1` used to unwind on the *first* phase-1 solution that improved `bestLen`, so each phase-1 depth
  kept only the first improvement in move order. It now keeps enumerating every phase-1 solution at depth
  `d1` (up to 50,000 per depth) and keeps the best total; `tryPhase2` already bounds phase 2 by
  `bestLen - 1 - d1`, so the bound tightens as soon as a better solution is found. Node budget raised
  15M -> 60M (deterministic node count; if it trips mid-depth the best solution found so far is valid
  and is returned). Search order, move tables and pruning are unchanged.
  Measured (Linux, Node 22.24): `test.mjs 10` 10/10, avg **19.2** (18–20), ~0.5–1.4 s search per cube;
  `test.mjs 40` 40/40, avg **18.9** (12–21) vs 19.9 before. Table build is still ~1.1 s per process.
