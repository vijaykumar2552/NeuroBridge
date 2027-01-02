# NeuroBridge JSON Schema standard

| | |
|---|---|
| Status | **Proposed**, contract version 1.1.0 |
| Date | 2027-01-01 |
| Authority | How schemas are written, checked, released and changed. What the fields mean: [data contract](NEUROBRIDGE_DATA_CONTRACT.md) |

## 1. One source

The folder [`schemas/`](../../schemas) of the original NeuroBridge repository is the only place where a contract is defined. Teams hold an unchanged copy. TypeScript types and Python classes may be written or generated from it, but when they differ, **the schema is right**.

`schemas/manifest.json` holds the contract version and a checksum of each schema and reference file. The check compares them, so a changed copy is found at once. Line ends are made equal before the checksum is calculated, because Git on Windows may change them.

## 2. How a schema is written

| Rule | Reason |
|---|---|
| JSON Schema **draft 2020-12**, the current version | Ajv and `jsonschema` both support it |
| `$id` is `https://neurobridge.invalid/schemas/v1/NAME.schema.json` | `.invalid` is a reserved ending that never exists, so nothing can be loaded from the internet by mistake |
| References use the file name: `common.schema.json#/$defs/unit` | Works in folders, in validators and in type generators |
| `additionalProperties: false` on every object | A wrong field name fails |
| Every limit that the code relies on is in the schema | |
| A rule between fields uses `if`/`then` | Example: electrodes on a person are never allowed together with USB |
| A value shared by two schemas is defined once in `common.schema.json` | No second list of labels |
| `x-owner` names the module that answers for the content | |
| File names in `kebab-case`, field names in `camelCase`, types in `PascalCase` | |

Some rules cannot be expressed in JSON Schema. They are in `schemas/tools/contracts.mjs` and are just as binding:

| Name in the output | Rule |
|---|---|
| `time-order` | Time rises from sample to sample |
| `sample-rate` | The stated rate fits the time stamps within 2 % |
| `interval` | An end is later than its start and inside the recording |
| `split-leak` | No participant is in two splits |
| `evidence-mix` | One manifest holds one evidence class |
| `licence` | Only cleared entries are in a manifest |
| `label`, `confidence`, `probability` | Label and confidence follow from the scores; probabilities add up to 1 |
| `counts` | Right, wrong and missed add up to the trials |
| `duplicate` | No entry appears twice |
| `pair` | An answer has the number and the operation of its request |

## 3. Checking

```powershell
cd schemas\tools
npm.cmd ci --ignore-scripts          # once; does not touch the packages of the app
node validate.mjs                    # schemas, checksums, examples, JSON in the documents
node validate.mjs C:\path\to\output.json
node validate.mjs --schema=raw-eog-sample C:\path\to\sample.json
```

From the main folder of the original repository, with the packages of the app installed:

```powershell
npx.cmd tsx schemas/tools/conformance.mjs
```

This runs the real application code and checks what it produces.

Second opinion in Python, which also recalculates the reference filter:

```powershell
python -m pip install -r schemas\tools\requirements.txt
python schemas\tools\validate.py
```

Each command ends with exit code 0 when everything fits, otherwise 1. Ajv 8.21.0 and `jsonschema` 4.26.0 are fixed. Both are MIT.

`format: uuid` and `format: uri` are checked by `validate.mjs`. The Python validator treats them as remarks, so `validate.mjs` has the last word.

### While the app is running

Samples are **not** checked with a schema one by one. The app has `SampleValidator` for that, which costs almost nothing. Schemas are checked where data enters or leaves: files, tests, and the optional connection to another process.

## 4. Types for TypeScript and Python

- The existing interfaces in `src/engine/types.ts` and its neighbours stay. `conformance.mjs` compares the lists of names in both places and checks real output.
- For shapes that are new, generate types. This was tried with all 21 schemas and the result passed TypeScript 7.1.2 in strict mode:

  ```powershell
  npx.cmd json-schema-to-typescript@18.3.0 -i "schemas/v1/*.schema.json" -o src/generated --cwd schemas/v1
  ```

- In Python, read the JSON into `dataclass` objects after validation. Pydantic is not needed.

## 5. Versions

There are two numbers.

| Number | Where | Changes when |
|---|---|---|
| **Contract version**, `MAJOR.MINOR.PATCH` | `schemas/manifest.json`, `contractVersion` in envelopes and model manifests | Anything in `schemas/` changes |
| **Document version**, a whole number | `version` in each document | That document type breaks |

| Change | Contract | Example |
|---|---|---|
| Text of a description | PATCH | clearer wording |
| New optional field, new schema, new fixture, new value in a list that only the lead produces | MINOR | `training.preprocessing` in the model manifest, 1.1.0 |
| New required field, removed or renamed field, other unit, other meaning, other order, narrower limit, new label | **MAJOR**, new folder `v2`, new document version | `noiseStdDevUv` renamed |

Because unknown fields are refused, a MINOR change is still taken over in this order: **first the readers, then the writers**.

An old major version stays readable in the original repository for at least one release after the new one. Files of users (recordings, calibrations) are converted when they are opened and never overwritten.

| Version | Change | State |
|---|---|---|
| 1.0.0 | First contract, 21 schemas | proposed, replaced |
| 1.1.0 | Optional `training.preprocessing`; filter fixtures for 60 Hz; unit `unknown` for recorded sources; examples with matching requests and answers | **proposed**, [D-033](../decisions/NEUROBRIDGE_OPEN_DECISIONS_AND_APPROVALS.md) |

## 6. Changing a contract

1. Open an issue "Contract change" with: what, why, which modules write and read it, a valid and an invalid example.
2. Owners on both sides answer. Two working days is the agreed limit; after that the lead decides.
3. The lead changes the schema, the examples, `contractVersion`, the [data contract](NEUROBRIDGE_DATA_CONTRACT.md) and the [decision register](../decisions/NEUROBRIDGE_OPEN_DECISIONS_AND_APPROVALS.md) in **one** pull request, runs `node validate.mjs --write-manifest` and `node docs.mjs`, and runs every check.
4. The lead tags `contract-vX.Y.Z`. Each team copies the whole `schemas/` folder from the tag in a pull request that contains nothing else.

Nobody edits the copy in a team repository. Nobody works round a contract with an extra field, a changed meaning or an agreement by chat.
