"""
Evaluation & Model Comparison Service
-------------------------------------
Runs chronological validation (train/validation split) across candidate detection
approaches using evaluation/evaluate.py as the single source of truth.
"""

from __future__ import annotations

from typing import Any
import pandas as pd

from backend.app.services.detection import DetectionConfig, compute_causal_features, run_detection
from evaluation.evaluate import evaluate_predictions


def run_chronological_evaluation(
    panel: pd.DataFrame,
    ground_truth_df: pd.DataFrame,
    min_streak_days: int = 3,
    train_fraction: float = 0.65,
) -> dict[str, Any]:
    """
    Compare baseline_streak, statistical_demand, and hybrid_isoforest on the
    chronological validation window (final 1 - train_fraction of dates).
    Also tests streak threshold tuning (N = 2, 3, 4, 5) for statistical_demand.
    """
    if panel.empty or ground_truth_df.empty:
        return {
            "status": "not_performed",
            "reason": "Both panel data and ground-truth labels are required to run evaluation.",
        }

    unique_dates = sorted(panel["date"].unique())
    split_idx = max(1, int(len(unique_dates) * train_fraction))
    cutoff_date = unique_dates[min(split_idx - 1, len(unique_dates) - 1)]
    val_start_date = unique_dates[min(split_idx, len(unique_dates) - 1)]

    # Precompute causal features once
    base_cfg = DetectionConfig(min_streak_days=min_streak_days, train_fraction=train_fraction)
    features_df = compute_causal_features(panel, base_cfg)

    methods = [
        ("baseline_streak", "Rule-Based Baseline (Consecutive Zeros)"),
        ("statistical_demand", "Demand-Aware Poisson Statistical"),
        ("hybrid_isoforest", "Hybrid Statistical + Isolation Forest"),
    ]

    comparison = []
    detailed_reports: dict[str, Any] = {}

    for method_key, label in methods:
        cfg = DetectionConfig(
            method=method_key,
            min_streak_days=min_streak_days,
            train_fraction=train_fraction,
        )
        preds = run_detection(panel, config=cfg, features_df=features_df)
        eval_res = evaluate_predictions(preds, ground_truth_df, min_date=val_start_date)
        detailed_reports[method_key] = eval_res
        comparison.append(
            {
                "method": method_key,
                "label": label,
                "precision_at_20": eval_res["precision_at_20"],
                "recall": eval_res["recall"],
                "f1_score": eval_res["f1_score"],
                "true_positives": eval_res["true_positives"],
                "false_positives": eval_res["false_positives"],
                "false_negatives": eval_res["false_negatives"],
                "evaluated_store_days": eval_res["total_evaluated_store_days"],
            }
        )

    # Threshold tuning over N in [2, 3, 4, 5] on statistical_demand
    threshold_tuning = []
    for n_days in (2, 3, 4, 5):
        cfg_n = DetectionConfig(
            method="statistical_demand",
            min_streak_days=n_days,
            train_fraction=train_fraction,
        )
        preds_n = run_detection(panel, config=cfg_n, features_df=features_df)
        eval_n = evaluate_predictions(preds_n, ground_truth_df, min_date=val_start_date)
        threshold_tuning.append(
            {
                "min_streak_days": n_days,
                "precision_at_20": eval_n["precision_at_20"],
                "recall": eval_n["recall"],
                "f1_score": eval_n["f1_score"],
            }
        )

    # Select best improved model by Precision@20, tie-broken by Recall
    improved_candidates = [c for c in comparison if c["method"] != "baseline_streak"]
    best_improved = max(improved_candidates, key=lambda c: (c["precision_at_20"], c["recall"]))
    baseline_summary = comparison[0]

    return {
        "status": "completed",
        "train_cutoff_date": cutoff_date,
        "validation_start_date": val_start_date,
        "validation_end_date": unique_dates[-1],
        "min_streak_days": min_streak_days,
        "baseline": baseline_summary,
        "best_model": best_improved,
        "model_comparison": comparison,
        "threshold_tuning": threshold_tuning,
        "baseline_details": detailed_reports["baseline_streak"],
        "best_model_details": detailed_reports[best_improved["method"]],
    }
