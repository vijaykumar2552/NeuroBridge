# NeuroBridge API contract

| | |
|---|---|
| Status | **Proposed**, contract version 1.1.0 |
| Date | 2027-01-01 |
| Authority | How modules call each other: functions, events, operations, errors, time limits. Shapes: [data contract](NEUROBRIDGE_DATA_CONTRACT.md) |

## 1. Three ways to talk

| Way | For | State |
|---|---|---|
| **Function calls** inside the browser | Everything while the app runs | **Existing, binding** |
| **Files** with schema | Recordings, calibrations, datasets, models; everything between TypeScript and Python | **Binding** |
| **Messages** between processes: `api-request`, `api-response`, `error-response` | Only if the lead ever approves a helper program on the same computer | **Form fixed, use not approved**, [D-004](../decisions/NEUROBRIDGE_OPEN_DECISIONS_AND_APPROVALS.md) |

There is no server and none is planned. The envelopes are defined now so that two teams cannot invent two forms.

## 2. Producers and consumers

| Shape | Written by | Read by | How often | Way |
|---|---|---|---|---|
| `raw-eog-sample` | A1, or the simulator and replay | A2, A3 | 250 or 500 per second | call |
| `sourceDescriptor` | A1 | all | per connection | call |
| `processed-eog-sample` | A2; the pipeline adds `baseH`, `baseV` from B1 | B1, A3, B2 (display) | per sample | call |
| `signal-quality-report` | A2 | gate, B2, B3 | every 200 ms and at each event | call |
| `recognition-event` | B1 | gate, B2 (display) | per movement | call |
| `calibration-profile`, `calibration-file` | B3 | B1, gate | per calibration | call, file |
| `communication-command` | gate (lead) | B2 | per accepted movement | call |
| `recording-file`, CSV | A3 | B1, B2 (replay), A2 | per recording | file |
| `gesture-annotation`, `dataset-entry`, `dataset-manifest` | A3 | B1 | per dataset | file |
| `model-input`, `model-output` | B1 | B1, lead in tests | per segment | call, file |
| `model-manifest` | B1 | lead, loader | per model | file |

**The knot between A2 and B1.** The quality report needs to know how large the movements of this person are and how restless the signal is. Both come from the recogniser, which needs the filtered samples of A2. The teams still do not depend on each other, because the lead's `SignalPipeline` passes plain numbers:

```text
for each raw sample
  outcome  = A2 SampleValidator.check(frame)        refused: stop here
  gap      → reset filters (A2) and recogniser (B1)
  h, v     = A2 ChannelFilter.process(value − offset)
  event    = B1 StreamingRecognizer.push(sample)    or null
  baseH/V  = B1 recogniser.baseH, .baseV            copied into the sample
  every 200 ms, and at each event:
    quality = A2 assessQuality({ …, unrest: B1.unrest, referenceAmplitude: B1.referenceAmplitude })
  if event: decision = gate.decide(event, { quality, calibration, … })
```

The order inside one sample is fixed: validate, gap, filter, recognise, then quality. So the quality report always uses `unrest` and `referenceAmplitude` **after** the current sample, and the gate uses the report made in the same step. `referenceAmplitude` depends on the calibration only; `unrest` is an average over about 1.5 s. With less than half a second of samples the quality is `none`, and the gate refuses.

Team A tests `assessQuality` with numbers of its own. Team B tests the recogniser with recorded fixtures. Neither imports the other.

## 3. Functions at the boundary

Signatures as they exist today. Changing one is a contract change.

### A1 delivers

```ts
/** Starts a live source. The function it returns takes the samples. */
engine.useLive(source: Omit<SourceDescriptor, 'kind'>): (frames: RawFrame[]) => void
/** Applies channel choice and mirroring. A missing channel becomes NaN, which validation refuses. */
routeSample(sample: NpgSample, routing: ChannelRouting): { timeMs, h, v, afterPause?, lateMs? }
```

A device by cable must set `benchOnly: true`. Samples that arrive late carry `lateMs`.

### A2 delivers

```ts
class SampleValidator { constructor(sampleRateHz: number); check(frame: RawFrame): ValidationOutcome }
class ChannelFilter   { constructor(sampleRateHz: number, settings: FilterSettings);
                        process(x: number): number; afterNotch: number; reset(): void }
assessQuality(input: QualityInput): QualityReport
```

### A3 delivers

```ts
toRecordedFrame(s: PipelineSample): RecordedFrame
recordingToCsv(r: SignalRecording): string
recordingToJson(r: SignalRecording): string
parseRecordingCsv(csv: string, fileName?: string, answers?: FileAnswers):
  { ok: true, recording, warnings } | { ok: false, error, question?: FileQuestion }
```

A file without times gives `question`. The person states the rate and the columns, and the call is repeated with `answers`. **Nobody guesses a rate.** A file without a unit stays `unknown`; it may be looked at, but never calibrated, classified by a model or counted as evidence. The plain table for other programs (`signalTable`) has no notes about origin and unit and does not replace the recording.

### B1 delivers

```ts
class StreamingRecognizer {
  constructor(thresholds: ExperimentalThresholds, sampleRateHz: number, source?: 'SIMULATED' | 'NPG_LITE',
              tuning?: Partial<RecognizerTuning>)
  push(sample: PipelineSample): RecognitionEvent | null
  reset(): void
  baseH: number;  baseV: number
  readonly unrest: number;  readonly referenceAmplitude: number
}
```

A model goes **inside** this class, in place of the classification of a finished segment. Resting level and segments stay. Proposed form:

```ts
interface SegmentClassifier {
  readonly id: string;  readonly version: string
  /** Must not throw and must not wait longer than the time limit. Any doubt gives `rejected: true`. */
  classify(input: ModelInput): ModelOutput | Promise<ModelOutput>
}
```

### B3 delivers

```ts
estimateExperimentalThresholds(captures): { thresholds, qualityReport }
measurementProblems(measurement): { text: string; advice: string }[]
calibrationProblems(calibration: ActiveCalibration, source: SourceDescriptor, filters: FilterSettings): string[]
profileToFile(profile): string
profileFromFile(text, existing, newId): { ok: true, profile } | { ok: false, error }
```

An empty list means "may be used". Anything unknown counts as a problem.

`calibrationProblems` returns plain sentences inside the app. In the message `calibration.validate` each sentence becomes `{ "text": sentence }`; `advice` is added only where the function that found the problem gives one. Nobody takes the sentence apart to find a code.

### The lead delivers to B2

```ts
useGestureCommands(handler: (command: GestureCommand, info: { ageMs: number }) => boolean | void,
                   options?: { fallback?: boolean }): void
useEngineSnapshot(): EngineSnapshot
```

| Command | Meaning in READ, WRITE, HELP |
|---|---|
| `left` / `right` | Previous / next |
| `blink` | Choose what was highlighted `ageMs` ago, not what is highlighted now |
| `double_blink` | Back, or confirm when a question is open |

- The newest handler is asked first. It returns `false` for a command it does not use.
- HELP always asks before it speaks. A single blink never confirms.
- Screens react to commands only. They never read samples to decide something.

## 4. Operations for messages and for tests

| Operation | Owner | `payload` | `result` | Repeatable |
|---|---|---|---|---|
| `contract.describe` | lead | `{}` | `{ schemas }` | yes |
| `signal.process` | A2 | `{ filters, batch }`, raw | `sample-batch`, processed | yes. Each batch starts with fresh filters |
| `recording.validate` | A3 | `{ recording }` | `{ valid, problems }` | yes |
| `recognition.classify` | B1 | `model-input` | `model-output` | yes |
| `model.describe` | B1 | `{ modelId }` | `model-manifest` | yes |
| `calibration.validate` | B3 | `{ profile, source, filters }` | `{ usable, problems }` | yes |

There is deliberately **no operation that sends a command**. Commands exist only inside the app, behind the gate.

### Request

<!-- example: api-request api-request.classify -->
<!-- schema: api-request -->
```json
{
  "format": "neurobridge-request",
  "version": 1,
  "contractVersion": "1.1.0",
  "requestId": "3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b",
  "operation": "recognition.classify",
  "sentAt": "2027-01-01T09:30:00.000Z",
  "payload": {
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
}
```

### Answer

<!-- example: api-response api-response.classify -->
<!-- schema: api-response -->
```json
{
  "format": "neurobridge-response",
  "version": 1,
  "contractVersion": "1.1.0",
  "requestId": "3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b",
  "operation": "recognition.classify",
  "ok": true,
  "completedAt": "2027-01-01T09:30:00.012Z",
  "result": {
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
}
```

### Error

<!-- example: error-response error-response -->
<!-- schema: error-response -->
```json
{
  "format": "neurobridge-response",
  "version": 1,
  "contractVersion": "1.1.0",
  "requestId": "3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b",
  "operation": "recognition.classify",
  "ok": false,
  "completedAt": "2027-01-01T09:30:00.012Z",
  "error": {
    "code": "FEATURE_SET_MISMATCH",
    "message": "The model expects another feature set.",
    "retryable": false,
    "details": [ { "path": "/payload/featureSet/version", "problem": "expected 1" } ]
  }
}
```

## 5. Errors

Inside the app, a function that can fail for an expected reason returns `{ ok: true, … }` or `{ ok: false, … }`, as `parseRecordingCsv` does. Exceptions are for mistakes in the program.

| Code | When | Repeat? |
|---|---|---|
| `VALIDATION_FAILED` | Document does not fit its schema | no |
| `UNSUPPORTED_CONTRACT` | Other major contract version | no |
| `UNSUPPORTED_OPERATION` | Unknown operation | no |
| `UNIT_MISMATCH` | Units differ, or the unit is `unknown` | no |
| `SAMPLE_RATE_MISMATCH` | More than 2 % apart | no |
| `CHANNEL_MISMATCH` | Other inputs or directions | no |
| `FILTER_MISMATCH` | Other filter settings | no |
| `FEATURE_SET_MISMATCH` | Other feature set or version | no |
| `MODEL_UNAVAILABLE` | No model, wrong checksum, not approved | no |
| `CALIBRATION_INVALID` | `problems` is not empty | no |
| `NOT_FOUND` | Unknown identifier | no |
| `CANCELLED` | The caller stopped it | no |
| `TIMEOUT` | No answer in time | yes |
| `BUSY` | Try later | yes |
| `INTERNAL` | Anything else | no |

`message` is plain language. It contains no sample values, file paths or personal data. Mismatches of unit, rate, channels and filter are what `calibrationProblems` says today in words.

## 6. Time limits and repetition

| What | Limit | Origin |
|---|---|---|
| A movement that arrives late | not used after **1000 ms** | existing, `MAX_LATE_MS` |
| Silence of a device | "No data" after **1500 ms** | existing, `SILENCE_MS` |
| Pause between two commands | 300 ms, adjustable | existing |
| Work per sample | must stay below the sample period, 2 ms at 500 Hz. Measured by the project: 0.0137 ms | existing benchmark |
| One model answer | **50 ms**, then `uncertain` with reason `timeout` | proposed, D-030 |
| Message `recognition.classify` | 50 ms | proposed |
| Other messages | 5 s; 30 s for `recording.validate` | proposed |

### The 50 ms exactly

| Question | Rule |
|---|---|
| Who measures? | The caller, B1's recogniser, with the monotonic clock (`performance.now()`), never with the time of day |
| Start | The moment `classify` is called. The segment is closed and the 12 features are ready |
| End | The moment the complete `model-output` is there and has been checked |
| Not included | Waiting for a second blink, filtering, the gate, screen and speech. These belong to the measurement from end to end, [integration standard](../integration/NEUROBRIDGE_INTEGRATION_STANDARD.md), section 19 |
| Exactly 50 ms | still in time |
| Later | The event becomes `uncertain`, reason `timeout`. The late answer is thrown away when it comes |
| A classifier that blocks the page | Cannot be interrupted by a timer. The time is checked afterwards and the answer is thrown away as well. B1 shows before approval that this does not happen in practice |
| Repeated lateness | Three in a row: the model is switched off, the threshold recogniser takes over, and the screen says so (proposed) |

### Repetition

- Repeat only `TIMEOUT` and `BUSY`, at most twice, after 200 ms and 400 ms, with the **same** `requestId`.
- **Never repeat a classification during use.** A late answer could become a command for another screen. The result is then `uncertain`.
- An answer whose `requestId` nobody waits for any more is thrown away.
- Nothing in the command path waits for a network.

## 7. Compatibility of messages

- The receiver compares the major number of `contractVersion` first and answers `UNSUPPORTED_CONTRACT` if it differs.
- A receiver with a newer minor number accepts older documents. A receiver with an **older** minor number refuses unknown fields; so readers are updated first.
- An answer repeats `requestId` and `operation`. `validate.mjs` checks this for every pair in the documents and examples.
- There is **one** form for errors, `error-response`. No module invents another.
- `sentAt` and `completedAt` are time of day in UTC and only for logs. They never decide whether an answer is late.
- If such a connection is ever approved: this computer only (`127.0.0.1`), a check of the `Origin` header, a size limit, no sample data in logs. The app must still work fully without it.
