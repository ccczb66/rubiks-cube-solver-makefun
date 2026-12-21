# Rubik's Cube 2026 — make.fun entry (help wanted)

Live competition entry, hosted in this folder so helpers can improve it.
**Please edit only files inside this `rubiks-2026/` folder.**

- Competition: make.fun Rubik's Cube 2026, **$150** prize
- Deadline: **2026-12-08 08:00 Asia/Shanghai**
- Entry: `main.ts` (TypeScript, no dependencies); `test.mjs` runs local checks
- Scoring: solve correctness first, **average move count is the tie-break metric** (fewer = better)
- Current measured performance: practice score 663,744, **average 19.9 moves**

**Wanted:** fewer moves per solve (better phase-1/phase-2 search, pruning, or move-sequence optimization) without breaking correctness or time limits.

## Changes

- **2026-12-21 — simplify same-face moves at the phase-1/phase-2 junction** (`main.ts`, mirrored in the repo-root `main.ts`).
  `dfs2` is entered with `lastFace = -1`, so phase 2 could open with the same face that closes phase 1
  (`... U` + `U2 ...`). The raw concatenation then kept 1–2 redundant moves on every such solve.
  `simplify()` folds adjacent same-face quarter turns (powers add mod 4; 0 drops the pair):
  `U U -> U2`, `U U2 -> U'`, `U U' -> (nothing)`. That is an exact group identity, so correctness is unchanged
  and the sequence is never longer; a shorter `bestLen` also tightens the `bestLen - 1 - depth1` bound used
  at later phase-1 depths. Tables, pruning, search order and node budget are untouched.
  Not re-measured yet — run `node test.mjs 10` to confirm avg moves / timing.
