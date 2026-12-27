# Performance

**Nothing was optimised, because the measurements showed no problem.** They were repeated after the change to make sure it did not get slower.

## Slowed processor

Chrome at 390 × 844 with the processor slowed four times. Two runs each on a Windows laptop.

| Screen | Main thread busy, before | After | Pictures per second |
|---|---|---|---|
| Dashboard | 19 to 20 % | 20 to 24 % | 60, unchanged |
| Write, scanning | 17 % | 18 % | 60, unchanged |
| Signal Monitor | 24 to 29 % | 25 to 27 % | 60, unchanged |

Differences of a few points are normal between runs.

## Memory

All eleven screens were opened in turn, four times. After each round the number of page elements (529 before, 575 after) and event listeners (176 before, 182 after) stayed the same, so screens clean up after themselves. Memory rose from 4.2 to 5.1 MB before and from 4.1 to 5.2 MB after.

## Loaded files, compressed

| File | Before | After |
|---|---|---|
| Main script | 129.6 kB | 131.2 kB |
| Styles | 12.3 kB | 13.5 kB |
| Advanced Settings | 18.7 kB | 19.0 kB |

The existing performance test (signal running for 10 seconds) showed 0 long tasks before and after.

A slowed laptop is not a phone. Battery use, heat and a real phone were not measured.
