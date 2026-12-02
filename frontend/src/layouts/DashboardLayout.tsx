import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import { Sidebar } from "@/components/Sidebar";
import { TopBar } from "@/components/TopBar";
import type { AuthSession, StoreInfo } from "@/types/api";

interface DashboardLayoutProps {
  session: AuthSession;
  onLogout: () => void;
  stores: StoreInfo[];
  dates: string[];
  selectedStore: string;
  selectedDate: string;
  onStoreChange: (storeId: string) => void;
  onDateChange: (date: string) => void;
  highPriorityCount: number;
  children: React.ReactNode;
}

const ROUTE_TITLES: Record<string, { title: string; subtitle: string; allowAll: boolean }> = {
  "/": {
    title: "Overview",
    subtitle: "Executive summary of store-day phantom stock-out surveillance",
    allowAll: true,
  },
  "/queue": {
    title: "Daily Priority Queue",
    subtitle: "Top 20 ranked shelves per store-day for morning physical verification",
    allowAll: false,
  },
  "/investigate": {
    title: "SKU Investigation",
    subtitle: "Sales velocity versus system-recorded inventory diagnostics",
    allowAll: false,
  },
  "/upload": {
    title: "Data Upload & Validation",
    subtitle: "Ingest daily sales, inventory, promotion calendar, and store master CSVs",
    allowAll: true,
  },
  "/performance": {
    title: "Model Performance",
    subtitle: "Chronological validation, Precision@20, Recall, and error analysis",
    allowAll: true,
  },
  "/users": {
    title: "User Management & Access Control",
    subtitle: "Manage employee accounts, role assignments, store scopes, and invitations",
    allowAll: true,
  },
  "/settings": {
    title: "Settings",
    subtitle: "Detection parameters, defaults, and session configuration",
    allowAll: true,
  },
};

export function DashboardLayout({
  session,
  onLogout,
  stores,
  dates,
  selectedStore,
  selectedDate,
  onStoreChange,
  onDateChange,
  highPriorityCount,
  children,
}: DashboardLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const meta =
    ROUTE_TITLES[location.pathname] ??
    (location.pathname.startsWith("/investigate")
      ? ROUTE_TITLES["/investigate"]
      : ROUTE_TITLES["/"]);

  // If current route does not support "ALL" stores, fall back cleanly to first store
  const effectiveStore =
    !meta.allowAll && selectedStore === "ALL" && stores.length > 0
      ? stores[0].store_id
      : selectedStore;

  return (
    <div className="flex min-h-screen bg-[#F5F3EF] text-[#202426]">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        session={session}
        onLogout={onLogout}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          pageTitle={meta.title}
          pageSubtitle={meta.subtitle}
          stores={stores}
          dates={dates}
          selectedStore={effectiveStore}
          selectedDate={selectedDate}
          allowAllStores={meta.allowAll}
          onStoreChange={onStoreChange}
          onDateChange={onDateChange}
          onOpenMobileMenu={() => setMobileOpen(true)}
          session={session}
          onLogout={onLogout}
          highPriorityCount={highPriorityCount}
        />
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
