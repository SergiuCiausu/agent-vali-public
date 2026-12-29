"""
Raw → bronze: the Ministry of Finance's yearly balance sheets (open data, data.gov.ro).

    python -m risk.data --years 2016 2017 2018 2019 2020 2021 2022 2023 2024 2025

Two files a fiscal year, same layout (CUI, CAEN, indicators I1..I20):
  WEB_BL_BS_SL_AN<year>.txt  full and short balance sheets   -> form "bl"
  WEB_UU_AN<year>.txt        abridged balance sheets (micro) -> form "uu"
The download links are looked up in data.gov.ro's catalogue API, not hard-coded, and each
file is downloaded once into data/raw/. Writes data/bronze/year=<year>/filings.parquet:
one row per company, indicator names from the dataset's own description. The year=…
folders are Hive-style partitions, so Athena reads the same layout from S3.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import pandas as pd

from risk.paths import BRONZE, RAW

CKAN = "https://data.gov.ro/api/3/action"
FORMS = {"bl": "BL_BS_SL_AN", "uu": "UU_AN"}
INDICATORS = {
    "I1": "fixed_assets", "I2": "current_assets", "I3": "inventories", "I4": "receivables", "I5": "cash",
    "I6": "prepaid_expenses", "I7": "debts", "I8": "deferred_income", "I9": "provisions", "I10": "equity",
    "I11": "paid_capital", "I12": "state_patrimony", "I13": "turnover", "I14": "total_revenue",
    "I15": "total_expenses", "I16": "gross_profit", "I17": "gross_loss", "I18": "net_profit",
    "I19": "net_loss", "I20": "employees",
}


def normalize_cui(s: pd.Series) -> pd.Series:
    """Digits only, no "RO" prefix, no leading zeros; anything else becomes missing."""
    d = s.astype(str).str.upper().str.replace(r"^\s*RO", "", regex=True).str.replace(r"[\s.\-]", "", regex=True)
    d = d.where(d.str.fullmatch(r"[0-9]{2,10}"))
    return d.str.lstrip("0").where(lambda x: x != "")


def file_urls(year: int) -> dict[str, str]:
    """The .txt of each form for this fiscal year, from the newest data.gov.ro package that has it."""
    q = urllib.parse.urlencode({"q": f"situatii financiare {year}", "rows": 50, "sort": "metadata_modified desc"})
    with urllib.request.urlopen(f"{CKAN}/package_search?{q}", timeout=60) as r:
        packages = json.load(r)["result"]["results"]
    found: dict[str, str] = {}
    for p in packages:
        for res in p["resources"]:
            url = res["url"]
            name = (res.get("name") or "") + " " + url.rsplit("/", 1)[-1]
            for form, key in FORMS.items():
                # "web_bl_bs_sl_an2025.txt", or "webblbsslan2018.txt" in some years
                if form not in found and url.lower().endswith(".txt") and re.search(rf"{key.replace('_', '_?')}_?{year}\b", name, re.I):
                    found[form] = url
    return found


def download(url: str, dest: Path) -> None:
    if dest.exists() and dest.stat().st_size > 0:
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(".part")
    print(f"  downloading {url.rsplit('/', 1)[-1]} …", flush=True)
    with urllib.request.urlopen(url, timeout=600) as r, open(tmp, "wb") as f:
        while chunk := r.read(1 << 20):
            f.write(chunk)
    tmp.replace(dest)


def parse(path: Path, year: int, form: str) -> pd.DataFrame:
    """One raw file → typed rows. Rows without a valid CUI are dropped."""
    cols = ["cui", "caen"] + list(INDICATORS)
    with open(path, "rb") as f:
        first = f.readline().decode("latin-1")
    header = first.strip().upper().startswith("CUI")
    df = pd.read_csv(path, sep=",", header=0 if header else None, names=cols, dtype=str, encoding="latin-1", on_bad_lines="skip")
    df["cui"] = normalize_cui(df.cui)
    df = df.dropna(subset=["cui"])
    caen = df.caen.str.strip()
    df["caen"] = caen.str.zfill(4).where(caen.str.fullmatch(r"[0-9]{1,4}"))
    for c in INDICATORS:
        df[c] = pd.to_numeric(df[c], errors="coerce").astype("float64")
    df = df.rename(columns=INDICATORS)
    df["form"] = form
    return df


def merge_forms(frames: list[pd.DataFrame]) -> pd.DataFrame:
    """A company in both files of a year (a corrected filing): keep the full form."""
    df = pd.concat(frames, ignore_index=True)
    return df.sort_values("form").drop_duplicates("cui", keep="first").reset_index(drop=True)


def bronze_year(year: int) -> Path:
    urls = file_urls(year)
    frames = []
    for form in FORMS:
        if form not in urls:
            print(f"  {year} {form}: not on data.gov.ro, skipped")
            continue
        dest = RAW / urls[form].rsplit("/", 1)[-1].lower()
        download(urls[form], dest)
        frames.append(parse(dest, year, form))
    if not frames:
        sys.exit(f"{year}: no files found on data.gov.ro")
    df = merge_forms(frames)
    out = BRONZE / f"year={year}" / "filings.parquet"
    out.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(out, index=False)
    print(f"  {year}: {len(df):>9,} companies -> {out}", flush=True)
    return out


def load(years: list[int] | None = None) -> pd.DataFrame:
    """Every bronze year (or the ones asked for) in one frame, with a `year` column."""
    parts = sorted(BRONZE.glob("year=*/filings.parquet"))
    if not parts:
        sys.exit(f"No bronze data in {BRONZE}: run `python -m risk.data` first.")
    frames = []
    for p in parts:
        y = int(p.parent.name.split("=")[1])
        if years is None or y in years:
            frames.append(pd.read_parquet(p).assign(year=y))
    return pd.concat(frames, ignore_index=True)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--years", type=int, nargs="+", default=list(range(2016, 2026)))
    a = ap.parse_args()
    for y in sorted(a.years):
        bronze_year(y)


if __name__ == "__main__":
    main()
