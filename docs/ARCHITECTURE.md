# PhantomGuard System Architecture (ZENITH'2k26 · RT-01)

## Overview

PhantomGuard is a full-stack retail analytics application designed to identify **phantom stock-outs** (SKUs with positive system-recorded stock and anomalous zero sales) and generate an explainable, ranked **Top-20 Daily Inspection Queue** per store-day.

## Architecture Diagram

```
[ React + Vite + TypeScript UI ]
   │  (Login, Overview, Top-20 Queue, SKU Investigation, Upload, Evaluation, Settings)
   ▼  HTTP / JSON (/api/*)
[ FastAPI Backend ]
   ├── api/routes.py          -> REST endpoints & Swagger (/docs)
   ├── services/validation.py -> Strict CSV schema, missing/duplicate/invalid-date checks
   ├── services/detection.py  -> Strictly causal features + 3 scoring engines + Top-20 ranking
   ├── services/evaluation_service.py -> Chronological train/val evaluation & threshold tuning
   ├── services/workspace.py  -> Panel management, Opportunity-at-Risk, CSV export
   └── core/database.py       -> SQLite metadata, settings, and evaluation run history
   │
   ▼
[ evaluation/evaluate.py ]    -> Official-compatible Precision@20 & Recall evaluator
```

## Key Design Decisions

1. **Strictly Causal Feature Engineering**:
   Every feature for `(store_id, sku_id, date = t)` uses only past sales/inventory (`< t`) plus today's observable inventory and promotion flag. Hidden ground-truth labels are strictly isolated to `evaluation/evaluate.py`.
2. **Poisson Zero-Sales Surprise Engine**:
   Instead of raw zero-day counts that over-flag slow movers, PhantomGuard accumulates expected demand ($\lambda_t$) over consecutive zero-sale days while `recorded_stock > 0`, incorporating weekday seasonality, promotion lift, frozen-stock consistency, and slow-mover dampening.
3. **Budget Enforcement**:
   The `20` SKU/store-day inspection cap is enforced in both `run_detection`, `get_priority_queue`, and `evaluate.py`.
4. **Honest Metrics & Revenue Disclaimers**:
   - The `0–100` Suspicion Score is a modular anomaly index, never labeled as a probability.
   - Sample dataset results are clearly labeled as demonstration data.
   - Annual sales opportunity at risk displays transparent arithmetic and distinguishes estimated risk from confirmed recovered revenue.
