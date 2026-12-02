import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  UploadCloud,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { SampleBanner } from "@/components/ui/SampleBanner";
import { api } from "@/services/api";
import type { DatasetStatusResponse, ValidationReport } from "@/types/api";

interface DataUploadPageProps {
  onDataUpdated: () => void;
}

const DATASET_SLOTS = [
  {
    type: "sales",
    title: "Daily Sales CSV",
    required: "date, store_id, sku_id, units_sold",
    optional: "product_name, category, unit_price",
    mandatory: true,
  },
  {
    type: "inventory",
    title: "System Inventory CSV",
    required: "date, store_id, sku_id, recorded_stock",
    optional: "none",
    mandatory: true,
  },
  {
    type: "promotions",
    title: "Promotion Calendar CSV",
    required: "date, sku_id, on_promotion",
    optional: "store_id, promo_type",
    mandatory: false,
  },
  {
    type: "stores",
    title: "Store Master CSV",
    required: "store_id",
    optional: "store_name, store_size, store_format, city_tier",
    mandatory: false,
  },
  {
    type: "ground_truth",
    title: "Ground Truth Audit CSV (Evaluation Only)",
    required: "date, store_id, sku_id, is_phantom_stockout",
    optional: "underlying_scenario",
    mandatory: false,
  },
];

export function DataUploadPage({ onDataUpdated }: DataUploadPageProps) {
  const [statusData, setStatusData] = useState<DatasetStatusResponse | null>(null);
  const [uploadingType, setUploadingType] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [activeReport, setActiveReport] = useState<ValidationReport | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [dragOverType, setDragOverType] = useState<string | null>(null);

  const refreshStatus = async () => {
    const res = await api.getDatasetStatus();
    setStatusData(res);
    if (!activeReport && res.loaded_datasets.length > 0) {
      setActiveReport(res.loaded_datasets[0].validation);
    }
  };

  useEffect(() => {
    refreshStatus().catch(() => {});
  }, []);

  const handleFileUpload = async (datasetType: string, file: File | undefined) => {
    if (!file) return;
    setUploadingType(datasetType);
    setBannerMsg(null);
    try {
      const res = await api.uploadCsv(datasetType, file);
      setActiveReport(res.report);
      if (!res.accepted) {
        setBannerMsg({
          kind: "error",
          text: `${file.name} failed validation (${res.report.errors.join(" ")}). Dataset was NOT accepted.`,
        });
      } else {
        setBannerMsg({
          kind: "success",
          text: res.auto_processed
            ? `${file.name} validated (${res.report.row_count.toLocaleString()} rows) and detection pipeline re-processed.`
            : `${file.name} validated (${res.report.row_count.toLocaleString()} rows). Upload remaining core CSVs to run detection.`,
        });
        await refreshStatus();
        if (res.auto_processed) onDataUpdated();
      }
    } catch (err) {
      setBannerMsg({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to upload CSV.",
      });
    } finally {
      setUploadingType(null);
    }
  };

  const handleLoadSample = async () => {
    setProcessing(true);
    setBannerMsg(null);
    try {
      const res = await api.loadSampleDataset();
      setStatusData(res.dataset_status);
      if (res.dataset_status.loaded_datasets.length > 0) {
        setActiveReport(res.dataset_status.loaded_datasets[0].validation);
      }
      setBannerMsg({
        kind: "success",
        text: "Sample demonstration dataset reloaded and detection pipeline completed.",
      });
      onDataUpdated();
    } catch (err) {
      setBannerMsg({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to reload sample dataset.",
      });
    } finally {
      setProcessing(false);
    }
  };

  const handleRunProcessing = async () => {
    setProcessing(true);
    setBannerMsg(null);
    try {
      const res = await api.processPipeline();
      await refreshStatus();
      setBannerMsg({
        kind: "success",
        text: `Processed ${res.rows_analyzed.toLocaleString()} panel rows (${res.ranked_rows.toLocaleString()} top-20 shelf flags generated).`,
      });
      onDataUpdated();
    } catch (err) {
      setBannerMsg({
        kind: "error",
        text: err instanceof Error ? err.message : "Processing failed.",
      });
    } finally {
      setProcessing(false);
    }
  };

  const loadedMap = new Map(
    (statusData?.loaded_datasets ?? []).map((d) => [d.dataset_type, d])
  );

  return (
    <div className="space-y-6">
      <SampleBanner isSampleData={Boolean(statusData?.is_sample_data)} />

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8ECEB] bg-[#FFFFFF] px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1B3540] text-[#E98B45]">
            <Database className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <div className="font-heading text-sm font-bold text-[#1B3540]">
              Dataset Ingestion &amp; Strict Schema Validation
            </div>
            <div className="text-xs text-[#5B6468]">
              Panel rows loaded: <strong className="font-mono-num">{(statusData?.total_panel_rows ?? 0).toLocaleString()}</strong>{" "}
              · Status: <strong className="uppercase">{statusData?.processing_status ?? "idle"}</strong>
              {" · "}Demo upload files available in <code className="font-mono-num text-[#373052]">datasets/demo_upload_examples/</code>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={processing}
            onClick={handleLoadSample}
            className="inline-flex items-center gap-2 rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#202426] hover:bg-[#F5F3EF] disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${processing ? "animate-spin" : ""}`} aria-hidden="true" />
            Load Sample Dataset
          </button>

          <button
            type="button"
            disabled={processing || !statusData?.ready_for_detection}
            onClick={handleRunProcessing}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1B3540] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#142830] disabled:opacity-50 cursor-pointer"
          >
            {processing && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            Run Detection Pipeline
          </button>
        </div>
      </div>

      {bannerMsg && (
        <div
          role={bannerMsg.kind === "error" ? "alert" : "status"}
          className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs font-medium ${
            bannerMsg.kind === "error"
              ? "border-[#E98B45]/60 bg-[#E98B45]/10 text-[#9A4B12]"
              : "border-[#1B3540]/25 bg-[#FFFFFF] text-[#1B3540]"
          }`}
        >
          {bannerMsg.kind === "error" ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1B3540]" aria-hidden="true" />
          )}
          <span>{bannerMsg.text}</span>
        </div>
      )}

      {/* Upload Dropzones */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {DATASET_SLOTS.map((slot) => {
          const loaded = loadedMap.get(slot.type);
          const isUploading = uploadingType === slot.type;
          const isDragOver = dragOverType === slot.type;

          return (
            <Card
              key={slot.type}
              className={`transition-colors ${isDragOver ? "border-[#E98B45] bg-[#E98B45]/5" : ""}`}
            >
              <CardHeader className="py-3.5">
                <div>
                  <CardTitle className="text-sm">{slot.title}</CardTitle>
                  <CardDescription>{slot.mandatory ? "Required dataset" : "Optional / Context"}</CardDescription>
                </div>
                {loaded ? (
                  <Badge variant={loaded.is_sample ? "medium" : "teal"}>
                    {loaded.is_sample ? "Sample" : "Uploaded"}
                  </Badge>
                ) : (
                  <Badge variant="outline">Not Loaded</Badge>
                )}
              </CardHeader>
              <CardContent className="space-y-3 p-5">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverType(slot.type);
                  }}
                  onDragLeave={() => setDragOverType(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverType(null);
                    handleFileUpload(slot.type, e.dataTransfer.files?.[0]);
                  }}
                  className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#CBD2D0] bg-[#F5F3EF]/50 px-4 py-5 text-center"
                >
                  {isUploading ? (
                    <Loader2 className="h-6 w-6 animate-spin text-[#1B3540]" aria-hidden="true" />
                  ) : (
                    <UploadCloud className="h-6 w-6 text-[#1B3540]" aria-hidden="true" />
                  )}
                  <p className="mt-2 text-xs font-medium text-[#202426]">
                    Drag &amp; drop CSV here
                  </p>
                  <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#FFFFFF] border border-[#E8ECEB] px-3 py-1.5 text-[11px] font-semibold text-[#1B3540] hover:bg-[#F5F3EF]">
                    <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                    Browse File
                    <input
                      type="file"
                      accept=".csv"
                      className="sr-only"
                      onChange={(e) => {
                        handleFileUpload(slot.type, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>

                <div className="space-y-1 text-[11px] text-[#5B6468]">
                  <div>
                    <span className="font-semibold text-[#202426]">Required:</span>{" "}
                    <code className="font-mono-num">{slot.required}</code>
                  </div>
                  <div>
                    <span className="font-semibold text-[#202426]">Optional:</span>{" "}
                    <code className="font-mono-num">{slot.optional}</code>
                  </div>
                  {loaded && (
                    <div className="pt-1 flex items-center justify-between text-[#1B3540] font-medium">
                      <span className="truncate">{loaded.filename}</span>
                      <button
                        type="button"
                        onClick={() => setActiveReport(loaded.validation)}
                        className="underline cursor-pointer shrink-0 ml-2"
                      >
                        Inspect ({loaded.row_count.toLocaleString()} rows)
                      </button>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Validation Diagnostics & Preview */}
      {activeReport && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Validation &amp; Preview — {activeReport.dataset_type.toUpperCase()}</CardTitle>
              <CardDescription>
                Schema check, missing values, duplicates, invalid dates, and sample rows
              </CardDescription>
            </div>
            <Badge variant={activeReport.valid ? "teal" : "high"}>
              {activeReport.valid ? "Validation Passed" : "Validation Failed"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/60 p-3">
                <div className="text-[11px] text-[#5B6468]">Rows Read</div>
                <div className="font-mono-num text-lg font-bold text-[#1B3540]">
                  {activeReport.row_count.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/60 p-3">
                <div className="text-[11px] text-[#5B6468]">Missing Required Values</div>
                <div className="font-mono-num text-lg font-bold text-[#202426]">
                  {activeReport.total_missing_values}
                </div>
              </div>
              <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/60 p-3">
                <div className="text-[11px] text-[#5B6468]">Duplicate Keys</div>
                <div className="font-mono-num text-lg font-bold text-[#373052]">
                  {activeReport.duplicate_rows}
                </div>
              </div>
              <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/60 p-3">
                <div className="text-[11px] text-[#5B6468]">Invalid Dates</div>
                <div className="font-mono-num text-lg font-bold text-[#9A4B12]">
                  {activeReport.invalid_dates}
                </div>
              </div>
              <div className="rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/60 p-3">
                <div className="text-[11px] text-[#5B6468]">Date Range</div>
                <div className="font-mono-num text-xs font-semibold text-[#1B3540] mt-1">
                  {activeReport.date_min && activeReport.date_max
                    ? `${activeReport.date_min} → ${activeReport.date_max}`
                    : "N/A"}
                </div>
              </div>
            </div>

            {activeReport.errors.length > 0 && (
              <div className="rounded-xl border border-[#E98B45]/50 bg-[#E98B45]/10 p-3 text-xs text-[#9A4B12]">
                <strong>Errors:</strong> {activeReport.errors.join(" | ")}
              </div>
            )}
            {activeReport.warnings.length > 0 && (
              <div className="rounded-xl border border-[#373052]/25 bg-[#373052]/5 p-3 text-xs text-[#373052]">
                <strong>Warnings:</strong> {activeReport.warnings.join(" | ")}
              </div>
            )}

            {activeReport.preview_rows.length > 0 && (
              <div tabIndex={0} role="region" aria-label="CSV preview table" className="table-wrapper">
                <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E8ECEB] bg-[#F5F3EF]/70 text-[11px] font-semibold text-[#5B6468]">
                      {activeReport.columns.map((col) => (
                        <th key={col} scope="col" className="px-3 py-2 font-mono-num">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8ECEB]">
                    {activeReport.preview_rows.map((r, idx) => (
                      <tr key={idx}>
                        {activeReport.columns.map((col) => (
                          <td key={col} className="px-3 py-2 font-mono-num text-[#202426] whitespace-nowrap">
                            {String(r[col] ?? "")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
