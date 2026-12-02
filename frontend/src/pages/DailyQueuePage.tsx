import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowDown, ArrowUp, ArrowUpDown, ClipboardList, Download, Eye, Search, Tag } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge, priorityVariant } from "@/components/ui/Badge";
import { SampleBanner } from "@/components/ui/SampleBanner";
import { api } from "@/services/api";
import type { QueueItem, QueueResponse } from "@/types/api";

type SortKey = "rank" | "suspicion_score" | "consecutive_zero_days" | "expected_demand" | "recorded_stock";

interface DailyQueuePageProps {
  data: QueueResponse | null;
  loading: boolean;
  selectedStore: string;
  selectedDate: string;
  onSearchChange: (q: string) => void;
  onPriorityChange: (p: string) => void;
  search: string;
  priorityFilter: string;
}

export function DailyQueuePage({
  data,
  loading,
  selectedStore,
  selectedDate,
  onSearchChange,
  onPriorityChange,
  search,
  priorityFilter,
}: DailyQueuePageProps) {
  const navigate = useNavigate();
  const [sortKey, setSortKey] = useState<SortKey>("rank");
  const [sortDir, setSortDir] = useState<"ascending" | "descending">("ascending");
  const [sortAnnouncement, setSortAnnouncement] = useState("");
  const [exporting, setExporting] = useState(false);

  const toggleSort = (key: SortKey, label: string) => {
    const nextDir: "ascending" | "descending" =
      sortKey === key
        ? sortDir === "ascending"
          ? "descending"
          : "ascending"
        : key === "rank"
        ? "ascending"
        : "descending";
    setSortKey(key);
    setSortDir(nextDir);
    setSortAnnouncement(`Sorted by ${label}, ${nextDir}, ${data?.items.length ?? 0} rows`);
  };

  const sortedItems = useMemo(() => {
    const rows = [...(data?.items ?? [])];
    const mult = sortDir === "ascending" ? 1 : -1;
    rows.sort((a: QueueItem, b: QueueItem) => mult * ((a[sortKey] ?? 0) - (b[sortKey] ?? 0)));
    return rows.slice(0, 20);
  }, [data?.items, sortKey, sortDir]);

  const sortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />;
    return sortDir === "ascending" ? (
      <ArrowUp className="h-3.5 w-3.5 text-[#E98B45]" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-[#E98B45]" aria-hidden="true" />
    );
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await api.downloadQueueCsv(selectedStore, selectedDate);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <SampleBanner isSampleData={Boolean(data?.is_sample_data)} />

      {/* Store Manager Morning Shelf Verification Notice */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#1B3540]/15 bg-[#FFFFFF] px-5 py-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1B3540] text-[#FFFFFF]">
            <ClipboardList className="h-5 w-5 text-[#E98B45]" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-heading text-sm font-bold text-[#1B3540]">
              Morning Shelf Verification List — Top {data?.budget ?? 20} Daily Budget
            </h2>
            <p className="mt-0.5 text-xs text-[#5B6468]">
              Store managers should physically verify these prioritized shelves for{" "}
              <strong className="text-[#202426]">{data?.store_id ?? selectedStore}</strong> on{" "}
              <strong className="font-mono-num text-[#202426]">{data?.date ?? selectedDate}</strong>.
              Displaying {sortedItems.length} of max {data?.budget ?? 20} permitted candidates.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={exporting}
          onClick={handleExport}
          className="inline-flex items-center gap-2 rounded-xl border border-[#1B3540] bg-[#1B3540] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#142830] disabled:opacity-60 transition-colors cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {exporting ? "Exporting..." : "Export Top-20 CSV"}
        </button>
      </div>

      {/* Filters Toolbar */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8ECEB] px-5 py-3.5">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5B6468]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search SKU ID, product name, or category..."
              aria-label="Search SKUs in daily priority queue"
              className="w-full rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/50 py-2 pl-9 pr-3 text-xs text-[#202426] placeholder:text-[#5B6468] focus:border-[#1B3540] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#5B6468]">Priority:</span>
            {(["ALL", "High", "Medium", "Low"] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => onPriorityChange(lvl)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  priorityFilter === lvl
                    ? "bg-[#1B3540] text-[#FFFFFF]"
                    : "border border-[#E8ECEB] bg-[#FFFFFF] text-[#202426] hover:bg-[#F5F3EF]"
                }`}
              >
                {lvl === "ALL" ? "All Levels" : lvl}
              </button>
            ))}
          </div>
        </div>

        {/* Accessible Sortable Table */}
        <div role="status" className="visually-hidden">
          {sortAnnouncement}
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="queue-table-caption"
          className="table-wrapper"
        >
          <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
            <caption id="queue-table-caption" className="visually-hidden">
              Daily Top-20 Phantom Stock-Out Priority Queue
            </caption>
            <thead>
              <tr className="border-b border-[#E8ECEB] bg-[#F5F3EF]/70 text-[11px] font-semibold uppercase tracking-wider text-[#5B6468]">
                <th scope="col" aria-sort={sortKey === "rank" ? sortDir : undefined} className="p-0">
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => toggleSort("rank", "Rank")}
                    className="flex w-full items-center gap-1 px-4 py-3 text-left uppercase hover:text-[#1B3540] cursor-pointer"
                  >
                    Rank {sortIcon("rank")}
                  </button>
                </th>
                <th scope="col" className="px-3 py-3">Store ID</th>
                <th scope="col" className="px-3 py-3">SKU &amp; Product</th>
                <th scope="col" aria-sort={sortKey === "recorded_stock" ? sortDir : undefined} className="p-0">
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => toggleSort("recorded_stock", "Recorded Stock")}
                    className="flex w-full items-center justify-end gap-1 px-3 py-3 uppercase hover:text-[#1B3540] cursor-pointer"
                  >
                    Stock {sortIcon("recorded_stock")}
                  </button>
                </th>
                <th scope="col" aria-sort={sortKey === "consecutive_zero_days" ? sortDir : undefined} className="p-0">
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => toggleSort("consecutive_zero_days", "Zero-Sales Streak")}
                    className="flex w-full items-center justify-end gap-1 px-3 py-3 uppercase hover:text-[#1B3540] cursor-pointer"
                  >
                    Zero Days {sortIcon("consecutive_zero_days")}
                  </button>
                </th>
                <th scope="col" aria-sort={sortKey === "expected_demand" ? sortDir : undefined} className="p-0">
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => toggleSort("expected_demand", "Expected Demand")}
                    className="flex w-full items-center justify-end gap-1 px-3 py-3 uppercase hover:text-[#1B3540] cursor-pointer"
                  >
                    Exp. / Day {sortIcon("expected_demand")}
                  </button>
                </th>
                <th scope="col" aria-sort={sortKey === "suspicion_score" ? sortDir : undefined} className="p-0">
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => toggleSort("suspicion_score", "Suspicion Score")}
                    className="flex w-full items-center justify-end gap-1 px-3 py-3 uppercase hover:text-[#1B3540] cursor-pointer"
                  >
                    Suspicion Index {sortIcon("suspicion_score")}
                  </button>
                </th>
                <th scope="col" className="px-3 py-3">Priority</th>
                <th scope="col" className="px-3 py-3">Explanation &amp; Signal Context</th>
                <th scope="col" className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECEB]">
              {loading && sortedItems.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-5 py-10 text-center text-[#5B6468]">
                    Loading ranked shelves...
                  </td>
                </tr>
              ) : sortedItems.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-5 py-10 text-center text-[#5B6468]">
                    No eligible suspicious SKUs match the current filters.
                  </td>
                </tr>
              ) : (
                sortedItems.map((item) => (
                  <tr
                    key={`${item.store_id}-${item.sku_id}`}
                    className="hover:bg-[#F5F3EF]/60 transition-colors"
                  >
                    <td className="px-4 py-3.5 font-mono-num font-bold text-[#1B3540]">
                      #{item.rank}
                    </td>
                    <td className="px-3 py-3.5 font-medium text-[#202426] whitespace-nowrap">
                      {item.store_id}
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="font-semibold text-[#1B3540]">{item.sku_id}</div>
                      {item.product_name && (
                        <div className="text-[11px] text-[#5B6468] max-w-[180px] truncate">
                          {item.product_name}
                        </div>
                      )}
                      {item.on_promotion === 1 && (
                        <span className="mt-1 inline-flex items-center gap-1 rounded bg-[#373052]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#373052]">
                          <Tag className="h-2.5 w-2.5" aria-hidden="true" />
                          {item.promo_type || "Promo"}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono-num font-semibold text-[#202426]">
                      {item.recorded_stock}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono-num font-semibold text-[#9A4B12]">
                      {item.consecutive_zero_days}d
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono-num text-[#202426]">
                      {item.expected_demand.toFixed(1)}
                    </td>
                    <td className="px-3 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="h-1.5 w-14 overflow-hidden rounded-full bg-[#E8ECEB]">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, item.suspicion_score)}%`,
                              backgroundColor:
                                item.priority_level === "High"
                                  ? "#E98B45"
                                  : item.priority_level === "Medium"
                                  ? "#373052"
                                  : "#1B3540",
                            }}
                          />
                        </div>
                        <span className="font-mono-num font-bold text-[#1B3540]">
                          {item.suspicion_score.toFixed(1)}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3.5">
                      <Badge variant={priorityVariant(item.priority_level)}>
                        {item.priority_level}
                      </Badge>
                    </td>
                    <td className="px-3 py-3.5 max-w-[340px]">
                      <p className="text-[11.5px] leading-relaxed text-[#202426]">
                        {item.explanation}
                      </p>
                      <span className="mt-1 inline-block text-[10.5px] font-medium text-[#373052]">
                        Signal hypothesis: {item.signal_hypothesis}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => navigate(`/investigate/${item.store_id}/${item.sku_id}`)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E8ECEB] bg-[#FFFFFF] px-2.5 py-1.5 text-[11px] font-semibold text-[#1B3540] hover:border-[#1B3540] hover:bg-[#1B3540] hover:text-[#FFFFFF] transition-colors cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
