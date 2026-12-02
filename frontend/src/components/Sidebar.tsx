import { NavLink } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  LayoutDashboard,
  ListOrdered,
  SearchCode,
  UploadCloud,
  LineChart,
  Settings,
  Users,
  LogOut,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import { PhantomGuardLogo } from "@/components/ui/Logo";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import type { AuthSession, RoleType } from "@/types/api";

export const NAV_ITEMS: Array<{
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end: boolean;
  roles: RoleType[];
}> = [
  {
    to: "/",
    label: "Overview",
    icon: LayoutDashboard,
    end: true,
    roles: ["store_manager", "regional_manager", "admin"],
  },
  {
    to: "/queue",
    label: "Daily Priority Queue",
    icon: ListOrdered,
    end: false,
    roles: ["store_manager", "regional_manager", "admin"],
  },
  {
    to: "/investigate",
    label: "SKU Investigation",
    icon: SearchCode,
    end: false,
    roles: ["store_manager", "regional_manager", "admin"],
  },
  {
    to: "/upload",
    label: "Data Upload",
    icon: UploadCloud,
    end: false,
    roles: ["admin"],
  },
  {
    to: "/performance",
    label: "Model Performance",
    icon: LineChart,
    end: false,
    roles: ["regional_manager", "admin"],
  },
  {
    to: "/users",
    label: "User Management",
    icon: Users,
    end: false,
    roles: ["admin"],
  },
  {
    to: "/settings",
    label: "Settings",
    icon: Settings,
    end: false,
    roles: ["admin"],
  },
];

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  session: AuthSession;
  onLogout: () => void;
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  session,
  onLogout,
}: SidebarProps) {
  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(session.role));

  const initials = session.display_name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "PG";

  const sidebarBody = (isMobile: boolean) => {
    const isCollapsed = !isMobile && collapsed;
    return (
      <div className="flex h-full flex-col bg-[#FFFFFF] border-r border-[#E8ECEB]">
        {/* Brand Header */}
        <div
          className={cn(
            "flex items-center border-b border-[#E8ECEB] px-4 py-4",
            isCollapsed ? "justify-center" : "justify-between"
          )}
        >
          <div className="flex items-center gap-3 min-w-0">
            <PhantomGuardLogo className="h-9 w-9 shrink-0" />
            {!isCollapsed && (
              <motion.div
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                className="min-w-0"
              >
                <div className="font-heading text-[15px] font-bold tracking-[-0.02em] text-[#1B3540] truncate">
                  PhantomGuard
                </div>
                <div className="text-[11px] font-medium tracking-wide text-[#5B6468] truncate">
                  Retail Intelligence
                </div>
              </motion.div>
            )}
          </div>

          {isMobile ? (
            <Button
              variant="ghost"
              size="icon"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </Button>
          ) : (
            <Button
              variant="outline"
              size="icon"
              onClick={onToggleCollapse}
              aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden lg:inline-flex h-7 w-7"
            >
              {isCollapsed ? (
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          )}
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-5">
          {!isCollapsed && (
            <div className="mb-2.5 flex items-center justify-between px-3">
              <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#5B6468]">
                Workspace
              </span>
              <span className="rounded bg-[#373052]/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#373052]">
                {session.role_label}
              </span>
            </div>
          )}
          <ul className="space-y-1">
            {visibleItems.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={() => isMobile && onCloseMobile()}
                    title={isCollapsed ? item.label : undefined}
                    className={({ isActive }) =>
                      cn(
                        "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B3540]",
                        isCollapsed ? "justify-center px-2" : "",
                        isActive
                          ? "font-semibold text-[#FFFFFF]"
                          : "font-medium text-[#202426] hover:bg-[#F5F3EF] hover:text-[#1B3540]"
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span
                            layoutId={isMobile ? "sidebarActiveBgMobile" : "sidebarActiveBg"}
                            transition={{ type: "spring", stiffness: 380, damping: 32 }}
                            aria-hidden="true"
                            className="absolute inset-0 rounded-xl bg-[#1B3540] shadow-[0_1px_2px_rgba(27,53,64,0.12)]"
                          />
                        )}
                        {isActive && !isCollapsed && (
                          <span
                            aria-hidden="true"
                            className="relative z-10 -ml-3 mr-0.5 h-5 w-1 rounded-r-full bg-[#E98B45]"
                          />
                        )}
                        <Icon
                          className={cn(
                            "relative z-10 h-[18px] w-[18px] shrink-0 transition-colors",
                            isActive ? "text-[#E98B45]" : "text-[#5B6468] group-hover:text-[#1B3540]"
                          )}
                          aria-hidden="true"
                        />
                        {!isCollapsed && <span className="relative z-10 truncate">{item.label}</span>}
                      </>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Bottom User Profile & Logout */}
        <div className="border-t border-[#E8ECEB] p-3">
          <div
            className={cn(
              "rounded-xl bg-[#F5F3EF] p-2.5",
              isCollapsed ? "flex flex-col items-center gap-2" : "flex items-center justify-between gap-2"
            )}
          >
            <div className={cn("flex items-center gap-2.5 min-w-0", isCollapsed && "justify-center")}>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#373052] text-xs font-semibold text-[#FFFFFF]">
                {initials}
              </div>
              {!isCollapsed && (
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#202426] truncate">
                    {session.display_name}
                  </div>
                  <div className="text-[11px] text-[#5B6468] truncate">{session.email}</div>
                </div>
              )}
            </div>

            <Button
              variant="ghost"
              size="icon"
              onClick={onLogout}
              title="Log out"
              aria-label="Log out"
              className="hover:bg-[#FFFFFF]"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      <motion.aside
        animate={{ width: collapsed ? 76 : 260 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="hidden lg:block shrink-0"
      >
        <div className="sticky top-0 h-screen">{sidebarBody(false)}</div>
      </motion.aside>

      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-[#1B3540]/35 backdrop-blur-[1px]"
              onClick={onCloseMobile}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: "spring", stiffness: 360, damping: 34 }}
              className="relative z-10 w-[272px] max-w-[85vw] h-full shadow-xl"
            >
              {sidebarBody(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
