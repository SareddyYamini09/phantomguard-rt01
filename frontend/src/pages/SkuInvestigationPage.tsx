import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceArea,
} from "recharts";
import { ArrowLeft, HelpCircle, ShieldAlert, Tag } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge, priorityVariant } from "@/components/ui/Badge";
import { SampleBanner } from "@/components/ui/SampleBanner";
import { api } from "@/services/api";
import type { QueueItem, SkuInvestigationResponse } from "@/types/api";

interface SkuInvestigationPageProps {
  selectedStore: string;
  selectedDate: string;
  queueItems: QueueItem[];
}

export function SkuInvestigationPage({
  selectedStore,
  selectedDate,
  queueItems,
}: SkuInvestigationPageProps) {
  const { storeId: paramStore, skuId: paramSku } = useParams();
  const navigate = useNavigate();

  const activeStore = paramStore || selectedStore;
  const activeSku = paramSku || queueItems[0]?.sku_id || "";

  const [lookback, setLookback] = useState(45);
  const [data, setData] = useState<SkuInvestigationResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeStore || !activeSku || activeStore === "ALL") return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getSkuInvestigation(activeStore, activeSku, selectedDate, lookback)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load SKU details.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeStore, activeSku, selectedDate, lookback]);

  // Compute suspicious zero-sales streak range for chart ReferenceArea
  const streakRange = React.useMemo(() => {
    if (!data?.chart_series.length) return null;
    const pts = data.chart_series.filter((p) => p.suspicious_zero_period);
    if (!pts.length) return null;
    return { start: pts[0].date, end: pts[pts.length - 1].date };
  }, [data]);

  if (!activeSku) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-[#5B6468]">
          Select a SKU from the Daily Priority Queue to investigate its sales and stock timeline.
        </CardContent>
      </Card>
    );
  }

  const s = data?.summary;

  return (
    <div className="space-y-6">
      <SampleBanner isSampleData={Boolean(data?.is_sample_data)} />

      {/* Top Action & Quick Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate("/queue")}
          className="inline-flex items-center gap-2 rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#1B3540] hover:bg-[#F5F3EF] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Daily Priority Queue
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          {queueItems.length > 0 && (
            <label className="inline-flex items-center gap-2 rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] px-3 py-1.5 text-xs">
              <span className="text-[#5B6468]">Jump to Top-20 SKU:</span>
              <select
                value={activeSku}
                onChange={(e) => navigate(`/investigate/${activeStore}/${e.target.value}`)}
                className="bg-transparent font-semibold text-[#1B3540] focus:outline-none cursor-pointer"
              >
                {queueItems.map((q) => (
                  <option key={q.sku_id} value={q.sku_id}>
                    #{q.rank} {q.sku_id} {q.product_name ? `— ${q.product_name}` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="inline-flex rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] p-0.5 text-xs">
            {[30, 45, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setLookback(d)}
                className={`rounded-lg px-2.5 py-1 font-medium cursor-pointer ${
                  lookback === d ? "bg-[#1B3540] text-[#FFFFFF]" : "text-[#5B6468] hover:text-[#1B3540]"
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl border border-[#E98B45]/50 bg-[#FFFFFF] p-4 text-xs text-[#9A4B12]">
          {error}
        </div>
      )}

      {loading && !data && (
        <div className="h-72 animate-pulse rounded-2xl border border-[#E8ECEB] bg-[#FFFFFF]" />
      )}

      {s && (
        <>
          {/* SKU Identity + Key Signals */}
          <Card>
            <CardContent className="p-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E8ECEB] pb-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-[#1B3540] px-2.5 py-1 font-mono-num text-xs font-semibold text-[#FFFFFF]">
                      {s.store_id}
                    </span>
                    <span className="font-mono-num text-sm font-bold text-[#1B3540]">{s.sku_id}</span>
                    {s.rank && <Badge variant="teal">Queue Rank #{s.rank}</Badge>}
                    <Badge variant={priorityVariant(s.priority_level)}>{s.priority_level} Priority</Badge>
                    {s.on_promotion === 1 && (
                      <Badge variant="promo">
                        <Tag className="h-3 w-3" aria-hidden="true" />
                        Promo: {s.promo_type || "Active"}
                      </Badge>
                    )}
                  </div>
                  <h2 className="mt-2 font-heading text-xl font-bold text-[#202426]">
                    {s.product_name || s.sku_id}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#5B6468]">
                    {s.store_name || s.store_id}
                    {s.category ? ` · Category: ${s.category}` : ""} · Snapshot Date: {s.date}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E8ECEB] bg-[#F5F3EF] px-4 py-3 text-right">
                  <div className="text-[11px] font-medium text-[#5B6468]">Suspicion Index (0–100)</div>
                  <div className="font-heading text-3xl font-bold text-[#1B3540] tabular-nums">
                    {Number(s.suspicion_score).toFixed(1)}
                  </div>
                  <div className="text-[10px] text-[#5B6468]">Modular anomaly index, not probability</div>
                </div>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/50 p-4">
                  <div className="text-xs text-[#5B6468]">System Recorded Stock</div>
                  <div className="mt-1 font-heading text-2xl font-bold text-[#1B3540] tabular-nums">
                    {s.recorded_stock} units
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#5B6468]">
                    Static for {s.static_stock_days} consecutive day{s.static_stock_days === 1 ? "" : "s"}
                  </div>
                </div>
                <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/50 p-4">
                  <div className="text-xs text-[#5B6468]">Zero-Sales Streak</div>
                  <div className="mt-1 font-heading text-2xl font-bold text-[#9A4B12] tabular-nums">
                    {s.consecutive_zero_days} days
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#5B6468]">While stock remained positive</div>
                </div>
                <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/50 p-4">
                  <div className="text-xs text-[#5B6468]">Expected Daily Demand</div>
                  <div className="mt-1 font-heading text-2xl font-bold text-[#373052] tabular-nums">
                    {Number(s.expected_demand).toFixed(2)} / day
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#5B6468]">
                    28d selling freq: {Math.round((s.selling_frequency_28d ?? 0) * 100)}%
                  </div>
                </div>
                <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/50 p-4">
                  <div className="text-xs text-[#5B6468]">Recent Daily Sales (Today)</div>
                  <div className="mt-1 font-heading text-2xl font-bold text-[#202426] tabular-nums">
                    {s.units_sold} units
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#5B6468]">
                    {s.is_slow_mover ? "Slow-mover dampening active" : "Regular velocity SKU"}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Interactive Sales vs Stock Chart */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Daily Sales vs. System-Recorded Inventory ({lookback}-Day Window)</CardTitle>
                <CardDescription>
                  Shaded orange band marks the active zero-sales streak with positive recorded stock
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="h-[340px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={data.chart_series} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                  <CartesianGrid stroke="#E8ECEB" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: "#5B6468" }}
                    tickFormatter={(v: string) => v.slice(5)}
                  />
                  <YAxis yAxisId="left" tick={{ fontSize: 11, fill: "#5B6468" }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: "#1B3540" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      borderColor: "#E8ECEB",
                      borderRadius: "12px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  {streakRange && (
                    <ReferenceArea
                      yAxisId="left"
                      x1={streakRange.start}
                      x2={streakRange.end}
                      fill="#E98B45"
                      fillOpacity={0.18}
                      strokeOpacity={0.4}
                    />
                  )}
                  <Bar
                    yAxisId="left"
                    dataKey="units_sold"
                    name="Daily Units Sold"
                    fill="#373052"
                    radius={[4, 4, 0, 0]}
                    barSize={14}
                  />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="expected_demand"
                    name="Expected Demand"
                    stroke="#E98B45"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={false}
                  />
                  <Line
                    yAxisId="right"
                    type="stepAfter"
                    dataKey="recorded_stock"
                    name="Recorded Stock (Right Axis)"
                    stroke="#1B3540"
                    strokeWidth={2.4}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Why Was This SKU Flagged? */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#1B3540] text-[#E98B45]">
                  <HelpCircle className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <CardTitle>Why was this SKU flagged?</CardTitle>
                  <CardDescription>Data-driven anomaly rationale from historical sales and stock consistency</CardDescription>
                </div>
              </div>
              <Badge variant="outline">{s.signal_hypothesis}</Badge>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/70 p-4 text-sm leading-relaxed text-[#202426]">
                {s.explanation}
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-[#E98B45]/40 bg-[#E98B45]/10 px-4 py-3 text-xs text-[#9A4B12]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <strong className="font-semibold">Interpretation Boundary:</strong> {data.disclaimer}{" "}
                  The classification <em>&ldquo;{s.signal_hypothesis}&rdquo;</em> is a statistical signal hypothesis, not a confirmed physical cause.
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
