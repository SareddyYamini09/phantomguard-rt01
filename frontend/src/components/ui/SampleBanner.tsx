import { Info } from "lucide-react";

export function SampleBanner({ isSampleData }: { isSampleData: boolean }) {
  if (!isSampleData) return null;
  return (
    <div
      role="note"
      className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E98B45]/40 bg-[#FFFFFF] px-4 py-2.5 text-xs text-[#202426]"
    >
      <div className="flex items-center gap-2.5">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#E98B45]/15 text-[#9A4B12]">
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <div>
          <span className="font-semibold text-[#1B3540]">SAMPLE DEMONSTRATION DATASET</span>
          <span className="mx-1.5 text-[#5B6468]">—</span>
          <span className="text-[#5B6468]">
            Displaying local simulated retail data for demonstration. Never present sample metrics as official ZENITH&apos;2k26 RT-01 results.
          </span>
        </div>
      </div>
      <span className="rounded-md bg-[#F5F3EF] px-2 py-0.5 font-mono-num text-[11px] font-medium text-[#373052]">
        DEMO MODE
      </span>
    </div>
  );
}
