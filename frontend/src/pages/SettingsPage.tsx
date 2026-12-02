import React, { useEffect, useState } from "react";
import { CheckCircle2, Lock, LogOut, Save, Sliders, User } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { api } from "@/services/api";
import type { AppSettings, AuthSession, StoreInfo } from "@/types/api";

interface SettingsPageProps {
  session: AuthSession;
  stores: StoreInfo[];
  dates: string[];
  onSettingsSaved: (updated: AppSettings) => void;
  onLogout: () => void;
}

export function SettingsPage({
  session,
  stores,
  dates,
  onSettingsSaved,
  onLogout,
}: SettingsPageProps) {
  const [form, setForm] = useState<AppSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getSettings()
      .then((res) => setForm(res))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load settings."));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setSavedNotice(null);
    setError(null);
    try {
      const updated = await api.updateSettings({
        default_store_id: form.default_store_id,
        default_date: form.default_date,
        detection_method: form.detection_method,
        min_streak_days: form.min_streak_days,
        promo_lift: form.promo_lift,
        slow_mover_penalty: form.slow_mover_penalty,
      });
      setForm(updated);
      onSettingsSaved(updated);
      setSavedNotice("Settings saved and detection pipeline updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  if (!form) {
    return <div className="h-48 animate-pulse rounded-2xl border border-[#E8ECEB] bg-[#FFFFFF]" />;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <form onSubmit={handleSave} className="space-y-6 lg:col-span-8">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#1B3540] text-[#E98B45]">
                <Sliders className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <CardTitle>Detection Engine &amp; Default Workspace Settings</CardTitle>
                <CardDescription>Configure experimental thresholds and default dashboard focus</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#202426]">Default Store</label>
                <select
                  value={form.default_store_id ?? ""}
                  onChange={(e) => setForm({ ...form, default_store_id: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] px-3 py-2 text-xs text-[#202426] focus:border-[#1B3540] focus:outline-none"
                >
                  {stores.map((s) => (
                    <option key={s.store_id} value={s.store_id}>
                      {s.store_id} — {s.store_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#202426]">Default Date</label>
                <select
                  value={form.default_date ?? ""}
                  onChange={(e) => setForm({ ...form, default_date: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] px-3 py-2 font-mono-num text-xs text-[#202426] focus:border-[#1B3540] focus:outline-none"
                >
                  {[...dates].reverse().map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#202426]">Detection Algorithm</label>
              <select
                value={form.detection_method}
                onChange={(e) =>
                  setForm({
                    ...form,
                    detection_method: e.target.value as AppSettings["detection_method"],
                  })
                }
                className="mt-1.5 w-full rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] px-3 py-2 text-xs text-[#202426] focus:border-[#1B3540] focus:outline-none"
              >
                <option value="statistical_demand">
                  Demand-Aware Poisson Statistical (Recommended — Highest Precision@20 &amp; Recall)
                </option>
                <option value="hybrid_isoforest">
                  Hybrid Statistical + Isolation Forest (Chronological Unsupervised Blend)
                </option>
                <option value="baseline_streak">
                  Rule-Based Baseline (Consecutive Zero-Sales Days Only)
                </option>
              </select>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-[#202426]">
                  Min Zero-Sales Streak (N days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={14}
                  value={form.min_streak_days}
                  onChange={(e) => setForm({ ...form, min_streak_days: Number(e.target.value) })}
                  className="mt-1.5 w-full rounded-xl border border-[#E8ECEB] px-3 py-2 font-mono-num text-xs focus:border-[#1B3540] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#202426]">
                  Promotion Demand Lift (×)
                </label>
                <input
                  type="number"
                  step={0.05}
                  min={1.0}
                  max={3.5}
                  value={form.promo_lift}
                  onChange={(e) => setForm({ ...form, promo_lift: Number(e.target.value) })}
                  className="mt-1.5 w-full rounded-xl border border-[#E8ECEB] px-3 py-2 font-mono-num text-xs focus:border-[#1B3540] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#202426]">
                  Slow-Mover Dampening Factor
                </label>
                <input
                  type="number"
                  step={0.05}
                  min={0.05}
                  max={1.0}
                  value={form.slow_mover_penalty}
                  onChange={(e) => setForm({ ...form, slow_mover_penalty: Number(e.target.value) })}
                  className="mt-1.5 w-full rounded-xl border border-[#E8ECEB] px-3 py-2 font-mono-num text-xs focus:border-[#1B3540] focus:outline-none"
                />
              </div>
            </div>

            {/* Fixed Budget Lock */}
            <div className="flex items-center justify-between rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/80 px-4 py-3 text-xs">
              <div className="flex items-center gap-2.5">
                <Lock className="h-4 w-4 text-[#373052]" aria-hidden="true" />
                <div>
                  <div className="font-semibold text-[#1B3540]">Daily Inspection Budget: 20 SKUs / store-day</div>
                  <div className="text-[11px] text-[#5B6468]">
                    Locked per ZENITH&apos;2k26 RT-01 problem constraint.
                  </div>
                </div>
              </div>
              <Badge variant="teal">Fixed (20)</Badge>
            </div>

            {savedNotice && (
              <div className="flex items-center gap-2 rounded-xl border border-[#1B3540]/20 bg-[#F5F3EF] px-3.5 py-2.5 text-xs font-medium text-[#1B3540]">
                <CheckCircle2 className="h-4 w-4 text-[#E98B45]" aria-hidden="true" />
                {savedNotice}
              </div>
            )}
            {error && (
              <div role="alert" className="rounded-xl border border-[#E98B45]/50 bg-[#E98B45]/10 px-3.5 py-2.5 text-xs text-[#9A4B12]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1B3540] px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#142830] disabled:opacity-60 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? "Saving & Re-running..." : "Save Settings & Apply"}
            </button>
          </CardContent>
        </Card>
      </form>

      {/* Right Column: Account & Application Info */}
      <div className="space-y-6 lg:col-span-4">
        <Card>
          <CardHeader>
            <CardTitle>User Account</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#373052] text-[#FFFFFF]">
                <User className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="text-sm font-semibold text-[#202426]">{session.display_name}</div>
                <div className="text-xs text-[#5B6468]">{session.email}</div>
              </div>
            </div>
            <div className="rounded-xl bg-[#F5F3EF] px-3.5 py-2.5 text-[11px] text-[#5B6468]">
              Role: <strong className="text-[#1B3540]">{session.role_label}</strong>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#1B3540] hover:bg-[#F5F3EF] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Log out of PhantomGuard
            </button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Application &amp; Model Info</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-[#5B6468]">
            <div className="flex justify-between">
              <span>Product</span>
              <strong className="text-[#1B3540]">PhantomGuard v1.0.0</strong>
            </div>
            <div className="flex justify-between">
              <span>Challenge</span>
              <strong className="text-[#202426]">ZENITH&apos;2k26 · RT-01</strong>
            </div>
            <div className="flex justify-between">
              <span>Institution</span>
              <strong className="text-[#202426]">MLR Institute of Technology</strong>
            </div>
            <div className="flex justify-between">
              <span>Active Engine</span>
              <strong className="font-mono-num text-[#373052]">{form.detection_method}</strong>
            </div>
            <p className="pt-2 text-[11px] leading-relaxed border-t border-[#E8ECEB]">
              PhantomGuard uses strictly causal historical demand and inventory signals to prioritize daily shelf inspections. It never claims to prove theft or misplacement without physical verification.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
