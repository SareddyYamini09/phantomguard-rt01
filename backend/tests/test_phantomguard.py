from __future__ import annotations

import gc
import tempfile
import unittest
from pathlib import Path
from fastapi import HTTPException
import pandas as pd

from backend.app.api.deps import extract_bearer_token, get_current_user, require_roles
from backend.app.api.routes import (
    create_employee_account,
    export_daily_queue,
    get_daily_queue,
    get_evaluation,
    get_overview,
    get_sku_investigation,
    health_check,
    issue_invitation,
    list_stores,
    login,
    logout,
    register_invited_employee,
    run_evaluation,
)
from backend.app.core.config import DAILY_INSPECTION_BUDGET, settings
from backend.app.core.database import init_db
from backend.app.core.security import ROLE_ADMIN, ROLE_REGIONAL_MANAGER, ROLE_STORE_MANAGER, hash_password, verify_password
from backend.app.schemas.api_schemas import (
    AdminCreateInviteRequest,
    AdminCreateUserRequest,
    EvaluationRequest,
    InviteRegisterRequest,
    LoginRequest,
)
from backend.app.services.detection import DetectionConfig, compute_causal_features, prepare_panel, run_detection
from backend.app.services.validation import deduplicate_dataset, parse_csv_bytes, validate_dataframe
from backend.app.services.workspace import workspace
from evaluation.evaluate import evaluate_predictions


class TestDetectionEngine(unittest.TestCase):
    def _build_synthetic_panel(self) -> pd.DataFrame:
        dates = pd.date_range("2025-11-01", periods=35, freq="D").strftime("%Y-%m-%d").tolist()
        sales_rows = []
        inv_rows = []
        promo_rows = []

        for idx, d in enumerate(dates):
            # SKU-FAST: normally sells 4/day, phantom stockout last 5 days (stock stuck at 8)
            fast_sold = 0 if idx >= 30 else (4 + (idx % 3))
            fast_stock = 8
            sales_rows.append({"date": d, "store_id": "S1", "sku_id": "SKU-FAST", "product_name": "Fast Item", "units_sold": fast_sold, "unit_price": 120.0})
            inv_rows.append({"date": d, "store_id": "S1", "sku_id": "SKU-FAST", "recorded_stock": fast_stock})

            # SKU-PROMO: sells 2/day, active promotion on last 3 days with 0 sales and stock=6
            promo_sold = 0 if idx >= 32 else 2
            sales_rows.append({"date": d, "store_id": "S1", "sku_id": "SKU-PROMO", "product_name": "Promo Item", "units_sold": promo_sold, "unit_price": 200.0})
            inv_rows.append({"date": d, "store_id": "S1", "sku_id": "SKU-PROMO", "recorded_stock": 6})
            if idx >= 32:
                promo_rows.append({"date": d, "store_id": "S1", "sku_id": "SKU-PROMO", "on_promotion": 1, "promo_type": "Discount_25"})

            # SKU-SLOW: naturally slow mover (~1 sale every 8 days), zero for last 5 days
            slow_sold = 1 if idx in (2, 10, 18, 26) else 0
            sales_rows.append({"date": d, "store_id": "S1", "sku_id": "SKU-SLOW", "product_name": "Slow Item", "units_sold": slow_sold, "unit_price": 500.0})
            inv_rows.append({"date": d, "store_id": "S1", "sku_id": "SKU-SLOW", "recorded_stock": 5})

            # SKU-OOS: true stock-out (recorded_stock = 0, units_sold = 0) -> must NEVER be flagged!
            oos_sold = 0 if idx >= 30 else 3
            oos_stock = 0 if idx >= 30 else 10
            sales_rows.append({"date": d, "store_id": "S1", "sku_id": "SKU-OOS", "product_name": "OOS Item", "units_sold": oos_sold, "unit_price": 90.0})
            inv_rows.append({"date": d, "store_id": "S1", "sku_id": "SKU-OOS", "recorded_stock": oos_stock})

        return prepare_panel(
            pd.DataFrame(sales_rows),
            pd.DataFrame(inv_rows),
            pd.DataFrame(promo_rows),
        )

    def test_zero_streak_positive_stock_and_slow_mover_protection(self) -> None:
        panel = self._build_synthetic_panel()
        cfg = DetectionConfig(method="statistical_demand", min_streak_days=3)
        feats = compute_causal_features(panel, cfg)
        ranked = run_detection(panel, config=cfg, features_df=feats)

        latest = ranked[ranked["date"] == "2025-12-05"].set_index("sku_id")

        # True stock-out must NOT appear in flagged candidates
        self.assertNotIn("SKU-OOS", latest.index)

        # Fast-mover phantom stockout must rank strictly ahead of slow-mover natural lull
        self.assertIn("SKU-FAST", latest.index)
        self.assertIn("SKU-SLOW", latest.index)
        self.assertLess(latest.loc["SKU-FAST", "rank"], latest.loc["SKU-SLOW", "rank"])
        self.assertGreater(latest.loc["SKU-FAST", "suspicion_score"], latest.loc["SKU-SLOW", "suspicion_score"])
        self.assertEqual(int(latest.loc["SKU-FAST", "consecutive_zero_days"]), 5)
        self.assertTrue(bool(latest.loc["SKU-SLOW", "is_slow_mover"]))
        self.assertIn("Recorded stock is 8 units", latest.loc["SKU-FAST", "explanation"])

    def test_promotion_aware_demand_increases_expected_demand(self) -> None:
        panel = self._build_synthetic_panel()
        cfg = DetectionConfig(method="statistical_demand", promo_lift=1.8)
        feats = compute_causal_features(panel, cfg)
        promo_row = feats[(feats["sku_id"] == "SKU-PROMO") & (feats["date"] == "2025-12-05")].iloc[0]
        non_promo_row = feats[(feats["sku_id"] == "SKU-PROMO") & (feats["date"] == "2025-12-01")].iloc[0]
        self.assertEqual(int(promo_row["on_promotion"]), 1)
        self.assertGreater(promo_row["expected_demand"], non_promo_row["expected_demand"])

    def test_top_20_cap_and_under_20_candidates(self) -> None:
        # 30 candidates on S1, 7 candidates on S2
        dates = ["2025-12-01", "2025-12-02", "2025-12-03"]
        sales_rows, inv_rows = [], []
        for d_idx, d in enumerate(dates):
            for i in range(30):
                sales_rows.append({"date": d, "store_id": "S1", "sku_id": f"K-{i:03d}", "units_sold": 3 if d_idx == 0 else 0})
                inv_rows.append({"date": d, "store_id": "S1", "sku_id": f"K-{i:03d}", "recorded_stock": 5})
            for i in range(7):
                sales_rows.append({"date": d, "store_id": "S2", "sku_id": f"K-{i:03d}", "units_sold": 2 if d_idx == 0 else 0})
                inv_rows.append({"date": d, "store_id": "S2", "sku_id": f"K-{i:03d}", "recorded_stock": 4})

        panel = prepare_panel(pd.DataFrame(sales_rows), pd.DataFrame(inv_rows))
        ranked = run_detection(panel, config=DetectionConfig(budget=DAILY_INSPECTION_BUDGET))
        s1_day = ranked[(ranked["store_id"] == "S1") & (ranked["date"] == "2025-12-03")]
        s2_day = ranked[(ranked["store_id"] == "S2") & (ranked["date"] == "2025-12-03")]
        self.assertEqual(len(s1_day), 20)
        self.assertEqual(len(s2_day), 7)

    def test_evaluator_compatibility_under_20_and_metrics(self) -> None:
        preds = pd.DataFrame(
            [
                {"date": "2025-12-03", "store_id": "S2", "sku_id": "K-000", "rank": 1, "suspicion_score": 88.0},
                {"date": "2025-12-03", "store_id": "S2", "sku_id": "K-001", "rank": 2, "suspicion_score": 72.0},
                {"date": "2025-12-03", "store_id": "S2", "sku_id": "K-002", "rank": 3, "suspicion_score": 50.0},
            ]
        )
        gt = pd.DataFrame(
            [
                {"date": "2025-12-03", "store_id": "S2", "sku_id": "K-000", "is_phantom_stockout": 1},
                {"date": "2025-12-03", "store_id": "S2", "sku_id": "K-001", "is_phantom_stockout": 0},
                {"date": "2025-12-03", "store_id": "S2", "sku_id": "K-002", "is_phantom_stockout": 0},
                {"date": "2025-12-03", "store_id": "S2", "sku_id": "K-003", "is_phantom_stockout": 1},
            ]
        )
        res = evaluate_predictions(preds, gt)
        self.assertEqual(res["total_evaluated_store_days"], 1)
        self.assertEqual(res["store_days_under_20"], 1)
        self.assertAlmostEqual(res["precision_at_20"], 1 / 3, places=3)
        self.assertAlmostEqual(res["recall"], 0.5, places=3)


class TestValidationAndCleaning(unittest.TestCase):
    def test_missing_columns_invalid_dates_duplicates_and_negatives(self) -> None:
        bad_csv = b"date,store_id,sku_id,units_sold\nnot-a-date,S1,SKU-1,-3\n2025-12-01,S1,SKU-1,4\n2025-12-01,S1,SKU-1,2\n"
        df = parse_csv_bytes(bad_csv)
        report, _ = validate_dataframe(df, "sales")
        self.assertFalse(report.valid)
        self.assertEqual(report.invalid_dates, 1)
        self.assertEqual(report.negative_value_rows, 1)
        self.assertEqual(report.duplicate_rows, 1)

        missing_col_csv = b"date,store_id,units_sold\n2025-12-01,S1,5\n"
        rep2, _ = validate_dataframe(parse_csv_bytes(missing_col_csv), "sales")
        self.assertFalse(rep2.valid)
        self.assertIn("sku_id", rep2.missing_columns)

    def test_deduplication_aggregates_sales_deterministically(self) -> None:
        csv_bytes = b"date,store_id,sku_id,units_sold\n2025-12-01,S1,SKU-1,4\n2025-12-01,S1,SKU-1,3\n"
        rep, df = validate_dataframe(parse_csv_bytes(csv_bytes), "sales")
        self.assertTrue(rep.valid)
        self.assertEqual(rep.duplicate_rows, 1)
        clean = deduplicate_dataset(df, "sales")
        self.assertEqual(len(clean), 1)
        self.assertEqual(int(clean.iloc[0]["units_sold"]), 7)


class TestFastAPIEndpoints(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._tmp_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        settings.db_path = Path(cls._tmp_dir.name) / "test_pg.db"
        settings.runtime_dir = Path(cls._tmp_dir.name) / "runtime"
        init_db()
        workspace.datasets.clear()
        workspace.panel_df = pd.DataFrame()
        workspace.features_df = pd.DataFrame()
        workspace.ranked_df = pd.DataFrame()

    @classmethod
    def tearDownClass(cls) -> None:
        gc.collect()
        cls._tmp_dir.cleanup()

    def test_auth_rbac_overview_queue_investigation_export_and_eval(self) -> None:
        # Health
        health = health_check()
        self.assertEqual(health["status"], "ok")

        # Password hashing verification
        pw_hash = hash_password("SecurePass99")
        self.assertTrue(verify_password("SecurePass99", pw_hash))
        self.assertFalse(verify_password("WrongPass", pw_hash))

        # Missing bearer token rejected
        with self.assertRaises(HTTPException) as unauth_ctx:
            extract_bearer_token(None)
        self.assertEqual(unauth_ctx.exception.status_code, 401)

        # Invalid login rejected
        with self.assertRaises(HTTPException) as bad_ctx:
            login(LoginRequest(email="wrong@phantomguard.demo", password="bad"))
        self.assertEqual(bad_ctx.exception.status_code, 401)

        # Admin login
        admin_auth = login(LoginRequest(email="admin@phantomguard.demo", password="Admin@2026"))
        self.assertTrue(admin_auth["authenticated"])
        self.assertEqual(admin_auth["role"], ROLE_ADMIN)
        admin_user = get_current_user(admin_auth["token"])

        # Admin overview & queue
        ov_data = get_overview(store_id="ALL", date=None, user=admin_user)
        self.assertTrue(ov_data["is_sample_data"])
        self.assertEqual(ov_data["summary"]["total_stores"], 8)
        self.assertEqual(ov_data["summary"]["per_store_budget"], 20)
        self.assertTrue(ov_data["opportunity_at_risk"]["available"])

        stores = list_stores(user=admin_user)["stores"]
        first_store = stores[0]["store_id"]
        q = get_daily_queue(store_id=first_store, date=None, search=None, priority="ALL", user=admin_user)
        self.assertLessEqual(len(q["items"]), 20)
        self.assertGreater(len(q["items"]), 0)

        first_sku = q["items"][0]["sku_id"]
        inv = get_sku_investigation(store_id=first_store, sku_id=first_sku, date=None, lookback_days=45, user=admin_user)
        self.assertGreater(len(inv["chart_series"]), 0)

        exp = export_daily_queue(store_id=first_store, date=None, user=admin_user)
        self.assertEqual(exp.media_type, "text/csv")

        # Evaluation status before run & Admin run
        ev_before = get_evaluation(_user=admin_user)
        self.assertFalse(ev_before["evaluated"])
        ev_json = run_evaluation(EvaluationRequest(min_streak_days=3), _admin=admin_user)
        self.assertTrue(ev_json["evaluated"])
        self.assertGreater(ev_json["result"]["best_model"]["precision_at_20"], 0.0)

        # Store Manager RBAC: only STR-001, blocked from STR-002, ALL, and evaluation/admin endpoints
        sm_auth = login(LoginRequest(email="manager@phantomguard.demo", password="Phantom@2026"))
        self.assertEqual(sm_auth["redirect_route"], "/queue")
        sm_user = get_current_user(sm_auth["token"])
        self.assertEqual([s["store_id"] for s in list_stores(user=sm_user)["stores"]], ["STR-001"])
        with self.assertRaises(HTTPException) as sm_all_ctx:
            get_overview(store_id="ALL", date=None, user=sm_user)
        self.assertEqual(sm_all_ctx.exception.status_code, 403)
        with self.assertRaises(HTTPException) as sm_str2_ctx:
            get_daily_queue(store_id="STR-002", date=None, search=None, priority="ALL", user=sm_user)
        self.assertEqual(sm_str2_ctx.exception.status_code, 403)
        with self.assertRaises(HTTPException) as sm_eval_ctx:
            require_roles(ROLE_REGIONAL_MANAGER, ROLE_ADMIN)(sm_user)
        self.assertEqual(sm_eval_ctx.exception.status_code, 403)

        # Regional Manager RBAC: sees 3 assigned stores, read-only evaluation allowed, STR-004 & run_eval blocked
        rm_auth = login(LoginRequest(email="regional@phantomguard.demo", password="Regional@2026"))
        rm_user = get_current_user(rm_auth["token"])
        self.assertEqual(
            [s["store_id"] for s in list_stores(user=rm_user)["stores"]],
            ["STR-001", "STR-002", "STR-003"],
        )
        rm_ov = get_overview(store_id="ALL", date=None, user=rm_user)
        self.assertEqual(rm_ov["summary"]["total_stores"], 3)
        self.assertTrue(get_evaluation(_user=rm_user)["evaluated"])
        with self.assertRaises(HTTPException) as rm_str4_ctx:
            get_daily_queue(store_id="STR-004", date=None, search=None, priority="ALL", user=rm_user)
        self.assertEqual(rm_str4_ctx.exception.status_code, 403)
        with self.assertRaises(HTTPException) as rm_run_ctx:
            require_roles(ROLE_ADMIN)(rm_user)
        self.assertEqual(rm_run_ctx.exception.status_code, 403)

        # Admin invitation onboarding & logout revocation
        inv_res = issue_invitation(
            AdminCreateInviteRequest(
                email="newmgr@phantomguard.demo",
                display_name="New Store Manager",
                role=ROLE_STORE_MANAGER,
                assigned_stores=["STR-004"],
            ),
            admin=admin_user,
        )
        code = inv_res["invitation"]["invite_code"]
        reg_auth = register_invited_employee(
            InviteRegisterRequest(
                email="newmgr@phantomguard.demo",
                invite_code=code,
                password="NewManager99",
            )
        )
        self.assertEqual(reg_auth["role"], ROLE_STORE_MANAGER)
        self.assertEqual(reg_auth["assigned_stores"], ["STR-004"])

        # Reusing invite fails
        with self.assertRaises(HTTPException) as reuse_ctx:
            register_invited_employee(
                InviteRegisterRequest(
                    email="newmgr@phantomguard.demo",
                    invite_code=code,
                    password="NewManager99",
                )
            )
        self.assertEqual(reuse_ctx.exception.status_code, 409)

        # Logout revokes token
        logout(token=reg_auth["token"])
        with self.assertRaises(HTTPException) as revoked_ctx:
            get_current_user(reg_auth["token"])
        self.assertEqual(revoked_ctx.exception.status_code, 401)

        # Admin direct account creation
        created = create_employee_account(
            AdminCreateUserRequest(
                email="analyst2@phantomguard.demo",
                display_name="Second Analyst",
                password="AnalystPass2",
                role=ROLE_ADMIN,
                assigned_stores=["*"],
            ),
            _admin=admin_user,
        )
        self.assertEqual(created["user"]["role"], ROLE_ADMIN)

        # Invalid CSV upload rejected via workspace validation
        bad_res = workspace.upload_csv("sales", "bad.csv", b"date,store_id,units_sold\nbad,S1,5\n")
        self.assertFalse(bad_res["accepted"])
        self.assertIn("sku_id", bad_res["report"]["missing_columns"])

    def test_opportunity_unavailable_without_price(self) -> None:
        admin_auth = login(LoginRequest(email="admin@phantomguard.demo", password="Admin@2026"))
        admin_user = get_current_user(admin_auth["token"])
        sales_no_price = b"date,store_id,sku_id,units_sold\n2025-12-01,S1,K1,4\n2025-12-02,S1,K1,0\n2025-12-03,S1,K1,0\n"
        inv_no_price = b"date,store_id,sku_id,recorded_stock\n2025-12-01,S1,K1,10\n2025-12-02,S1,K1,6\n2025-12-03,S1,K1,6\n"
        r1 = workspace.upload_csv("sales", "sales.csv", sales_no_price)
        r2 = workspace.upload_csv("inventory", "inv.csv", inv_no_price)
        self.assertTrue(r1["accepted"])
        self.assertTrue(r2["accepted"])
        ov = get_overview(store_id="ALL", date="2025-12-03", user=admin_user)
        self.assertFalse(ov["is_sample_data"])
        self.assertFalse(ov["opportunity_at_risk"]["available"])
        self.assertIn("unavailable", ov["opportunity_at_risk"]["reason"].lower())
        workspace.load_sample_dataset()


if __name__ == "__main__":
    unittest.main()
