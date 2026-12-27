# Requirements traceability

Final acceptance criteria of the assignment, with evidence. "Browser test" means `scripts/e2e.ts`; "unit" means `src/**/*.test.ts`.

| Area | Requirement | Met | Evidence |
|---|---|---|---|
| Product | Existing functionality kept | Yes, with [listed changes](IMPLEMENTATION_REPORT.md) | unit and browser tests |
| | Clear navigation | Yes | browser: keyboard, phone menu |
| | Complete communication workflows | Yes, simulated input | browser: blinks only, Read, Help |
| | Dashboard on real state | Yes | `DashboardView.tsx` reads the engine |
| | Consistent visual identity | Yes | shared `ui.tsx`, `--nb-*` colours; the lab keeps its own layout |
| Design | Dark and light | Yes | audit in four themes |
| | Purposeful motion, reduced motion | Yes | browser: reduced motion |
| | Responsive | Yes, in Chrome at four widths | browser: layout |
| EOG | Modular acquisition | Yes | `src/engine`, `src/device` |
| | Reproducible simulation | Yes | unit: seeds |
| | Validated data | Yes | unit: validator, imported files |
| | Processing pipeline, raw data kept | Yes | unit: filters, raw samples |
| | Signal quality from the signal | Yes | unit: quality |
| | Tested recognition | Synthetic signals only | [benchmarks](../research/ALGORITHM_BENCHMARKS.md) |
| Communication | READ, WRITE, HELP, scanning | Yes | browser tests |
| | Speech where supported | Logic tested, sound not | browser tests with replaced speech function |
| | Messages stay under user control | Yes | confirmation, undo, draft; browser tests |
| Open source | Repositories investigated | Yes; three only in overview | [audit](../open_source/OPEN_SOURCE_REPOSITORY_AUDIT.md) |
| | Decisions, licences, attributions | Yes | [docs/open_source](../open_source/REUSE_DECISIONS.md) |
| | Imported code tested | Not applicable | none imported |
| Hardware | Compatibility investigated, adapter ready | Yes | [integration](../hardware/NPG_LITE_INTEGRATION.md) |
| | Protocol only if verified | Verified in firmware source, not on a board | unit: parser |
| | Physical limits documented | Yes | [test plan](../hardware/NPG_LITE_PHYSICAL_TEST_PLAN.md) |
| Quality | Tests, build, regressions | Yes | [test report](../testing/TEST_REPORT.md) |
| | Accessibility | Reviewed; no screen reader | [audit](../accessibility/ACCESSIBILITY_AUDIT.md) |
| | Performance | Short runs only | test report |
| | Security | Own review | [audit](../security/PRIVACY_SECURITY_AUDIT.md) |
| Documentation | Technical, user, research, licences, release | Yes | `docs/` |
