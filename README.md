# PhantomGuard — The Phantom Stock-Out Detector

> **ZENITH'2k26 | MLR Institute of Technology | Problem ID: RT-01**

PhantomGuard is an explainable, demand-aware retail analytics system that analyzes daily SKU sales, system-recorded on-hand inventory, promotion schedules, and store metadata to surface the **Top 20 most suspicious SKUs per store per day** for morning physical shelf verification.

> **Important Notice on Sample Data**: Because official ZENITH'2k26 competition CSVs and `evaluate.py` were not included in this repository, the workspace ships with a **clearly labelled synthetic sample dataset** (`datasets/sample_*.csv`) and an **official-compatible local evaluator** (`evaluation/evaluate.py`). Never present sample dataset metrics as official hackathon results.

---

## Core Capabilities

- **Strictly Causal Detection Engine (`backend/app/services/detection.py`)**:
  - **Poisson Zero-Sales Surprise**: Accumulates expected daily demand ($\lambda_t$) over consecutive zero-sale days while `recorded_stock > 0`.
  - **Causal Demand Modeling**: EWMA baseline over prior in-stock days, shrunk day-of-week seasonality, and promotion-lift awareness without future leakage.
  - **Slow-Mover Protection**: Dampens naturally low-frequency SKUs so normal inactivity does not crowd out high-velocity phantom stock-outs.
  - **Frozen-Inventory Consistency**: Rewards static positive `recorded_stock` streaks across zero-sales days.
  - **Model Comparison**: Benchmarks `baseline_streak`, `statistical_demand`, and `hybrid_isoforest` (chronological Isolation Forest) via out-of-time validation.
- **Top-20 Daily Ranking & Budget Enforcement**:
  - Strictly caps daily recommendations at **20 SKUs per store-day** (and cleanly returns $K < 20$ when fewer candidates exist).
  - Generates data-backed explanations for every flagged item and optional non-binding signal hypotheses.
- **Strict CSV Ingestion & Validation (`backend/app/services/validation.py`)**:
  - Rejects invalid schemas, negative counts, unparseable dates, and reports missing values, duplicate keys, and 10-row previews.
- **Transparent Opportunity-at-Risk Arithmetic**:
  - Computes annualized sales opportunity at risk only when `unit_price` / `selling_price` is present, showing the exact formula and distinguishing estimated risk from confirmed recovered revenue.
- **Responsive Dashboard (`frontend/`)**:
  - Animated login page, persistent collapsible sidebar + mobile drawer, and 6 functional pages (`Overview`, `Daily Priority Queue`, `SKU Investigation`, `Data Upload`, `Model Performance`, `Settings`).

---

## Project Structure

```
.
├── backend/
│   ├── app/
│   │   ├── api/routes.py               # FastAPI endpoints & CSV export
│   │   ├── core/config.py              # Settings & fixed 20-SKU budget
│   │   ├── core/database.py            # SQLite persistence
│   │   ├── schemas/api_schemas.py      # Pydantic request/response schemas
│   │   ├── services/detection.py       # Causal features, scoring & ranking
│   │   ├── services/evaluation_service.py
│   │   ├── services/validation.py      # CSV validation & deduplication
│   │   ├── services/workspace.py       # Dataset & analytics orchestration
│   │   └── main.py                     # FastAPI entry point (/docs)
│   ├── tests/test_phantomguard.py      # Unit & integration tests
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/                 # Sidebar, TopBar, Cards, Badges
│   │   ├── layouts/DashboardLayout.tsx
│   │   ├── pages/                      # Login + 6 dashboard pages
│   │   ├── services/api.ts
│   │   ├── styles/index.css
│   │   └── types/api.ts
│   ├── package.json
│   └── vite.config.ts
├── datasets/
│   ├── generate_sample_data.py
│   └── sample_*.csv
├── evaluation/
│   └── evaluate.py
└── docs/
    ├── ARCHITECTURE.md
    └── ASSUMPTIONS.md
```

---

## Local Setup & Running

### 1. Backend (FastAPI)

Run from the project root (`e:\New folder\Product`):

```bash
pip install -r backend/requirements.txt
python run_backend.py
```

Or using `python -m uvicorn` from the project root:

```bash
python -m uvicorn backend.app.main:app --reload --port 8001
```

> **Note**: Always run from the repository root using `python run_backend.py` or `python -m uvicorn ...` (or from `backend/` using `python -m uvicorn app.main:app --reload --port 8001`). Running bare `uvicorn` inside `backend/` without the root on `PYTHONPATH` triggers `ModuleNotFoundError: No module named 'backend'`.

- Swagger API Documentation: `http://127.0.0.1:8001/docs`
- Health Endpoint: `http://127.0.0.1:8001/api/health`

### 2. Frontend (React + Vite + TypeScript)

```bash
cd frontend
npm install
npm run dev
```

- Open `http://localhost:5173`
- **Seeded Role-Based Accounts** *(passwords hashed with PBKDF2-HMAC-SHA256 in SQLite)*:
  - **Store Manager** (`STR-001` only): `manager@phantomguard.demo` / `Phantom@2026`
  - **Regional Manager** (`STR-001`, `STR-002`, `STR-003`): `regional@phantomguard.demo` / `Regional@2026`
  - **Admin / Data Analyst** (full access + User Management): `admin@phantomguard.demo` / `Admin@2026`
- New employees cannot self-register as Admin; an **Admin / Data Analyst** must create their account or issue a single-use invitation code via **User Management**, which the employee activates on the **Activate Invite** tab at login.

### 3. Running Automated Tests

```bash
python -m unittest discover -s backend/tests -v
```

### 4. Running Frontend Production Build Check

```bash
cd frontend
npm run build
```

### 5. Running CLI Evaluation

```bash
python datasets/generate_sample_data.py
python -c "import pandas as pd; from backend.app.services.detection import prepare_panel; from backend.app.services.evaluation_service import run_chronological_evaluation; p=prepare_panel(pd.read_csv('datasets/sample_sales.csv'), pd.read_csv('datasets/sample_inventory.csv'), pd.read_csv('datasets/sample_promotions.csv'), pd.read_csv('datasets/sample_stores.csv')); print(run_chronological_evaluation(p, pd.read_csv('datasets/sample_ground_truth.csv'))['model_comparison'])"
```
