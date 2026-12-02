import { useState } from "react";
import { Bell, Calendar, ChevronDown, LogOut, Menu, Store, User } from "lucide-react";
import type { AuthSession, StoreInfo } from "@/types/api";

interface TopBarProps {
  pageTitle: string;
  pageSubtitle?: string;
  stores: StoreInfo[];
  dates: string[];
  selectedStore: string;
  selectedDate: string;
  allowAllStores?: boolean;
  onStoreChange: (storeId: string) => void;
  onDateChange: (date: string) => void;
  onOpenMobileMenu: () => void;
  session: AuthSession;
  onLogout: () => void;
  highPriorityCount?: number;
}

export function TopBar({
  pageTitle,
  pageSubtitle,
  stores,
  dates,
  selectedStore,
  selectedDate,
  allowAllStores = true,
  onStoreChange,
  onDateChange,
  onOpenMobileMenu,
  session,
  onLogout,
  highPriorityCount = 0,
}: TopBarProps) {
  const [profileOpen, setProfileOpen] = useState(false);

  const canSelectAll = allowAllStores && session.role !== "store_manager" && stores.length > 1;
  const allOptionLabel =
    session.role === "admin"
      ? `All Stores (${stores.length})`
      : `Assigned Region (${stores.length} stores)`;

  return (
    <header className="sticky top-0 z-30 border-b border-[#E8ECEB] bg-[#FFFFFF]/95 backdrop-blur-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="inline-flex lg:hidden rounded-lg border border-[#E8ECEB] p-2 text-[#1B3540] hover:bg-[#F5F3EF]"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <div>
            <h1 className="font-heading text-lg font-bold tracking-[-0.02em] text-[#1B3540] sm:text-xl">
              {pageTitle}
            </h1>
            {pageSubtitle && (
              <p className="text-xs text-[#5B6468] hidden sm:block">{pageSubtitle}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Role-Scoped Store Selector */}
          <label className="inline-flex items-center gap-2 rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/70 px-3 py-1.5 text-xs">
            <Store className="h-3.5 w-3.5 text-[#1B3540]" aria-hidden="true" />
            <span className="sr-only">Select store</span>
            <select
              value={selectedStore}
              disabled={stores.length <= 1 && !canSelectAll}
              onChange={(e) => onStoreChange(e.target.value)}
              className="bg-transparent font-medium text-[#202426] focus:outline-none cursor-pointer disabled:cursor-default"
            >
              {canSelectAll && <option value="ALL">{allOptionLabel}</option>}
              {stores.map((s) => (
                <option key={s.store_id} value={s.store_id}>
                  {s.store_id} — {s.store_name || s.store_id}
                </option>
              ))}
            </select>
          </label>

          {/* Date Selector */}
          <label className="inline-flex items-center gap-2 rounded-xl border border-[#E8ECEB] bg-[#F5F3EF]/70 px-3 py-1.5 text-xs">
            <Calendar className="h-3.5 w-3.5 text-[#1B3540]" aria-hidden="true" />
            <span className="sr-only">Select date</span>
            <select
              value={selectedDate}
              onChange={(e) => onDateChange(e.target.value)}
              className="bg-transparent font-mono-num font-medium text-[#202426] focus:outline-none cursor-pointer"
            >
              {[...dates].reverse().map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>

          {/* Notification Pill */}
          <div
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#202426]"
            title="High-priority suspicious SKUs for selected view"
          >
            <Bell className="h-3.5 w-3.5 text-[#E98B45]" aria-hidden="true" />
            <span className="font-mono-num font-semibold">{highPriorityCount}</span>
            <span className="text-[#5B6468]">High</span>
          </div>

          {/* Profile Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setProfileOpen((p) => !p)}
              aria-expanded={profileOpen}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#202426] hover:bg-[#F5F3EF] transition-colors cursor-pointer"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#1B3540] text-[11px] font-semibold text-[#FFFFFF]">
                <User className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="hidden md:inline max-w-[140px] truncate">{session.role_label}</span>
              <ChevronDown className="h-3.5 w-3.5 text-[#5B6468]" aria-hidden="true" />
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] p-2 shadow-lg z-40">
                <div className="border-b border-[#E8ECEB] px-3 py-2">
                  <div className="text-xs font-semibold text-[#1B3540]">{session.display_name}</div>
                  <div className="text-[11px] text-[#5B6468] truncate">{session.email}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    <span className="rounded bg-[#373052]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#373052]">
                      {session.role_label}
                    </span>
                    <span className="rounded bg-[#F5F3EF] px-1.5 py-0.5 font-mono-num text-[10px] text-[#202426]">
                      {session.assigned_stores.includes("*")
                        ? "All Stores"
                        : session.assigned_stores.join(", ")}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    onLogout();
                  }}
                  className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#202426] hover:bg-[#F5F3EF] hover:text-[#1B3540] cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5 text-[#5B6468]" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
