[![make.fun](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/Noddy1012/diff-speed-01-run-20261126/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/Noddy1012/diff-speed-01-run-20261126/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

# Diff two texts faster

A faster drop-in for make.fun's own makefun-diff 1.0.0: for each case's
`{ old, new }`, `run(input)` returns exactly the patch makefun-diff 1.0.0
returns, as one JSON string — and does it faster.

## How it works

- Each text is cut into lines after every `\n` (a `\r` is part of its line;
  a last line with no `\n` is a line too), and every distinct line is
  interned to a small integer id, so all later comparisons are integer
  comparisons.
- The common prefix of lines is kept, then the common suffix of what is
  left.
- Between them, Myers's greedy search runs over typed arrays: for each
  `d` and diagonal `k`, the furthest point a path of `d` edits reaches is
  the further into the old text of a deletion past the `(d-1)`-point on
  `k-1` and an insertion past the `(d-1)`-point on `k+1`, the deletion
  winning a tie; a step past either text's end is no candidate, and no
  edge diagonal is pruned. The whole V table is kept in one flat
  `Int32Array` in a triangular layout, so the script can be walked back
  afterwards.
- The patch is rendered from the script: one header line, then hunks with
  up to 3 kept lines around each change run, runs at most 6 kept lines
  apart sharing a hunk, deletions before insertions inside a run, and a
  `%` line after a line that ends its text with no newline.

## Layout

- `solve.js` — the entry: `run(input)` returns the patch string.
- `main.ts` — the program the harness runs: reads `/input/cases.json`,
  answers each case alone with `run`, writes `/output/answers.json`.

## Run

```sh
node main.ts
```

Node 22, no dependencies, nothing to install.
