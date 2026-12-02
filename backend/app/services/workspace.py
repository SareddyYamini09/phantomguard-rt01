"""
PhantomGuard Workspace & Analytics Service
------------------------------------------
Manages active datasets (either user-uploaded CSVs or the clearly labelled
sample demonstration dataset), runs the detection engine, persists metadata
in SQLite, and serves Overview, Queue, SKU Investigation, Opportunity-at-Risk,
Export, and Evaluation views.
"""

from __future__ import annotations

import io
from pathlib import Path
from typing import Any
import pandas as pd

from backend.app.core.config import DAILY_INSPECTION_BUDGET, settings
from backend.app.core.database import (
    clear_dataset_registry,
    get_dataset_registry,
    get_latest_evaluation_run,
    init_db,
    load_setting,
    save_detection_run,
    save_evaluation_run,
    save_priority_queue_results,
    save_setting,
    upsert_dataset_record,
)
from backend.app.services.detection import DetectionConfig, compute_causal_features, prepare_panel, run_detection
from backend.app.services.evaluation_service import run_chronological_evaluation
from backend.app.services.validation import deduplicate_dataset, parse_csv_bytes, validate_dataframe


class PhantomGuardWorkspace:
    def __init__(self) -> None:
        init_db()
        settings.runtime_dir.mkdir(parents=True, exist_ok=True)
        self.datasets: dict[str, pd.DataFrame] = {}
        self.validation_reports: dict[str, dict[str, Any]] = {}
        self.is_sample_data: bool = False
        self.panel_df: pd.DataFrame = pd.DataFrame()
        self.features_df: pd.DataFrame = pd.DataFrame()
        self.ranked_df: pd.DataFrame = pd.DataFrame()
        self.processing_status: str = "idle"
        self.last_error: str | None = None

    def get_config(self) -> DetectionConfig:
        saved = load_setting("detection_config", default={})
        return DetectionConfig(
            method=saved.get("detection_method", "statistical_demand"),
            min_streak_days=int(saved.get("min_streak_days", 3)),
            promo_lift=float(saved.get("promo_lift", 1.65)),
            slow_mover_penalty=float(saved.get("slow_mover_penalty", 0.35)),
            budget=DAILY_INSPECTION_BUDGET,
        )

    def get_ui_settings(self) -> dict[str, Any]:
        saved = load_setting("detection_config", default={})
        available_stores = self.get_available_stores()
        available_dates = self.get_available_dates()

        default_store = saved.get("default_store_id")
        if default_store not in [s["store_id"] for s in available_stores]:
            default_store = available_stores[0]["store_id"] if available_stores else None

        default_date = saved.get("default_date")
        if default_date not in available_dates:
            default_date = available_dates[-1] if available_dates else None

        return {
            "default_store_id": default_store,
            "default_date": default_date,
            "detection_method": saved.get("detection_method", "statistical_demand"),
            "min_streak_days": int(saved.get("min_streak_days", 3)),
            "promo_lift": float(saved.get("promo_lift", 1.65)),
            "slow_mover_penalty": float(saved.get("slow_mover_penalty", 0.35)),
            "inspection_budget": DAILY_INSPECTION_BUDGET,
            "is_sample_data": self.is_sample_data,
        }

    def update_settings(self, updates: dict[str, Any]) -> dict[str, Any]:
        current = load_setting("detection_config", default={})
        for k, v in updates.items():
            if v is not None:
                current[k] = v
        save_setting("detection_config", current)

        # Re-run detection if model parameters changed and panel is loaded
        if any(k in updates and updates[k] is not None for k in ("detection_method", "min_streak_days", "promo_lift", "slow_mover_penalty")):
            if not self.panel_df.empty:
                self.run_pipeline()
        return self.get_ui_settings()

    def load_sample_dataset(self) -> dict[str, Any]:
        d_dir = settings.datasets_dir
        mapping = {
            "sales": d_dir / "sample_sales.csv",
            "inventory": d_dir / "sample_inventory.csv",
            "promotions": d_dir / "sample_promotions.csv",
            "stores": d_dir / "sample_stores.csv",
            "ground_truth": d_dir / "sample_ground_truth.csv",
        }
        missing = [k for k, p in mapping.items() if k in ("sales", "inventory") and not p.exists()]
        if missing:
            raise FileNotFoundError(f"Sample dataset files missing: {', '.join(missing)}")

        clear_dataset_registry()
        self.datasets = {}
        self.validation_reports = {}
        self.is_sample_data = True

        for dtype, path in mapping.items():
            if path.exists():
                raw = path.read_bytes()
                df = parse_csv_bytes(raw)
                report, clean_df = validate_dataframe(df, dtype)
                self.validation_reports[dtype] = report.to_dict()
                if report.valid:
                    deduped = deduplicate_dataset(clean_df, dtype)
                    self.datasets[dtype] = deduped
                    upsert_dataset_record(dtype, path.name, len(deduped), True, report.to_dict())

        self.run_pipeline()
        return self.get_dataset_status()

    def upload_csv(self, dataset_type: str, filename: str, raw_bytes: bytes) -> dict[str, Any]:
        df = parse_csv_bytes(raw_bytes)
        report, clean_df = validate_dataframe(df, dataset_type)
        self.validation_reports[dataset_type] = report.to_dict()

        if not report.valid:
            return {
                "accepted": False,
                "is_sample_data": self.is_sample_data,
                "report": report.to_dict(),
            }

        # Switching from sample mode to user-uploaded data when core tables are uploaded
        if self.is_sample_data and dataset_type in ("sales", "inventory"):
            # Keep previously uploaded non-sample tables, drop stale sample tables of other types
            for k in list(self.datasets.keys()):
                # Clear sample ground_truth so sample metrics are never mixed with real uploads
                if k == "ground_truth":
                    self.datasets.pop(k, None)
            self.is_sample_data = False

        deduped = deduplicate_dataset(clean_df, dataset_type)
        self.datasets[dataset_type] = deduped
        upsert_dataset_record(dataset_type, filename, len(deduped), self.is_sample_data, report.to_dict())

        # Persist uploaded CSV cleanly to runtime directory
        settings.runtime_dir.mkdir(parents=True, exist_ok=True)
        runtime_csv = settings.runtime_dir / f"uploaded_{dataset_type}.csv"
        deduped.to_csv(runtime_csv, index=False)

        auto_processed = False
        if "sales" in self.datasets and "inventory" in self.datasets:
            self.run_pipeline()
            auto_processed = True

        return {
            "accepted": True,
            "auto_processed": auto_processed,
            "is_sample_data": self.is_sample_data,
            "report": report.to_dict(),
        }

    def run_pipeline(self, override_cfg: DetectionConfig | None = None) -> dict[str, Any]:
        if "sales" not in self.datasets or "inventory" not in self.datasets:
            raise ValueError("Both 'sales' and 'inventory' datasets are required before running detection.")

        self.processing_status = "processing"
        try:
            cfg = override_cfg or self.get_config()
            self.panel_df = prepare_panel(
                sales_df=self.datasets["sales"],
                inventory_df=self.datasets["inventory"],
                promotions_df=self.datasets.get("promotions"),
                stores_df=self.datasets.get("stores"),
            )
            self.features_df = compute_causal_features(self.panel_df, cfg)
            self.ranked_df = run_detection(self.panel_df, config=cfg, features_df=self.features_df)
            self.processing_status = "completed"
            self.last_error = None
            save_detection_run(
                method=cfg.method,
                min_streak_days=cfg.min_streak_days,
                total_rows_analyzed=int(len(self.panel_df)),
                total_flagged_rows=int(len(self.ranked_df)),
                is_sample=self.is_sample_data,
            )
            if not self.ranked_df.empty:
                latest_date = self.ranked_df["date"].max()
                latest_rows = self.ranked_df[self.ranked_df["date"] == latest_date].to_dict(orient="records")
                save_priority_queue_results(latest_rows)
        except Exception as exc:
            self.processing_status = "error"
            self.last_error = str(exc)
            raise

        return {
            "status": self.processing_status,
            "method": cfg.method,
            "rows_analyzed": int(len(self.panel_df)),
            "ranked_rows": int(len(self.ranked_df)),
            "is_sample_data": self.is_sample_data,
        }

    def ensure_initialized(self) -> None:
        if self.panel_df.empty and not self.datasets:
            # Auto-load clearly labelled sample data on initial startup if present
            if (settings.datasets_dir / "sample_sales.csv").exists():
                self.load_sample_dataset()

    def get_dataset_status(self) -> dict[str, Any]:
        registry = get_dataset_registry()
        return {
            "is_sample_data": self.is_sample_data,
            "processing_status": self.processing_status,
            "last_error": self.last_error,
            "loaded_datasets": registry,
            "ready_for_detection": ("sales" in self.datasets and "inventory" in self.datasets),
            "has_ground_truth": ("ground_truth" in self.datasets),
            "total_panel_rows": int(len(self.panel_df)),
        }

    def get_available_stores(self, allowed_stores: list[str] | None = None) -> list[dict[str, Any]]:
        if self.panel_df.empty:
            return []
        cols = [c for c in ["store_id", "store_name", "store_format", "store_size", "city_tier"] if c in self.panel_df.columns]
        stores = self.panel_df[cols].drop_duplicates(subset=["store_id"]).sort_values("store_id")
        if allowed_stores is not None:
            stores = stores[stores["store_id"].isin(allowed_stores)]
        return stores.fillna("").to_dict(orient="records")

    def get_available_dates(self) -> list[str]:
        if self.panel_df.empty:
            return []
        return sorted(self.panel_df["date"].unique().tolist())

    def get_overview(
        self,
        store_id: str | None = None,
        date_str: str | None = None,
        allowed_stores: list[str] | None = None,
    ) -> dict[str, Any]:
        self.ensure_initialized()
        if self.panel_df.empty:
            return {
                "is_sample_data": self.is_sample_data,
                "processing_status": self.processing_status,
                "summary": {
                    "total_stores": 0,
                    "total_skus": 0,
                    "skus_analyzed": 0,
                    "suspicious_skus_detected": 0,
                    "high_priority_count": 0,
                    "daily_inspection_capacity": DAILY_INSPECTION_BUDGET,
                },
                "daily_trend": [],
                "store_distribution": [],
                "recent_high_priority": [],
                "opportunity_at_risk": self._compute_opportunity_at_risk(pd.DataFrame(), store_id, date_str),
                "selected_store_id": store_id,
                "selected_date": date_str,
            }

        dates = self.get_available_dates()
        target_date = date_str if date_str in dates else dates[-1]
        stores = self.get_available_stores(allowed_stores=allowed_stores)
        store_ids = [s["store_id"] for s in stores]

        if allowed_stores is not None and len(store_ids) == 1:
            selected_store = store_ids[0]
        else:
            selected_store = store_id if (store_id in store_ids or store_id == "ALL") else "ALL"

        scope_store_ids = store_ids if selected_store == "ALL" else [selected_store]

        day_panel = self.panel_df[
            (self.panel_df["date"] == target_date) & (self.panel_df["store_id"].isin(scope_store_ids))
        ]

        day_ranked = (
            self.ranked_df[
                (self.ranked_df["date"] == target_date) & (self.ranked_df["store_id"].isin(scope_store_ids))
            ]
            if not self.ranked_df.empty
            else pd.DataFrame()
        )

        high_prio = day_ranked[day_ranked["priority_level"] == "High"] if not day_ranked.empty else pd.DataFrame()

        # Daily suspicious SKU trend (last 30 days up to target_date)
        recent_dates = [d for d in dates if d <= target_date][-30:]
        trend_df = (
            self.ranked_df[
                self.ranked_df["date"].isin(recent_dates) & self.ranked_df["store_id"].isin(scope_store_ids)
            ]
            if not self.ranked_df.empty
            else pd.DataFrame()
        )

        daily_trend = []
        if not trend_df.empty:
            for d in recent_dates:
                d_sub = trend_df[trend_df["date"] == d]
                daily_trend.append(
                    {
                        "date": d,
                        "flagged_skus": int(len(d_sub)),
                        "high_priority": int((d_sub["priority_level"] == "High").sum()),
                        "medium_priority": int((d_sub["priority_level"] == "Medium").sum()),
                        "avg_suspicion_score": round(float(d_sub["suspicion_score"].mean()), 1) if len(d_sub) else 0.0,
                    }
                )

        # Store-wise distribution on target_date (strictly scoped to authorized stores)
        store_dist = []
        all_day_ranked = (
            self.ranked_df[
                (self.ranked_df["date"] == target_date) & (self.ranked_df["store_id"].isin(store_ids))
            ]
            if not self.ranked_df.empty
            else pd.DataFrame()
        )
        for st in stores:
            sid = st["store_id"]
            sub = all_day_ranked[all_day_ranked["store_id"] == sid] if not all_day_ranked.empty else pd.DataFrame()
            store_dist.append(
                {
                    "store_id": sid,
                    "store_name": st.get("store_name") or sid,
                    "queued_skus": int(len(sub)),
                    "high_priority": int((sub["priority_level"] == "High").sum()) if not sub.empty else 0,
                    "medium_priority": int((sub["priority_level"] == "Medium").sum()) if not sub.empty else 0,
                    "avg_score": round(float(sub["suspicion_score"].mean()), 1) if not sub.empty else 0.0,
                }
            )

        # Recent high-priority detections on target_date (top 8)
        recent_high = []
        if not day_ranked.empty:
            top_recent = day_ranked.sort_values(["suspicion_score", "consecutive_zero_days"], ascending=[False, False]).head(8)
            recent_high = top_recent.fillna("").to_dict(orient="records")

        active_stores_count = int(day_panel["store_id"].nunique()) if not day_panel.empty else 0
        opportunity = self._compute_opportunity_at_risk(
            all_day_ranked if selected_store == "ALL" else day_ranked,
            selected_store,
            target_date,
        )

        return {
            "is_sample_data": self.is_sample_data,
            "processing_status": self.processing_status,
            "selected_store_id": selected_store,
            "selected_date": target_date,
            "detection_method": self.get_config().method,
            "summary": {
                "total_stores": int(len(store_ids)),
                "total_skus": int(self.panel_df["sku_id"].nunique()),
                "skus_analyzed": int(len(day_panel)),
                "suspicious_skus_detected": int(len(day_ranked)),
                "high_priority_count": int(len(high_prio)),
                "daily_inspection_capacity": DAILY_INSPECTION_BUDGET * max(1, active_stores_count) if selected_store == "ALL" else DAILY_INSPECTION_BUDGET,
                "per_store_budget": DAILY_INSPECTION_BUDGET,
            },
            "daily_trend": daily_trend,
            "store_distribution": store_dist,
            "recent_high_priority": recent_high,
            "opportunity_at_risk": opportunity,
        }

    def _compute_opportunity_at_risk(
        self,
        ranked_slice: pd.DataFrame,
        selected_store: str | None,
        target_date: str | None,
    ) -> dict[str, Any]:
        """
        Section 12: Transparent Annual Sales Opportunity at Risk estimation.
        Uses ONLY actual observed expected demand & unit_price from the dataset.
        Explicitly avoids inventing prices and distinguishes estimated risk from
        confirmed recovered revenue.
        """
        if ranked_slice.empty or "unit_price" not in ranked_slice.columns:
            return {
                "available": False,
                "reason": "Selling price (`unit_price` / `selling_price`) is unavailable in the uploaded dataset, so a reliable rupee estimate cannot yet be calculated.",
                "estimated_annual_opportunity_at_risk": None,
                "confirmed_recovered_revenue": None,
                "formula": None,
            }

        valid = ranked_slice[ranked_slice["unit_price"].notna() & (ranked_slice["unit_price"] > 0)].copy()
        if valid.empty:
            return {
                "available": False,
                "reason": "No positive unit_price values were found for the flagged SKUs; a reliable rupee estimate cannot yet be calculated.",
                "estimated_annual_opportunity_at_risk": None,
                "confirmed_recovered_revenue": None,
                "formula": None,
            }

        # Focus on High + Medium priority candidates so low-score tail does not inflate estimates
        focus = valid[valid["priority_level"].isin(["High", "Medium"])].copy()
        if focus.empty:
            focus = valid.copy()

        # Conservative assumption: each flagged high/medium episode represents ~5 unresolved days/year if undetected
        # Show exact daily revenue at risk and annualized projection transparently
        daily_rev_at_risk = float((focus["expected_demand"] * focus["unit_price"]).sum())
        # Assume average undetected phantom duration of 6 days per episode and ~4 episodes/year across flagged basket,
        # OR equivalently 24 affected SKU-days/year per currently active flagged SKU profile
        assumed_affected_days_per_year = 24
        annual_est = daily_rev_at_risk * assumed_affected_days_per_year

        avg_expected = float(focus["expected_demand"].mean())
        avg_price = float(focus["unit_price"].mean())
        sku_count = int(len(focus))
        store_count = int(focus["store_id"].nunique())

        return {
            "available": True,
            "currency": "INR",
            "flagged_skus_included": sku_count,
            "stores_included": store_count,
            "avg_expected_daily_demand": round(avg_expected, 2),
            "avg_unit_price": round(avg_price, 2),
            "daily_sales_at_risk": round(daily_rev_at_risk, 2),
            "assumed_affected_days_per_year": assumed_affected_days_per_year,
            "estimated_annual_opportunity_at_risk": round(annual_est, 2),
            "confirmed_recovered_revenue": 0.0,
            "formula": (
                f"Sum(expected_daily_demand × unit_price) across {sku_count} High/Medium priority SKUs "
                f"across {store_count} store(s) on {target_date} = ₹{daily_rev_at_risk:,.2f}/day × "
                f"{assumed_affected_days_per_year} estimated affected days/year = ₹{annual_est:,.2f}/year"
            ),
            "disclaimer": (
                "Estimated opportunity at risk only — NOT confirmed recovered revenue. "
                "Actual recovered value requires physical shelf audit confirmation and POS follow-up."
            ),
        }

    def get_priority_queue(
        self,
        store_id: str | None = None,
        date_str: str | None = None,
        search: str | None = None,
        priority_filter: str | None = None,
    ) -> dict[str, Any]:
        self.ensure_initialized()
        if self.ranked_df.empty:
            return {
                "is_sample_data": self.is_sample_data,
                "store_id": store_id,
                "date": date_str,
                "budget": DAILY_INSPECTION_BUDGET,
                "items": [],
                "total_count": 0,
            }

        dates = self.get_available_dates()
        target_date = date_str if date_str in dates else dates[-1]
        stores = self.get_available_stores()
        target_store = store_id if store_id in [s["store_id"] for s in stores] else (stores[0]["store_id"] if stores else None)

        df = self.ranked_df[self.ranked_df["date"] == target_date].copy()
        if target_store:
            df = df[df["store_id"] == target_store]

        # Enforce strict daily inspection budget per store-day
        df = df.sort_values(["store_id", "rank"]).groupby("store_id", as_index=False).head(DAILY_INSPECTION_BUDGET)

        if priority_filter and priority_filter != "ALL":
            df = df[df["priority_level"] == priority_filter]

        if search:
            q = search.strip().lower()
            mask = df["sku_id"].astype(str).str.lower().str.contains(q, na=False)
            if "product_name" in df.columns:
                mask = mask | df["product_name"].astype(str).str.lower().str.contains(q, na=False)
            if "category" in df.columns:
                mask = mask | df["category"].astype(str).str.lower().str.contains(q, na=False)
            df = df[mask]

        items = df.fillna("").to_dict(orient="records")
        return {
            "is_sample_data": self.is_sample_data,
            "store_id": target_store,
            "date": target_date,
            "budget": DAILY_INSPECTION_BUDGET,
            "items": items,
            "total_count": len(items),
        }

    def export_priority_queue_csv(self, store_id: str | None = None, date_str: str | None = None) -> tuple[str, str]:
        q = self.get_priority_queue(store_id=store_id, date_str=date_str)
        df = pd.DataFrame(q["items"])
        buf = io.StringIO()
        df.to_csv(buf, index=False)
        filename = f"phantomguard_priority_queue_{q['store_id'] or 'all'}_{q['date'] or 'latest'}.csv"
        return filename, buf.getvalue()

    def get_sku_investigation(self, store_id: str, sku_id: str, date_str: str | None = None, lookback_days: int = 45) -> dict[str, Any]:
        self.ensure_initialized()
        if self.features_df.empty:
            raise ValueError("No processed dataset available.")

        dates = self.get_available_dates()
        target_date = date_str if date_str in dates else dates[-1]

        pair = self.features_df[
            (self.features_df["store_id"] == store_id)
            & (self.features_df["sku_id"] == sku_id)
            & (self.features_df["date"] <= target_date)
        ].sort_values("date")

        if pair.empty:
            raise KeyError(f"No data found for store={store_id}, sku={sku_id} up to {target_date}.")

        # Latest ranked snapshot on target_date (if in top 20), else feature row
        ranked_row = self.ranked_df[
            (self.ranked_df["store_id"] == store_id)
            & (self.ranked_df["sku_id"] == sku_id)
            & (self.ranked_df["date"] == target_date)
        ]

        latest = pair.iloc[-1]
        if not ranked_row.empty:
            snap = ranked_row.iloc[0].to_dict()
            is_in_top_20 = True
        else:
            snap = {
                "date": str(latest["date"]),
                "store_id": str(latest["store_id"]),
                "store_name": str(latest.get("store_name", store_id)),
                "sku_id": str(latest["sku_id"]),
                "product_name": str(latest.get("product_name", sku_id)),
                "category": str(latest.get("category", "")),
                "rank": None,
                "recorded_stock": float(latest["recorded_stock"]),
                "units_sold": float(latest["units_sold"]),
                "unit_price": float(latest["unit_price"]) if "unit_price" in latest and pd.notna(latest["unit_price"]) else None,
                "consecutive_zero_days": int(latest["consecutive_zero_days"]),
                "static_stock_days": int(latest["static_stock_days"]),
                "expected_demand": round(float(latest["expected_demand"]), 2),
                "selling_frequency_28d": round(float(latest["selling_frequency_28d"]), 3),
                "poisson_surprise": round(float(latest["poisson_surprise"]), 2),
                "on_promotion": int(latest["on_promotion"]),
                "promo_type": str(latest.get("promo_type", "None")),
                "is_slow_mover": bool(latest["is_slow_mover"]),
                "suspicion_score": 0.0,
                "priority_level": "Not Flagged",
                "signal_hypothesis": "Normal / Not in Top-20 Queue",
                "explanation": (
                    f"On {target_date}, recorded stock is {int(round(latest['recorded_stock']))} units and "
                    f"units sold is {int(round(latest['units_sold']))}. This SKU is not in the Top-20 inspection queue."
                ),
            }
            is_in_top_20 = False

        recent = pair.tail(lookback_days).copy()
        streak_len = int(snap.get("consecutive_zero_days", 0))
        streak_start_idx = max(0, len(recent) - streak_len) if streak_len > 0 else len(recent)

        chart_series = []
        for idx, (_, r) in enumerate(recent.iterrows()):
            in_streak = (streak_len > 0) and (idx >= streak_start_idx) and (r["units_sold"] == 0) and (r["recorded_stock"] > 0)
            chart_series.append(
                {
                    "date": r["date"],
                    "units_sold": int(round(float(r["units_sold"]))),
                    "recorded_stock": int(round(float(r["recorded_stock"]))),
                    "expected_demand": round(float(r["expected_demand"]), 2),
                    "on_promotion": int(r["on_promotion"]),
                    "suspicious_zero_period": bool(in_streak),
                }
            )

        return {
            "is_sample_data": self.is_sample_data,
            "is_in_top_20": is_in_top_20,
            "summary": snap,
            "chart_series": chart_series,
            "disclaimer": (
                "PhantomGuard flags statistical anomalies in sales vs. recorded inventory. "
                "It does not confirm physical theft, loss, or misplacement without shelf verification."
            ),
        }

    def get_evaluation_status(self) -> dict[str, Any]:
        latest = get_latest_evaluation_run()
        has_gt = "ground_truth" in self.datasets and not self.datasets["ground_truth"].empty
        if not latest:
            return {
                "evaluated": False,
                "message": "Evaluation not performed yet.",
                "has_ground_truth": has_gt,
                "is_sample_data": self.is_sample_data,
                "result": None,
            }
        # Only show evaluation belonging to current sample/uploaded state
        if latest["is_sample"] != self.is_sample_data:
            return {
                "evaluated": False,
                "message": "Evaluation not performed yet for the current dataset.",
                "has_ground_truth": has_gt,
                "is_sample_data": self.is_sample_data,
                "result": None,
            }
        return {
            "evaluated": True,
            "created_at": latest["created_at"],
            "has_ground_truth": has_gt,
            "is_sample_data": latest["is_sample"],
            "result": latest["result"],
        }

    def run_evaluation(self, min_streak_days: int = 3, train_fraction: float = 0.65) -> dict[str, Any]:
        self.ensure_initialized()
        if self.panel_df.empty:
            raise ValueError("No panel dataset loaded.")
        if "ground_truth" not in self.datasets or self.datasets["ground_truth"].empty:
            raise ValueError("Ground-truth labels CSV is not available; evaluation cannot run.")

        result = run_chronological_evaluation(
            panel=self.panel_df,
            ground_truth_df=self.datasets["ground_truth"],
            min_streak_days=min_streak_days,
            train_fraction=train_fraction,
        )
        save_evaluation_run(
            is_sample=self.is_sample_data,
            best_method=result["best_model"]["method"],
            result=result,
        )
        return {
            "evaluated": True,
            "is_sample_data": self.is_sample_data,
            "has_ground_truth": True,
            "result": result,
        }


workspace = PhantomGuardWorkspace()
