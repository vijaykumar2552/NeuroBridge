# NeuroBridge data contract

| | |
|---|---|
| Status | **Proposed**, contract version 1.1.0 |
| Date | 2027-01-01 |
| Authority | The **schema files in [`schemas/v1`](../../schemas/v1)** decide names, types, limits and required fields. This document decides **meaning**: units, time, order, identifiers. The field tables below are produced from the schema files and must not be edited by hand |

## 1. Rules for every document

1. **Format.** JSON, UTF-8, no byte order mark. Numbers are finite: no `NaN`, no `Infinity`. A value that is not known is `null` where the schema allows it. It is never `0`, `-1` or an empty string.
2. **Names.** JSON fields are `camelCase` in every language. Python code uses `snake_case` inside and converts once, where a file is read or written.
3. **Label.** A document that stands alone starts with `"format"` and `"version"`, as the files of the app already do. `version` is the major version of that document type. Parts of a document (samples, events) carry neither.
4. **Closed.** Unknown fields are an error. This finds spelling mistakes on the first day instead of during integration.
5. **Identifiers** are opaque text. Nobody reads meaning out of them, and they never contain the name of a person.

## 2. Time

| Kind | Field names | Meaning |
|---|---|---|
| Signal time | `timeMs`, `startMs`, `endMs`, `atMs` | Milliseconds as a number, with fractions, from the start of the stream or recording. Rises strictly from sample to sample. From the board it is `index × 1000 / 500`, so lost samples leave a gap |
| Wall-clock time | names ending in `At` | Text, ISO 8601, UTC, ending in `Z`, for example `2027-01-01T09:30:00.000Z` |
| Length | names ending in `Ms` or `minutes` | A duration |

- Never compare signal time with wall-clock time. The board has no clock; its rate is a constant of the firmware.
- An interval includes its start and excludes its end.
- In a finished recording the first sample has `timeMs` 0. In a running engine it has not.
- A step of more than 40 ms, or of more than three sample periods if that is longer, is a **gap**. Filters, resting level and segments start again after it.

## 3. Units

| `unit` | Meaning | Allowed operations |
|---|---|---|
| `uV` | Microvolts. Only when the amplification is known | Comparison with other `uV` data |
| `counts` | Codes of the converter, 0 to 4095, middle 2048 | Comparison with data of the same board and setting only |
| `unknown` | Nobody knows. Only for stored files and their replay, never for the simulator or a board | Shape and timing only |

- The NPG Lite delivers **counts**. Its amplification is not published, so nobody may convert counts to microvolts ([D-007](../decisions/NEUROBRIDGE_OPEN_DECISIONS_AND_APPROVALS.md)).
- The spelling is `uV`, never `µV` or `UV`.
- **Field names ending in `Uv` are historical.** In `calibration-profile` and in the metrics of a recognition event, `conditions.unit` or the unit of the source says what the numbers are. They keep their names in version 1, because stored profiles use them.
- `offset` (2048 for the board, 0 for the simulator) is subtracted **before** filtering. Raw values keep it.

## 4. Channels

| Rule | Value |
|---|---|
| Order, everywhere | **horizontal first, then vertical**: `h, v` |
| Direction | Looking **left lowers** and looking **right raises** `h`. A blink **raises** `v` |
| Board inputs | Counted from **0** in data, from 1 on the screen and in CSV headers |
| Routing | `horizontal`, `vertical`, `invertHorizontal`, `invertVertical`. Already applied to `h`, `v`, `rawH` and `rawV`. Never apply it twice |
| Mirroring | `2 × 2048 − value`, for the board |
| Before routing | Only `inputs` of the raw sample |

Public datasets use other orders. In the Leiden dataset [D03] the publisher describes the first channel as vertical. In the Malta dataset [D01] the sign of the horizontal channel has to be found from the target angle. A3 converts and writes the step into `transforms`.

## 5. Labels

| Meaning | **Contract** | Simulator, calibration step | Marker | Class for a model |
|---|---|---|---|---|
| Look left | `left` | `look_left` | `LEFT` | `left` |
| Look right | `right` | `look_right` | `RIGHT` | `right` |
| Intentional blink | `blink` | `blink` | `BLINK` | `blink` |
| Two intentional blinks | `double_blink` | `double_blink`, step `repeated` | `DOUBLE BLINK` | `double_blink` |
| Natural blink | `natural_blink` | `natural_blink` | | `no_event` |
| Look up, look down | `look_up`, `look_down` | same | | `no_event` |
| Steady gaze | `fixation` | | | `no_event` |
| Movement of head, face or cable | `artifact` | `motion_artifact`, `artifact_burst` | | `no_event` |
| Anything else | `other` | | | left out |
| Nothing found | `no_event` | | | `no_event` |
| Refused | `uncertain` | | `?` | **never a class** |

`uncertain` is an answer of the recogniser, not a movement. It is never written by an annotator and never trained.

Where an annotator is not sure, `certain` is `false` and the stretch is left out of evaluation.

### Origin of data

| Question | Field | Values |
|---|---|---|
| Where do samples come from now? | `kind` | `SIMULATED`, `RECORDED`, `LIVE`, `DISCONNECTED` |
| What first produced them? | `origin`, `originKind` | `SIMULATED`, `LIVE`, `UNKNOWN` |
| What was a profile or event made with? | `source` in those two | `SIMULATED`, `NPG_LITE` (means `LIVE`) |
| What may be concluded from them? | `evidenceClass` | `synthetic`, `bench`, `public_dataset`, `human_study` |

`LIVE` says only that a board sent data. It does **not** mean that a person was measured. Only `evidenceClass` says that.

## 6. Confidence

- Always a number from **0 to 1**. Never percent.
- The `confidence` of the present recogniser is a **rule-based score**, not a probability. 0.9 does not mean "right in 90 of 100 cases".
- A model says with `scoreKind` what its scores are. `calibrated_probability` may be claimed only after a check on data that was not used for training.
- Limits in use today: 0.58 to be offered to the gate at all, 0.70 when the signal quality is `fair`. They belong to the rule-based score. **They must not be taken over for a model**; its own limit is `rejectBelow` in its manifest.

## 7. CSV recording

The app reads and writes this form. It is the **exchange form for recordings between people and programs**; the JSON form is for programs only and cannot be opened by the app.

```text
# neurobridge_recording=2
# origin=SIMULATED
# unit=uV
# sample_rate_hz=250
# offset=0
# recorded_at=2027-01-01T09:30:00.000Z
# horizontal_input=channel 1, normal        (board only)
# vertical_input=channel 2, normal          (board only)
# mains_filter=on, 50 Hz
# low_pass_hz=20
# name=Simulated recording
# note=Research data. Not for diagnosis.
time_ms,raw_h,raw_v,filtered_h,filtered_v,marker
0.000,3.1,-1.4,3.100,-1.400,
```

Raw values are written in full, filtered values and times with three decimals. The authority is `recordingToCsv` in `src/engine/recording.ts`. Chords files have another layout (`Counter` and one column per channel, no time and no unit); A3 converts them.

**Every recording starts with at least 2 seconds of rest.** Without it the recogniser takes the first movement for the resting level ([F-13](../architecture/NEUROBRIDGE_ARCHITECTURE.md)).

## 8. Schemas and owners

"Owner" answers for the content. Only the project lead changes a file.

<!-- schema-index -->

| Schema | Shape | Owner |
|---|---|---|
| [`api-request`](../../schemas/v1/api-request.schema.json) | API request | Project lead |
| [`api-response`](../../schemas/v1/api-response.schema.json) | API response | Project lead |
| [`calibration-file`](../../schemas/v1/calibration-file.schema.json) | Calibration file | Team B (B3) |
| [`calibration-profile`](../../schemas/v1/calibration-profile.schema.json) | Calibration profile | Team B (B3) |
| [`common`](../../schemas/v1/common.schema.json) | Shared definitions | Project lead |
| [`communication-command`](../../schemas/v1/communication-command.schema.json) | Communication command | Project lead (command gate) |
| [`dataset-entry`](../../schemas/v1/dataset-entry.schema.json) | Dataset entry | Team A (A3) |
| [`dataset-manifest`](../../schemas/v1/dataset-manifest.schema.json) | Dataset manifest | Team A (A3) |
| [`error-response`](../../schemas/v1/error-response.schema.json) | Error response | Project lead |
| [`gesture-annotation`](../../schemas/v1/gesture-annotation.schema.json) | Gesture annotation | Team A (A3) |
| [`model-input`](../../schemas/v1/model-input.schema.json) | Model input | Team B (B1) |
| [`model-manifest`](../../schemas/v1/model-manifest.schema.json) | Model manifest | Team B (B1) |
| [`model-output`](../../schemas/v1/model-output.schema.json) | Model output | Team B (B1) |
| [`processed-eog-sample`](../../schemas/v1/processed-eog-sample.schema.json) | Processed EOG sample | Team A (A2) |
| [`raw-eog-sample`](../../schemas/v1/raw-eog-sample.schema.json) | Raw EOG sample | Team A (A1) |
| [`recognition-event`](../../schemas/v1/recognition-event.schema.json) | Recognition event | Team B (B1) |
| [`recording-file`](../../schemas/v1/recording-file.schema.json) | Recording file | Team A (A3) |
| [`recording-metadata`](../../schemas/v1/recording-metadata.schema.json) | Recording metadata | Team A (A3) |
| [`sample-batch`](../../schemas/v1/sample-batch.schema.json) | Sample batch | Team A (A1, A2) |
| [`session-info`](../../schemas/v1/session-info.schema.json) | Recording session | Team A (A3) |
| [`signal-quality-report`](../../schemas/v1/signal-quality-report.schema.json) | Signal quality report | Team A (A2) |

<!-- /schema-index -->

## 9. Fields

"Required: no" means that the field may be left out. `null` is allowed only where the type says so.

<!-- schema-fields -->

### API request: `api-request`

Request envelope for calls that cross a process or repository boundary.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `format` | `"neurobridge-request"` | yes |  |
| `version` | `1` | yes | Major version of this document type. |
| `contractVersion` | string | yes | Semantic version. |
| `requestId` | string | yes | Created by the caller, repeated in the answer. |
| `operation` | `"contract.describe"`, `"signal.process"`, `"recording.validate"`, `"recognition.classify"`, `"model.describe"`, `"calibration.validate"` | yes |  |
| `sentAt` | string | yes | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `payload` | object | yes |  |

### API response: `api-response`

Answer to a request that worked. Failures use error-response.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `format` | `"neurobridge-response"` | yes |  |
| `version` | `1` | yes | Major version of this document type. |
| `contractVersion` | string | yes | Semantic version. |
| `requestId` | string | yes | As in the request. |
| `operation` | `"contract.describe"`, `"signal.process"`, `"recording.validate"`, `"recognition.classify"`, `"model.describe"`, `"calibration.validate"` | yes |  |
| `ok` | `true` | yes |  |
| `completedAt` | string | yes | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `result` | object | yes |  |

### Calibration file: `calibration-file`

File written by profileToFile in src/utils/calibrationFiles.ts.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `format` | `"neurobridge-calibration"` | yes |  |
| `version` | `1` | yes | Major version of this document type. |
| `profile` | object `calibration-profile` | yes | Same shape as SavedCalibrationProfile. Field names end in Uv for historical reasons; conditions.unit says the real unit. |

### Calibration profile: `calibration-profile`

Same shape as SavedCalibrationProfile. Field names end in Uv for historical reasons; conditions.unit says the real unit.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `id` | string | yes | Opaque identifier. Never contains a name or other personal data. |
| `name` | string | yes | Name for display. No personal data. |
| `source` | `"SIMULATED"`, `"NPG_LITE"` | yes |  |
| `createdAt` | string | yes | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `profile` | object | yes | Rounded copy for display. Use thresholds for all calculations. |
| `profile.isCalibrated` | `true` | yes |  |
| `profile.savedAt` | string | yes | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `profile.horizontalLeftThresholdUv` | number | yes | Rounded copy. |
| `profile.horizontalRightThresholdUv` | number | yes | Rounded copy. |
| `profile.verticalUpThresholdUv` | number | yes | Rounded copy. |
| `profile.verticalDownThresholdUv` | number | yes | Rounded copy. |
| `profile.blinkThresholdUv` | number | yes | Rounded copy. |
| `profile.baselineNoiseUv` | number | yes | Rounded copy. |
| `profile.note` | string | yes | Remark. |
| `thresholds` | object | yes |  |
| `thresholds.baselineHorizontalUv` | number | yes | Always 0 in new profiles. |
| `thresholds.baselineVerticalUv` | number | yes | Always 0 in new profiles. |
| `thresholds.noiseStdDevUv` | number, > 0 | yes | Noise during the rest step. |
| `thresholds.rmsDiffNoiseUv` | number, > 0 | yes | Noise of sample differences. |
| `thresholds.horizontalLeftThresholdUv` | number, < 0 | yes | Limit for left, negative. |
| `thresholds.horizontalRightThresholdUv` | number, > 0 | yes | Limit for right. |
| `thresholds.blinkThresholdUv` | number, > 0 | yes | Limit for a blink. |
| `thresholds.doubleBlinkMinGapMs` | number, > 0 | yes | Shortest gap. |
| `thresholds.doubleBlinkMaxGapMs` | number, > 0 | yes | Longest gap. |
| `thresholds.uncertaintyBandRatio` | number, ≥ 0 | yes | Width of the refused band around a limit. |
| `thresholds.maxNoiseRatioFactor` | number, > 0 | yes | Noise allowed relative to calibration. |
| `thresholds.minBlinkWidthMs` | number, > 0 | no | Shortest intentional blink. |
| `thresholds.maxBlinkWidthMs` | number, > 0 | no | Longest intentional blink. |
| `thresholds.minDoubleBlinkWidthMs` | number, > 0 | no | Shortest blink of a double blink. |
| `qualityReport` | object | yes |  |
| `qualityReport.overallTier` | `"Adequate"`, `"Marginal"`, `"Noisy"` | yes |  |
| `qualityReport.separationLeft` | number, ≥ 0 | yes | Peak divided by noise. |
| `qualityReport.separationRight` | number, ≥ 0 | yes | Peak divided by noise. |
| `qualityReport.separationBlink` | number, ≥ 0 | yes | Peak divided by noise. |
| `qualityReport.noiseStdDevUv` | number, ≥ 0 | yes | Noise. |
| `qualityReport.rmsDiffNoiseUv` | number, ≥ 0 | yes | Noise. |
| `qualityReport.repeatedPeakCount` | integer, ≥ 0 | yes | Peaks in the double blink step. |
| `qualityReport.symmetryDiffPct` | number, ≥ 0 | yes | Difference of left and right in percent. |
| `qualityReport.warnings` | array of string | yes |  |
| `qualityReport.formulaNote` | string | yes | How separation is calculated. |
| `captures` | object | yes |  |
| `captures.baseline` | object | yes |  |
| `captures.baseline.stageId` | `"baseline"`, `"noise"`, `"look_left"`, `"look_right"`, `"blink"`, `"repeated"` | yes |  |
| `captures.baseline.sampleCount` | integer, ≥ 0 | yes | Samples. |
| `captures.baseline.durationMs` | number, ≥ 0 | yes | Length. |
| `captures.baseline.meanHorizontalUv` | number | yes | Mean. |
| `captures.baseline.meanVerticalUv` | number | yes | Mean. |
| `captures.baseline.stdDevHorizontalUv` | number, ≥ 0 | yes | Standard deviation. |
| `captures.baseline.stdDevVerticalUv` | number, ≥ 0 | yes | Standard deviation. |
| `captures.baseline.rmsDiffNoiseUv` | number, ≥ 0 | yes | Noise of sample differences. |
| `captures.baseline.restHorizontalUv` | number | no | Resting level of this step. |
| `captures.baseline.restVerticalUv` | number | no | Resting level of this step. |
| `captures.baseline.peakHorizontalUv` | number | yes | Signed peak from rest. |
| `captures.baseline.peakVerticalUv` | number | yes | Signed peak from rest. |
| `captures.baseline.peakCountV` | integer, ≥ 0 | yes | Vertical peaks. |
| `captures.baseline.peakGapMs` | number, ≥ 0 or null | yes | Gap of the first two peaks. |
| `captures.baseline.peakWidthMs` | number, ≥ 0 or null | no | Width of the first peak. |
| `captures.baseline.secondPeakWidthMs` | number, ≥ 0 or null | no | Width of the second peak. |
| `captures.baseline.source` | `"SIMULATED"`, `"NPG_LITE"` | yes |  |
| `captures.baseline.capturedAt` | string | yes | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `captures.noise` | object | yes |  |
| `captures.noise.stageId` | `"baseline"`, `"noise"`, `"look_left"`, `"look_right"`, `"blink"`, `"repeated"` | yes |  |
| `captures.noise.sampleCount` | integer, ≥ 0 | yes | Samples. |
| `captures.noise.durationMs` | number, ≥ 0 | yes | Length. |
| `captures.noise.meanHorizontalUv` | number | yes | Mean. |
| `captures.noise.meanVerticalUv` | number | yes | Mean. |
| `captures.noise.stdDevHorizontalUv` | number, ≥ 0 | yes | Standard deviation. |
| `captures.noise.stdDevVerticalUv` | number, ≥ 0 | yes | Standard deviation. |
| `captures.noise.rmsDiffNoiseUv` | number, ≥ 0 | yes | Noise of sample differences. |
| `captures.noise.restHorizontalUv` | number | no | Resting level of this step. |
| `captures.noise.restVerticalUv` | number | no | Resting level of this step. |
| `captures.noise.peakHorizontalUv` | number | yes | Signed peak from rest. |
| `captures.noise.peakVerticalUv` | number | yes | Signed peak from rest. |
| `captures.noise.peakCountV` | integer, ≥ 0 | yes | Vertical peaks. |
| `captures.noise.peakGapMs` | number, ≥ 0 or null | yes | Gap of the first two peaks. |
| `captures.noise.peakWidthMs` | number, ≥ 0 or null | no | Width of the first peak. |
| `captures.noise.secondPeakWidthMs` | number, ≥ 0 or null | no | Width of the second peak. |
| `captures.noise.source` | `"SIMULATED"`, `"NPG_LITE"` | yes |  |
| `captures.noise.capturedAt` | string | yes | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `captures.look_left` | object | yes |  |
| `captures.look_left.stageId` | `"baseline"`, `"noise"`, `"look_left"`, `"look_right"`, `"blink"`, `"repeated"` | yes |  |
| `captures.look_left.sampleCount` | integer, ≥ 0 | yes | Samples. |
| `captures.look_left.durationMs` | number, ≥ 0 | yes | Length. |
| `captures.look_left.meanHorizontalUv` | number | yes | Mean. |
| `captures.look_left.meanVerticalUv` | number | yes | Mean. |
| `captures.look_left.stdDevHorizontalUv` | number, ≥ 0 | yes | Standard deviation. |
| `captures.look_left.stdDevVerticalUv` | number, ≥ 0 | yes | Standard deviation. |
| `captures.look_left.rmsDiffNoiseUv` | number, ≥ 0 | yes | Noise of sample differences. |
| `captures.look_left.restHorizontalUv` | number | no | Resting level of this step. |
| `captures.look_left.restVerticalUv` | number | no | Resting level of this step. |
| `captures.look_left.peakHorizontalUv` | number | yes | Signed peak from rest. |
| `captures.look_left.peakVerticalUv` | number | yes | Signed peak from rest. |
| `captures.look_left.peakCountV` | integer, ≥ 0 | yes | Vertical peaks. |
| `captures.look_left.peakGapMs` | number, ≥ 0 or null | yes | Gap of the first two peaks. |
| `captures.look_left.peakWidthMs` | number, ≥ 0 or null | no | Width of the first peak. |
| `captures.look_left.secondPeakWidthMs` | number, ≥ 0 or null | no | Width of the second peak. |
| `captures.look_left.source` | `"SIMULATED"`, `"NPG_LITE"` | yes |  |
| `captures.look_left.capturedAt` | string | yes | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `captures.look_right` | object | yes |  |
| `captures.look_right.stageId` | `"baseline"`, `"noise"`, `"look_left"`, `"look_right"`, `"blink"`, `"repeated"` | yes |  |
| `captures.look_right.sampleCount` | integer, ≥ 0 | yes | Samples. |
| `captures.look_right.durationMs` | number, ≥ 0 | yes | Length. |
| `captures.look_right.meanHorizontalUv` | number | yes | Mean. |
| `captures.look_right.meanVerticalUv` | number | yes | Mean. |
| `captures.look_right.stdDevHorizontalUv` | number, ≥ 0 | yes | Standard deviation. |
| `captures.look_right.stdDevVerticalUv` | number, ≥ 0 | yes | Standard deviation. |
| `captures.look_right.rmsDiffNoiseUv` | number, ≥ 0 | yes | Noise of sample differences. |
| `captures.look_right.restHorizontalUv` | number | no | Resting level of this step. |
| `captures.look_right.restVerticalUv` | number | no | Resting level of this step. |
| `captures.look_right.peakHorizontalUv` | number | yes | Signed peak from rest. |
| `captures.look_right.peakVerticalUv` | number | yes | Signed peak from rest. |
| `captures.look_right.peakCountV` | integer, ≥ 0 | yes | Vertical peaks. |
| `captures.look_right.peakGapMs` | number, ≥ 0 or null | yes | Gap of the first two peaks. |
| `captures.look_right.peakWidthMs` | number, ≥ 0 or null | no | Width of the first peak. |
| `captures.look_right.secondPeakWidthMs` | number, ≥ 0 or null | no | Width of the second peak. |
| `captures.look_right.source` | `"SIMULATED"`, `"NPG_LITE"` | yes |  |
| `captures.look_right.capturedAt` | string | yes | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `captures.blink` | object | yes |  |
| `captures.blink.stageId` | `"baseline"`, `"noise"`, `"look_left"`, `"look_right"`, `"blink"`, `"repeated"` | yes |  |
| `captures.blink.sampleCount` | integer, ≥ 0 | yes | Samples. |
| `captures.blink.durationMs` | number, ≥ 0 | yes | Length. |
| `captures.blink.meanHorizontalUv` | number | yes | Mean. |
| `captures.blink.meanVerticalUv` | number | yes | Mean. |
| `captures.blink.stdDevHorizontalUv` | number, ≥ 0 | yes | Standard deviation. |
| `captures.blink.stdDevVerticalUv` | number, ≥ 0 | yes | Standard deviation. |
| `captures.blink.rmsDiffNoiseUv` | number, ≥ 0 | yes | Noise of sample differences. |
| `captures.blink.restHorizontalUv` | number | no | Resting level of this step. |
| `captures.blink.restVerticalUv` | number | no | Resting level of this step. |
| `captures.blink.peakHorizontalUv` | number | yes | Signed peak from rest. |
| `captures.blink.peakVerticalUv` | number | yes | Signed peak from rest. |
| `captures.blink.peakCountV` | integer, ≥ 0 | yes | Vertical peaks. |
| `captures.blink.peakGapMs` | number, ≥ 0 or null | yes | Gap of the first two peaks. |
| `captures.blink.peakWidthMs` | number, ≥ 0 or null | no | Width of the first peak. |
| `captures.blink.secondPeakWidthMs` | number, ≥ 0 or null | no | Width of the second peak. |
| `captures.blink.source` | `"SIMULATED"`, `"NPG_LITE"` | yes |  |
| `captures.blink.capturedAt` | string | yes | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `captures.repeated` | object | yes |  |
| `captures.repeated.stageId` | `"baseline"`, `"noise"`, `"look_left"`, `"look_right"`, `"blink"`, `"repeated"` | yes |  |
| `captures.repeated.sampleCount` | integer, ≥ 0 | yes | Samples. |
| `captures.repeated.durationMs` | number, ≥ 0 | yes | Length. |
| `captures.repeated.meanHorizontalUv` | number | yes | Mean. |
| `captures.repeated.meanVerticalUv` | number | yes | Mean. |
| `captures.repeated.stdDevHorizontalUv` | number, ≥ 0 | yes | Standard deviation. |
| `captures.repeated.stdDevVerticalUv` | number, ≥ 0 | yes | Standard deviation. |
| `captures.repeated.rmsDiffNoiseUv` | number, ≥ 0 | yes | Noise of sample differences. |
| `captures.repeated.restHorizontalUv` | number | no | Resting level of this step. |
| `captures.repeated.restVerticalUv` | number | no | Resting level of this step. |
| `captures.repeated.peakHorizontalUv` | number | yes | Signed peak from rest. |
| `captures.repeated.peakVerticalUv` | number | yes | Signed peak from rest. |
| `captures.repeated.peakCountV` | integer, ≥ 0 | yes | Vertical peaks. |
| `captures.repeated.peakGapMs` | number, ≥ 0 or null | yes | Gap of the first two peaks. |
| `captures.repeated.peakWidthMs` | number, ≥ 0 or null | no | Width of the first peak. |
| `captures.repeated.secondPeakWidthMs` | number, ≥ 0 or null | no | Width of the second peak. |
| `captures.repeated.source` | `"SIMULATED"`, `"NPG_LITE"` | yes |  |
| `captures.repeated.capturedAt` | string | yes | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `conditions` | object | yes |  |
| `conditions.sampleRateHz` | number, ≥ 60, ≤ 5000 | yes | Nominal rate. |
| `conditions.unit` | `"uV"`, `"counts"` | yes | uV only when the amplitude scale is known. Raw converter codes are counts. |
| `conditions.filters` | object `filterSettings` | yes | Settings of the real-time chain described in the integration standard, section 4. |
| `conditions.channels` | object `channelRouting` | no | Already applied to h, v, rawH and rawV. Never apply it again. |

### Communication command: `communication-command`

A movement that passed the command gate. The only thing that may act on READ, WRITE or HELP. Refused movements never take this form.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `format` | `"neurobridge-command"` | yes |  |
| `version` | `1` | yes | Major version of this document type. |
| `command` | `"left"`, `"right"`, `"blink"`, `"double_blink"` | yes |  |
| `ageMs` | number, ≥ 0 | yes | Real time since the movement began, delays included. Used to select what was highlighted then. |
| `eventId` | integer, ≥ 1 | yes | id of the recognition event. |
| `confidence` | number, ≥ 0, ≤ 1 | yes |  |
| `sourceKind` | `"SIMULATED"`, `"LIVE"` | yes | Recordings never control the app. |
| `calibrationProfileId` | string or null | yes |  |

### Dataset entry: `dataset-entry`

One recording as part of a dataset, with its rights, origin and group keys.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `format` | `"neurobridge-dataset-entry"` | yes |  |
| `version` | `1` | yes | Major version of this document type. |
| `id` | string | yes | Opaque identifier. Never contains a name or other personal data. |
| `datasetId` | string | yes | Opaque identifier. Never contains a name or other personal data. |
| `datasetVersion` | string | yes | Version or DOI version. |
| `evidenceClass` | `"synthetic"`, `"bench"`, `"public_dataset"`, `"human_study"` | yes | synthetic: generated. bench: real board, nobody connected. public_dataset: published recordings of people. human_study: own approved recordings of people. |
| `participantKey` | string | yes | Unique over all datasets, e.g. malta-d1:S3. Group key for splitting. |
| `sessionKey` | string | yes | Unique within the participant. |
| `licence` | object | yes |  |
| `licence.spdx` | string or null | yes | SPDX identifier, or null when no licence was found. |
| `licence.url` | string or null | yes | Where the licence was read. |
| `licence.citation` | string | yes | How to cite. |
| `licence.useCleared` | boolean | yes | The project lead has cleared the intended use. |
| `source` | object | yes |  |
| `source.uri` | string | yes | Official download page. |
| `source.retrievedAt` | string | yes | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `source.sha256` | string | yes |  |
| `signal` | object | yes |  |
| `signal.channelOrder` | `["h","v"]` | yes | Always horizontal first. Sources with another order are converted. |
| `signal.unit` | `"uV"`, `"counts"`, `"unknown"` | yes |  |
| `signal.sampleRateHz` | number, ≥ 60, ≤ 5000 | yes | Rate of the stored samples. |
| `signal.sampleCount` | integer, ≥ 1 | yes | Samples per channel. |
| `signal.sourceFiltering` | string or null | yes | Filtering done by the publisher. Null when not stated. |
| `transforms` | array of string | yes |  |
| `annotations` | array of object `gesture-annotation` | yes |  |
| `split` | `"train"`, `"validation"`, `"test"`, `"unassigned"` | yes |  |

### Dataset manifest: `dataset-manifest`

The entries used for one experiment. The validator also checks that no participant is in two splits and that evidence classes are not mixed.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `format` | `"neurobridge-dataset-manifest"` | yes |  |
| `version` | `1` | yes | Major version of this document type. |
| `id` | string | yes | Opaque identifier. Never contains a name or other personal data. |
| `createdAt` | string | yes | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `evidenceClass` | `"synthetic"`, `"bench"`, `"public_dataset"`, `"human_study"` | yes | synthetic: generated. bench: real board, nobody connected. public_dataset: published recordings of people. human_study: own approved recordings of people. |
| `entries` | array of object `dataset-entry`, at least 1 | yes |  |

### Error response: `error-response`

Answer to a request that failed.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `format` | `"neurobridge-response"` | yes |  |
| `version` | `1` | yes | Major version of this document type. |
| `contractVersion` | string | yes | Semantic version. |
| `requestId` | string or null | yes | As in the request. Null when it could not be read. |
| `operation` | string or null | yes |  |
| `ok` | `false` | yes |  |
| `completedAt` | string | yes | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `error` | object | yes |  |
| `error.code` | `"VALIDATION_FAILED"`, `"UNSUPPORTED_CONTRACT"`, `"UNSUPPORTED_OPERATION"`, `"UNIT_MISMATCH"`, `"SAMPLE_RATE_MISMATCH"`, `"CHANNEL_MISMATCH"`, `"FILTER_MISMATCH"`, `"FEATURE_SET_MISMATCH"`, `"MODEL_UNAVAILABLE"`, `"CALIBRATION_INVALID"`, `"NOT_FOUND"`, `"CANCELLED"`, `"TIMEOUT"`, `"BUSY"`, `"INTERNAL"` | yes |  |
| `error.message` | string | yes | Plain language. No sample values, file paths or personal data. |
| `error.retryable` | boolean | yes | True only for TIMEOUT and BUSY. |
| `error.details` | array of object | yes |  |
| `error.details[].path` | string | yes | JSON Pointer to the field. |
| `error.details[].problem` | string | yes | What is wrong with it. |

### Gesture annotation: `gesture-annotation`

One labelled stretch of a recording.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `id` | string | yes | Opaque identifier. Never contains a name or other personal data. |
| `recordingId` | string | yes | Opaque identifier. Never contains a name or other personal data. |
| `startMs` | number, ≥ 0 | yes | Signal time in milliseconds from the start of the stream or recording. Not wall-clock time. |
| `endMs` | number, ≥ 0 | yes | Signal time in milliseconds from the start of the stream or recording. Not wall-clock time. |
| `label` | `"left"`, `"right"`, `"blink"`, `"double_blink"`, `"natural_blink"`, `"look_up"`, `"look_down"`, `"fixation"`, `"artifact"`, `"other"` | yes |  |
| `labelSource` | `"simulator"`, `"prompted"`, `"human"`, `"algorithm"` | yes | prompted: the person was asked to do it. algorithm: not independent evidence. |
| `intentional` | boolean or null | yes | Meant as a command. Null when not known. |
| `certain` | boolean | yes | False when the annotator was not sure; such labels are left out of evaluation. |
| `annotatorCode` | string or null | yes |  |

### Model input: `model-input`

Feature vector of one finished segment. Order and meaning: integration standard, section 6.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `format` | `"neurobridge-model-input"` | yes |  |
| `version` | `1` | yes | Major version of this document type. |
| `featureSet` | object | yes |  |
| `featureSet.id` | `"nb-eog-segment"` | yes |  |
| `featureSet.version` | `1` | yes |  |
| `startMs` | number, ≥ 0 | yes | Signal time in milliseconds from the start of the stream or recording. Not wall-clock time. |
| `endMs` | number, ≥ 0 | yes | Signal time in milliseconds from the start of the stream or recording. Not wall-clock time. |
| `features` | array of number, 12 items | yes |  |
| `source` | object | yes |  |
| `source.kind` | `"SIMULATED"`, `"RECORDED"`, `"LIVE"` | yes |  |
| `source.unit` | `"uV"`, `"counts"` | yes | uV only when the amplitude scale is known. Raw converter codes are counts. |
| `source.sampleRateHz` | number, ≥ 60, ≤ 5000 | yes | Nominal rate. |
| `source.filters` | object `filterSettings` | yes | Settings of the real-time chain described in the integration standard, section 4. |
| `calibrationProfileId` | string | yes | Opaque identifier. Never contains a name or other personal data. |

### Model manifest: `model-manifest`

Travels with every model file. A model without a valid manifest is not loaded.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `format` | `"neurobridge-model-manifest"` | yes |  |
| `version` | `1` | yes | Major version of this document type. |
| `modelId` | string | yes | Opaque identifier. Never contains a name or other personal data. |
| `modelVersion` | string | yes | Semantic version. |
| `contractVersion` | string | yes | Semantic version. |
| `status` | `"experimental"`, `"approved"`, `"withdrawn"` | yes |  |
| `createdAt` | string | yes | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `artifact` | object | yes |  |
| `artifact.fileName` | string | yes | File beside the manifest. |
| `artifact.sha256` | string | yes |  |
| `artifact.opset` | integer, ≥ 13, ≤ 21 | yes | Default-domain opset. |
| `artifact.irVersion` | integer, ≥ 7, ≤ 10 | yes | ONNX IR version. |
| `input` | object | yes |  |
| `input.name` | `"features"` | yes |  |
| `input.dtype` | `"float32"` | yes |  |
| `input.shape` | `[null,12]` | yes |  |
| `input.featureSet` | object | yes |  |
| `input.featureSet.id` | `"nb-eog-segment"` | yes |  |
| `input.featureSet.version` | `1` | yes |  |
| `output` | object | yes |  |
| `output.name` | `"scores"` | yes |  |
| `output.dtype` | `"float32"` | yes |  |
| `output.shape` | `[null,5]` | yes |  |
| `output.classes` | `["left","right","blink","double_blink","no_event"]` | yes |  |
| `output.scoreKind` | `"uncalibrated"`, `"calibrated_probability"` | yes |  |
| `rejectBelow` | number, ≥ 0, ≤ 1 | yes | Scores below this give label uncertain. |
| `training` | object | yes |  |
| `training.manifestIds` | array of string, at least 1 | yes |  |
| `training.evidenceClass` | `"synthetic"`, `"bench"`, `"public_dataset"`, `"human_study"` | yes | synthetic: generated. bench: real board, nobody connected. public_dataset: published recordings of people. human_study: own approved recordings of people. |
| `training.code` | string | yes | Repository and commit. |
| `training.preprocessing` | object | no | Since contract 1.1.0. What the training signals went through. Optional here so that older manifests stay valid; approval requires it. |
| `training.preprocessing.filters` | object `filterSettings` | yes | Settings of the real-time chain described in the integration standard, section 4. |
| `training.preprocessing.sampleRatesHz` | array of number, > 0, at least 1 | yes | Rates of the training signals when the features were calculated. |
| `training.preprocessing.units` | array of `"uV"`, `"counts"`, `"unknown"`, at least 1 | yes |  |
| `training.preprocessing.segmenter` | string | yes | Repository and commit of the code that found resting level and segments. |
| `training.preprocessing.seed` | integer, ≥ 0 | no | Seed of every random step. |
| `evaluation` | array of object | yes | Counts, never only percentages. Empty while nothing was measured. |
| `evaluation[].manifestId` | string | yes | Opaque identifier. Never contains a name or other personal data. |
| `evaluation[].evidenceClass` | `"synthetic"`, `"bench"`, `"public_dataset"`, `"human_study"` | yes | synthetic: generated. bench: real board, nobody connected. public_dataset: published recordings of people. human_study: own approved recordings of people. |
| `evaluation[].split` | `"participant_independent"`, `"session_independent"`, `"within_session"` | yes |  |
| `evaluation[].participants` | integer, ≥ 0 | yes | People in the test part. |
| `evaluation[].trials` | integer, ≥ 1 | yes | Labelled movements in the test part. |
| `evaluation[].correct` | integer, ≥ 0 | yes | Right command. |
| `evaluation[].wrong` | integer, ≥ 0 | yes | Another command. |
| `evaluation[].missed` | integer, ≥ 0 | yes | No command. |
| `evaluation[].falseCommands` | integer, ≥ 0 | yes | Commands without an intended movement. |
| `evaluation[].minutes` | number, > 0 | yes | Length of the test signal. |
| `licence` | string | yes | SPDX identifier of the model. |

### Model output: `model-output`

Answer of a recogniser model to one model input.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `format` | `"neurobridge-model-output"` | yes |  |
| `version` | `1` | yes | Major version of this document type. |
| `modelId` | string | yes | Opaque identifier. Never contains a name or other personal data. |
| `modelVersion` | string | yes | Semantic version. |
| `classes` | `["left","right","blink","double_blink","no_event"]` | yes |  |
| `scores` | array of number, ≥ 0, ≤ 1, 5 items | yes | Same order as classes. |
| `scoreKind` | `"uncalibrated"`, `"calibrated_probability"` | yes |  |
| `label` | `"left"`, `"right"`, `"blink"`, `"double_blink"`, `"no_event"`, `"uncertain"` | yes | uncertain is a refusal, never a class a model is trained on. |
| `confidence` | number, ≥ 0, ≤ 1 | yes | Largest score, also when rejected. |
| `rejected` | boolean | yes | The model refuses to decide. |
| `rejectReason` | `"low_confidence"`, `"ambiguous"`, `"outlier"`, `"timeout"` or null | yes |  |

### Processed EOG sample: `processed-eog-sample`

One sample after offset removal and the real-time filter chain. Same shape as PipelineSample; baseH and baseV are added later by the recogniser.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `timeMs` | number, ≥ 0 | yes | Signal time in milliseconds from the start of the stream or recording. Not wall-clock time. |
| `rawH` | number | yes | Unchanged h of the raw sample. |
| `rawV` | number | yes | Unchanged v of the raw sample. |
| `h` | number | yes | Filtered horizontal value, offset removed. |
| `v` | number | yes | Filtered vertical value, offset removed. |
| `baseH` | number | no | Resting level of h. Written by the recogniser (B1), not by A2. |
| `baseV` | number | no | Resting level of v. Written by the recogniser (B1), not by A2. |

### Raw EOG sample: `raw-eog-sample`

One sample of both eye signals as delivered by a source. Same shape as RawFrame in src/engine/types.ts.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `timeMs` | number, ≥ 0 | yes | Signal time in milliseconds from the start of the stream or recording. Not wall-clock time. |
| `h` | number | yes | Horizontal value in the unit of the source, offset included. |
| `v` | number | yes | Vertical value in the unit of the source, offset included. |
| `inputs` | array of number, at least 1 | no | Every input as received, before routing. Only for display and storage. |
| `afterPause` | `true` | no | The sample came after a long pause; filters must start again. |
| `lateMs` | number, > 0 | no | How late the sample arrived, in ms. Absent when on time. |

### Recognition event: `recognition-event`

One finished segment and its classification, before the command gate. Same shape as RecognitionEvent in src/engine/streamingRecognizer.ts.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `id` | integer, ≥ 1 | yes | Counts up within one recogniser. |
| `startMs` | number, ≥ 0 | yes | Signal time in milliseconds from the start of the stream or recording. Not wall-clock time. |
| `endMs` | number, ≥ 0 | yes | Signal time in milliseconds from the start of the stream or recording. Not wall-clock time. |
| `result` | object | yes |  |
| `result.gesture` | `"left"`, `"right"`, `"blink"`, `"double_blink"`, `"no_event"`, `"uncertain"` | yes | uncertain is a refusal, never a class a model is trained on. |
| `result.activatedCommand` | boolean | yes | Clear enough to be offered to the gate. Not yet a command. |
| `result.requiresConfirmation` | boolean | yes | Only used by the calibration test bench. |
| `result.confidence` | number, ≥ 0, ≤ 1 | yes |  |
| `result.confidenceBreakdown` | object | yes |  |
| `result.confidenceBreakdown.thresholdMargin` | number, ≥ 0, ≤ 1 | yes |  |
| `result.confidenceBreakdown.noiseSeparation` | number, ≥ 0, ≤ 1 | yes |  |
| `result.confidenceBreakdown.channelPurity` | number, ≥ 0, ≤ 1 | yes |  |
| `result.confidenceBreakdown.timingMatch` | number, ≥ 0, ≤ 1 | no |  |
| `result.reason` | string | yes | Plain language. |
| `result.metrics` | object | yes |  |
| `result.metrics.peakH` | number | yes | Largest horizontal distance from rest, signed. |
| `result.metrics.peakV` | number | yes | Largest vertical distance from rest, signed. |
| `result.metrics.baselineH` | number | yes | Resting level used. |
| `result.metrics.baselineV` | number | yes | Resting level used. |
| `result.metrics.diffRmsNoiseUv` | number, ≥ 0 | yes | Root mean square of sample differences, in the unit of the source despite its name. |
| `result.metrics.crossTalkRatio` | number, ≥ 0, ≤ 1 | yes | Smaller peak divided by larger peak. |
| `result.metrics.peakCountV` | integer, ≥ 0 | yes | Vertical peaks found. |
| `result.metrics.peakGapMs` | number, ≥ 0 or null | yes | Time between the first two vertical peaks. |
| `result.source` | `"SIMULATED"`, `"NPG_LITE"` | yes |  |
| `blinkWidthMs` | number, ≥ 0 or null | yes | Full width at half height of the first vertical peak. |
| `recognizer` | object | no |  |
| `recognizer.id` | string | yes | Opaque identifier. Never contains a name or other personal data. |
| `recognizer.version` | string | yes | Semantic version. |

### Recording file: `recording-file`

JSON export of a recording, as written by recordingToJson in src/engine/recording.ts.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `format` | `"neurobridge-recording"` | yes |  |
| `version` | `1` | yes | Major version of this document type. |
| `id` | string | yes | Opaque identifier. Never contains a name or other personal data. |
| `name` | string | yes | Name for display. Must not contain the name of a person. |
| `origin` | `"SIMULATED"`, `"LIVE"`, `"UNKNOWN"` | yes | What first produced the samples. |
| `unit` | `"uV"`, `"counts"`, `"unknown"` | yes |  |
| `sampleRateHz` | number, ≥ 60, ≤ 5000 | yes | Nominal samples per second. |
| `offset` | number | yes | Constant that was subtracted before filtering. |
| `recordedAt` | string or `""` | yes | Start of the recording. Empty only for imported files that do not say it. |
| `channels` | object `channelRouting` | no | Already applied to h, v, rawH and rawV. Never apply it again. |
| `filters` | object `filterSettings` | no | Settings of the real-time chain described in the integration standard, section 4. |
| `markers` | array of object `marker` | yes |  |
| `frames` | array of object `recordedFrame`, at least 1 | yes |  |

### Recording metadata: `recording-metadata`

Everything about a recording except its samples. Same shape as SignalRecording without frames.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `id` | string | yes | Opaque identifier. Never contains a name or other personal data. |
| `name` | string | yes | Name for display. Must not contain the name of a person. |
| `origin` | `"SIMULATED"`, `"LIVE"`, `"UNKNOWN"` | yes | What first produced the samples. |
| `unit` | `"uV"`, `"counts"`, `"unknown"` | yes |  |
| `sampleRateHz` | number, ≥ 60, ≤ 5000 | yes | Nominal samples per second. |
| `offset` | number | yes | Constant that was subtracted before filtering. |
| `recordedAt` | string or `""` | yes | Start of the recording. Empty only for imported files that do not say it. |
| `channels` | object `channelRouting` | no | Already applied to h, v, rawH and rawV. Never apply it again. |
| `filters` | object `filterSettings` | no | Settings of the real-time chain described in the integration standard, section 4. |
| `markers` | array of object `marker` | yes |  |

### Sample batch: `sample-batch`

A run of samples with everything needed to understand them. For files, tests and the optional transport; inside the app samples are passed one by one.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `format` | `"neurobridge-sample-batch"` | yes |  |
| `version` | `1` | yes | Major version of this document type. |
| `streamId` | string | yes | Opaque identifier. Never contains a name or other personal data. |
| `sequence` | integer, ≥ 0 | yes | Counts batches of one stream from 0 without a hole. |
| `stage` | `"raw"`, `"processed"` | yes |  |
| `source` | object `sourceDescriptor` | yes |  |
| `filters` | object `filterSettings` or null | yes |  |
| `samples` | array of any, at least 1 | yes |  |

### Recording session: `session-info`

One sitting with one set-up. Not the same as SessionRecord, which is the activity history of the app. Encodes the electrode safety rules.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `format` | `"neurobridge-session"` | yes |  |
| `version` | `1` | yes | Major version of this document type. |
| `id` | string | yes | Opaque identifier. Never contains a name or other personal data. |
| `evidenceClass` | `"synthetic"`, `"bench"`, `"human_study"` | yes |  |
| `participantCode` | string or null | yes |  |
| `startedAt` | string | yes | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `endedAt` | string or null | yes |  |
| `appVersion` | string | yes | Version or commit of the software. |
| `device` | object or null | yes |  |
| `electrodesAttached` | boolean | yes | Electrodes were on a person. |
| `approvals` | object or null | yes | References only. The documents stay outside the project. |
| `calibrationProfileId` | string or null | yes |  |
| `recordingIds` | array of string | yes |  |
| `notes` | string | no | No personal data. |

### Signal quality report: `signal-quality-report`

Result of assessQuality in src/engine/quality.ts. Amplitudes are in the unit of the source.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `tier` | `"good"`, `"fair"`, `"poor"`, `"none"` | yes |  |
| `noise` | number, ≥ 0 | yes | Estimated broadband noise, standard deviation. |
| `unrest` | number, ≥ 0 | yes | Standard deviation around the resting level outside movements. |
| `mainsIn` | number, ≥ 0 | yes | Mains amplitude before filtering. |
| `mainsOut` | number, ≥ 0 | yes | Mains amplitude after filtering. |
| `drift` | number, ≥ 0 | yes | Movement of the resting level in the window. |
| `saturation` | number, ≥ 0, ≤ 1 or null | yes | Share of samples at the converter limits. Null when the limits are not known. |
| `lossRatio` | number, ≥ 0, ≤ 1 | yes | Share of expected samples that are missing or were rejected. |
| `flatline` | boolean | yes | A channel does not move. |
| `issues` | array of string | yes | Most important first. |
| `atMs` | number, ≥ 0 | no | Signal time in milliseconds from the start of the stream or recording. Not wall-clock time. |
| `unit` | `"uV"`, `"counts"`, `"unknown"` | no |  |

### Shared definitions: `common`

Used by the schemas above.

| Name | Type and limits | Meaning |
|---|---|---|
| `id` | string | Opaque identifier. Never contains a name or other personal data. |
| `semver` | string | Semantic version. |
| `sha256` | string |  |
| `utcTime` | string | Wall-clock time, ISO 8601, always UTC with the suffix Z. |
| `timeMs` | number, ≥ 0 | Signal time in milliseconds from the start of the stream or recording. Not wall-clock time. |
| `ratio` | number, ≥ 0, ≤ 1 |  |
| `participantCode` | string | Pseudonym. The key that links it to a person is never stored with the project. |
| `sourceKind` | `"SIMULATED"`, `"RECORDED"`, `"LIVE"`, `"DISCONNECTED"` |  |
| `origin` | `"SIMULATED"`, `"LIVE"`, `"UNKNOWN"` | What first produced the samples. |
| `unit` | `"uV"`, `"counts"` | uV only when the amplitude scale is known. Raw converter codes are counts. |
| `storedUnit` | `"uV"`, `"counts"`, `"unknown"` |  |
| `evidenceClass` | `"synthetic"`, `"bench"`, `"public_dataset"`, `"human_study"` | synthetic: generated. bench: real board, nobody connected. public_dataset: published recordings of people. human_study: own approved recordings of people. |
| `commandLabel` | `"left"`, `"right"`, `"blink"`, `"double_blink"` |  |
| `gestureLabel` | `"left"`, `"right"`, `"blink"`, `"double_blink"`, `"no_event"`, `"uncertain"` | uncertain is a refusal, never a class a model is trained on. |
| `modelClass` | `"left"`, `"right"`, `"blink"`, `"double_blink"`, `"no_event"` |  |
| `annotationLabel` | `"left"`, `"right"`, `"blink"`, `"double_blink"`, `"natural_blink"`, `"look_up"`, `"look_down"`, `"fixation"`, `"artifact"`, `"other"` |  |
| `qualityTier` | `"good"`, `"fair"`, `"poor"`, `"none"` |  |
| `rails` | object or null |  |

Part `channelRouting`: Already applied to h, v, rawH and rawV. Never apply it again.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `horizontal` | integer, ≥ 0, ≤ 5 | yes | Input that carries the horizontal signal, counted from 0. |
| `vertical` | integer, ≥ 0, ≤ 5 | yes | Input that carries the vertical signal, counted from 0. |
| `invertHorizontal` | boolean | yes | The horizontal signal was mirrored around the offset. |
| `invertVertical` | boolean | yes | The vertical signal was mirrored around the offset. |

Part `filterSettings`: Settings of the real-time chain described in the integration standard, section 4.

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `notchEnabled` | boolean | yes | Mains notch on or off. |
| `notchHz` | `50`, `60` | yes |  |
| `lowPassHz` | number, > 0 | yes | Cutoff of the low-pass in Hz. |

Part `sourceDescriptor`

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `kind` | `"SIMULATED"`, `"RECORDED"`, `"LIVE"`, `"DISCONNECTED"` | yes |  |
| `label` | string | yes | Name for display. |
| `unit` | `"uV"`, `"counts"`, `"unknown"` | yes | unknown only for a recorded file that does not say what its numbers are. |
| `sampleRateHz` | number, ≥ 60, ≤ 5000 | yes | Nominal samples per second and channel. |
| `offset` | number | yes | Constant subtracted before filtering. Raw values keep it. |
| `rails` | object or null | yes |  |
| `channels` | object `channelRouting` | no | Already applied to h, v, rawH and rawV. Never apply it again. |
| `benchOnly` | boolean | no | Connected by cable: may be watched and recorded, never calibrated or used for control. |
| `originKind` | `"SIMULATED"`, `"LIVE"`, `"UNKNOWN"` | no | What first produced the samples. |

Part `marker`

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `timeMs` | number, ≥ 0 | yes | Signal time in milliseconds from the start of the stream or recording. Not wall-clock time. |
| `label` | string | yes | Free text. |

Part `recordedFrame`

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `timeMs` | number, ≥ 0 | yes | Signal time in milliseconds from the start of the stream or recording. Not wall-clock time. |
| `rawH` | number | yes | Horizontal value as received, after channel routing. |
| `rawV` | number | yes | Vertical value as received, after channel routing. |
| `h` | number or null | yes | Horizontal value after offset removal and filtering. |
| `v` | number or null | yes | Vertical value after offset removal and filtering. |

Part `problem`

| Field | Type and limits | Required | Meaning |
|---|---|---|---|
| `text` | string | yes | What is wrong, in plain language. |
| `advice` | string | no | What the person can do. |

<!-- /schema-fields -->

## 10. Examples

All examples of this specification are checked by `schemas/tools/validate.mjs`. One valid example of every schema, and 31 documents that must be refused, are in [`schemas/examples/v1`](../../schemas/examples/v1).

### Raw sample of the board

<!-- example: raw-eog-sample raw-eog-sample -->
<!-- schema: raw-eog-sample -->
```json
{
  "timeMs": 1500,
  "h": 2096,
  "v": 2100,
  "inputs": [ 2096, 2100, 2048, 2048, 2048, 2048 ]
}
```

### Processed sample, as delivered by A2

<!-- example: processed-eog-sample processed-eog-sample -->
<!-- schema: processed-eog-sample -->
```json
{
  "timeMs": 1500,
  "rawH": 2096,
  "rawV": 2100,
  "h": 47.2,
  "v": 51.9
}
```

### Recording file

<!-- example: recording-file recording-file -->
<!-- schema: recording-file -->
```json
{
  "format": "neurobridge-recording",
  "version": 1,
  "id": "rec-1767259800000",
  "name": "Simulated recording",
  "origin": "SIMULATED",
  "unit": "uV",
  "sampleRateHz": 250,
  "offset": 0,
  "recordedAt": "2027-01-01T09:30:00.000Z",
  "filters": { "notchEnabled": true, "notchHz": 50, "lowPassHz": 20 },
  "markers": [ { "timeMs": 1520, "label": "injected: LEFT" } ],
  "frames": [
    { "timeMs": 0, "rawH": 3.1, "rawV": -1.4, "h": 3.1, "v": -1.4 },
    { "timeMs": 4, "rawH": 5.2, "rawV": 0.7, "h": 3.2, "v": -1.3 }
  ]
}
```

### Recording session

<!-- example: session-info session-info.bench -->
<!-- schema: session-info -->
```json
{
  "format": "neurobridge-session",
  "version": 1,
  "id": "ses-20270101-a",
  "evidenceClass": "bench",
  "participantCode": null,
  "startedAt": "2027-01-01T09:30:00.000Z",
  "endedAt": "2027-01-01T09:35:00.000Z",
  "appVersion": "67548ff",
  "device": { "board": "NPG Lite", "firmware": "NPG-LITE-6CH", "transport": "usb", "channelCount": 6 },
  "electrodesAttached": false,
  "approvals": null,
  "calibrationProfileId": null,
  "recordingIds": [ "rec-1767259800000" ],
  "notes": "Board on the table, nobody connected."
}
```

### Gesture annotation

<!-- example: gesture-annotation gesture-annotation -->
<!-- schema: gesture-annotation -->
```json
{
  "id": "ann-0001",
  "recordingId": "malta-d1-s3-r1",
  "startMs": 0,
  "endMs": 1000,
  "label": "left",
  "labelSource": "prompted",
  "intentional": true,
  "certain": true,
  "annotatorCode": null
}
```

### Dataset entry

The checksum and the cleared state are placeholders: no licence was found for this dataset, so `useCleared` must stay `false`.

<!-- example: dataset-entry dataset-entry -->
<!-- schema: dataset-entry -->
```json
{
  "format": "neurobridge-dataset-entry",
  "version": 1,
  "id": "malta-d1-s3-r1",
  "datasetId": "malta-d1",
  "datasetVersion": "2020",
  "evidenceClass": "public_dataset",
  "participantKey": "malta-d1:S3",
  "sessionKey": "all",
  "licence": {
    "spdx": null,
    "url": null,
    "citation": "Barbara, Camilleri, Camilleri 2020, doi:10.1016/j.bspc.2019.101738",
    "useCleared": false
  },
  "source": {
    "uri": "https://www.um.edu.mt/media/um/docs/centres/cbc/DATASET.zip",
    "retrievedAt": "2027-01-01T09:30:00.000Z",
    "sha256": "0000000000000000000000000000000000000000000000000000000000000001"
  },
  "signal": {
    "channelOrder": [ "h", "v" ],
    "unit": "unknown",
    "sampleRateHz": 256,
    "sampleCount": 312283,
    "sourceFiltering": "Band-pass 0-30 Hz and 50 Hz notch by the publisher"
  },
  "transforms": [],
  "annotations": [
    {
      "id": "ann-0001",
      "recordingId": "malta-d1-s3-r1",
      "startMs": 0,
      "endMs": 1000,
      "label": "left",
      "labelSource": "prompted",
      "intentional": true,
      "certain": true,
      "annotatorCode": null
    }
  ],
  "split": "unassigned"
}
```

### Signal quality report

<!-- example: signal-quality-report signal-quality-report -->
<!-- schema: signal-quality-report -->
```json
{
  "tier": "fair",
  "noise": 8.4,
  "unrest": 11.2,
  "mainsIn": 11,
  "mainsOut": 0.3,
  "drift": 61.5,
  "saturation": null,
  "lossRatio": 0,
  "flatline": false,
  "issues": [ "The resting level is drifting." ],
  "atMs": 8200,
  "unit": "uV"
}
```

### Model input

<!-- example: model-input model-input -->
<!-- schema: model-input -->
```json
{
  "format": "neurobridge-model-input",
  "version": 1,
  "featureSet": { "id": "nb-eog-segment", "version": 1 },
  "startMs": 1416,
  "endMs": 2096,
  "features": [ -1.72, 0.06, -1.72, 0.04, -0.05, 0.06, 0.07, 0, 0, 0, 0, 0.68 ],
  "source": {
    "kind": "SIMULATED",
    "unit": "uV",
    "sampleRateHz": 250,
    "filters": { "notchEnabled": true, "notchHz": 50, "lowPassHz": 20 }
  },
  "calibrationProfileId": "prof-1767259900000-12"
}
```

### Model output

Invented numbers that show the form. No such model exists.

<!-- example: model-output model-output -->
<!-- schema: model-output -->
```json
{
  "format": "neurobridge-model-output",
  "version": 1,
  "modelId": "nb-logreg",
  "modelVersion": "0.1.0",
  "classes": [ "left", "right", "blink", "double_blink", "no_event" ],
  "scores": [ 0.91, 0.02, 0.03, 0.01, 0.03 ],
  "scoreKind": "calibrated_probability",
  "label": "left",
  "confidence": 0.91,
  "rejected": false,
  "rejectReason": null
}
```

### Model output that refuses

<!-- example: model-output model-output.rejected -->
<!-- schema: model-output -->
```json
{
  "format": "neurobridge-model-output",
  "version": 1,
  "modelId": "nb-logreg",
  "modelVersion": "0.1.0",
  "classes": [ "left", "right", "blink", "double_blink", "no_event" ],
  "scores": [ 0.41, 0.02, 0.38, 0.05, 0.14 ],
  "scoreKind": "calibrated_probability",
  "label": "uncertain",
  "confidence": 0.41,
  "rejected": true,
  "rejectReason": "low_confidence"
}
```

### Recognition event

<!-- example: recognition-event recognition-event -->
<!-- schema: recognition-event -->
```json
{
  "id": 4,
  "startMs": 1416,
  "endMs": 2096,
  "result": {
    "gesture": "left",
    "activatedCommand": true,
    "requiresConfirmation": false,
    "confidence": 0.94,
    "confidenceBreakdown": { "thresholdMargin": 1, "noiseSeparation": 0.8, "channelPurity": 1 },
    "reason": "Detected left with defined confidence 0.94.",
    "metrics": {
      "peakH": -163.4,
      "peakV": 11.1,
      "baselineH": 0,
      "baselineV": 0,
      "diffRmsNoiseUv": 4.2,
      "crossTalkRatio": 0.07,
      "peakCountV": 0,
      "peakGapMs": null
    },
    "source": "SIMULATED"
  },
  "blinkWidthMs": null
}
```

### Communication command

<!-- example: communication-command communication-command -->
<!-- schema: communication-command -->
```json
{
  "format": "neurobridge-command",
  "version": 1,
  "command": "left",
  "ageMs": 742,
  "eventId": 4,
  "confidence": 0.94,
  "sourceKind": "SIMULATED",
  "calibrationProfileId": null
}
```
