# PhantomGuard — The Phantom Stock-Out Detector

**ZENITH'2k26 | MLR Institute of Technology | Problem ID: RT-01**

### Finding the stock that exists in the system but may be missing from the shelf.

## 1. The Problem We're Solving

Imagine a store where the inventory system shows that 6 units of a product are available. But when a customer walks in, the shelf is empty.

Those 6 units might have been misplaced, lost, or stolen. However, the inventory system still considers them available. As a result, the system does not trigger a reorder, the product may continue to appear available online, and sales quietly drop.

This is what we call a **phantom stock-out**.

The challenge is that traditional inventory systems rely heavily on recorded stock levels. They may not recognize that the physical availability of a product no longer matches what the system reports.

Checking every product in every store manually is also time-consuming and expensive.

**Our goal with PhantomGuard is simple:** help store teams identify which products should be physically checked first, instead of asking them to inspect everything.

## 2. Our Approach

We built PhantomGuard as an explainable, demand-aware retail analytics system.

Instead of simply flagging products that have zero sales, our system looks at the relationship between sales history, recorded inventory, promotions, and normal product demand.

It ranks the **Top 20 most suspicious SKUs per store per day**, giving store teams a focused list for morning physical shelf verification.

### How the detection works

**1. Detecting unexpected zero sales**

We estimate how many units a product would normally be expected to sell. If a product repeatedly records zero sales while the inventory system continues to show positive stock, the system accumulates evidence of a possible phantom stock-out.

**2. Understanding normal demand**

We use an Exponentially Weighted Moving Average (EWMA) to estimate demand from previous in-stock days. This helps the model understand what is normal for each product.

**3. Accounting for weekly patterns**

Sales can naturally vary depending on the day of the week. We use shrunk day-of-week seasonality to account for these patterns without allowing limited historical data to dominate predictions.

**4. Considering promotions**

A product running a promotion may be expected to sell more than usual. Our detection logic accounts for promotion-related demand changes instead of treating every zero-sale day equally.

**5. Protecting slow-moving products**

Some products naturally sell infrequently. We reduce the influence of normal inactivity so that slow-moving products do not unnecessarily occupy the limited inspection list.

**6. Checking inventory consistency**

If recorded inventory remains unchanged at a positive quantity across several consecutive zero-sale days, this becomes another suspicious signal.

### Our detection methods

We implemented and compared three approaches:

- **Baseline Streak:** Identifies suspicious consecutive zero-sale patterns.
- **Statistical Demand:** Uses expected demand and zero-sales surprise to identify unusual inactivity.
- **Hybrid Isolation Forest:** Combines demand-based signals with chronological Isolation Forest anomaly detection.

We also use chronological, out-of-time evaluation to compare the approaches without randomly mixing future information into historical training data.

### What makes the output useful?

Every flagged SKU comes with a data-backed explanation describing why it was selected.

The system also supports optional signal hypotheses. These are possible explanations for unusual patterns, not confirmed reasons for missing stock.

The final recommendation list is strictly limited to 20 SKUs per store-day. If fewer than 20 eligible products are available, the system returns only those available rather than adding unnecessary entries.

## 3. Design & Technology Stack

We wanted to build something that could be used by actual store teams, not just a model that produces anomaly scores in a notebook.

That is why we developed both a detection backend and a dashboard.

### Technology used

| Component | Technology |
|---|---|
| Frontend | React, TypeScript, Vite |
| Styling | CSS |
| Backend | Python, FastAPI |
| Data Processing | Pandas |
| Detection & Analytics | Statistical demand modeling, EWMA, Isolation Forest |
| API Validation | Pydantic |
| Database | SQLite |
| Authentication | PBKDF2-HMAC-SHA256 password hashing |
| API Documentation | FastAPI Swagger UI |
| Testing | Python unittest |
| Evaluation | Custom chronological evaluation pipeline |

### System Architecture

1. **Data Input:** Sales, inventory, promotions, and store information are uploaded as CSV files.
2. **Data Validation:** The backend checks schemas, dates, missing values, duplicate records, and invalid or negative quantities.
3. **Demand Analysis:** Historical sales patterns, weekly seasonality, promotions, and inventory consistency are analyzed.
4. **Anomaly Detection:** The detection engine calculates suspiciousness signals for eligible SKU-store records.
5. **Prioritization:** The system ranks the candidates and selects up to 20 SKUs per store per day.
6. **Dashboard:** Store teams can review priorities, investigate individual SKUs, and understand why an item was flagged.

### Dashboard Features

PhantomGuard includes six functional dashboard pages:

- **Overview:** A summary of the current inventory analysis and key indicators.
- **Daily Priority Queue:** Displays the highest-priority SKUs requiring physical verification.
- **SKU Investigation:** Allows users to examine individual product histories and suspicious signals.
- **Data Upload:** Supports CSV uploads and validation feedback.
- **Model Performance:** Provides model comparison and evaluation results.
- **Settings:** Provides account and application settings.

### Role-Based Access

We implemented three access levels to reflect how different employees might use the system:

- **Store Manager:** Access restricted to the assigned store.
- **Regional Manager:** Access to assigned stores across the region.
- **Admin / Data Analyst:** Full access, including user management.

New employees cannot create administrator accounts themselves. An administrator must create their account or issue a single-use invitation code.

## 4. Validation & Honesty

We believe that a working prototype should be presented honestly. It is important to distinguish between what we have implemented, what we have tested, and what still needs validation using real retail data.

### An important note about our dataset

The official ZENITH'2k26 competition CSV files and `evaluate.py` were not included in the repository available to us during development.

To continue building and testing our solution, we created a synthetic sample dataset and a local evaluation script.

Our repository therefore includes:

- `sample_sales.csv`
- `sample_inventory.csv`
- `sample_promotions.csv`
- `sample_stores.csv`
- `sample_ground_truth.csv`

These files are generated sample data, not official competition data.

We also created `evaluation/evaluate.py` to provide a local evaluation workflow compatible with the expected evaluation interface.

**Please note:** Any metrics obtained from this sample dataset represent development and testing on synthetic data. They must not be interpreted as official ZENITH'2k26 results or as proof of real-world performance.

### What we validate

- Input schema and data quality.
- Handling of missing values and duplicate records.
- Detection of consecutive zero-sales patterns.
- Demand-aware anomaly scoring.
- Protection against future-data leakage.
- Comparison of different detection approaches.
- Chronological out-of-time model evaluation.
- Top-20 ranking enforcement per store-day.
- Availability of explanations for flagged SKUs.
- Transparent opportunity-at-risk calculations when selling-price information is available.

### Opportunity at Risk

When unit price or selling price is available, PhantomGuard estimates the potential sales opportunity associated with suspicious inventory records.

The calculation is presented transparently, with its underlying formula and assumptions.

This is an estimated opportunity at risk, not confirmed lost revenue, recovered revenue, or guaranteed business savings.

Actual recovery can only be established after physical verification and subsequent business action.

### Current Limitations

- Synthetic data cannot fully represent the complexity of real retail operations.
- A zero-sales pattern does not automatically mean that inventory is missing.
- The system cannot independently confirm theft, misplacement, or physical shelf availability.
- Detection quality must be evaluated using official competition data and independently verified labels.
- Opportunity-at-risk estimates depend on the availability and quality of pricing information.

Our next important validation step is to run the system against the official competition dataset and evaluate its ranking quality using the provided evaluation process.

## 5. Project Structure

```text
PhantomGuard/
│
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   └── routes.py
│   │   ├── core/
│   │   │   ├── config.py
│   │   │   └── database.py
│   │   ├── schemas/
│   │   │   └── api_schemas.py
│   │   ├── services/
│   │   │   ├── detection.py
│   │   │   ├── evaluation_service.py
│   │   │   ├── validation.py
│   │   │   └── workspace.py
│   │   └── main.py
│   ├── tests/
│   │   └── test_phantomguard.py
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── layouts/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── styles/
│   │   └── types/
│   ├── package.json
│   └── vite.config.ts
│
├── datasets/
│   ├── generate_sample_data.py
│   └── sample_*.csv
│
├── evaluation/
│   └── evaluate.py
│
├── docs/
│   ├── ARCHITECTURE.md
│   └── ASSUMPTIONS.md
│
└── run_backend.py
```

## 6. Running the Project Locally

### Prerequisites

- Python 3.10 or later
- Node.js and npm
- Git

### Step 1: Clone the repository

```bash
git clone https://github.com/bumikaa/PhantomGuard.git
cd PhantomGuard
```

Replace the repository URL above with the actual repository URL if the project is hosted under a different name.

### Step 2: Set up the backend

Run these commands from the project root:

```bash
python -m venv venv
```

Activate the virtual environment:

**Windows:**
```bash
venv\Scripts\activate
```

**Linux/macOS:**
```bash
source venv/bin/activate
```

Install dependencies:

```bash
pip install -r backend/requirements.txt
```

Start the backend:

```bash
python run_backend.py
```

Alternatively:

```bash
python -m uvicorn backend.app.main:app --reload --port 8001
```

The backend API will be available at:

- API Documentation: http://127.0.0.1:8001/docs
- Health Check: http://127.0.0.1:8001/api/health

**Note:** Run the backend from the repository root when using the commands above. Running bare `uvicorn` from inside the backend directory may cause Python import errors because the repository root is not on the module search path.

### Step 3: Set up the frontend

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the application:

http://localhost:5173

### Step 4: Demo Login Accounts

The project includes seeded accounts for local demonstration.

| Role | Email | Password |
|---|---|---|
| Store Manager | manager@phantomguard.demo | Phantom@2026 |
| Regional Manager | regional@phantomguard.demo | Regional@2026 |
| Admin / Data Analyst | admin@phantomguard.demo | Admin@2026 |

These are demonstration credentials only. Change them before deploying the application in any shared or production environment.

## 7. Running Tests & Evaluation

### Backend tests

From the repository root:

```bash
python -m unittest discover -s backend/tests -v
```

### Frontend production build

```bash
cd frontend
npm run build
```

### Generate the synthetic sample dataset

From the repository root:

```bash
python datasets/generate_sample_data.py
```

### Run the local model comparison

```bash
python -c "import pandas as pd; from backend.app.services.detection import prepare_panel; from backend.app.services.evaluation_service import run_chronological_evaluation; p=prepare_panel(pd.read_csv('datasets/sample_sales.csv'), pd.read_csv('datasets/sample_inventory.csv'), pd.read_csv('datasets/sample_promotions.csv'), pd.read_csv('datasets/sample_stores.csv')); print(run_chronological_evaluation(p, pd.read_csv('datasets/sample_ground_truth.csv'))['model_comparison'])"
```

Remember that the resulting evaluation is based on synthetic sample data, not official competition results.

## 8. Why PhantomGuard Matters

We focused on a specific problem that can easily go unnoticed in retail operations: the difference between what an inventory system reports and what might actually be available on the shelf.

Rather than replacing existing inventory systems or requiring employees to manually inspect every product, PhantomGuard aims to make physical verification more focused and efficient.

By combining historical demand, inventory consistency, promotions, and explainable anomaly detection, we want to help store teams spend their limited inspection time on the products that deserve attention first.

**Our idea is not to tell a store that its inventory is definitely wrong. It is to help the store know where to look first.**

---

**Built for ZENITH'2k26 | Problem RT-01 | MLR Institute of Technology**

*PhantomGuard — Because recorded stock and real stock are not always the same.*
