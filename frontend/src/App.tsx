import { useCallback, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ShieldAlert } from "lucide-react";
import { DashboardLayout } from "@/layouts/DashboardLayout";
import { LoginPage } from "@/pages/LoginPage";
import { OverviewPage } from "@/pages/OverviewPage";
import { DailyQueuePage } from "@/pages/DailyQueuePage";
import { SkuInvestigationPage } from "@/pages/SkuInvestigationPage";
import { DataUploadPage } from "@/pages/DataUploadPage";
import { ModelPerformancePage } from "@/pages/ModelPerformancePage";
import { SettingsPage } from "@/pages/SettingsPage";
import { UserManagementPage } from "@/pages/UserManagementPage";
import { Card, CardContent } from "@/components/ui/Card";
import { api, setApiAuthToken, setOnUnauthorized } from "@/services/api";
import type {
  AppSettings,
  AuthSession,
  OverviewResponse,
  QueueResponse,
  RoleType,
  StoreInfo,
} from "@/types/api";

const SESSION_KEY = "phantomguard_auth_session";

function loadStoredSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed?.token) return null;
    setApiAuthToken(parsed.token);
    return parsed;
  } catch {
    return null;
  }
}

function RequireRole({
  session,
  allowed,
  children,
}: {
  session: AuthSession;
  allowed: RoleType[];
  children: React.ReactNode;
}) {
  if (!allowed.includes(session.role)) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center py-12 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E98B45]/15 text-[#9A4B12]">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="mt-4 font-heading text-lg font-bold text-[#1B3540]">
            Access Restricted for {session.role_label}
          </h2>
          <p className="mt-1 max-w-md text-xs text-[#5B6468]">
            Your account does not have permission to open this module. Contact an Admin / Data Analyst if you need expanded access.
          </p>
        </CardContent>
      </Card>
    );
  }
  return <>{children}</>;
}

function AppShell() {
  const [session, setSession] = useState<AuthSession | null>(() => loadStoredSession());
  const [stores, setStores] = useState<StoreInfo[]>([]);
  const [dates, setDates] = useState<string[]>([]);
  const [selectedStore, setSelectedStore] = useState<string>("ALL");
  const [selectedDate, setSelectedDate] = useState<string>("");

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [queueData, setQueueData] = useState<QueueResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [loadingQueue, setLoadingQueue] = useState(false);

  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const navigate = useNavigate();

  const clearSessionState = useCallback(() => {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    setApiAuthToken(null);
    setSession(null);
    setStores([]);
    setDates([]);
    setOverview(null);
    setQueueData(null);
  }, []);

  useEffect(() => {
    setOnUnauthorized(clearSessionState);
    return () => setOnUnauthorized(null);
  }, [clearSessionState]);

  const bootstrapMetadata = useCallback(async (activeSession: AuthSession) => {
    const me = await api.getMe();
    const [stRes, dtRes] = await Promise.all([api.getStores(), api.getDates()]);
    setStores(stRes.stores);
    setDates(dtRes.dates);

    // Sync authoritative role/stores from backend
    setSession((prev) => (prev ? { ...prev, ...me } : prev));

    let defaultStore = activeSession.role === "store_manager" ? stRes.stores[0]?.store_id ?? "" : "ALL";
    let defaultDate = dtRes.dates[dtRes.dates.length - 1] ?? "";

    if (me.role === "admin") {
      try {
        const cfg = await api.getSettings();
        if (cfg.default_date && dtRes.dates.includes(cfg.default_date)) {
          defaultDate = cfg.default_date;
        }
      } catch {
        // ignore
      }
    }

    setSelectedStore(defaultStore);
    setSelectedDate((prev) => (prev && dtRes.dates.includes(prev) ? prev : defaultDate));
  }, []);

  const refreshOverviewAndQueue = useCallback(
    async (
      activeSession: AuthSession,
      storeScope: string,
      dateStr: string,
      qSearch: string,
      qPriority: string
    ) => {
      if (!dateStr) return;
      setLoadingOverview(true);
      setLoadingQueue(true);

      const effectiveOverviewStore =
        activeSession.role === "store_manager"
          ? stores[0]?.store_id ?? storeScope
          : storeScope;

      const queueStore =
        effectiveOverviewStore === "ALL" ? stores[0]?.store_id ?? "" : effectiveOverviewStore;

      await Promise.all([
        api
          .getOverview(effectiveOverviewStore, dateStr)
          .then((res) => setOverview(res))
          .catch(() => {})
          .finally(() => setLoadingOverview(false)),
        queueStore
          ? api
              .getQueue(queueStore, dateStr, qSearch, qPriority)
              .then((res) => setQueueData(res))
              .catch(() => {})
              .finally(() => setLoadingQueue(false))
          : Promise.resolve().then(() => setLoadingQueue(false)),
      ]);
    },
    [stores]
  );

  useEffect(() => {
    if (!session) return;
    setApiAuthToken(session.token);
    bootstrapMetadata(session).catch(() => {});
  }, [session?.token, bootstrapMetadata]);

  useEffect(() => {
    if (!session || !selectedDate || stores.length === 0) return;
    refreshOverviewAndQueue(session, selectedStore, selectedDate, search, priorityFilter).catch(
      () => {}
    );
  }, [session, stores.length, selectedStore, selectedDate, search, priorityFilter, refreshOverviewAndQueue]);

  const handleLoginSuccess = (auth: AuthSession, rememberMe: boolean) => {
    setApiAuthToken(auth.token);
    const serialized = JSON.stringify(auth);
    if (rememberMe) localStorage.setItem(SESSION_KEY, serialized);
    else sessionStorage.setItem(SESSION_KEY, serialized);
    setSession(auth);
    navigate(auth.redirect_route || "/", { replace: true });
  };

  const handleLogout = () => {
    api.logout().catch(() => {});
    clearSessionState();
    navigate("/", { replace: true });
  };

  const handleDataUpdated = async () => {
    if (!session) return;
    await bootstrapMetadata(session);
    if (selectedDate) {
      await refreshOverviewAndQueue(session, selectedStore, selectedDate, search, priorityFilter);
    }
  };

  const handleSettingsSaved = (updated: AppSettings) => {
    if (!session) return;
    if (updated.default_date) setSelectedDate(updated.default_date);
    if (selectedDate) {
      refreshOverviewAndQueue(
        session,
        selectedStore,
        updated.default_date || selectedDate,
        search,
        priorityFilter
      ).catch(() => {});
    }
  };

  if (!session) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  const effectiveQueueStore =
    selectedStore === "ALL" ? stores[0]?.store_id ?? "" : selectedStore;

  return (
    <DashboardLayout
      session={session}
      onLogout={handleLogout}
      stores={stores}
      dates={dates}
      selectedStore={selectedStore}
      selectedDate={selectedDate}
      onStoreChange={setSelectedStore}
      onDateChange={setSelectedDate}
      highPriorityCount={overview?.summary.high_priority_count ?? 0}
    >
      <AnimatePresence mode="wait">
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18 }}
        >
          <Routes>
            <Route
              path="/"
              element={<OverviewPage data={overview} loading={loadingOverview} />}
            />
            <Route
              path="/queue"
              element={
                <DailyQueuePage
                  data={queueData}
                  loading={loadingQueue}
                  selectedStore={effectiveQueueStore}
                  selectedDate={selectedDate}
                  search={search}
                  priorityFilter={priorityFilter}
                  onSearchChange={setSearch}
                  onPriorityChange={setPriorityFilter}
                />
              }
            />
            <Route
              path="/investigate"
              element={
                <SkuInvestigationPage
                  selectedStore={effectiveQueueStore}
                  selectedDate={selectedDate}
                  queueItems={queueData?.items ?? []}
                />
              }
            />
            <Route
              path="/investigate/:storeId/:skuId"
              element={
                <SkuInvestigationPage
                  selectedStore={effectiveQueueStore}
                  selectedDate={selectedDate}
                  queueItems={queueData?.items ?? []}
                />
              }
            />
            <Route
              path="/upload"
              element={
                <RequireRole session={session} allowed={["admin"]}>
                  <DataUploadPage onDataUpdated={handleDataUpdated} />
                </RequireRole>
              }
            />
            <Route
              path="/performance"
              element={
                <RequireRole session={session} allowed={["regional_manager", "admin"]}>
                  <ModelPerformancePage canRunEvaluation={session.role === "admin"} />
                </RequireRole>
              }
            />
            <Route
              path="/users"
              element={
                <RequireRole session={session} allowed={["admin"]}>
                  <UserManagementPage stores={stores} currentUserId={session.user_id} />
                </RequireRole>
              }
            />
            <Route
              path="/settings"
              element={
                <RequireRole session={session} allowed={["admin"]}>
                  <SettingsPage
                    session={session}
                    stores={stores}
                    dates={dates}
                    onSettingsSaved={handleSettingsSaved}
                    onLogout={handleLogout}
                  />
                </RequireRole>
              }
            />
            <Route
              path="*"
              element={<Navigate to={session.redirect_route || "/"} replace />}
            />
          </Routes>
        </motion.div>
      </AnimatePresence>
    </DashboardLayout>
  );
}

export function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AppShell />
    </BrowserRouter>
  );
}

export default App;
