export type RoleType = "store_manager" | "regional_manager" | "admin";

export interface AuthSession {
  authenticated: boolean;
  user_id: number;
  email: string;
  display_name: string;
  role: RoleType;
  role_label: string;
  assigned_stores: string[];
  permissions: string[];
  redirect_route: string;
  token: string;
  expires_at: string;
}

export interface ManagedUser {
  id: number;
  email: string;
  display_name: string;
  role: RoleType;
  assigned_stores: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserInvitation {
  invite_code: string;
  email: string;
  display_name: string;
  role: RoleType;
  assigned_stores: string[];
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
}

export interface StoreInfo {
  store_id: string;
  store_name: string;
  store_format?: string;
  store_size?: string;
  city_tier?: string;
}

export interface QueueItem {
  date: string;
  store_id: string;
  store_name?: string;
  store_format?: string;
  sku_id: string;
  product_name?: string;
  category?: string;
  rank: number;
  recorded_stock: number;
  units_sold: number;
  unit_price?: number | null;
  consecutive_zero_days: number;
  static_stock_days: number;
  expected_demand: number;
  base_demand_est?: number;
  selling_frequency_28d: number;
  days_since_last_sale?: number;
  poisson_surprise?: number;
  on_promotion: number;
  promo_type?: string;
  is_slow_mover: boolean;
  suspicion_score: number;
  priority_level: "High" | "Medium" | "Low" | "Not Flagged";
  signal_hypothesis: string;
  explanation: string;
}

export interface OpportunityAtRisk {
  available: boolean;
  reason?: string;
  currency?: string;
  flagged_skus_included?: number;
  stores_included?: number;
  avg_expected_daily_demand?: number;
  avg_unit_price?: number;
  daily_sales_at_risk?: number;
  assumed_affected_days_per_year?: number;
  estimated_annual_opportunity_at_risk: number | null;
  confirmed_recovered_revenue: number | null;
  formula: string | null;
  disclaimer?: string;
}

export interface OverviewResponse {
  is_sample_data: boolean;
  processing_status: string;
  selected_store_id: string;
  selected_date: string;
  detection_method?: string;
  summary: {
    total_stores: number;
    total_skus: number;
    skus_analyzed: number;
    suspicious_skus_detected: number;
    high_priority_count: number;
    daily_inspection_capacity: number;
    per_store_budget: number;
  };
  daily_trend: Array<{
    date: string;
    flagged_skus: number;
    high_priority: number;
    medium_priority: number;
    avg_suspicion_score: number;
  }>;
  store_distribution: Array<{
    store_id: string;
    store_name: string;
    queued_skus: number;
    high_priority: number;
    medium_priority: number;
    avg_score: number;
  }>;
  recent_high_priority: QueueItem[];
  opportunity_at_risk: OpportunityAtRisk;
}

export interface QueueResponse {
  is_sample_data: boolean;
  store_id: string | null;
  date: string | null;
  budget: number;
  items: QueueItem[];
  total_count: number;
}

export interface SkuInvestigationResponse {
  is_sample_data: boolean;
  is_in_top_20: boolean;
  summary: QueueItem;
  chart_series: Array<{
    date: string;
    units_sold: number;
    recorded_stock: number;
    expected_demand: number;
    on_promotion: number;
    suspicious_zero_period: boolean;
  }>;
  disclaimer: string;
}

export interface ValidationReport {
  dataset_type: string;
  valid: boolean;
  row_count: number;
  columns: string[];
  missing_columns: string[];
  missing_value_counts: Record<string, number>;
  total_missing_values: number;
  duplicate_rows: number;
  invalid_dates: number;
  negative_value_rows: number;
  date_min: string | null;
  date_max: string | null;
  errors: string[];
  warnings: string[];
  preview_rows: Record<string, unknown>[];
}

export interface DatasetStatusResponse {
  is_sample_data: boolean;
  processing_status: string;
  last_error: string | null;
  loaded_datasets: Array<{
    dataset_type: string;
    filename: string;
    row_count: number;
    is_sample: boolean;
    validation: ValidationReport;
    uploaded_at: string;
  }>;
  ready_for_detection: boolean;
  has_ground_truth: boolean;
  total_panel_rows: number;
}

export interface EvaluationDetails {
  status: string;
  precision_at_20: number;
  recall: number;
  f1_score: number;
  total_evaluated_store_days: number;
  store_days_under_20: number;
  total_ground_truth_rows: number;
  total_ground_truth_positives: number;
  true_positives: number;
  false_positives: number;
  false_negatives: number;
  store_wise: Array<{
    store_id: string;
    store_days: number;
    precision_at_20: number;
    recall: number;
    tp: number;
    fp: number;
    fn: number;
  }>;
  sku_wise_top_errors: Array<{
    sku_id: string;
    fp: number;
    fn: number;
    total_errors: number;
  }>;
  false_positive_analysis: Array<{ category: string; count: number; share: number }>;
  false_negative_analysis: Array<{ category: string; count: number; share: number }>;
  daily_trend: Array<{
    date: string;
    precision_at_20: number;
    recall: number;
    tp: number;
    fp: number;
    fn: number;
  }>;
}

export interface EvaluationResponse {
  evaluated: boolean;
  message?: string;
  created_at?: string;
  has_ground_truth: boolean;
  is_sample_data: boolean;
  result: null | {
    status: string;
    train_cutoff_date: string;
    validation_start_date: string;
    validation_end_date: string;
    min_streak_days: number;
    baseline: {
      method: string;
      label: string;
      precision_at_20: number;
      recall: number;
      f1_score: number;
      true_positives: number;
      false_positives: number;
      false_negatives: number;
      evaluated_store_days: number;
    };
    best_model: {
      method: string;
      label: string;
      precision_at_20: number;
      recall: number;
      f1_score: number;
      true_positives: number;
      false_positives: number;
      false_negatives: number;
      evaluated_store_days: number;
    };
    model_comparison: Array<{
      method: string;
      label: string;
      precision_at_20: number;
      recall: number;
      f1_score: number;
      true_positives: number;
      false_positives: number;
      false_negatives: number;
      evaluated_store_days: number;
    }>;
    threshold_tuning: Array<{
      min_streak_days: number;
      precision_at_20: number;
      recall: number;
      f1_score: number;
    }>;
    baseline_details: EvaluationDetails;
    best_model_details: EvaluationDetails;
  };
}

export interface AppSettings {
  default_store_id: string | null;
  default_date: string | null;
  detection_method: "baseline_streak" | "statistical_demand" | "hybrid_isoforest";
  min_streak_days: number;
  promo_lift: number;
  slow_mover_penalty: number;
  inspection_budget: number;
  is_sample_data: boolean;
}
