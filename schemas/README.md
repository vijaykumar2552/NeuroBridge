# NeuroBridge contracts

The only source for the form of data shared between the NeuroBridge teams. Contract version and status are in `manifest.json`.

| Folder | Content |
|---|---|
| `v1/` | 21 JSON Schemas, draft 2020-12 |
| `examples/v1/valid`, `invalid` | Documents that must be accepted or refused |
| `fixtures/v1/` | Reference numbers of the real-time filter, 50 and 60 Hz |
| `tools/` | Checks and the builder of the PDF |

```powershell
cd schemas\tools
npm.cmd ci --ignore-scripts
node validate.mjs                       # everything
node validate.mjs C:\path\output.json   # one file of your module
```

In the main folder: `npx.cmd tsx schemas/tools/conformance.mjs` checks the real application. `python schemas\tools\validate.py` is the second opinion. `node schemas\tools\docs.mjs` (lead only) fills the tables of the data contract and builds the PDF with the installed Chrome.

**Only the project lead changes files here.** How: [JSON Schema standard](../docs/contracts/NEUROBRIDGE_JSON_SCHEMA_STANDARD.md), section 6. Meaning of the fields: [data contract](../docs/contracts/NEUROBRIDGE_DATA_CONTRACT.md).
