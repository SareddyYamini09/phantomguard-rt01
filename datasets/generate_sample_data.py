"""
PhantomGuard Sample Dataset Generator (RT-01 Demonstration Data)
-----------------------------------------------------------------
Generates a clearly labelled synthetic sample dataset simulating retail daily
sales, system-recorded on-hand inventory, promotion schedules, store master
metadata, and ~3% hidden ground-truth audit labels for local evaluation.

IMPORTANT:
This is SAMPLE DATA for development, testing, and UI demonstration only.
Never present sample dataset metrics as official hackathon results.
"""

from __future__ import annotations

import argparse
from pathlib import Path
import numpy as np
import pandas as pd


PRODUCT_CATALOG = [
    ("Dairy & Breakfast", ["Whole Milk 1L", "Greek Yogurt 400g", "Artisan Butter 250g", "Free-Range Eggs 12pc", "Oat Milk 1L", "Cheddar Block 200g", "Rolled Oats 1kg", "Almond Butter 340g"]),
    ("Beverages", ["Sparkling Water 6pk", "Cold Brew Coffee 250ml", "Green Tea 25pk", "Orange Juice 1L", "Electrolyte Drink 500ml", "Kombucha Ginger 330ml", "Coconut Water 1L", "Classic Cola 1.5L"]),
    ("Snacks & Bakery", ["Sourdough Loaf", "Sea Salt Pretzels 200g", "Dark Chocolate 70%", "Roasted Almonds 250g", "Tortilla Chips 300g", "Protein Bar Peanut", "Multigrain Crackers", "Honey Granola 450g"]),
    ("Pantry Staples", ["Extra Virgin Olive Oil 500ml", "Basmati Rice 2kg", "Tomato Basil Sauce 500g", "Whole Wheat Pasta 500g", "Organic Honey 350g", "Red Lentils 1kg", "Sea Salt Grinder", "Soy Sauce 250ml"]),
    ("Personal Care", ["Herbal Shampoo 400ml", "Hydrating Body Wash", "Sensitive Toothpaste", "Mineral Sunscreen SPF50", "Cotton Pads 100pk", "Hand Sanitizer 250ml", "Lip Balm Shea", "Deodorant Roll-On"]),
    ("Household", ["Liquid Detergent 1.5L", "Dishwash Gel 750ml", "Microfiber Cloth 3pk", "AA Alkaline Batteries 8pk", "LED Bulb 9W Warm", "Garbage Bags 30pk", "Surface Disinfectant 500ml", "Paper Towels 4pk"]),
    ("Frozen & Fresh", ["Frozen Edamame 400g", "Mixed Berries 500g", "Veggie Dumplings 350g", "Hummus Classic 200g", "Fresh Avocado 2pk", "Baby Spinach 250g", "Paneer Cubes 200g", "Tofu Firm 300g"]),
    ("Specialty & Seasonal", ["Truffle Pasta Sauce", "Matcha Powder 100g", "Saffron Threads 2g", "Artisanal Jam Fig", "Cast Iron Cleaner", "Stainless Bottle 750ml", "Travel Mug Insulated", "French Press 600ml"]),
]

STORE_CONFIGS = [
    ("STR-001", "Metro Flagship Koramangala", "Large", "Hypermarket", "Tier 1", 1.35),
    ("STR-002", "Central Plaza Indiranagar", "Large", "Hypermarket", "Tier 1", 1.25),
    ("STR-003", "Highland Market Jubilee", "Medium", "Supermarket", "Tier 1", 1.05),
    ("STR-004", "Riverside Mart Banjara", "Medium", "Supermarket", "Tier 2", 0.95),
    ("STR-005", "City Center Madhapur", "Medium", "Supermarket", "Tier 1", 1.10),
    ("STR-006", "Greenfield Express", "Small", "Express", "Tier 2", 0.72),
    ("STR-007", "Station Square Express", "Small", "Express", "Tier 3", 0.65),
    ("STR-008", "Lakeview Superstore", "Large", "Hypermarket", "Tier 2", 1.15),
]

PROMO_TYPES = ["Discount_15", "Discount_25", "Bundle_Offer", "Weekend_Flash"]


def build_sku_master(num_skus: int, rng: np.random.Generator) -> pd.DataFrame:
    rows = []
    flat_products = []
    for cat, names in PRODUCT_CATALOG:
        for n in names:
            flat_products.append((cat, n))

    for i in range(num_skus):
        sku_id = f"SKU-{i + 1:04d}"
        cat, base_name = flat_products[i % len(flat_products)]
        variant = "" if i < len(flat_products) else f" Variant {(i // len(flat_products)) + 1}"
        product_name = f"{base_name}{variant}"

        # Assign realistic velocity tiers: 25% fast, 35% medium, 40% slow
        tier_roll = rng.random()
        if tier_roll < 0.25:
            velocity_tier = "fast"
            base_demand = float(rng.uniform(3.2, 8.5))
            unit_price = float(np.round(rng.uniform(45.0, 320.0), 2))
        elif tier_roll < 0.60:
            velocity_tier = "medium"
            base_demand = float(rng.uniform(1.1, 2.8))
            unit_price = float(np.round(rng.uniform(80.0, 550.0), 2))
        else:
            velocity_tier = "slow"
            base_demand = float(rng.uniform(0.06, 0.25))
            unit_price = float(np.round(rng.uniform(220.0, 1490.0), 2))

        rows.append(
            {
                "sku_id": sku_id,
                "product_name": product_name,
                "category": cat,
                "velocity_tier": velocity_tier,
                "base_daily_demand": base_demand,
                "unit_price": unit_price,
            }
        )
    return pd.DataFrame(rows)


def build_store_master(num_stores: int, rng: np.random.Generator) -> pd.DataFrame:
    rows = []
    for i in range(num_stores):
        if i < len(STORE_CONFIGS):
            sid, name, size, fmt, tier, mult = STORE_CONFIGS[i]
        else:
            size = str(rng.choice(["Small", "Medium", "Large"], p=[0.25, 0.45, 0.30]))
            fmt = {"Small": "Express", "Medium": "Supermarket", "Large": "Hypermarket"}[size]
            tier = str(rng.choice(["Tier 1", "Tier 2", "Tier 3"], p=[0.45, 0.35, 0.20]))
            mult = {"Small": 0.70, "Medium": 1.00, "Large": 1.25}[size]
            sid = f"STR-{i + 1:03d}"
            name = f"PhantomGuard Demo Store {i + 1}"
        rows.append(
            {
                "store_id": sid,
                "store_name": name,
                "store_size": size,
                "store_format": fmt,
                "city_tier": tier,
                "demand_mult": mult,
            }
        )
    return pd.DataFrame(rows)


def generate_dataset(
    output_dir: Path,
    num_stores: int = 8,
    num_skus: int = 80,
    num_days: int = 180,
    seed: int = 2026,
) -> dict[str, int]:
    rng = np.random.default_rng(seed)
    output_dir.mkdir(parents=True, exist_ok=True)

    dates = pd.date_range(end="2025-12-27", periods=num_days, freq="D")
    weekday_mult = np.array([0.88, 0.85, 0.90, 0.96, 1.15, 1.32, 1.24])

    stores_df = build_store_master(num_stores, rng)
    skus_df = build_sku_master(num_skus, rng)

    sales_records = []
    inventory_records = []
    promo_records = []
    ground_truth_records = []

    # Select ~4% of store-days as complete shelf-audit days (covers ~3-4% of rows)
    # Concentrated across both middle and later dates so chronological split has audit labels in val
    audit_store_days: set[tuple[str, str]] = set()
    for d_idx, dt in enumerate(dates):
        if d_idx >= 35:  # Allow initial history warm-up
            for s_idx, s_row in stores_df.iterrows():
                if rng.random() < 0.042:
                    audit_store_days.add((s_row["store_id"], dt.strftime("%Y-%m-%d")))

    # Guarantee at least 12 audited store-days in the final 60 days (validation window)
    val_dates = dates[-60:]
    for s_row in stores_df.itertuples():
        chosen = rng.choice(len(val_dates), size=2, replace=False)
        for c in chosen:
            audit_store_days.add((s_row.store_id, val_dates[c].strftime("%Y-%m-%d")))

    for s_row in stores_df.itertuples():
        store_id = s_row.store_id
        store_mult = s_row.demand_mult

        for k_row in skus_df.itertuples():
            sku_id = k_row.sku_id
            base_rate = k_row.base_daily_demand * store_mult
            velocity_tier = k_row.velocity_tier

            # Initial physical and recorded stock
            target_stock = max(8, int(round(base_rate * 10 + rng.integers(4, 14))))
            physical_stock = target_stock
            recorded_stock = target_stock

            # Generate 2-4 promotion windows across timeline
            promo_mask = np.zeros(num_days, dtype=int)
            promo_names = ["None"] * num_days
            n_promos = int(rng.integers(2, 5))
            for _ in range(n_promos):
                start = int(rng.integers(10, max(11, num_days - 8)))
                length = int(rng.integers(3, 8))
                p_type = str(rng.choice(PROMO_TYPES))
                end = min(num_days, start + length)
                promo_mask[start:end] = 1
                for t in range(start, end):
                    promo_names[t] = p_type

            # Inject 0-2 phantom stock-out episodes (after day 25)
            phantom_mask = np.zeros(num_days, dtype=int)
            scenario_labels = ["normal"] * num_days
            if velocity_tier in ("fast", "medium") or rng.random() < 0.15:
                n_episodes = int(rng.choice([1, 2, 3], p=[0.25, 0.50, 0.25])) if velocity_tier in ("fast", "medium") else 1
                for _ in range(n_episodes):
                    ep_start = int(rng.integers(25, max(26, num_days - 2)))
                    ep_len = int(rng.integers(3, 10))
                    ep_end = min(num_days, ep_start + ep_len)
                    # Only inject if not overlapping heavily
                    if phantom_mask[max(0, ep_start - 5) : min(num_days, ep_end + 3)].sum() == 0:
                        phantom_mask[ep_start:ep_end] = 1
                        ep_type = "phantom_stockout"
                        if promo_mask[ep_start:ep_end].sum() > 0:
                            ep_type = "promo_phantom"
                        elif rng.random() < 0.15:
                            ep_type = "misplaced_shelf"
                        for t in range(ep_start, ep_end):
                            scenario_labels[t] = ep_type

            # For small express store STR-007 on 2025-12-20, induce true stockouts on many SKUs
            # to test <20 eligible candidates edge case
            express_deplete = (store_id == "STR-007")

            frozen_stock_level = None
            for d_idx, dt in enumerate(dates):
                date_str = dt.strftime("%Y-%m-%d")
                dow = dt.weekday()
                is_promo = int(promo_mask[d_idx])

                if express_deplete and date_str in ("2025-12-19", "2025-12-20") and k_row.Index >= 14:
                    physical_stock = 0
                    recorded_stock = 0

                # Handle phantom stock-out episode start/continuation/recovery
                if phantom_mask[d_idx] == 1:
                    if d_idx == 0 or phantom_mask[d_idx - 1] == 0:
                        frozen_stock_level = int(max(2, min(18, recorded_stock if recorded_stock > 0 else rng.integers(3, 12))))
                    recorded_stock = frozen_stock_level
                    physical_stock = 0
                    units_sold = 0
                else:
                    # Recovery after phantom audit / replenishment
                    if d_idx > 0 and phantom_mask[d_idx - 1] == 1:
                        physical_stock = target_stock
                        recorded_stock = target_stock
                        frozen_stock_level = None

                    # Normal replenishment when recorded_stock drops low
                    reorder_point = max(2, int(round(base_rate * 3)))
                    if recorded_stock <= reorder_point and not (express_deplete and date_str in ("2025-12-19", "2025-12-20")):
                        replenish_qty = max(6, target_stock - recorded_stock)
                        physical_stock += replenish_qty
                        recorded_stock += replenish_qty

                    # Occasional natural zero-stock day
                    if not (express_deplete and date_str in ("2025-12-19", "2025-12-20")) and rng.random() < 0.025 and recorded_stock <= 3:
                        physical_stock = 0
                        recorded_stock = 0

                    # Expected demand for day
                    lam = base_rate * weekday_mult[dow] * (1.85 if is_promo else 1.0)
                    raw_demand = int(rng.poisson(lam))
                    units_sold = min(physical_stock, raw_demand)
                    physical_stock = max(0, physical_stock - units_sold)
                    recorded_stock = max(0, recorded_stock - units_sold)

                if velocity_tier == "slow" and phantom_mask[d_idx] == 0:
                    scenario_labels[d_idx] = "slow_mover"

                sales_records.append(
                    {
                        "date": date_str,
                        "store_id": store_id,
                        "sku_id": sku_id,
                        "product_name": k_row.product_name,
                        "category": k_row.category,
                        "units_sold": int(units_sold),
                        "unit_price": float(k_row.unit_price),
                    }
                )
                inventory_records.append(
                    {
                        "date": date_str,
                        "store_id": store_id,
                        "sku_id": sku_id,
                        "recorded_stock": int(recorded_stock),
                    }
                )
                if is_promo == 1:
                    promo_records.append(
                        {
                            "date": date_str,
                            "store_id": store_id,
                            "sku_id": sku_id,
                            "on_promotion": 1,
                            "promo_type": promo_names[d_idx],
                        }
                    )

                if (store_id, date_str) in audit_store_days:
                    ground_truth_records.append(
                        {
                            "date": date_str,
                            "store_id": store_id,
                            "sku_id": sku_id,
                            "is_phantom_stockout": int(phantom_mask[d_idx]),
                            "underlying_scenario": scenario_labels[d_idx],
                        }
                    )

    sales_df = pd.DataFrame(sales_records)
    inventory_df = pd.DataFrame(inventory_records)
    promo_df = pd.DataFrame(promo_records)
    stores_out_df = stores_df.drop(columns=["demand_mult"])
    gt_df = pd.DataFrame(ground_truth_records)

    sales_df.to_csv(output_dir / "sample_sales.csv", index=False)
    inventory_df.to_csv(output_dir / "sample_inventory.csv", index=False)
    promo_df.to_csv(output_dir / "sample_promotions.csv", index=False)
    stores_out_df.to_csv(output_dir / "sample_stores.csv", index=False)
    gt_df.to_csv(output_dir / "sample_ground_truth.csv", index=False)

    return {
        "sales_rows": len(sales_df),
        "inventory_rows": len(inventory_df),
        "promotion_rows": len(promo_df),
        "store_rows": len(stores_out_df),
        "ground_truth_rows": len(gt_df),
        "ground_truth_positives": int(gt_df["is_phantom_stockout"].sum()) if len(gt_df) else 0,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate clearly labelled PhantomGuard sample datasets.")
    parser.add_argument("--output-dir", type=Path, default=Path(__file__).resolve().parent)
    parser.add_argument("--stores", type=int, default=8)
    parser.add_argument("--skus", type=int, default=80)
    parser.add_argument("--days", type=int, default=180)
    parser.add_argument("--seed", type=int, default=2026)
    args = parser.parse_args()

    stats = generate_dataset(
        output_dir=args.output_dir,
        num_stores=args.stores,
        num_skus=args.skus,
        num_days=args.days,
        seed=args.seed,
    )
    print("Generated SAMPLE dataset (NOT official hackathon data):")
    for k, v in stats.items():
        print(f"  {k}: {v}")


if __name__ == "__main__":
    main()
