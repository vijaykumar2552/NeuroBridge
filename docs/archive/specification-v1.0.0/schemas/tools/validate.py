"""Second opinion in Python: the same schemas, another validator, and the reference filter.

    python -m pip install -r requirements.txt
    python validate.py                          schemas, examples and filter fixtures
    python validate.py --schema NAME file.json  shape of one file

The rules that JSON Schema cannot express are checked by validate.mjs only.
"""

import argparse
import json
import sys
from pathlib import Path

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

SCHEMAS = Path(__file__).resolve().parent.parent
SUFFIX = ".schema.json"


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def load_validators() -> dict[str, Draft202012Validator]:
    schemas = {p.name.removesuffix(SUFFIX): read_json(p) for p in sorted((SCHEMAS / "v1").glob("*" + SUFFIX))}
    registry = Registry().with_resources((s["$id"], Resource.from_contents(s)) for s in schemas.values())
    for schema in schemas.values():
        Draft202012Validator.check_schema(schema)
    return {name: Draft202012Validator(schema, registry=registry) for name, schema in schemas.items()}


def run_biquad(samples: list[float], c: dict[str, float]) -> list[float]:
    """Direct form I, primed with the first sample, as StreamingBiquad in src/engine/filters.ts."""
    x1 = x2 = y1 = y2 = samples[0]
    out = []
    for x in samples:
        y = c["b0"] * x + c["b1"] * x1 + c["b2"] * x2 - c["a1"] * y1 - c["a2"] * y2
        x2, x1, y2, y1 = x1, x, y1, y
        out.append(y)
    return out


def filter_error(fixture: dict) -> float:
    centred = [x - fixture["offset"] for x in fixture["input"]]
    notched = run_biquad(centred, fixture["coefficients"]["notch"])
    filtered = run_biquad(notched, fixture["coefficients"]["lowPass"])
    return max(abs(a - b) for a, b in zip(filtered, fixture["output"], strict=True))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--schema")
    parser.add_argument("files", nargs="*", type=Path)
    args = parser.parse_args()
    validators = load_validators()
    failed = 0

    def report(ok: bool, what: str) -> None:
        nonlocal failed
        failed += not ok
        print(("ok    " if ok else "FAIL  ") + what)

    if args.files:
        if args.schema not in validators:
            parser.error("--schema must name one of: " + ", ".join(validators))
        for path in args.files:
            errors = sorted(validators[args.schema].iter_errors(read_json(path)), key=lambda e: e.json_path)
            report(not errors, str(path))
            for e in errors[:20]:
                print(f"        {e.json_path}: {e.message}")
        return int(failed > 0)

    report(True, f"{len(validators)} schemas are valid JSON Schema 2020-12")
    for path in sorted((SCHEMAS / "examples/v1/valid").glob("*.json")):
        report(validators[path.name.split(".")[0]].is_valid(read_json(path)), f"valid/{path.name}")
    # `format` is only a remark to this validator by default, so "format" cases are left to validate.mjs.
    semantic = ("time-order", "sample-rate", "interval", "duplicate", "evidence-mix", "licence", "split-leak", "confidence", "label", "probability", "counts", "format")
    for path in sorted((SCHEMAS / "examples/v1/invalid").glob("*.json")):
        case = read_json(path)
        if case["expect"] not in semantic:
            report(not validators[path.name.split(".")[0]].is_valid(case["data"]), f"invalid/{path.name} is refused")
    for path in sorted((SCHEMAS / "fixtures/v1").glob("filter-*.json")):
        error = filter_error(read_json(path))
        report(error <= 1e-6, f"{path.name}: largest difference {error:.1e}")
    print(f"\n{failed} checks failed." if failed else "\nAll checks passed.")
    return int(failed > 0)


if __name__ == "__main__":
    sys.exit(main())
