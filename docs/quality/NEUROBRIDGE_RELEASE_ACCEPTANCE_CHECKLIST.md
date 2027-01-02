# NeuroBridge release acceptance checklist

| | |
|---|---|
| Date | 2027-01-01 |
| Use | The lead copies this file for each release and fills it in. **An empty box means: not done** |
| Gates | [Integration standard](../integration/NEUROBRIDGE_INTEGRATION_STANDARD.md), section 12 |

State on 2027-01-01: **no release is ready.** Decisions D-001, D-002, D-003, D-012 and D-013 are missing.

## 1. Before every release

- [ ] Specification and contract approved, `status` is `approved`
- [ ] Every pending decision is listed in the release notes
- [ ] Gates G1 to G13 run in the original repository; commands and results attached
- [ ] G14 stated as done or **not done**
- [ ] No gate was loosened and no failing test was removed; otherwise reason and approval are named
- [ ] No vulnerability without a written exception; licences up to date
- [ ] No recording, name, key or model outside the agreed place
- [ ] User guide, developer guide, known issues and change log fit the program
- [ ] The way back was tried: the old version opens existing recordings and calibrations
- [ ] Tag set; both teams know the new tag

## 2. Behaviour for the user

- [ ] READ, WRITE and HELP can be used with the four commands only, and also with keyboard, mouse and touch
- [ ] No message from WRITE or HELP is spoken without confirmation in the default settings, and nothing is sent anywhere; **a suggested word or sentence is never used by itself**
- [ ] Undo after deleting; every question can be left without an effect
- [ ] Refused movements are shown with a reason
- [ ] HELP says that it **calls nobody** and is no alarm
- [ ] Losing the board stops eye control and is visible
- [ ] Pause is possible at any time
- [ ] Page check, contrast, keyboard, 44 px targets and reduced motion without findings
- [ ] Checked by a person with a screen reader, or stated as not done

## 3. Board on the bench

**No person, no electrodes.** For each point note date, board, firmware answer, browser and the exported report. Class of data: `bench`.

| # | Check | Passed when | State |
|---|---|---|---|
| B-01 | Variant and answer of the board | Print on the board photographed; answer to `WHORU` noted | Answer `NPG-LITE-6CH` known; firmware version **open** |
| B-02 | Form of a frame | Recorded bytes give the same samples in the parser and by hand: start `C7 7C`, counter, 6 values of 2 bytes, end `01` | Fixture missing |
| B-03 | Range | All values 0 to 4095; middle near 2048 only if the maker confirms it | Maker's middle **open** |
| B-04 | Order of inputs | A known signal from a generator, on the board only, appears in the expected channel | **open**; only with a set-up that the maker allows |
| B-05 | Direction | Rising input gives rising counts, or `invert` is set | **open**, as B-04 |
| B-06 | Real rate | At least 10 minutes; samples by counter divided by time of the computer; difference to 500 noted | 499.3 measured over a shorter time |
| B-07 | Lost samples | Counter steps are counted; the time has a gap; no value is filled in | Done once: 41,220 samples in 83 s, 0 lost |
| B-08 | Whole turns of the counter lost (256) | Shown as "suspected", never as certain | Tested with an artificial board only |
| B-09 | Damaged bytes | Frame refused and counted; the next good frame is read | Tested with an artificial board only |
| B-10 | Cable pulled out | "Disconnected"; no command; report can be exported | Real board: **open** |
| B-11 | Connected again | New time, filters and resting level start again; no command in the first moments | Real board: **open** |
| B-12 | Comparison with Chords Web or Chords Python | Same set-up one after the other: rate, range and lost samples similar; difference explained | **open** |

USB with a computer is only for these bench checks. Bluetooth has never been tested with a real board.

Fixture of a bench test: raw bytes, expected samples, and a small text with date, firmware answer and set-up. It lies beside the tests of A1.

## 4. Before a person is recorded

**Blocked.** All points of the [validation plan](../hardware/FINAL_REAL_EOG_VALIDATION_PLAN.md), part 1, in addition:

- [ ] Written answer of the maker (D-027), read by a person with knowledge of electrical safety
- [ ] Approval of the institution where required
- [ ] Written consent; the right to stop and to have data deleted is explained
- [ ] Place, access, encryption and time of deletion are fixed (D-031)
- [ ] The person keeps the usual way of communicating throughout
- [ ] Section 3 is complete

## 5. Before a model is used

- [ ] Every point in the [integration standard](../integration/NEUROBRIDGE_INTEGRATION_STANDARD.md), sections 7.4 and 17
- [ ] `training.preprocessing` is filled in
- [ ] Results by class of data, each alone

## 6. Words that may be used

| Allowed | Only with evidence | Never at present |
|---|---|---|
| "Works with generated signals" | "Recognised n of m movements of k people", with class of data | "Clinically tested", "medically approved" |
| "A board sent data without electrodes" | "Works with board X, firmware Y" | "Works for people with paralysis" |
| "Research prototype" | "x false commands in y minutes at rest" | A percentage without numbers and kind of data |

## 7. Decision

| | |
|---|---|
| Release | |
| Date | |
| Accepted, accepted with conditions, refused | |
| Conditions | |
| Project lead | |
