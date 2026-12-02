"""
PhantomGuard Local / Baseline Evaluator (RT-01 Compatible)
----------------------------------------------------------
Evaluates Top-20 daily phantom stock-out rankings against hidden ground-truth
shelf-audit labels.

IMPORTANT:
- This is a local evaluator built to match the RT-01 specification because the
  official competition evaluate.py was not present in the workspace.
- If the official evaluate.py is added later, treat the official script as the
  source of truth.
- Ground-truth labels must NEVER be used as input features to detection models.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any
import pandas as pd


MAX_INSPECTION_BUDGET = 20


def evaluate_predictions(
    predictions_df: pd.DataFrame,
    ground_truth_df: pd.DataFrame,
    min_date: str | None = None,
    max_date: str | None = None,
    budget: int = MAX_INSPECTION_BUDGET,
) -> dict[str, Any]:
    """
    Evaluate Top-K (default K=20) predictions per store-day against ground truth.

    Handling store-days with < 20 candidates:
    - Predictions are capped at `budget` (20) per (store_id, date).
    - If a store-day has fewer than 20 predicted candidates (e.g., fewer than 20
      SKUs with recorded_stock > 0), Precision@20 for that store-day uses the
      actual number of evaluated candidates (TP / min(20, evaluated_candidates))
      and increments `store_days_under_20` for transparency.
    """
    if budget > MAX_INSPECTION_BUDGET:
        raise ValueError(f"Inspection budget cannot exceed {MAX_INSPECTION_BUDGET}.")

    if predictions_df.empty or ground_truth_df.empty:
        return {
            "status": "no_data",
            "precision_at_20": 0.0,
            "recall": 0.0,
            "f1_score": 0.0,
            "total_evaluated_store_days": 0,
            "store_days_under_20": 0,
            "total_ground_truth_rows": int(len(ground_truth_df)),
            "total_ground_truth_positives": 0,
            "true_positives": 0,
            "false_positives": 0,
            "false_negatives": 0,
            "store_wise": [],
            "sku_wise_top_errors": [],
            "false_positive_analysis": [],
            "false_negative_analysis": [],
            "daily_trend": [],
        }

    preds = predictions_df.copy()
    gt = ground_truth_df.copy()

    preds["date"] = pd.to_datetime(preds["date"]).dt.strftime("%Y-%m-%d")
    gt["date"] = pd.to_datetime(gt["date"]).dt.strftime("%Y-%m-%d")

    if min_date:
        gt = gt[gt["date"] >= min_date]
        preds = preds[preds["date"] >= min_date]
    if max_date:
        gt = gt[gt["date"] <= max_date]
        preds = preds[preds["date"] <= max_date]

    if gt.empty:
        return {
            "status": "no_eval_rows_in_range",
            "precision_at_20": 0.0,
            "recall": 0.0,
            "f1_score": 0.0,
            "total_evaluated_store_days": 0,
            "store_days_under_20": 0,
            "total_ground_truth_rows": 0,
            "total_ground_truth_positives": 0,
            "true_positives": 0,
            "false_positives": 0,
            "false_negatives": 0,
            "store_wise": [],
            "sku_wise_top_errors": [],
            "false_positive_analysis": [],
            "false_negative_analysis": [],
            "daily_trend": [],
        }

    # Sort and enforce strict Top-K budget per store-day
    sort_cols = ["store_id", "date"]
    ascending = [True, True]
    if "rank" in preds.columns:
        sort_cols.append("rank")
        ascending.append(True)
    elif "suspicion_score" in preds.columns:
        sort_cols.append("suspicion_score")
        ascending.append(False)

    preds = preds.sort_values(sort_cols, ascending=ascending)
    preds_top_k = preds.groupby(["store_id", "date"], as_index=False).head(budget).copy()
    preds_top_k["predicted_flag"] = 1

    # Merge ground truth with top-k predictions on evaluated store-days
    eval_store_days = gt[["store_id", "date"]].drop_duplicates()
    preds_eval = preds_top_k.merge(eval_store_days, on=["store_id", "date"], how="inner")

    merged = gt.merge(
        preds_eval[
            [
                col
                for col in [
                    "store_id",
                    "date",
                    "sku_id",
                    "rank",
                    "suspicion_score",
                    "consecutive_zero_days",
                    "expected_demand",
                    "recorded_stock",
                    "predicted_flag",
                ]
                if col in preds_eval.columns
            ]
        ],
        on=["store_id", "date", "sku_id"],
        how="left",
    )
    merged["predicted_flag"] = merged["predicted_flag"].fillna(0).astype(int)
    merged["is_phantom_stockout"] = merged["is_phantom_stockout"].astype(int)

    store_day_metrics = []
    store_days_under_20 = 0

    for (store_id, date_str), grp in merged.groupby(["store_id", "date"]):
        flagged = grp[grp["predicted_flag"] == 1]
        k_eval = len(flagged)
        if k_eval < budget:
            store_days_under_20 += 1

        tp = int(((grp["predicted_flag"] == 1) & (grp["is_phantom_stockout"] == 1)).sum())
        fp = int(((grp["predicted_flag"] == 1) & (grp["is_phantom_stockout"] == 0)).sum())
        fn = int(((grp["predicted_flag"] == 0) & (grp["is_phantom_stockout"] == 1)).sum())
        positives = int((grp["is_phantom_stockout"] == 1).sum())

        p_at_20 = (tp / k_eval) if k_eval > 0 else 0.0
        rec = (tp / positives) if positives > 0 else 1.0
        store_day_metrics.append(
            {
                "store_id": store_id,
                "date": date_str,
                "k_evaluated": k_eval,
                "tp": tp,
                "fp": fp,
                "fn": fn,
                "positives": positives,
                "precision_at_20": p_at_20,
                "recall": rec,
            }
        )

    sd_df = pd.DataFrame(store_day_metrics)
    total_tp = int(sd_df["tp"].sum())
    total_fp = int(sd_df["fp"].sum())
    total_fn = int(sd_df["fn"].sum())
    total_positives = int(merged["is_phantom_stockout"].sum())

    mean_p20 = float(sd_df["precision_at_20"].mean()) if len(sd_df) > 0 else 0.0
    overall_recall = float(total_tp / total_positives) if total_positives > 0 else 0.0
    f1 = (
        float(2 * mean_p20 * overall_recall / (mean_p20 + overall_recall))
        if (mean_p20 + overall_recall) > 0
        else 0.0
    )

    # Store-wise summary
    store_wise = []
    for store_id, sgrp in sd_df.groupby("store_id"):
        s_tp = int(sgrp["tp"].sum())
        s_pos = int(sgrp["positives"].sum())
        store_wise.append(
            {
                "store_id": store_id,
                "store_days": int(len(sgrp)),
                "precision_at_20": round(float(sgrp["precision_at_20"].mean()), 4),
                "recall": round(float(s_tp / s_pos) if s_pos > 0 else 0.0, 4),
                "tp": s_tp,
                "fp": int(sgrp["fp"].sum()),
                "fn": int(sgrp["fn"].sum()),
            }
        )

    # Daily trend
    daily_trend = []
    for date_str, dgrp in sd_df.groupby("date"):
        d_tp = int(dgrp["tp"].sum())
        d_pos = int(dgrp["positives"].sum())
        daily_trend.append(
            {
                "date": date_str,
                "precision_at_20": round(float(dgrp["precision_at_20"].mean()), 4),
                "recall": round(float(d_tp / d_pos) if d_pos > 0 else 0.0, 4),
                "tp": d_tp,
                "fp": int(dgrp["fp"].sum()),
                "fn": int(dgrp["fn"].sum()),
            }
        )

    # False positive & false negative analysis
    fp_rows = merged[(merged["predicted_flag"] == 1) & (merged["is_phantom_stockout"] == 0)]
    fn_rows = merged[(merged["predicted_flag"] == 0) & (merged["is_phantom_stockout"] == 1)]

    fp_analysis = []
    if len(fp_rows) > 0:
        if "underlying_scenario" in fp_rows.columns:
            for scen, grp in fp_rows.groupby("underlying_scenario"):
                fp_analysis.append(
                    {
                        "category": str(scen),
                        "count": int(len(grp)),
                        "share": round(float(len(grp) / len(fp_rows)), 4),
                    }
                )
        else:
            fp_analysis.append({"category": "unlabeled_negative", "count": int(len(fp_rows)), "share": 1.0})

    fn_analysis = []
    if len(fn_rows) > 0:
        if "underlying_scenario" in fn_rows.columns:
            for scen, grp in fn_rows.groupby("underlying_scenario"):
                fn_analysis.append(
                    {
                        "category": str(scen),
                        "count": int(len(grp)),
                        "share": round(float(len(grp) / len(fn_rows)), 4),
                    }
                )
        else:
            fn_analysis.append({"category": "missed_positive", "count": int(len(fn_rows)), "share": 1.0})

    # SKU-wise top errors
    merged["is_error"] = ((merged["predicted_flag"] != merged["is_phantom_stockout"])).astype(int)
    sku_errs = (
        merged[merged["is_error"] == 1]
        .groupby("sku_id")
        .agg(
            fp=("predicted_flag", lambda s: int(((s == 1) & (merged.loc[s.index, "is_phantom_stockout"] == 0)).sum())),
            fn=("predicted_flag", lambda s: int(((s == 0) & (merged.loc[s.index, "is_phantom_stockout"] == 1)).sum())),
            total_errors=("is_error", "sum"),
        )
        .sort_values("total_errors", ascending=False)
        .head(10)
        .reset_index()
    )

    return {
        "status": "completed",
        "precision_at_20": round(mean_p20, 4),
        "recall": round(overall_recall, 4),
        "f1_score": round(f1, 4),
        "total_evaluated_store_days": int(len(sd_df)),
        "store_days_under_20": int(store_days_under_20),
        "total_ground_truth_rows": int(len(merged)),
        "total_ground_truth_positives": total_positives,
        "true_positives": total_tp,
        "false_positives": total_fp,
        "false_negatives": total_fn,
        "store_wise": store_wise,
        "sku_wise_top_errors": sku_errs.to_dict(orient="records"),
        "false_positive_analysis": fp_analysis,
        "false_negative_analysis": fn_analysis,
        "daily_trend": daily_trend,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate PhantomGuard Top-20 predictions.")
    parser.add_argument("--predictions", type=Path, required=True, help="Path to predictions CSV.")
    parser.add_argument("--ground-truth", type=Path, required=True, help="Path to ground truth CSV.")
    parser.add_argument("--min-date", type=str, default=None)
    parser.add_argument("--max-date", type=str, default=None)
    args = parser.parse_args()

    preds = pd.read_csv(args.predictions)
    gt = pd.read_csv(args.ground_truth)
    result = evaluate_predictions(preds, gt, min_date=args.min_date, max_date=args.max_date)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
