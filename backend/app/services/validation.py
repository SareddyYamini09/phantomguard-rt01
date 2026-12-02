"""
Dataset Validation & Normalization Service
------------------------------------------
Validates uploaded CSV datasets (sales, inventory, promotions, stores,
and optional ground-truth evaluation labels) for:
- Required column presence
- Empty file checks
- Date parsing & invalid date detection
- Missing value detection
- Duplicate key detection
- Numeric domain checks (e.g., negative sales or stock)

Never silently accepts malformed datasets.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any
import io
import pandas as pd


DATASET_SPECS: dict[str, dict[str, Any]] = {
    "sales": {
        "required": ["date", "store_id", "sku_id", "units_sold"],
        "optional": ["product_name", "category", "unit_price", "selling_price"],
        "key_cols": ["date", "store_id", "sku_id"],
        "numeric_non_negative": ["units_sold"],
        "has_date": True,
    },
    "inventory": {
        "required": ["date", "store_id", "sku_id", "recorded_stock"],
        "optional": [],
        "key_cols": ["date", "store_id", "sku_id"],
        "numeric_non_negative": ["recorded_stock"],
        "has_date": True,
    },
    "promotions": {
        "required": ["date", "sku_id", "on_promotion"],
        "optional": ["store_id", "promo_type"],
        "key_cols": ["date", "store_id", "sku_id"],
        "numeric_non_negative": ["on_promotion"],
        "has_date": True,
    },
    "stores": {
        "required": ["store_id"],
        "optional": ["store_name", "store_size", "store_format", "city_tier"],
        "key_cols": ["store_id"],
        "numeric_non_negative": [],
        "has_date": False,
    },
    "ground_truth": {
        "required": ["date", "store_id", "sku_id", "is_phantom_stockout"],
        "optional": ["underlying_scenario"],
        "key_cols": ["date", "store_id", "sku_id"],
        "numeric_non_negative": ["is_phantom_stockout"],
        "has_date": True,
    },
}


@dataclass
class ValidationReport:
    dataset_type: str
    valid: bool
    row_count: int
    columns: list[str]
    missing_columns: list[str] = field(default_factory=list)
    missing_value_counts: dict[str, int] = field(default_factory=dict)
    total_missing_values: int = 0
    duplicate_rows: int = 0
    invalid_dates: int = 0
    negative_value_rows: int = 0
    date_min: str | None = None
    date_max: str | None = None
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    preview_rows: list[dict[str, Any]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "dataset_type": self.dataset_type,
            "valid": self.valid,
            "row_count": self.row_count,
            "columns": self.columns,
            "missing_columns": self.missing_columns,
            "missing_value_counts": self.missing_value_counts,
            "total_missing_values": self.total_missing_values,
            "duplicate_rows": self.duplicate_rows,
            "invalid_dates": self.invalid_dates,
            "negative_value_rows": self.negative_value_rows,
            "date_min": self.date_min,
            "date_max": self.date_max,
            "errors": self.errors,
            "warnings": self.warnings,
            "preview_rows": self.preview_rows,
        }


def parse_csv_bytes(raw_bytes: bytes) -> pd.DataFrame:
    if not raw_bytes or not raw_bytes.strip():
        raise ValueError("Uploaded CSV file is empty.")
    try:
        df = pd.read_csv(io.BytesIO(raw_bytes))
    except Exception as exc:
        raise ValueError(f"Failed to parse CSV: {exc}") from exc
    if df.empty and len(df.columns) == 0:
        raise ValueError("CSV contains no columns or rows.")
    df.columns = [str(c).strip() for c in df.columns]
    return df


def validate_dataframe(
    df: pd.DataFrame,
    dataset_type: str,
    preview_limit: int = 10,
) -> tuple[ValidationReport, pd.DataFrame]:
    if dataset_type not in DATASET_SPECS:
        raise ValueError(f"Unsupported dataset type: {dataset_type}")

    spec = DATASET_SPECS[dataset_type]
    work_df = df.copy()
    work_df.columns = [str(c).strip() for c in work_df.columns]

    # Harmonize selling_price -> unit_price if present
    if dataset_type == "sales" and "unit_price" not in work_df.columns and "selling_price" in work_df.columns:
        work_df["unit_price"] = work_df["selling_price"]

    report = ValidationReport(
        dataset_type=dataset_type,
        valid=True,
        row_count=int(len(work_df)),
        columns=list(work_df.columns),
    )

    if len(work_df) == 0:
        report.valid = False
        report.errors.append("Dataset contains 0 data rows.")
        return report, work_df

    # Required columns
    missing_cols = [c for c in spec["required"] if c not in work_df.columns]
    report.missing_columns = missing_cols
    if missing_cols:
        report.valid = False
        report.errors.append(f"Missing required columns: {', '.join(missing_cols)}")
        report.preview_rows = work_df.head(preview_limit).fillna("").to_dict(orient="records")
        return report, work_df

    # Missing values check on required columns
    req_nulls = {c: int(work_df[c].isna().sum()) for c in spec["required"] if int(work_df[c].isna().sum()) > 0}
    report.missing_value_counts = req_nulls
    report.total_missing_values = sum(req_nulls.values())
    if report.total_missing_values > 0:
        report.warnings.append(
            f"Detected {report.total_missing_values} missing value(s) in required columns; "
            "rows with missing keys/dates will be excluded or must be cleaned."
        )

    # Date validation
    if spec["has_date"]:
        parsed_dates = pd.to_datetime(work_df["date"], errors="coerce")
        invalid_date_mask = parsed_dates.isna()
        report.invalid_dates = int(invalid_date_mask.sum())
        if report.invalid_dates > 0:
            report.valid = False
            report.errors.append(f"Found {report.invalid_dates} row(s) with invalid or unparseable dates.")
        valid_dates = parsed_dates.dropna()
        if not valid_dates.empty:
            report.date_min = valid_dates.min().strftime("%Y-%m-%d")
            report.date_max = valid_dates.max().strftime("%Y-%m-%d")
            work_df.loc[~invalid_date_mask, "date"] = parsed_dates[~invalid_date_mask].dt.strftime("%Y-%m-%d")

    # Numeric validation
    neg_count = 0
    for col in spec["numeric_non_negative"]:
        numeric_series = pd.to_numeric(work_df[col], errors="coerce")
        bad_num = int((numeric_series.isna() & work_df[col].notna()).sum())
        if bad_num > 0:
            report.valid = False
            report.errors.append(f"Column '{col}' contains {bad_num} non-numeric value(s).")
        neg = int((numeric_series < 0).sum())
        if neg > 0:
            neg_count += neg
            report.valid = False
            report.errors.append(f"Column '{col}' contains {neg} negative value(s).")
        work_df[col] = numeric_series
    report.negative_value_rows = neg_count

    # Normalize ID columns to trimmed strings
    for id_col in ("store_id", "sku_id"):
        if id_col in work_df.columns:
            work_df[id_col] = work_df[id_col].astype(str).str.strip()

    # Duplicate key detection
    key_cols = [c for c in spec["key_cols"] if c in work_df.columns]
    if key_cols:
        dup_count = int(work_df.duplicated(subset=key_cols, keep="first").sum())
        report.duplicate_rows = dup_count
        if dup_count > 0:
            report.warnings.append(
                f"Detected {dup_count} duplicate key row(s) on ({', '.join(key_cols)}). "
                "Duplicates are deduplicated deterministically during processing."
            )

    # Preview rows
    preview_df = work_df.head(preview_limit).copy()
    for col in preview_df.columns:
        preview_df[col] = preview_df[col].where(preview_df[col].notna(), None)
    report.preview_rows = preview_df.to_dict(orient="records")

    return report, work_df


def deduplicate_dataset(df: pd.DataFrame, dataset_type: str) -> pd.DataFrame:
    spec = DATASET_SPECS[dataset_type]
    out = df.copy()
    if spec["has_date"]:
        parsed = pd.to_datetime(out["date"], errors="coerce")
        out = out[parsed.notna()].copy()
        out["date"] = parsed[parsed.notna()].dt.strftime("%Y-%m-%d")

    out = out.dropna(subset=spec["required"]).copy()
    key_cols = [c for c in spec["key_cols"] if c in out.columns]
    if dataset_type == "sales" and key_cols:
        agg_dict: dict[str, Any] = {"units_sold": "sum"}
        for opt in ["product_name", "category"]:
            if opt in out.columns:
                agg_dict[opt] = "first"
        if "unit_price" in out.columns:
            agg_dict["unit_price"] = "mean"
        out = out.groupby(key_cols, as_index=False).agg(agg_dict)
    elif key_cols:
        out = out.drop_duplicates(subset=key_cols, keep="last").reset_index(drop=True)
    return out
