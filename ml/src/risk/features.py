"""
Features for year t, from the filings of years t, t-1 and t-2 only (never t+1: that is
the label). pandas for the joins, numpy for the transforms.

Money is spread over many orders of magnitude, so sizes are log1p of the absolute value
with the sign kept ("slog"); ratios are clipped so a near-zero denominator can't produce
a huge number.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from risk.labels import is_active, label_year

NUMERIC = [
    # size
    "slog_turnover", "slog_assets", "log_employees", "slog_equity", "slog_debts", "slog_cash",
    # health
    "equity_negative", "loss", "margin", "debt_ratio", "cash_to_debts", "receivable_days",
    "inventory_days", "fixed_share", "expense_ratio", "paid_capital_min", "no_employees",
    # trend
    "had_prev", "filed_t2", "turnover_change", "employees_change", "equity_change",
    "loss_two_years", "turnover_halved",
    # filing
    "full_form",
]
CATEGORICAL = ["caen2"]
FEATURES = NUMERIC + CATEGORICAL


def slog(x: pd.Series) -> np.ndarray:
    v = x.fillna(0).to_numpy(float)
    return np.sign(v) * np.log1p(np.abs(v))


def ratio(a: pd.Series, b: pd.Series, lo: float, hi: float) -> np.ndarray:
    a, b = a.fillna(0).to_numpy(float), b.fillna(0).to_numpy(float)
    with np.errstate(divide="ignore", invalid="ignore"):
        r = np.where(np.abs(b) > 0, a / b, np.nan)
    return np.clip(r, lo, hi)


def year_features(t: pd.DataFrame, prev: pd.DataFrame | None, prev2: pd.DataFrame | None) -> pd.DataFrame:
    """One row per company in year t's filings."""
    d = t.set_index("cui")
    p = prev.set_index("cui").reindex(d.index) if prev is not None else pd.DataFrame(index=d.index, columns=d.columns, dtype=float)
    assets = d.fixed_assets.fillna(0) + d.current_assets.fillna(0)
    net = d.net_profit.fillna(0) - d.net_loss.fillna(0)
    net_prev = p.net_profit.fillna(0) - p.net_loss.fillna(0)
    had_prev = p.form.notna() if "form" in p else pd.Series(False, index=d.index)
    sales = d.turnover.fillna(0)

    f = pd.DataFrame(index=d.index)
    f["slog_turnover"] = slog(d.turnover)
    f["slog_assets"] = slog(assets)
    f["log_employees"] = np.log1p(d.employees.fillna(0).clip(lower=0).to_numpy(float))
    f["slog_equity"] = slog(d.equity)
    f["slog_debts"] = slog(d.debts)
    f["slog_cash"] = slog(d.cash)

    f["equity_negative"] = (d.equity.fillna(0) < 0).astype("int8")
    f["loss"] = (net < 0).astype("int8")
    f["margin"] = ratio(net, sales, -2, 1)
    f["debt_ratio"] = ratio(d.debts, assets, 0, 10)
    f["cash_to_debts"] = ratio(d.cash, d.debts, 0, 10)
    f["receivable_days"] = ratio(d.receivables * 365, sales, 0, 3650)
    f["inventory_days"] = ratio(d.inventories * 365, sales, 0, 3650)
    f["fixed_share"] = ratio(d.fixed_assets, assets, 0, 1)
    f["expense_ratio"] = ratio(d.total_expenses, d.total_revenue, 0, 10)
    f["paid_capital_min"] = (d.paid_capital.fillna(0) <= 200).astype("int8")  # the legal minimum for an SRL was 200 lei
    f["no_employees"] = (d.employees.fillna(0) <= 0).astype("int8")

    f["had_prev"] = had_prev.astype("int8").to_numpy()
    f["filed_t2"] = d.index.isin(prev2.cui).astype("int8") if prev2 is not None else np.int8(0)
    f["turnover_change"] = np.where(had_prev, slog(d.turnover) - slog(p.turnover), np.nan)
    f["employees_change"] = np.where(had_prev, np.log1p(d.employees.fillna(0).clip(lower=0)) - np.log1p(p.employees.fillna(0).clip(lower=0)), np.nan)
    f["equity_change"] = np.where(had_prev, slog(d.equity) - slog(p.equity), np.nan)
    f["loss_two_years"] = ((net < 0) & had_prev & (net_prev < 0)).astype("int8").to_numpy()
    f["turnover_halved"] = (had_prev & (p.turnover.fillna(0) > 0) & (sales < 0.5 * p.turnover.fillna(0))).astype("int8").to_numpy()

    f["full_form"] = (d.form == "bl").astype("int8")
    f["caen2"] = d.caen.str[:2].fillna("00")
    return f.reset_index()


def build_dataset(filings: pd.DataFrame, years: list[int]) -> pd.DataFrame:
    """
    Features + label for each year t in `years` (t+1 and t+2 must be in `filings`). One row per
    active company and year, with `year` = t.
    """
    by_year = {y: g for y, g in filings.groupby("year")}
    out = []
    for t in years:
        if t + 1 not in by_year or t + 2 not in by_year:
            raise ValueError(f"years {t + 1} and {t + 2} are needed for the label of {t}")
        lab = label_year(by_year[t], by_year[t + 1], by_year[t + 2])
        feats = year_features(by_year[t], by_year.get(t - 1), by_year.get(t - 2))
        out.append(lab.merge(feats, on="cui", how="left").assign(year=t))
    ds = pd.concat(out, ignore_index=True)
    ds["caen2"] = ds.caen2.astype("category")
    return ds


def scoring_rows(filings: pd.DataFrame, year: int) -> pd.DataFrame:
    """
    Features for every active company of `year`, without a label: what the deployed model scores.
    The same rows build_dataset would make for `year`, before its future is known.
    """
    by_year = {y: g for y, g in filings.groupby("year")}
    t = by_year[year]
    active = t.loc[is_active(t), ["cui"]]
    feats = year_features(t, by_year.get(year - 1), by_year.get(year - 2))
    return active.merge(feats, on="cui", how="left").assign(year=year)
