import { useEffect, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { Award, CheckCircle2, Loader2, Play, ShieldCheck, Sliders } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { SampleBanner } from "@/components/ui/SampleBanner";
import { api } from "@/services/api";
import { formatPercent } from "@/lib/utils";
import type { EvaluationResponse } from "@/types/api";

export function ModelPerformancePage({ canRunEvaluation = true }: { canRunEvaluation?: boolean }) {
  const [evalState, setEvalState] = useState<EvaluationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [minStreak, setMinStreak] = useState(3);

  useEffect(() => {
    setLoading(true);
    api
      .getEvaluation()
      .then((res) => setEvalState(res))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load evaluation status."))
      .finally(() => setLoading(false));
  }, []);

  const handleRunEvaluation = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await api.runEvaluation(minStreak);
      setEvalState(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run evaluator.");
    } finally {
      setRunning(false);
    }
  };

  const result = evalState?.result;

  return (
    <div className="space-y-6">
      <SampleBanner isSampleData={Boolean(evalState?.is_sample_data)} />

      {/* Evaluator Control Header */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1B3540] text-[#E98B45]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-heading text-sm font-bold text-[#1B3540]">
                Chronological Evaluation &amp; Official-Compatible Scoring (evaluate.py)
              </h2>
              <p className="mt-0.5 text-xs text-[#5B6468]">
                Evaluates Top-20 rankings per store-day on the out-of-time validation window without ground-truth feature leakage.
              </p>
            </div>
          </div>

          {canRunEvaluation ? (
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/70 px-3 py-2 text-xs">
                <Sliders className="h-3.5 w-3.5 text-[#373052]" aria-hidden="true" />
                <span className="text-[#5B6468]">Streak N:</span>
                <select
                  value={minStreak}
                  onChange={(e) => setMinStreak(Number(e.target.value))}
                  className="bg-transparent font-mono-num font-semibold text-[#1B3540] focus:outline-none cursor-pointer"
                >
                  {[2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} days
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                disabled={running || !evalState?.has_ground_truth}
                onClick={handleRunEvaluation}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1B3540] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#142830] disabled:opacity-50 cursor-pointer"
              >
                {running ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Running Evaluator...
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 text-[#E98B45]" aria-hidden="true" />
                    Run Evaluator
                  </>
                )}
              </button>
            </div>
          ) : (
            <Badge variant="outline">Read-Only Regional Summary</Badge>
          )}
        </CardContent>
      </Card>

      {error && (
        <div role="alert" className="rounded-2xl border border-[#E98B45]/50 bg-[#FFFFFF] p-4 text-xs text-[#9A4B12]">
          {error}
        </div>
      )}

      {loading && (
        <div className="h-52 animate-pulse rounded-2xl border border-[#E8ECEB] bg-[#FFFFFF]" />
      )}

      {!loading && !evalState?.evaluated && (
        <Card>
          <CardContent className="py-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F5F3EF] text-[#373052]">
              <Award className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="mt-4 font-heading text-base font-bold text-[#1B3540]">
              {evalState?.message || "Evaluation not performed yet."}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs text-[#5B6468]">
              {evalState?.has_ground_truth
                ? 'Click "Run Evaluator" above to execute chronological validation and compute real Precision@20 and Recall metrics.'
                : "Ground-truth labels CSV is not loaded. Upload ground_truth labels in Data Upload to run evaluation."}
            </p>
          </CardContent>
        </Card>
      )}

      {result && (
        <>
          {/* Summary Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8ECEB] bg-[#FFFFFF] px-5 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#1B3540]">
                <CheckCircle2 className="h-4 w-4 text-[#E98B45]" aria-hidden="true" />
                Best Validated Model: {result.best_model.label}
              </span>
              <span className="text-[#E8ECEB]">|</span>
              <span className="text-[#5B6468]">
                Train Cutoff: <strong className="font-mono-num text-[#202426]">{result.train_cutoff_date}</strong>
              </span>
              <span className="text-[#E8ECEB]">|</span>
              <span className="text-[#5B6468]">
                Validation Window:{" "}
                <strong className="font-mono-num text-[#202426]">
                  {result.validation_start_date} → {result.validation_end_date}
                </strong>
              </span>
            </div>
            <Badge variant="teal">
              {result.best_model_details.total_evaluated_store_days} Audited Store-Days
            </Badge>
          </div>

          {/* Primary Metrics Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-5">
                <div className="text-xs text-[#5B6468]">Improved Model Precision@20</div>
                <div className="mt-1.5 font-heading text-3xl font-bold text-[#1B3540] tabular-nums">
                  {formatPercent(result.best_model.precision_at_20, 2)}
                </div>
                <div className="mt-1 text-xs text-[#5B6468]">
                  Baseline: <span className="font-mono-num font-semibold">{formatPercent(result.baseline.precision_at_20, 2)}</span>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <div className="text-xs text-[#5B6468]">Improved Model Recall</div>
                <div className="mt-1.5 font-heading text-3xl font-bold text-[#E98B45] tabular-nums">
                  {formatPercent(result.best_model.recall, 2)}
                </div>
                <div className="mt-1 text-xs text-[#5B6468]">
                  Baseline: <span className="font-mono-num font-semibold">{formatPercent(result.baseline.recall, 2)}</span>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <div className="text-xs text-[#5B6468]">True Positives Caught (Top-20)</div>
                <div className="mt-1.5 font-heading text-3xl font-bold text-[#373052] tabular-nums">
                  {result.best_model.true_positives} / {result.best_model_details.total_ground_truth_positives}
                </div>
                <div className="mt-1 text-xs text-[#5B6468]">
                  Missed (FN): {result.best_model.false_negatives} (vs {result.baseline.false_negatives} baseline)
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <div className="text-xs text-[#5B6468]">Store-Days &lt; 20 Candidates</div>
                <div className="mt-1.5 font-heading text-3xl font-bold text-[#202426] tabular-nums">
                  {result.best_model_details.store_days_under_20}
                </div>
                <div className="mt-1 text-xs text-[#5B6468]">
                  Handled cleanly via exact denominator K
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Model Comparison & Threshold Tuning Charts */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Baseline vs. Improved Approaches</CardTitle>
                  <CardDescription>Out-of-time Precision@20 and Recall comparison</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={result.model_comparison.map((m) => ({
                      name: m.method === "baseline_streak" ? "Baseline" : m.method === "statistical_demand" ? "Poisson Stat" : "Hybrid IsoForest",
                      precision_pct: Number((m.precision_at_20 * 100).toFixed(2)),
                      recall_pct: Number((m.recall * 100).toFixed(2)),
                    }))}
                    margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid stroke="#E8ECEB" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#5B6468" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#5B6468" }} unit="%" />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#FFFFFF", borderColor: "#E8ECEB", borderRadius: "12px", fontSize: "12px" }}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Bar dataKey="precision_pct" name="Precision@20 (%)" fill="#1B3540" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="recall_pct" name="Recall (%)" fill="#E98B45" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Store-Wise Precision@20 &amp; Recall</CardTitle>
                  <CardDescription>Per-store validation breakdown for {result.best_model.label}</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={result.best_model_details.store_wise.map((s) => ({
                      store_id: s.store_id,
                      precision_pct: Number((s.precision_at_20 * 100).toFixed(1)),
                      recall_pct: Number((s.recall * 100).toFixed(1)),
                    }))}
                    margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid stroke="#E8ECEB" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="store_id" tick={{ fontSize: 11, fill: "#5B6468" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#5B6468" }} unit="%" />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#FFFFFF", borderColor: "#E8ECEB", borderRadius: "12px", fontSize: "12px" }}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Bar dataKey="precision_pct" name="Precision@20 (%)" fill="#373052" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="recall_pct" name="Recall (%)" fill="#E98B45" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Threshold Tuning + Error Analysis */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-5">
              <CardHeader>
                <div>
                  <CardTitle>Threshold Tuning (Consecutive Zeros N)</CardTitle>
                  <CardDescription>Validation Recall &amp; Precision@20 across streak N = 2..5</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={result.threshold_tuning.map((t) => ({
                      n: `N=${t.min_streak_days}`,
                      precision_pct: Number((t.precision_at_20 * 100).toFixed(2)),
                      recall_pct: Number((t.recall * 100).toFixed(2)),
                    }))}
                    margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid stroke="#E8ECEB" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="n" tick={{ fontSize: 11, fill: "#5B6468" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#5B6468" }} unit="%" />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#FFFFFF", borderColor: "#E8ECEB", borderRadius: "12px", fontSize: "12px" }}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Line type="monotone" dataKey="recall_pct" name="Recall (%)" stroke="#E98B45" strokeWidth={2.2} />
                    <Line type="monotone" dataKey="precision_pct" name="Precision@20 (%)" stroke="#1B3540" strokeWidth={2.2} />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card className="lg:col-span-7">
              <CardHeader>
                <div>
                  <CardTitle>False-Positive &amp; False-Negative Error Analysis</CardTitle>
                  <CardDescription>Scenario breakdown for remaining errors in Top-20 evaluation</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/60 p-4">
                  <div className="text-xs font-bold text-[#1B3540]">
                    False Positives ({result.best_model.false_positives})
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#5B6468]">
                    Note: When true positives &lt; 20/store-day, filling the 20-shelf budget includes normal non-phantom items.
                  </p>
                  <ul className="mt-3 space-y-1.5 text-xs">
                    {result.best_model_details.false_positive_analysis.map((item) => (
                      <li key={item.category} className="flex items-center justify-between">
                        <span className="font-medium text-[#202426]">{item.category}</span>
                        <span className="font-mono-num text-[#5B6468]">
                          {item.count} ({(item.share * 100).toFixed(1)}%)
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/60 p-4">
                  <div className="text-xs font-bold text-[#9A4B12]">
                    False Negatives ({result.best_model.false_negatives})
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#5B6468]">
                    Ground-truth phantom stock-outs outside the Top-20 budget.
                  </p>
                  <ul className="mt-3 space-y-1.5 text-xs">
                    {result.best_model_details.false_negative_analysis.length === 0 ? (
                      <li className="text-[#5B6468]">0 missed positives.</li>
                    ) : (
                      result.best_model_details.false_negative_analysis.map((item) => (
                        <li key={item.category} className="flex items-center justify-between">
                          <span className="font-medium text-[#202426]">{item.category}</span>
                          <span className="font-mono-num text-[#5B6468]">
                            {item.count} ({(item.share * 100).toFixed(1)}%)
                          </span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
