# Full browser run of 2027-01-01, 20:43: the original baseline

These are the unchanged logs. Later runs are kept elsewhere and never replace them.

| | |
|---|---|
| Result | **163 tests: 161 passed, 2 failed, 0 skipped** |
| Time | 20:43:07 to 20:47:34, 4 min 27 s, three parts at the same time |
| Command | `npx tsx scripts/e2e.ts --part=1/3` (also 2/3 and 3/3), with `--shots` |
| Conditions | Laptop on battery (66 %), power plan Balanced, 16 threads, 100 % busy during the run. No other test program was running |
| Signals | Simulator and artificial boards only. No real hardware |

Failed:

1. `performance on the busiest screen`: main thread 60.1 % busy, the limit is 60 %
2. `read aloud continues by itself and stops when speech fails`: "stopped before the end"

`earlier-run-0743` holds the run before this upgrade: 154 of 154 passed, main thread 54.8 % busy.
