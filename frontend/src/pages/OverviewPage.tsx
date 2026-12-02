import { useNavigate } from "react-router-dom";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Store,
  TrendingUp,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge, priorityVariant } from "@/components/ui/Badge";
import { SampleBanner } from "@/components/ui/SampleBanner";
import { formatINR, formatNumber } from "@/lib/utils";
import type { OverviewResponse } from "@/types/api";

interface OverviewPageProps {
  data: OverviewResponse | null;
  loading: boolean;
}

export function OverviewPage({ data, loading }: OverviewPageProps) {
  const navigate = useNavigate();

  if (loading && !data) {
    return (
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl border border-[#E8ECEB] bg-[#FFFFFF]" />
        ))}
      </div>
    );
  }

  if (!data) {
    return (
      <Card>
        <CardContent>
          <p className="text-sm text-[#5B6468]">No overview data loaded. Upload datasets to begin.</p>
        </CardContent>
      </Card>
    );
  }

  const { summary, daily_trend, store_distribution, recent_high_priority, opportunity_at_risk } = data;

  const kpis = [
    {
      label: "Total Stores",
      value: formatNumber(summary.total_stores),
      sub: data.selected_store_id === "ALL" ? "All stores monitored" : `Focused on ${data.selected_store_id}`,
      icon: Store,
      accent: "bg-[#1B3540]/10 text-[#1B3540]",
    },
    {
      label: "Total SKUs",
      value: formatNumber(summary.total_skus),
      sub: "Active retail catalog",
      icon: Boxes,
      accent: "bg-[#373052]/10 text-[#373052]",
    },
    {
      label: "SKUs Analyzed",
      value: formatNumber(summary.skus_analyzed),
      sub: `For ${data.selected_date}`,
      icon: CheckCircle2,
      accent: "bg-[#1B3540]/10 text-[#1B3540]",
    },
    {
      label: "Suspicious SKUs Detected",
      value: formatNumber(summary.suspicious_skus_detected),
      sub: `${summary.high_priority_count} High-priority flags`,
      icon: AlertTriangle,
      accent: "bg-[#E98B45]/15 text-[#9A4B12]",
    },
    {
      label: "Daily Inspection Budget",
      value: `${summary.per_store_budget} / store`,
      sub: `Total capacity: ${formatNumber(summary.daily_inspection_capacity)} shelves`,
      icon: ClipboardCheck,
      accent: "bg-[#373052]/10 text-[#373052]",
    },
  ];

  return (
    <div className="space-y-6">
      <SampleBanner isSampleData={data.is_sample_data} />

      {/* Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8ECEB] bg-[#FFFFFF] px-5 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#1B3540]">
            <span className="h-2 w-2 rounded-full bg-[#E98B45]" />
            Processing Status: <span className="uppercase">{data.processing_status}</span>
          </span>
          <span className="text-[#E8ECEB]">|</span>
          <span className="text-[#5B6468]">
            Store Scope: <strong className="text-[#202426]">{data.selected_store_id}</strong>
          </span>
          <span className="text-[#E8ECEB]">|</span>
          <span className="text-[#5B6468]">
            Analysis Date: <strong className="font-mono-num text-[#202426]">{data.selected_date}</strong>
          </span>
          {data.detection_method && (
            <>
              <span className="text-[#E8ECEB]">|</span>
              <span className="text-[#5B6468]">
                Engine: <strong className="text-[#373052]">{data.detection_method}</strong>
              </span>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={() => navigate("/queue")}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B3540] px-3.5 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#142830] transition-colors cursor-pointer"
        >
          Open Top-20 Shelf Queue
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label}>
              <CardContent className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-[#5B6468]">{kpi.label}</span>
                  <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${kpi.accent}`}>
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
                <div className="mt-2 font-heading text-2xl font-bold tracking-tight text-[#1B3540] tabular-nums">
                  {kpi.value}
                </div>
                <div className="mt-1 text-[11.5px] text-[#5B6468]">{kpi.sub}</div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Daily Suspicious SKU Trend (Last 30 Days)</CardTitle>
              <CardDescription>
                Count of Top-20 queued items and High-priority anomalies over time
              </CardDescription>
            </div>
            <TrendingUp className="h-4 w-4 text-[#1B3540]" aria-hidden="true" />
          </CardHeader>
          <CardContent className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={daily_trend} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#E8ECEB" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: "#5B6468" }}
                  tickFormatter={(v: string) => v.slice(5)}
                />
                <YAxis tick={{ fontSize: 11, fill: "#5B6468" }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#FFFFFF",
                    borderColor: "#E8ECEB",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Area
                  type="monotone"
                  dataKey="flagged_skus"
                  name="Queued SKUs"
                  stroke="#1B3540"
                  fill="#1B3540"
                  fillOpacity={0.12}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="high_priority"
                  name="High Priority"
                  stroke="#E98B45"
                  fill="#E98B45"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Store-Wise Suspicious Distribution</CardTitle>
              <CardDescription>
                Priority breakdown across stores on {data.selected_date}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={store_distribution} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#E8ECEB" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="store_id" tick={{ fontSize: 11, fill: "#5B6468" }} />
                <YAxis tick={{ fontSize: 11, fill: "#5B6468" }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#FFFFFF",
                    borderColor: "#E8ECEB",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar dataKey="high_priority" name="High Priority" stackId="a" fill="#E98B45" radius={[0, 0, 0, 0]} />
                <Bar dataKey="medium_priority" name="Medium Priority" stackId="a" fill="#373052" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Annual Sales Opportunity at Risk (Section 12) */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E98B45]/15 text-[#9A4B12]">
              <Calculator className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <CardTitle>Estimated Annual Sales Opportunity at Risk</CardTitle>
              <CardDescription>
                Transparent arithmetic from dataset prices &amp; expected demand — strictly distinct from confirmed recovered revenue
              </CardDescription>
            </div>
          </div>
          <Badge variant="outline">Transparent Estimate</Badge>
        </CardHeader>
        <CardContent>
          {!opportunity_at_risk.available ? (
            <p className="text-sm text-[#5B6468]">{opportunity_at_risk.reason}</p>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/60 p-4">
                  <div className="text-xs text-[#5B6468]">Estimated Opportunity at Risk (Annual)</div>
                  <div className="mt-1 font-heading text-xl font-bold text-[#1B3540] tabular-nums">
                    {formatINR(opportunity_at_risk.estimated_annual_opportunity_at_risk)}
                  </div>
                </div>
                <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/60 p-4">
                  <div className="text-xs text-[#5B6468]">Daily Basket Sales at Risk</div>
                  <div className="mt-1 font-heading text-xl font-bold text-[#373052] tabular-nums">
                    {formatINR(opportunity_at_risk.daily_sales_at_risk)} / day
                  </div>
                </div>
                <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/60 p-4">
                  <div className="text-xs text-[#5B6468]">Flagged High/Med SKUs Included</div>
                  <div className="mt-1 font-heading text-xl font-bold text-[#202426] tabular-nums">
                    {opportunity_at_risk.flagged_skus_included} SKUs ({opportunity_at_risk.stores_included} stores)
                  </div>
                </div>
                <div className="rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] p-4">
                  <div className="text-xs text-[#5B6468]">Confirmed Recovered Revenue</div>
                  <div className="mt-1 font-heading text-xl font-bold text-[#5B6468] tabular-nums">
                    {formatINR(opportunity_at_risk.confirmed_recovered_revenue ?? 0)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#5B6468]">Pending physical shelf verification</div>
                </div>
              </div>
              <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/50 px-4 py-3 text-xs text-[#202426]">
                <span className="font-semibold text-[#1B3540]">Arithmetic: </span>
                <span className="font-mono-num">{opportunity_at_risk.formula}</span>
                <p className="mt-1 text-[#5B6468]">{opportunity_at_risk.disclaimer}</p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recent High-Priority Detections */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Recent High-Priority Detections ({data.selected_date})</CardTitle>
            <CardDescription>Click any row to open SKU Investigation and sales-vs-stock chart</CardDescription>
          </div>
          <button
            type="button"
            onClick={() => navigate("/queue")}
            className="text-xs font-semibold text-[#1B3540] hover:underline cursor-pointer"
          >
            View full Top-20 queue →
          </button>
        </CardHeader>
        <div
          tabIndex={0}
          role="region"
          aria-label="Recent high priority detections"
          className="table-wrapper"
        >
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E8ECEB] bg-[#F5F3EF]/60 text-[11px] font-semibold uppercase tracking-wider text-[#5B6468]">
                <th scope="col" className="px-5 py-3">Rank</th>
                <th scope="col" className="px-4 py-3">Store</th>
                <th scope="col" className="px-4 py-3">SKU</th>
                <th scope="col" className="px-4 py-3 text-right">Stock</th>
                <th scope="col" className="px-4 py-3 text-right">Zero Streak</th>
                <th scope="col" className="px-4 py-3 text-right">Expected / Day</th>
                <th scope="col" className="px-4 py-3 text-right">Suspicion Score</th>
                <th scope="col" className="px-4 py-3">Priority</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECEB]">
              {recent_high_priority.map((row) => (
                <tr
                  key={`${row.store_id}-${row.sku_id}-${row.date}`}
                  onClick={() => navigate(`/investigate/${row.store_id}/${row.sku_id}`)}
                  className="hover:bg-[#F5F3EF]/70 cursor-pointer transition-colors"
                >
                  <td className="px-5 py-3 font-mono-num font-semibold text-[#1B3540]">#{row.rank}</td>
                  <td className="px-4 py-3 font-medium text-[#202426]">{row.store_id}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#1B3540]">{row.sku_id}</div>
                    {row.product_name && <div className="text-[11px] text-[#5B6468]">{row.product_name}</div>}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num">{row.recorded_stock}</td>
                  <td className="px-4 py-3 text-right font-mono-num font-semibold text-[#9A4B12]">
                    {row.consecutive_zero_days}d
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num">{row.expected_demand.toFixed(1)}</td>
                  <td className="px-4 py-3 text-right font-mono-num font-semibold text-[#1B3540]">
                    {row.suspicion_score.toFixed(1)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={priorityVariant(row.priority_level)}>{row.priority_level}</Badge>
                  </td>
                </tr>
              ))}
              {recent_high_priority.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-[#5B6468]">
                    No suspicious SKUs detected for this selection.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
