"""
PhantomGuard Demand-Aware Phantom Stock-Out Detection Engine
------------------------------------------------------------
Implements strictly causal feature engineering and three comparable ranking
approaches for RT-01:
1. `baseline_streak`      — Transparent rule-based consecutive zero-sales baseline.
2. `statistical_demand`   — Poisson zero-sales surprise + causal weekday/promo
                            demand + slow-mover protection + stock consistency.
3. `hybrid_isoforest`     — Chronological Isolation Forest blended with the
                            statistical demand engine (trained strictly on past
                            observable features; NEVER uses hidden labels).

Important Guarantees:
- Never uses ground-truth labels as input features.
- Never uses future dates when computing features for day t.
- Returns at most 20 ranked SKUs per (store_id, date).
- Suspicion score (0-100) is a modular Suspicion Index, NOT an uncalibrated probability.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import RobustScaler

from backend.app.core.config import DAILY_INSPECTION_BUDGET


@dataclass
class DetectionConfig:
    method: str = "statistical_demand"  # baseline_streak | statistical_demand | hybrid_isoforest
    min_streak_days: int = 3
    promo_lift: float = 1.65
    slow_mover_freq_threshold: float = 0.22
    slow_mover_demand_threshold: float = 0.45
    slow_mover_penalty: float = 0.35
    train_fraction: float = 0.65
    budget: int = DAILY_INSPECTION_BUDGET

    def __post_init__(self) -> None:
        if self.budget > DAILY_INSPECTION_BUDGET:
            self.budget = DAILY_INSPECTION_BUDGET
        if self.budget < 1:
            self.budget = 1


def prepare_panel(
    sales_df: pd.DataFrame,
    inventory_df: pd.DataFrame,
    promotions_df: pd.DataFrame | None = None,
    stores_df: pd.DataFrame | None = None,
) -> pd.DataFrame:
    """Merge sales, inventory, promotions, and store master into a sorted daily panel."""
    s = sales_df.copy()
    inv = inventory_df.copy()

    s["date"] = pd.to_datetime(s["date"]).dt.strftime("%Y-%m-%d")
    inv["date"] = pd.to_datetime(inv["date"]).dt.strftime("%Y-%m-%d")
    s["store_id"] = s["store_id"].astype(str).str.strip()
    s["sku_id"] = s["sku_id"].astype(str).str.strip()
    inv["store_id"] = inv["store_id"].astype(str).str.strip()
    inv["sku_id"] = inv["sku_id"].astype(str).str.strip()

    panel = s.merge(
        inv[["date", "store_id", "sku_id", "recorded_stock"]],
        on=["date", "store_id", "sku_id"],
        how="outer",
    )
    panel["units_sold"] = pd.to_numeric(panel["units_sold"], errors="coerce").fillna(0.0)
    panel["recorded_stock"] = pd.to_numeric(panel["recorded_stock"], errors="coerce").fillna(0.0)

    # Fill static metadata per SKU if outer merge introduced gaps
    for col in ("product_name", "category", "unit_price"):
        if col in panel.columns:
            panel[col] = panel.groupby("sku_id")[col].ffill().bfill()

    # Merge promotions
    panel["on_promotion"] = 0
    panel["promo_type"] = "None"
    if promotions_df is not None and not promotions_df.empty:
        pr = promotions_df.copy()
        pr["date"] = pd.to_datetime(pr["date"]).dt.strftime("%Y-%m-%d")
        pr["sku_id"] = pr["sku_id"].astype(str).str.strip()
        pr["on_promotion"] = pd.to_numeric(pr["on_promotion"], errors="coerce").fillna(0).astype(int)
        if "promo_type" not in pr.columns:
            pr["promo_type"] = "Promotion"

        if "store_id" in pr.columns:
            pr["store_id"] = pr["store_id"].astype(str).str.strip()
            store_specific = pr[pr["store_id"] != "ALL"].drop_duplicates(subset=["date", "store_id", "sku_id"])
            global_promos = pr[pr["store_id"] == "ALL"].drop_duplicates(subset=["date", "sku_id"])

            panel = panel.merge(
                store_specific[["date", "store_id", "sku_id", "on_promotion", "promo_type"]],
                on=["date", "store_id", "sku_id"],
                how="left",
                suffixes=("", "_sp"),
            )
            panel["on_promotion"] = panel["on_promotion_sp"].fillna(panel["on_promotion"]).astype(int)
            panel["promo_type"] = panel["promo_type_sp"].fillna(panel["promo_type"])
            panel = panel.drop(columns=[c for c in ("on_promotion_sp", "promo_type_sp") if c in panel.columns])

            if not global_promos.empty:
                panel = panel.merge(
                    global_promos[["date", "sku_id", "on_promotion", "promo_type"]],
                    on=["date", "sku_id"],
                    how="left",
                    suffixes=("", "_gl"),
                )
                panel["on_promotion"] = np.maximum(
                    panel["on_promotion"],
                    panel["on_promotion_gl"].fillna(0).astype(int),
                )
                mask_gl = (panel["promo_type"] == "None") & panel["promo_type_gl"].notna()
                panel.loc[mask_gl, "promo_type"] = panel.loc[mask_gl, "promo_type_gl"]
                panel = panel.drop(columns=[c for c in ("on_promotion_gl", "promo_type_gl") if c in panel.columns])
        else:
            pr_dedup = pr.drop_duplicates(subset=["date", "sku_id"])
            panel = panel.merge(
                pr_dedup[["date", "sku_id", "on_promotion", "promo_type"]],
                on=["date", "sku_id"],
                how="left",
                suffixes=("", "_pr"),
            )
            panel["on_promotion"] = panel["on_promotion_pr"].fillna(panel["on_promotion"]).astype(int)
            panel["promo_type"] = panel["promo_type_pr"].fillna(panel["promo_type"])
            panel = panel.drop(columns=[c for c in ("on_promotion_pr", "promo_type_pr") if c in panel.columns])

    # Merge store metadata
    if stores_df is not None and not stores_df.empty:
        st = stores_df.copy()
        st["store_id"] = st["store_id"].astype(str).str.strip()
        keep_cols = [c for c in ["store_id", "store_name", "store_size", "store_format", "city_tier"] if c in st.columns]
        panel = panel.merge(st[keep_cols].drop_duplicates(subset=["store_id"]), on="store_id", how="left")

    panel["date_dt"] = pd.to_datetime(panel["date"])
    panel = panel.sort_values(["store_id", "sku_id", "date_dt"]).reset_index(drop=True)
    return panel


def compute_causal_features(panel: pd.DataFrame, config: DetectionConfig) -> pd.DataFrame:
    """
    Compute strictly causal demand, streak, and inventory-consistency features.
    For row t, only information from days <= t (and demand history strictly < t)
    is used to guarantee zero future data leakage.
    """
    df = panel.copy()
    grp_cols = ["store_id", "sku_id"]

    df["weekday"] = df["date_dt"].dt.weekday

    # 1. Consecutive zero-sales streak with positive recorded stock
    is_zero_pos = (df["units_sold"] == 0) & (df["recorded_stock"] > 0)
    df["is_zero_pos_stock"] = is_zero_pos.astype(int)

    # Group breaks whenever store_id, sku_id changes OR is_zero_pos becomes False
    pair_change = (df["store_id"] != df["store_id"].shift(1)) | (df["sku_id"] != df["sku_id"].shift(1))
    streak_break = (~is_zero_pos) | pair_change
    streak_group = streak_break.cumsum()
    df["consecutive_zero_days"] = df["is_zero_pos_stock"].groupby(streak_group).cumsum()

    # 2. Static (frozen) positive stock days during zero-sales streak
    prev_stock = df.groupby(grp_cols)["recorded_stock"].shift(1)
    is_frozen = is_zero_pos & (df["recorded_stock"] == prev_stock)
    frozen_break = (~is_frozen) | pair_change
    frozen_group = frozen_break.cumsum()
    df["static_stock_days"] = is_frozen.astype(int).groupby(frozen_group).cumsum()

    # 3. Causal baseline demand (EWMA shifted by 1 day, discounting prior true stockout days)
    # Using prior recorded_stock > 0 days prevents true stockouts from pulling expected demand down.
    df["_prior_in_stock_sales"] = df["units_sold"].where(df["recorded_stock"] > 0, np.nan)
    df["_shifted_in_stock"] = df.groupby(grp_cols)["_prior_in_stock_sales"].shift(1)
    ewma_demand = (
        df.groupby(grp_cols, sort=False)["_shifted_in_stock"]
        .ewm(span=21, min_periods=1, ignore_na=True)
        .mean()
        .reset_index(level=[0, 1], drop=True)
    )
    # Fallback expanding mean of all shifted sales if SKU had zero-stock early on
    df["_shifted_units"] = df.groupby(grp_cols, sort=False)["units_sold"].shift(1)
    fallback_mean = (
        df.groupby(grp_cols, sort=False)["_shifted_units"]
        .expanding(min_periods=1)
        .mean()
        .reset_index(level=[0, 1], drop=True)
    )
    df["base_demand_est"] = ewma_demand.fillna(fallback_mean).fillna(0.0).clip(lower=0.0)

    # 4. Causal 28-day selling frequency (fraction of prior 28 days with units_sold > 0)
    df["_shifted_sold_pos"] = df.groupby(grp_cols, sort=False)["units_sold"].shift(1).gt(0).astype(float)
    df["selling_frequency_28d"] = (
        df.groupby(grp_cols, sort=False)["_shifted_sold_pos"]
        .rolling(window=28, min_periods=1)
        .mean()
        .reset_index(level=[0, 1], drop=True)
        .fillna(0.0)
    )

    # 5. Causal days since last positive sale
    last_sale_idx = np.where(df["units_sold"] > 0, np.arange(len(df)), np.nan)
    df["_last_sale_idx"] = pd.Series(last_sale_idx, index=df.index).groupby([df["store_id"], df["sku_id"]], sort=False).ffill()
    df["_pair_start_idx"] = df.groupby(grp_cols, sort=False).cumcount()
    df["days_since_last_sale"] = np.where(
        df["_last_sale_idx"].notna(),
        np.arange(len(df)) - df["_last_sale_idx"],
        df["_pair_start_idx"] + 1,
    )
    df["days_since_last_sale"] = np.where(df["units_sold"] > 0, 0, df["days_since_last_sale"]).astype(int)

    # 6. Causal weekday seasonality factor (shrunk toward 1.0)
    wd_cum_sum = df.groupby(["store_id", "sku_id", "weekday"], sort=False)["_shifted_units"].cumsum().fillna(0.0)
    wd_cum_cnt = df.groupby(["store_id", "sku_id", "weekday"], sort=False)["_shifted_units"].cumcount()
    wd_mean = np.where(wd_cum_cnt > 0, wd_cum_sum / wd_cum_cnt, df["base_demand_est"])
    # Smooth shrinkage with k=6 pseudo-observations
    shrink_k = 6.0
    smoothed_wd_mean = (wd_cum_cnt * wd_mean + shrink_k * df["base_demand_est"]) / (wd_cum_cnt + shrink_k)
    raw_wd_factor = np.where(df["base_demand_est"] > 0.05, smoothed_wd_mean / np.maximum(df["base_demand_est"], 0.05), 1.0)
    df["weekday_factor"] = np.clip(raw_wd_factor, 0.65, 1.55)

    # 7. Promotion-aware expected daily demand
    promo_mult = np.where(df["on_promotion"] == 1, config.promo_lift, 1.0)
    df["expected_demand"] = np.maximum(0.02, df["base_demand_est"] * df["weekday_factor"] * promo_mult)

    # 8. Slow-mover indicator (protects naturally low-velocity SKUs)
    df["is_slow_mover"] = (
        (df["selling_frequency_28d"] < config.slow_mover_freq_threshold)
        & (df["base_demand_est"] < config.slow_mover_demand_threshold)
    )

    # 9. Cumulative Poisson zero-sales surprise across the active streak
    # Sum of expected_demand(t) over consecutive days where units_sold == 0 & recorded_stock > 0
    df["_expected_in_streak"] = np.where(is_zero_pos, df["expected_demand"], 0.0)
    df["poisson_surprise"] = df["_expected_in_streak"].groupby(streak_group).cumsum()

    # 10. Promo days inside the active streak
    df["_promo_in_streak"] = np.where(is_zero_pos & (df["on_promotion"] == 1), 1, 0)
    df["promo_days_in_streak"] = df["_promo_in_streak"].groupby(streak_group).cumsum()

    # 11. Stock-to-demand buffer ratio
    df["stock_demand_ratio"] = df["recorded_stock"] / np.maximum(df["expected_demand"], 0.20)

    # Drop temporary work columns
    drop_cols = [c for c in df.columns if c.startswith("_")]
    df = df.drop(columns=drop_cols)
    return df


def _score_baseline(eligible: pd.DataFrame, config: DetectionConfig) -> np.ndarray:
    """Simple transparent baseline: consecutive zero-sales days >= threshold."""
    streak = eligible["consecutive_zero_days"].to_numpy(dtype=float)
    stock = eligible["recorded_stock"].to_numpy(dtype=float)
    meets = streak >= config.min_streak_days
    raw = np.where(
        meets,
        40.0 + np.minimum(streak, 10.0) * 5.0 + np.minimum(stock, 20.0) * 0.5,
        streak * 8.0 + np.minimum(stock, 10.0) * 0.3,
    )
    return np.clip(raw, 0.0, 100.0)


def _score_statistical(eligible: pd.DataFrame, config: DetectionConfig) -> np.ndarray:
    """
    Demand-aware Poisson surprise score with:
    - Cumulative zero-sales surprise (sum of expected demand over streak)
    - Consecutive-day confirmation factor
    - Frozen-inventory consistency boost
    - Promotion-context boost
    - Slow-mover dampening protection
    """
    surprise = eligible["poisson_surprise"].to_numpy(dtype=float)
    streak = eligible["consecutive_zero_days"].to_numpy(dtype=float)
    static_days = eligible["static_stock_days"].to_numpy(dtype=float)
    promo_in_streak = eligible["promo_days_in_streak"].to_numpy(dtype=float)
    is_promo_today = eligible["on_promotion"].to_numpy(dtype=float)
    is_slow = eligible["is_slow_mover"].to_numpy(dtype=bool)
    base_demand = eligible["base_demand_est"].to_numpy(dtype=float)
    sell_freq = eligible["selling_frequency_28d"].to_numpy(dtype=float)

    # Streak confirmation factor: strongly favors >= min_streak_days, dampens 1-day random zeros
    streak_factor = np.where(
        streak >= config.min_streak_days,
        1.0 + 0.06 * np.minimum(streak - config.min_streak_days, 7.0),
        np.where(streak == 2, 0.55, 0.20),
    )

    # Frozen stock consistency boost (up to +18%)
    consistency_boost = 1.0 + 0.18 * np.minimum(static_days, 5.0) / 5.0

    # Promotion amplification when a normally active SKU misses sales during promo
    promo_boost = np.where(
        (is_promo_today > 0) | (promo_in_streak > 0),
        np.where(base_demand >= 0.5, 1.18, 1.05),
        1.0,
    )

    # Slow-mover protection: avoid crowding top-20 with naturally rare sellers
    slow_factor = np.where(is_slow & (streak < max(6, config.min_streak_days + 3)), config.slow_mover_penalty, 1.0)

    # Regular-seller reliability boost
    freq_factor = 0.70 + 0.45 * sell_freq

    effective_signal = surprise * streak_factor * consistency_boost * promo_boost * slow_factor * freq_factor

    # Smooth saturation into 0-100 Suspicion Index (NOT a probability)
    score = 100.0 * (1.0 - np.exp(-effective_signal / 5.5))
    return np.round(np.clip(score, 0.0, 99.9), 2)


def _score_hybrid_isoforest(
    eligible: pd.DataFrame,
    stat_scores: np.ndarray,
    config: DetectionConfig,
) -> np.ndarray:
    """
    Fit IsolationForest strictly on the chronological training dates using ONLY
    observable causal features (never ground truth), then blend with statistical score.
    """
    if len(eligible) < 50:
        return stat_scores

    feature_cols = [
        "consecutive_zero_days",
        "static_stock_days",
        "expected_demand",
        "selling_frequency_28d",
        "poisson_surprise",
        "recorded_stock",
        "on_promotion",
        "stock_demand_ratio",
    ]
    X = eligible[feature_cols].fillna(0.0).to_numpy(dtype=float)

    unique_dates = np.sort(eligible["date"].unique())
    split_idx = max(1, int(len(unique_dates) * config.train_fraction))
    cutoff_date = unique_dates[min(split_idx - 1, len(unique_dates) - 1)]
    train_mask = (eligible["date"] <= cutoff_date).to_numpy()
    if train_mask.sum() < 30:
        train_mask = np.ones(len(eligible), dtype=bool)

    scaler = RobustScaler()
    X_train = scaler.fit_transform(X[train_mask])
    X_all = scaler.transform(X)

    iso = IsolationForest(
        n_estimators=120,
        contamination=0.06,
        random_state=42,
        n_jobs=1,
    )
    iso.fit(X_train)

    # decision_function: negative = more anomalous
    raw_anomaly = -iso.decision_function(X_all)
    q_low, q_high = np.percentile(raw_anomaly, [5, 99])
    denom = max(q_high - q_low, 1e-6)
    iso_score = np.clip((raw_anomaly - q_low) / denom * 100.0, 0.0, 100.0)

    blended = 0.78 * stat_scores + 0.22 * iso_score
    return np.round(np.clip(blended, 0.0, 99.9), 2)


def _classify_signal_hypothesis(row: pd.Series) -> str:
    """
    Optional Stretch Feature (Section 13):
    Signal-based hypothesis ONLY — never claimed as confirmed physical cause
    and never alters the Top-20 ranking.
    """
    if row["days_since_last_sale"] >= 21 and row["selling_frequency_28d"] < 0.15:
        return "Possible Delisted / Discontinued Item"
    if row["base_demand_est"] >= 1.5 and row["recorded_stock"] <= 4 and row["consecutive_zero_days"] >= 4:
        return "Possible Misplaced / Wrong-Shelf Item"
    return "Possible Phantom Stock-Out"


def _format_explanation(
    recorded_stock: float,
    consecutive_zero_days: float,
    static_stock_days: float,
    expected_demand: float,
    selling_frequency_28d: float,
    on_promotion: int,
    promo_type: str,
    is_slow_mover: bool,
) -> str:
    stock = int(round(recorded_stock))
    streak = int(consecutive_zero_days)
    static_days = int(static_stock_days)
    expected = float(expected_demand)
    freq_pct = int(round(float(selling_frequency_28d) * 100))

    stock_note = (
        f"Recorded stock is {stock} units (unchanged for {static_days} day{'s' if static_days != 1 else ''})"
        if static_days >= 2
        else f"Recorded stock is {stock} units"
    )
    streak_note = f"sales have remained at 0 for {streak} consecutive day{'s' if streak != 1 else ''}"
    demand_note = f"This SKU normally averages ~{expected:.1f} units/day ({freq_pct}% selling-day frequency)"

    extras = []
    if int(on_promotion) == 1:
        promo_label = promo_type if promo_type and promo_type != "None" else "active promotion"
        extras.append(f"active promotion ({promo_label}) increases expected demand")
    if bool(is_slow_mover):
        extras.append("slow-mover dampening applied due to historically sparse sales")

    extra_str = f"; {'; '.join(extras)}" if extras else ""
    return f"{stock_note}, while {streak_note}. {demand_note}{extra_str}."


def _build_explanation(row: pd.Series) -> str:
    return _format_explanation(
        row["recorded_stock"],
        row["consecutive_zero_days"],
        row["static_stock_days"],
        row["expected_demand"],
        row["selling_frequency_28d"],
        int(row.get("on_promotion", 0)),
        str(row.get("promo_type", "None")),
        bool(row.get("is_slow_mover", False)),
    )


def _priority_level(score: float) -> str:
    if score >= 70.0:
        return "High"
    if score >= 45.0:
        return "Medium"
    return "Low"


def run_detection(
    panel: pd.DataFrame,
    config: DetectionConfig | None = None,
    features_df: pd.DataFrame | None = None,
) -> pd.DataFrame:
    """
    Score eligible SKU-store-days (recorded_stock > 0 & consecutive_zero_days >= 1)
    and return the strict Top-20 ranked list per (store_id, date).
    """
    cfg = config or DetectionConfig()
    feat = features_df.copy() if features_df is not None else compute_causal_features(panel, cfg)

    eligible_mask = (feat["recorded_stock"] > 0) & (feat["consecutive_zero_days"] >= 1)
    eligible = feat[eligible_mask].copy()

    if eligible.empty:
        return pd.DataFrame()

    if cfg.method == "baseline_streak":
        scores = _score_baseline(eligible, cfg)
    elif cfg.method == "statistical_demand":
        scores = _score_statistical(eligible, cfg)
    elif cfg.method == "hybrid_isoforest":
        stat_scores = _score_statistical(eligible, cfg)
        scores = _score_hybrid_isoforest(eligible, stat_scores, cfg)
    else:
        raise ValueError(f"Unknown detection method: {cfg.method}")

    eligible["suspicion_score"] = scores

    # Deterministic ranking per (store_id, date)
    eligible = eligible.sort_values(
        ["store_id", "date", "suspicion_score", "poisson_surprise", "expected_demand", "recorded_stock", "sku_id"],
        ascending=[True, True, False, False, False, False, True],
    )

    top_k = eligible.groupby(["store_id", "date"], as_index=False).head(cfg.budget).copy()
    top_k["rank"] = top_k.groupby(["store_id", "date"]).cumcount() + 1
    top_k["priority_level"] = np.select(
        [top_k["suspicion_score"] >= 70.0, top_k["suspicion_score"] >= 45.0],
        ["High", "Medium"],
        default="Low",
    )
    top_k["signal_hypothesis"] = np.select(
        [
            (top_k["days_since_last_sale"] >= 21) & (top_k["selling_frequency_28d"] < 0.15),
            (top_k["base_demand_est"] >= 1.5) & (top_k["recorded_stock"] <= 4) & (top_k["consecutive_zero_days"] >= 4),
        ],
        [
            "Possible Delisted / Discontinued Item",
            "Possible Misplaced / Wrong-Shelf Item",
        ],
        default="Possible Phantom Stock-Out",
    )
    top_k["explanation"] = [
        _format_explanation(stock, streak, static_d, exp_d, freq, promo, ptype, slow)
        for stock, streak, static_d, exp_d, freq, promo, ptype, slow in zip(
            top_k["recorded_stock"].to_numpy(),
            top_k["consecutive_zero_days"].to_numpy(),
            top_k["static_stock_days"].to_numpy(),
            top_k["expected_demand"].to_numpy(),
            top_k["selling_frequency_28d"].to_numpy(),
            top_k["on_promotion"].to_numpy(),
            top_k["promo_type"].to_numpy(),
            top_k["is_slow_mover"].to_numpy(),
        )
    ]

    keep_cols = [
        c
        for c in [
            "date",
            "store_id",
            "store_name",
            "store_format",
            "store_size",
            "city_tier",
            "sku_id",
            "product_name",
            "category",
            "rank",
            "recorded_stock",
            "units_sold",
            "unit_price",
            "consecutive_zero_days",
            "static_stock_days",
            "expected_demand",
            "base_demand_est",
            "selling_frequency_28d",
            "days_since_last_sale",
            "poisson_surprise",
            "on_promotion",
            "promo_type",
            "is_slow_mover",
            "suspicion_score",
            "priority_level",
            "signal_hypothesis",
            "explanation",
        ]
        if c in top_k.columns
    ]
    return top_k[keep_cols].reset_index(drop=True)
