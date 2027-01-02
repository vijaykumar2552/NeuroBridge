# Proposal: contract 1.2.0

| | |
|---|---|
| Date | 2027-01-01 |
| Status | **PROPOSED. Not in force.** Until approval, `schemas/v1` with version 1.1.0 is the only authority, and its names stay |
| Decision | [D-039](../decisions/NEUROBRIDGE_OPEN_DECISIONS_AND_APPROVALS.md). Comes after D-001 |
| Files | `schemas/proposals/1.2.0/`: schemas, 5 valid and 10 invalid examples, check |
| Check | `npx.cmd tsx schemas/proposals/1.2.0/check.mjs` in the main folder: 36 passed on 2027-01-01 |

## 1. What changes

| Shape | Change | Written by | Read by |
|---|---|---|---|
| `device-status` | new | A1 | B2, lead |
| `recognition-context` | new, used inside others | lead (pipeline) | A3, B1 |
| `recognition-event` | one optional field `context` | B1, filled in by the pipeline | lead, A3, B1 |
| `movement-record` | new | lead (command gate) | A3, B1, B2 |
| everything else | **unchanged** | | |

## 2. Your list, point by point

| Wanted | Answer |
|---|---|
| Device connection and state | `device-status`: phase, receiving or not, unreadable, bench only, counters |
| Signal quality | `signal-quality-report` stays. It is complete; A2 hands it to B2 as it is |
| Recognised movements | `recognition-event` |
| Refused and uncertain movements | `movement-record`: every movement, used or not, with one of 12 codes and the words on the screen. `uncertain` keeps its name |
| Confidence and origin | `confidence` as before, from 0 to 1, **no probability**. Origin: `context.sourceKind` |
| Model and preprocessing | `context.model`, `context.filters`, `context.appVersion`. The program version fixes type, quality and order of the filters |
| Calibration version | `context.calibrationProfileId`. A profile is never changed; a new calibration gets a new id |
| Times and session | `context.streamId` for the clock of the signal, `context.sessionId` for the sitting, `decidedAt` in UTC |
| Faults and reconnecting | `device-status`: `problem`, `interrupted`, `reconnections`. A new connection is a new stream |
| Backward compatibility | Section 3 |

**No `IntentEvent`.** `communication-command` stays the only thing that acts. A `movement-record` is a note for measuring; no screen may react to it.

**No words of the person** are in any of these shapes. The outcome says "spoken", not what.

## 3. Compatibility

| Case | Result | Proven by |
|---|---|---|
| Old document, new reader | Works. All valid examples of 1.1.0 stay valid | check |
| New event, old reader | **Refused**, because 1.1.0 allows no unknown field | check |
| New event without `context`, old reader | Works | check |

Therefore the order is fixed: **first all readers, then the writers.**

## 4. Effects

| Who | Work |
|---|---|
| Lead | Gate returns a code beside its words; pipeline fills in the context; the decision itself does not change |
| A1 | Makes `device-status` from the state it already has |
| B2 | Reads `device-status` instead of the inner state of A1; reports the outcome |
| A3, B1 | Read `movement-record` for the count of false and missed commands |

Calibrations and recordings are not touched.

## 5. Tests

| Test | State |
|---|---|
| Valid and invalid examples | Done, 15 |
| Against all documents of 1.1.0 | Done |
| Movements of the real recogniser: 4 used, 2 refused | Done, generated signal |
| Every refusal of the real gate, except "disconnected", gets a code | Done, 9 codes with `not_clear` |
| `disconnected` and `calibrating` | **Not run** with the real program; only in the list |
| `device-status` from the real connection | **Not done.** Needs the code of A1; until then examples only |
| Second validator in Python: shapes, examples, old documents | Done. It refuses the same examples, except two that need a rule beyond the schema |

## 6. Until it is in force

1. D-001 approves 1.1.0.
2. A1, B1, B2, A3 agree in writing, or object.
3. Lead approves D-039.
4. One pull request moves the files to `schemas/v1`, sets the version and the data contract, and runs all checks.
5. Readers, then writers, each in a pull request of its own.
