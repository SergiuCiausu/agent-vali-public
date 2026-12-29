"""
The target: a company active in year t files no balance sheet for years t+1 AND t+2.

"Active" means turnover > 0 or at least one employee in its year-t filing; a shell that
reports nothing has nothing to predict.

Why two years: with one missing year as the label, 23-42% of the "positives" file again
the year after (late filings, or a year skipped). Requiring two missing years in a row
keeps the companies that actually stopped: closed, struck off, merged, or dormant (a
dormant company files a short statement of inactivity instead, which isn't in this
dataset). `label_report` shows both definitions side by side.
"""
from __future__ import annotations

import pandas as pd


def is_active(df: pd.DataFrame) -> pd.Series:
    return (df.turnover.fillna(0) > 0) | (df.employees.fillna(0) > 0)


def label_year(year_t: pd.DataFrame, year_next: pd.DataFrame, year_after: pd.DataFrame) -> pd.DataFrame:
    """Active companies of year t with y = 1 when their CUI is missing from both t+1 and t+2."""
    active = year_t[is_active(year_t)]
    gone = ~active.cui.isin(year_next.cui) & ~active.cui.isin(year_after.cui)
    return pd.DataFrame({"cui": active.cui.to_numpy(), "y": gone.astype("int8").to_numpy()})


def label_report(filings: pd.DataFrame) -> pd.DataFrame:
    """
    Per year t: active companies; how many miss t+1 (the loose label); how many of those
    file again in t+2; and how many miss both (the label used).
    """
    by_year = {y: g for y, g in filings.groupby("year")}
    rows = []
    for t in sorted(by_year):
        if t + 1 not in by_year:
            continue
        active = by_year[t][is_active(by_year[t])].cui
        miss = active[~active.isin(by_year[t + 1].cui)]
        row = {"year": int(t), "active": len(active), "miss_next": len(miss), "miss_next_rate": len(miss) / len(active)}
        if t + 2 in by_year:
            back = miss.isin(by_year[t + 2].cui)
            row.update(back_in_t2=int(back.sum()), back_share=float(back.mean()),
                       label_positives=int((~back).sum()), label_rate=float((~back).sum() / len(active)))
        rows.append(row)
    return pd.DataFrame(rows)
