"""
Does the label mean what we think? Looks up a random sample of the newest label year at
ANAF (the tax authority's public API) and compares today's status of companies labelled
"stopped" with companies labelled "still filing".

    python -m risk.anaf_check [--n 2000]

ANAF answers 100 CUIs a call; we wait a second between calls. Only the aggregate goes to
reports/label_check.json; the sampled CUIs stay in data/checks/ (not in git).
ANAF's status is today's, so it is used only to check the label, never as a feature.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
import time
import urllib.request

import pandas as pd

from risk.paths import CHECKS, GOLD, REPORTS

ANAF_URL = "https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva"


def status(record: dict) -> str:
    g = record.get("date_generale") or {}
    reg = (g.get("stare_inregistrare") or "").upper()
    if "RADIERE" in reg:
        return "struck off"
    if "DIZOLV" in reg or "LICHID" in reg:
        return "dissolution / liquidation"
    if (record.get("stare_inactiv") or {}).get("statusInactivi"):
        return "declared inactive by ANAF"
    return "registered, active"


def lookup(cuis: list[str]) -> dict[str, str]:
    out: dict[str, str] = {}
    today = dt.date.today().isoformat()
    for i in range(0, len(cuis), 100):
        body = json.dumps([{"cui": int(c), "data": today} for c in cuis[i:i + 100]]).encode()
        req = urllib.request.Request(ANAF_URL, data=body, method="POST", headers={"Content-Type": "application/json", "User-Agent": "ro-company-risk"})
        for attempt in range(4):
            try:
                with urllib.request.urlopen(req, timeout=60) as r:
                    payload = json.load(r)
                break
            except Exception as e:  # 429 / 5xx / timeouts: back off
                if attempt == 3:
                    raise
                print(f"  ANAF retry ({e})", flush=True)
                time.sleep(5 * (attempt + 1))
        for f in payload.get("found", []):
            out[str((f.get("date_generale") or {}).get("cui"))] = status(f)
        for c in payload.get("notFound", []) or []:
            out[str(c)] = "not found at ANAF"
        print(f"  ANAF: {min(i + 100, len(cuis))}/{len(cuis)}", flush=True)
        time.sleep(1.1)
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=2000, help="companies per label")
    a = ap.parse_args()
    ds = pd.read_parquet(GOLD / "dataset.parquet", columns=["cui", "year", "y"])
    year = int(ds.year.max())
    d = ds[ds.year == year]
    sample = pd.concat([d[d.y == 1].sample(a.n, random_state=0), d[d.y == 0].sample(a.n, random_state=0)])
    found = lookup(sample.cui.tolist())
    sample["status"] = sample.cui.map(found).fillna("no answer")
    CHECKS.mkdir(parents=True, exist_ok=True)
    sample.to_parquet(CHECKS / "anaf_sample.parquet", index=False)

    table = pd.crosstab(sample.status, sample.y.map({1: "stopped filing", 0: "still filing"}), normalize="columns")
    print(f"\nToday's ANAF status, label year {year} (share of each label, {a.n} each):")
    print(table.to_string(float_format=lambda x: f"{x:.1%}"))
    REPORTS.mkdir(parents=True, exist_ok=True)
    (REPORTS / "label_check.json").write_text(json.dumps({
        "label_year": year, "per_label": a.n, "checked_on": dt.date.today().isoformat(),
        "share": {col: {k: round(float(v), 4) for k, v in table[col].items()} for col in table.columns},
    }, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
