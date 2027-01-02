# Technical decisions about the signal pictures

| | |
|---|---|
| Date | 2027-01-01 |
| Status | Carried out in the working folder, not committed. Number 12 waits for approval |
| Background | [Audit](../architecture/EOG_SIGNAL_PIPELINE_AUDIT.md), [Chords research](../research/CHORDS_TECHNICAL_RESEARCH.md), [design](../architecture/EOG_SIGNAL_PIPELINE_DESIGN.md) |

The numbers begin with G, so that they are not confused with the project's general register of [open decisions](NEUROBRIDGE_OPEN_DECISIONS_AND_APPROVALS.md).

## G-01 Keep the structure, repair the edges

- **Decision:** No new path for samples, no new module for reception.
- **Alternatives:** Take over the structure of Chords-Web; a worker for reception.
- **Reasons:** The test of the whole path found no wrong, lost or swapped sample. One hour of six inputs is processed thousands of times faster than it arrives.
- **Price:** Everything runs in one thread. A page that the browser freezes processes its samples late. They are then recognised as late, not as lost.

## G-02 A pause without a known length gets no number

- **Decision:** If the source was silent for longer than its counter can explain, the program says "unknown pause" and counts nothing.
- **Alternatives:** Estimate the number from the clock; the earlier fixed number of 21.
- **Reasons:** The counter starts again after 256 samples. An estimate looks like a measurement.
- **Price:** The time axis is uncertain after such a pause. The picture marks the place.

## G-03 Ask for the rate of a file, never guess it

- **Decision:** A file without times and without a rate opens a question: rate and columns. The answers are noted as entered by hand.
- **Alternatives:** 250 or 500 as a standard value; refuse the file.
- **Reasons:** The old guess made every time and frequency of a Chords file wrong by a factor of two.
- **Price:** One more step when opening such files.

## G-04 Mark what leaves the scale

- **Decision:** Samples outside the scale leave the lane, with ▲ or ▼ and a count. Nothing is pressed flat.
- **Alternatives:** Limit values to the edge; always fit the scale.
- **Reasons:** A flattened peak looks like a converter at its end. A scale that always fits hides how large the signal is.
- **Price:** More small signs in the picture.

## G-05 First, lowest, highest and last sample for each pixel column

- **Decision:** One drawing routine, `trace`, for every chart.
- **Alternatives:** Every n-th sample; averages; the LTTB method, which picks points by the area they span; every sample always.
- **Reasons:** Every n-th sample lost 88.9 % of short peaks. Averages change heights. LTTB can leave peaks out. Drawing everything costs time without changing a pixel.
- **Price:** Inside one pixel column the order of the peaks cannot be seen.

## G-06 Write `NaN` for missing samples in the table

- **Decision:** One row for each period, `NaN` where samples are missing.
- **Alternatives:** Empty cells; leave the row out.
- **Reasons:** The Chords CSV Plotter reads an empty cell as 0. Without the row, it draws everything after it too early.
- **Price:** Some programs need to be told that `NaN` means "no number".

## G-07 A separate table, the recording stays as it is

- **Decision:** The "Table" button and "Save this window" write files for other programs.
- **Alternatives:** Remove the notes from the recording file.
- **Reasons:** The notes hold rate, unit and origin, and the format must not change.
- **Price:** Two kinds of CSV files. The table says so little about itself that it does not replace the recording.

## G-08 Cutoffs like Chords in the picture, others in recognition

- **Decision:** The filter of the picture offers the cutoffs of Chords. Recognition keeps notch and 20 Hz without a high-pass.
- **Alternatives:** One filter for both; a filter without delay.
- **Reasons:** Equal cutoffs make a comparison with Chords possible. 10 Hz lowers a bump of 130 ms to 93 %, 20 Hz to 99.9 %. A high-pass bends a held sideways look. Filters without delay need the future.
- **Price:** The filtered picture is not what recognition sees. The delay is therefore shown.

## G-09 Filter numbers calculated, not copied

- **Decision:** Coefficients are calculated for the real rate at full precision.
- **Alternatives:** Tables for 250, 500 and 1000, rounded to 8 digits, as in Chords.
- **Reasons:** At 0.1 Hz rounding moves the filter noticeably, and other rates would have no filter.
- **Price:** None found. An independent calculation agrees to 6·10⁻¹⁰.

## G-10 No grade "good", no single score

- **Decision:** Each check stands alone with value, limit, reason and place. The best result is "No fault found by these checks".
- **Alternatives:** A score from 0 to 100; the words good, warning, poor.
- **Reasons:** No check can see whether electrodes are attached. A score hides which fault it stands for.
- **Price:** More to read.

## G-11 Counts, without a factor to microvolts

- **Decision:** Device values stay in counts. Files without a unit have none.
- **Alternatives:** A factor from the data sheet of the chip.
- **Reasons:** The amplification of the board is not published.
- **Price:** No comparison with values in the literature.

## G-12 Waiting: more facts inside the recording

- **Decision needed:** Packet counter, version of the processing, answer of the board, measured rate, ends of the converter, and all inputs need a new version of the recording format.
- **Recommendation:** Version 3 that only adds to version 2. The program goes on reading old files, and no existing recording is converted.
- **Until then:** "Save this window" keeps every input. Filter settings are already in the recording.

## G-13 No new packages

- **Decision:** Canvas 2D and the program's own calculations stay.
- **Alternatives:** webgl-plot, Recharts, a package for Fourier transforms.
- **Reasons:** About 30 pictures a second with six inputs are enough, and the results are checked independently. Each package has to be maintained and licensed.
- **Price:** More code of our own to test.
