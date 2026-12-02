# PhantomGuard Evaluation

`evaluate.py` implements an RT-01 compatible local evaluator calculating:
- **Precision@20** per audited store-day (`TP_in_top_20 / min(20, evaluated_candidates)`).
- **Recall** on hidden ground-truth shelf-audit labels (`TP_in_top_20 / total_positives`).
- Store-wise, SKU-wise, daily trend, and False-Positive / False-Negative diagnostics.

> **Note**: Because the official competition `evaluate.py` was not included in the workspace, this script serves as the local baseline evaluator. When the official script is provided, place it here and treat it as the source of truth.
