"""Turn a pump.fun callouts export (.xlsx, collected in Pedro's own browser session) into JSON for
scripts/import-callouts.ts. Run isolated, on a copy outside Downloads:

    python3 -I scripts/callouts-export-to-json.py <export.xlsx> <out.json>
"""
import datetime
import json
import sys

import openpyxl

TIMES = ("Callout time (UTC)", "Peak at (UTC)", "First buy (UTC)", "Last buy (UTC)", "First sell after callout (UTC)", "Exit time (UTC)")


def ms(v):
    if v is None or v == "":
        return None
    if isinstance(v, datetime.datetime):
        return int(v.replace(tzinfo=datetime.timezone.utc).timestamp() * 1000)
    return int(datetime.datetime.fromisoformat(str(v)).replace(tzinfo=datetime.timezone.utc).timestamp() * 1000)


def main(src, out):
    wb = openpyxl.load_workbook(src, read_only=True, data_only=True)

    def rows(name):
        it = wb[name].iter_rows(values_only=True)
        head = next(it)
        return [dict(zip(head, r)) for r in it if r and any(c is not None for c in r)]

    readme = {r["Item"]: r["Notes"] for r in rows("README") if r.get("Item")}
    calls = [{k: (ms(v) if k in TIMES else v) for k, v in r.items()} for r in rows("Callouts")]
    json.dump({"readme": readme, "calls": calls, "traders": rows("Traders"), "rewarded": rows("Rewarded")}, open(out, "w"), default=str)
    print(f"{len(calls)} callouts → {out}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
