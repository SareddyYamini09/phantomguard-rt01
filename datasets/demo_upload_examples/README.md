# Demo Upload Examples (For Live Demonstration)

This folder contains ready-to-upload CSV files generated specifically for live demonstrations of the **Data Upload & Validation** workflow in PhantomGuard.

## Valid Dataset Bundle (5 Stores × 50 SKUs × 90 Days)
Upload these in the **Data Upload** page to test live ingestion, processing, Top-20 ranking, and evaluation:
1. `demo_sales.csv` → **Daily Sales CSV**
2. `demo_inventory.csv` → **System Inventory CSV**
3. `demo_promotions.csv` → **Promotion Calendar CSV** *(optional)*
4. `demo_stores.csv` → **Store Master CSV** *(optional)*
5. `demo_ground_truth.csv` → **Ground Truth Audit CSV** *(optional — enables Model Performance evaluation on this bundle)*

## Validation Rejection Demo
- `invalid_sales_example.csv` → Upload into **Daily Sales CSV** to demonstrate PhantomGuard rejecting missing required columns (`sku_id`), invalid dates, and negative values instead of silently accepting corrupt data.
