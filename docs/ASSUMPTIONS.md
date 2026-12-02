# PhantomGuard Modeling & Domain Assumptions

1. **Problem Boundary (RT-01)**:
   PhantomGuard detects *suspicious recorded inventory* where `recorded_stock > 0` and `units_sold == 0`. It never claims to prove physical theft, shrinkage, or misplacement without morning shelf verification.
2. **Sample Dataset vs. Official Competition Data**:
   Because official ZENITH'2k26 RT-01 CSVs and `evaluate.py` were not present in the workspace, `datasets/generate_sample_data.py` generates clearly labeled synthetic sample CSVs and `evaluation/evaluate.py` implements an official-compatible Precision@20 + Recall evaluator.
3. **Store-Days with Fewer Than 20 Candidates**:
   If a store-day has $K < 20$ eligible SKUs (`recorded_stock > 0` and `consecutive_zero_days >= 1`), PhantomGuard returns all $K$ candidates without padding dummy rows, and `evaluate.py` computes `Precision@20` using denominator $K$ while tracking `store_days_under_20`.
4. **Annual Sales Opportunity at Risk**:
   Computed only when `unit_price` / `selling_price` is present and positive in the dataset, using:
   `Sum(expected_daily_demand × unit_price)` over High/Medium priority SKUs × `24` estimated affected SKU-days/year. If selling price is absent, no rupee estimate is fabricated.
5. **Local Demo Authentication**:
   The login flow uses local hackathon demo credentials (`manager@phantomguard.demo` / `Phantom@2026`) and is explicitly documented as demonstration authentication rather than production security.
