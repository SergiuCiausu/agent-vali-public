"""Labels, features (including the no-leakage rule), metrics and the parser, on small made-up data."""
from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from risk import data, evaluate as ev, models
from risk.features import FEATURES, build_dataset, year_features
from risk.labels import label_report, label_year


def filing(cui, year, turnover=100_000.0, employees=3.0, equity=10_000.0, net_profit=1_000.0, net_loss=0.0, form="uu", caen="4711"):
    return {"cui": cui, "year": year, "caen": caen, "turnover": turnover, "employees": employees, "equity": equity,
            "net_profit": net_profit, "net_loss": net_loss, "form": form, "fixed_assets": 5_000.0, "current_assets": 20_000.0,
            "inventories": 2_000.0, "receivables": 4_000.0, "cash": 3_000.0, "debts": 8_000.0, "paid_capital": 200.0,
            "total_revenue": turnover, "total_expenses": turnover * 0.9}


@pytest.fixture
def filings() -> pd.DataFrame:
    rows = []
    for y in (2020, 2021, 2022, 2023, 2024):
        rows += [filing("1", y), filing("2", y, employees=12, form="bl")]
    rows += [filing("3", 2020), filing("3", 2021, turnover=10_000, net_profit=0, net_loss=5_000, equity=-1_000)]  # stops after 2021
    rows += [filing("4", 2021, turnover=0, employees=0)]                                                         # inactive in 2021
    rows += [filing("5", 2021), filing("5", 2023)]                                                               # skips 2022
    return pd.DataFrame(rows)


def test_label_year(filings):
    by = {y: g for y, g in filings.groupby("year")}
    lab = label_year(by[2021], by[2022], by[2023]).set_index("cui").y
    # "3" stops; "5" skips 2022 but files 2023, so it didn't stop; "4" has no turnover or staff: not in the population
    assert lab.to_dict() == {"1": 0, "2": 0, "3": 1, "5": 0}


def test_label_report(filings):
    r = label_report(filings).set_index("year")
    assert r.loc[2021, "miss_next"] == 2 and r.loc[2021, "back_in_t2"] == 1  # "5" files again in 2023
    assert r.loc[2021, "label_positives"] == 1 and pd.isna(r.loc[2023, "back_share"])


def test_features_use_only_past_years(filings):
    """Changing or deleting year t+1 must not change any feature of year t (it is the label)."""
    years = [2021]
    a = build_dataset(filings, years)
    changed = filings.copy()
    nxt = changed.year >= 2022
    changed.loc[nxt, ["turnover", "equity", "employees"]] = [1e9, -1e9, 999]
    b = build_dataset(changed, years)
    pd.testing.assert_frame_equal(a[["cui"] + FEATURES], b[["cui"] + FEATURES])
    c = build_dataset(changed[~(nxt & (changed.cui == "1"))], years)  # "1" now stops after 2021
    assert c.set_index("cui").y["1"] == 1
    pd.testing.assert_frame_equal(a[["cui"] + FEATURES].reset_index(drop=True), c[["cui"] + FEATURES].reset_index(drop=True))


def test_trend_features(filings):
    by = {y: g for y, g in filings.groupby("year")}
    f = year_features(by[2021], by[2020], None).set_index("cui")
    assert f.loc["3", "equity_negative"] == 1 and f.loc["3", "loss"] == 1 and f.loc["3", "turnover_halved"] == 1
    assert f.loc["5", "had_prev"] == 0 and np.isnan(f.loc["5", "turnover_change"])
    assert f.loc["1", "had_prev"] == 1 and f.loc["1", "turnover_change"] == 0
    assert f.loc["2", "full_form"] == 1 and f.loc["2", "caen2"] == "47"


def test_needs_next_year(filings):
    with pytest.raises(ValueError):
        build_dataset(filings, [2023])  # 2025 is missing


def test_normalize_cui():
    s = pd.Series(["RO 0123-45", "ro12.345", "abc", "0", "1234567890123"])
    assert data.normalize_cui(s).tolist()[:2] == ["12345", "12345"]
    assert data.normalize_cui(s).isna().tolist()[2:] == [True, True, True]


def test_parse_and_merge_forms(tmp_path):
    p = tmp_path / "web_uu_an2024.txt"
    p.write_text("CUI,CAEN," + ",".join(f"I{i}" for i in range(1, 21)) + "\n"
                 "RO123,4711," + ",".join(["10"] * 20) + "\n"
                 "x,4711," + ",".join(["1"] * 20) + "\n", encoding="latin-1")
    uu = data.parse(p, 2024, "uu")
    assert uu.cui.tolist() == ["123"] and uu.turnover.iloc[0] == 10 and uu.caen.iloc[0] == "4711"
    bl = uu.assign(form="bl", turnover=99.0)
    merged = data.merge_forms([uu, bl])
    assert len(merged) == 1 and merged.form.iloc[0] == "bl" and merged.turnover.iloc[0] == 99


def test_metrics_on_a_perfect_and_a_random_ranking():
    rng = np.random.default_rng(1)
    y = (rng.random(20_000) < 0.05).astype(int)
    perfect = y + rng.random(len(y)) * 0.1
    r = ev.scores(y, perfect, prob=False)
    assert r["pr_auc"] == pytest.approx(1) and r["recall_top10pct"] == pytest.approx(1) and r["f1_top_k"] == pytest.approx(1)
    noise = ev.scores(y, rng.random(len(y)), prob=False)
    assert abs(noise["pr_auc"] - y.mean()) < 0.01 and abs(noise["recall_top10pct"] - 0.10) < 0.03


def test_f1_helpers():
    y = np.array([1, 1, 0, 0, 0, 0])
    s = np.array([0.9, 0.2, 0.8, 0.1, 0.1, 0.1])
    assert ev.f1_top_k(y, s, 2) == pytest.approx(2 * 1 / (2 + 2))
    r = ev.f1_at(y, s, 0.5)
    assert (r["precision"], r["recall"], r["f1"]) == (0.5, 0.5, 0.5)
    assert ev.best_f1_threshold(y, s) in (0.2, 0.8, 0.9)


def test_bootstrap_is_paired():
    rng = np.random.default_rng(2)
    y = (rng.random(5_000) < 0.1).astype(int)
    s = y + rng.random(len(y))
    out = ev.bootstrap(y, {"a": s, "b": s.copy()}, reps=20)
    assert out["a_minus_b_pr_auc_90ci"] == [0.0, 0.0]


def test_models_fit_and_rank(filings):
    """Both models train and score on a toy dataset with a planted signal."""
    rng = np.random.default_rng(3)
    rows = []
    for y in (2019, 2020, 2021, 2022, 2023, 2024, 2025):
        for i in range(400):
            bad = i % 5 == 0
            if bad and y >= 2022 + i % 3:
                continue  # weak companies stop filing, a third in each of 2022, 2023, 2024
            rows.append(filing(str(1000 + i), y, equity=-500.0 if bad else 9_000.0, net_loss=800.0 if bad else 0.0))
    ds = build_dataset(pd.DataFrame(rows), [2021, 2022, 2023])
    train, val = ds[ds.year < 2023], ds[ds.year == 2023]
    lr = models.logistic(1.0, None).fit(train, train.y)
    gb = models.fit_boosting(train, val, max_leaf_nodes=7, min_samples_leaf=10)
    for m in (lr, gb):
        p = models.predict(m, val)
        assert p.shape == (len(val),) and ((p >= 0) & (p <= 1)).all()
    assert models.rule_score(val).shape == (len(val),)
    assert set(models.logistic_coefficients(lr).index) >= {"num__equity_negative"}


def test_boosting_industry_rates_and_fixed_trees():
    """Industry rate is smoothed toward the overall rate; an unseen division gets the overall rate;
    max_iter gives exactly that many trees (the SageMaker path, no validation set)."""
    rng = np.random.default_rng(4)
    n = 3000
    d = pd.DataFrame({k: rng.normal(size=n) for k in FEATURES if k != "caen2"})
    d["caen2"] = np.where(np.arange(n) < 2000, "47", "41")
    d["y"] = ((d.caen2 == "41") & (rng.random(n) < 0.5)).astype(int)
    rates, prior = models.industry_rates(d)
    assert rates["47"] < prior < rates["41"] < d[d.caen2 == "41"].y.mean()
    b = models.fit_boosting(d, max_iter=7, max_leaf_nodes=7, min_samples_leaf=20)
    assert b.trees == 7
    x = b.matrix(d.assign(caen2="99").head(3))
    assert (x.caen2 == prior).all() and list(x.columns) == FEATURES


def test_boosting_shap_adds_up():
    """shap's TreeExplainer on the boosting model: values + expected value = the raw score."""
    pytest.importorskip("shap")
    rng = np.random.default_rng(5)
    n = 2000
    d = pd.DataFrame({k: rng.normal(size=n) for k in FEATURES if k != "caen2"})
    d.loc[::9, "margin"] = np.nan
    d["caen2"] = rng.choice(["10", "41", "47"], n)
    d["y"] = ((d.margin.fillna(0) + d.slog_cash) > 1).astype(int)
    b = models.fit_boosting(d, max_iter=20, max_leaf_nodes=7, min_samples_leaf=20)
    v, base = models.shap_values(b, d.head(50))
    raw = b.model._raw_predict(b.matrix(d.head(50)).to_numpy())[:, 0]
    assert np.abs(v.sum(1) + base - raw).max() < 1e-9


def test_serve_round_trip(tmp_path):
    """sagemaker/serve.py on CSV written the way risk.gold writes the scoring file gives models.predict."""
    import sys
    from pathlib import Path

    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "sagemaker"))
    import joblib
    import serve

    rng = np.random.default_rng(6)
    n = 500
    d = pd.DataFrame({k: rng.normal(size=n) for k in FEATURES if k != "caen2"})
    d.loc[::4, "turnover_change"] = np.nan
    d["caen2"] = rng.choice(["01", "47", "99"], n)
    d["y"] = ((d.slog_cash + d.turnover_change.fillna(0)) > 1).astype(int)
    d.insert(0, "cui", [str(100 + i) for i in range(n)])
    b = models.fit_boosting(d, max_iter=15, max_leaf_nodes=7, min_samples_leaf=20)
    joblib.dump(b, tmp_path / "model.joblib")

    body = d[["cui"] + FEATURES].to_csv(header=False, index=False, float_format="%.17g").encode()
    m = serve.model_fn(str(tmp_path))
    text, ctype = serve.output_fn(serve.predict_fn(serve.input_fn(body, "text/csv"), m), "text/csv")
    got = pd.read_csv(pd.io.common.StringIO(text), header=None, names=["cui", "p"], dtype={"cui": str})
    assert ctype == "text/csv" and list(got.cui) == list(d.cui)
    assert np.abs(got.p.to_numpy() - models.predict(b, d)).max() < 1e-6  # output keeps 6 decimals
