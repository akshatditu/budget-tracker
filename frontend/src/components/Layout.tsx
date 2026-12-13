import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, CalendarDays, TableProperties, SlidersHorizontal,
  Receipt, Wallet, TrendingUp, Settings as SettingsIcon, ChevronLeft, ChevronRight,
  X, LogOut, Moon, Sun, Plus, Home, BarChart3, MoreHorizontal, Repeat, Shapes, Banknote, type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useApp } from "../lib/AppContext";
import { useTheme } from "../lib/theme";
import AddExpenseSheet from "./AddExpenseSheet";
import { useAuth, logout } from "../lib/auth";
import { useYears, useSubscriptionSync, useV2RecurringSync } from "../api/hooks";
import NewYearDialog from "./NewYearDialog";
import { MONTH_NAMES, MONTH_SHORT } from "../lib/format";
import { startTour, tourSeenKey } from "../lib/tour";
import { BudgetIQIcon } from "./Logo";
import { useIsV2 } from "../lib/v2/useIsV2";
import EntrySheet from "./v2/EntrySheet";
import VoiceEntry from "./v2/VoiceEntry";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  tour?: string; // data-tour anchor for the guided tour
}

const NAV: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, end: true, tour: "nav-dashboard" },
  { to: "/dashboard/month", label: "Month", icon: CalendarDays, tour: "nav-month" },
  { to: "/dashboard/rollup", label: "Analytics", icon: TableProperties },
  { to: "/dashboard/setup", label: "Budget Setup", icon: SlidersHorizontal, tour: "nav-setup" },
  { to: "/dashboard/transactions", label: "Transactions", icon: Receipt, tour: "nav-transactions" },
  { to: "/dashboard/recurring", label: "Recurring", icon: Repeat },
  { to: "/dashboard/income", label: "Income", icon: Wallet, tour: "nav-income" },
  { to: "/dashboard/assets", label: "Net Worth", icon: TrendingUp },
  { to: "/dashboard/settings", label: "Settings", icon: SettingsIcon },
];

/** Nav for a v2 year (2027+). Screens are added here as they ship. */
const NAV_V2: NavItem[] = [
  { to: "/dashboard", label: "Home", icon: LayoutDashboard, end: true },
  { to: "/dashboard/budget", label: "Budget", icon: Wallet },
  { to: "/dashboard/activity", label: "Activity", icon: Receipt },
  { to: "/dashboard/categories", label: "Categories", icon: Shapes },
  { to: "/dashboard/recurring", label: "Recurring", icon: Repeat },
  { to: "/dashboard/income", label: "Income", icon: Banknote },
  { to: "/dashboard/assets", label: "Net Worth", icon: TrendingUp },
  { to: "/dashboard/settings", label: "Settings", icon: SettingsIcon },
];

/** BudgetIQ mark + gradient wordmark, matching the brand design. */
function BrandMark() {
  return (
    <div className="flex items-center gap-2.5">
      <BudgetIQIcon size={36} className="shrink-0" />
      <span
        className="text-[19px] font-extrabold tracking-tight"
        style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}
      >
        Budget
        <span className="bg-gradient-to-br from-[#0f9d8f] to-[#b4530f] bg-clip-text text-transparent">
          IQ
        </span>
      </span>
    </div>
  );
}

/** Light/dark toggle (sidebar footer). */
function ThemeControls() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      onClick={toggleTheme}
      className="flex items-center justify-between gap-2 rounded-full border border-line bg-surface2 px-3.5 py-2 text-[12px] font-bold text-ink"
      title={theme === "dark" ? "Switch to light" : "Switch to dark"}
    >
      <span>{theme === "dark" ? "Dark mode" : "Light mode"}</span>
      {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
    </button>
  );
}

function YearMonthBar({ mobile = false }: { mobile?: boolean }) {
  const { year, setYear, month, setMonth, pickVersion } = useApp();
  const { data: years = [] } = useYears();
  const navigate = useNavigate();
  const [newYear, setNewYear] = useState<number | null>(null); // year being created via the dialog
  const { pathname } = useLocation();
  const isV2 = useIsV2();
  // The month nav only belongs on month-scoped screens, where it's actionable.
  const showMonth =
    pathname.startsWith("/dashboard/month") ||
    (isV2 && ["/dashboard", "/dashboard/activity"].includes(pathname.replace(/\/$/, "")));

  // Each new session opens on the v2 year (the current year once it's v2, else the
  // next one, i.e. 2027 from now on) and on today's month; older ones stay one tap away.
  useEffect(() => {
    if (years.length === 0 || sessionStorage.getItem("bt.yearPicked")) return;
    sessionStorage.setItem("bt.yearPicked", "1");
    const now = new Date();
    const thisYear = now.getFullYear();
    const v2 = years.filter((y) => y.version === 2 && y.live && y.year >= thisYear).map((y) => y.year).sort((a, b) => a - b)[0];
    if (v2 !== undefined) setYear(v2);
    setMonth(v2 !== undefined && v2 > thisYear ? 1 : now.getMonth() + 1);
  }, [years, setYear, setMonth]);

  // Fall back to the most recent existing year if the stored one is gone.
  useEffect(() => {
    if (years.length > 0 && !years.find((it) => it.year === year)) {
      setYear(years[0].year);
    }
  }, [years, year, setYear]);

  // Stepping onto a year that doesn't exist asks how to set it up instead of creating it empty.
  const ensureYear = (y: number) => {
    if (years.find((it) => it.year === y)) setYear(y);
    else setNewYear(y);
  };

  const pill = "flex shrink-0 items-center rounded-full border border-line bg-surface2";
  const arrow = "px-2 py-1.5 text-dim transition hover:text-ink";

  const yearPill = (
    <div className={pill}>
      <button className={arrow} onClick={() => ensureYear(year - 1)}><ChevronLeft size={15} /></button>
      <span className="num min-w-9 text-center text-sm font-bold">{year}</span>
      <button className={arrow} onClick={() => ensureYear(year + 1)}><ChevronRight size={15} /></button>
    </div>
  );
  // A year with a classic and a new (v2) copy, e.g. 2026 while it moves onto v2: switch between them.
  const hasBothCopies = years.filter((y) => y.year === year).length > 1;
  const switchCopy = (v: 1 | 2) => {
    pickVersion(year, v);
    navigate("/dashboard");
  };
  const copyPill = hasBothCopies && (
    <div className={`${pill} p-0.5 text-xs font-bold`}>
      {([[1, "Classic"], [2, "New"]] as const).map(([v, label]) => (
        <button
          key={v}
          onClick={() => switchCopy(v)}
          className={`rounded-full px-2.5 py-1 transition ${(v === 2) === isV2 ? "bg-surface text-ink shadow-sm" : "text-dim hover:text-ink"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
  // Stepping past January or December moves the year too (Jan 2026 back is Dec 2025).
  // Back stops at the first year; forward past the last one asks to set it up.
  const hasPrevYear = years.some((it) => it.year === year - 1);
  const stepMonth = (d: -1 | 1) => {
    const m = month + d;
    if (m >= 1 && m <= 12) return setMonth(m);
    if (years.some((it) => it.year === year + d)) {
      setYear(year + d);
      setMonth(d < 0 ? 12 : 1);
    } else if (d > 0) setNewYear(year + 1);
  };
  const monthPill = showMonth && (
    <div className={pill}>
      <button className={`${arrow} disabled:opacity-30`} disabled={month === 1 && !hasPrevYear} onClick={() => stepMonth(-1)}><ChevronLeft size={15} /></button>
      <span className="min-w-12 text-center text-sm font-bold">{mobile ? MONTH_SHORT[month - 1] : MONTH_NAMES[month - 1]}</span>
      <button className={arrow} onClick={() => stepMonth(1)}><ChevronRight size={15} /></button>
    </div>
  );

  return (
    <div className="flex min-w-0 items-center gap-2">
      {mobile ? <>{monthPill}{yearPill}{copyPill}</> : <>{yearPill}{copyPill}{monthPill}</>}
      {newYear !== null && (
        <NewYearDialog year={newYear} onClose={() => setNewYear(null)} onCreated={(y) => { setNewYear(null); setYear(y); }} />
      )}
    </div>
  );
}

/** Per-screen title shown in the mobile header (the body's own h1 is hidden on mobile). */
const SCREEN_TITLES: Record<string, string> = {
  "/dashboard": "Overview",
  "/dashboard/rollup": "Analytics",
  "/dashboard/setup": "Budget Setup",
  "/dashboard/transactions": "Transactions",
  "/dashboard/income": "Income",
  "/dashboard/assets": "Net Worth",
  "/dashboard/settings": "Settings",
  "/dashboard/categories": "Categories",
  "/dashboard/budget": "Budget",
  "/dashboard/activity": "Activity",
  "/dashboard/sort-others": "Sort Others",
  "/dashboard/recurring": "Recurring",
};

/** Mobile header brand eyebrow + the current screen's title (the Month view shows the month). */
function MobileHeading() {
  const { month } = useApp();
  const { pathname } = useLocation();
  const title = pathname.startsWith("/dashboard/month")
    ? MONTH_NAMES[month - 1]
    : pathname.startsWith("/dashboard/budget") ? "Budget" : SCREEN_TITLES[pathname] ?? "Overview";
  return (
    <div className="min-w-0">
      <div className="truncate text-[11px] font-bold leading-none tracking-tight" style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>
        Budget
        <span className="bg-gradient-to-br from-[#0f9d8f] to-[#b4530f] bg-clip-text font-extrabold text-transparent">
          IQ
        </span>
      </div>
      <h1 className="truncate text-[17px] font-extrabold leading-tight tracking-tight">{title}</h1>
    </div>
  );
}

function SidebarNav({ onNavigate, withTourAnchors = false }: { onNavigate?: () => void; withTourAnchors?: boolean }) {
  const isV2 = useIsV2();
  return (
    <nav className="flex flex-col gap-[3px] px-3">
      {(isV2 ? NAV_V2 : NAV).map(({ to, label, icon: Icon, end, tour }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          data-tour={withTourAnchors ? tour : undefined}
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-[var(--radiusSm)] px-3 py-[11px] text-sm font-bold transition ${
              isActive ? "" : "text-dim hover:bg-surface2 hover:text-ink"
            }`
          }
          style={({ isActive }) =>
            isActive ? { background: "var(--accentSoft)", color: "var(--accent2)" } : undefined
          }
        >
          <Icon size={17} className="w-5 shrink-0" />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

function UserRow() {
  const { data: user } = useAuth();
  const initial = (user?.email?.[0] || "A").toUpperCase();
  return (
    <div className="flex items-center gap-2.5 px-1.5 py-1">
      <div
        className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full text-xs font-extrabold"
        style={{ background: "var(--accentSoft)", color: "var(--accent2)" }}
      >
        {initial}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[11.5px] font-bold">{user?.email || "Signed in"}</div>
        <button onClick={() => logout()} className="flex items-center gap-1 text-[10.5px] font-semibold text-faint hover:text-ink">
          <LogOut size={11} /> Sign out
        </button>
      </div>
    </div>
  );
}

/** Bottom tab bar (mobile). The center ＋ opens the quick-add expense sheet. */
function BottomNav({ onMore, onAdd }: { onMore: () => void; onAdd: () => void }) {
  const { pathname } = useLocation();
  const isV2 = useIsV2();
  const tab = (active: boolean) =>
    active ? "var(--accent)" : "var(--faint)";
  const Item = ({ to, icon: Icon, label }: { to: string; icon: LucideIcon; label: string }) => (
    <NavLink to={to} end={to === "/dashboard"} className="flex flex-1 flex-col items-center gap-[3px]" style={({ isActive }) => ({ color: tab(isActive) })}>
      <Icon size={19} />
      <span className="text-[10px] font-bold">{label}</span>
    </NavLink>
  );
  return (
    <div
      className="fixed inset-x-0 bottom-0 z-30 flex items-end justify-around border-t border-line bg-surface px-3 pb-[max(14px,env(safe-area-inset-bottom))] pt-2 lg:hidden"
      style={{ boxShadow: "0 -6px 24px rgba(0,0,0,.06)" }}
    >
      <Item to="/dashboard" icon={Home} label="Home" />
      {isV2 ? <Item to="/dashboard/budget" icon={Wallet} label="Budget" /> : <Item to="/dashboard/month" icon={CalendarDays} label="Month" />}
      <button onClick={onAdd} className="flex flex-1 justify-center">
        <span
          className="-mt-5 grid h-[54px] w-[54px] place-items-center rounded-[18px] text-white"
          style={{ background: "var(--accent)", boxShadow: "0 8px 20px color-mix(in srgb, var(--accent) 45%, transparent)" }}
        >
          <Plus size={26} />
        </span>
      </button>
      {isV2 ? <Item to="/dashboard/categories" icon={Shapes} label="Categories" /> : <Item to="/dashboard/rollup" icon={BarChart3} label="Analytics" />}
      <button
        onClick={onMore}
        className="flex flex-1 flex-col items-center gap-[3px]"
        style={{ color: ["/dashboard/setup", "/dashboard/income", "/dashboard/assets", "/dashboard/settings"].includes(pathname) ? "var(--accent)" : "var(--faint)" }}
      >
        <MoreHorizontal size={19} />
        <span className="text-[10px] font-bold">More</span>
      </button>
    </div>
  );
}

export default function Layout({ children }: { children: ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const { pathname } = useLocation();
  const { data: user } = useAuth();
  const isV2 = useIsV2();

  useSubscriptionSync(); // post any recurring charges that fell due since the last visit
  useV2RecurringSync(); // same for v2 (2027+) recurring payments and income

  useEffect(() => setDrawerOpen(false), [pathname]);

  // Auto-run the guided tour once, on the first dashboard visit after onboarding.
  useEffect(() => {
    if (!user || pathname !== "/dashboard") return;
    const key = tourSeenKey(user.id);
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
    const t = setTimeout(() => startTour(), 700);
    return () => clearTimeout(t);
  }, [user, pathname]);

  return (
    <div className="flex h-full overflow-x-hidden" style={{ background: "var(--bg)" }}>
      {/* Desktop sidebar */}
      <aside className="hidden w-[252px] shrink-0 flex-col border-r border-line bg-surface px-3.5 py-5 lg:flex">
        <div className="px-2.5 pb-5">
          <BrandMark />
        </div>
        <SidebarNav withTourAnchors />
        <div className="flex-1" />
        <div className="flex flex-col gap-2.5 border-t border-line px-1.5 pt-3">
          <ThemeControls />
          <UserRow />
        </div>
      </aside>

      {/* Mobile "More" drawer (full nav) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setDrawerOpen(false)}>
          <div className="absolute inset-0 bg-black/40 anim-fade" />
          <aside
            className="absolute right-0 top-0 flex h-full w-72 max-w-[82%] flex-col border-l border-line bg-surface py-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 pb-4">
              <BrandMark />
              <button className="text-dim hover:text-ink" onClick={() => setDrawerOpen(false)} aria-label="Close menu">
                <X size={20} />
              </button>
            </div>
            <SidebarNav onNavigate={() => setDrawerOpen(false)} />
            <div className="flex-1" />
            <div className="flex flex-col gap-2.5 border-t border-line px-4 pt-3">
              <ThemeControls />
              <UserRow />
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 sm:px-7 lg:h-16 lg:py-0">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex min-w-0 items-center gap-2 lg:hidden">
              <BudgetIQIcon size={34} className="shrink-0" />
              <MobileHeading />
            </div>
            <div className="hidden lg:block"><YearMonthBar /></div>
          </div>
          <div className="flex items-center gap-2">
            <div className="lg:hidden"><YearMonthBar mobile /></div>
            <button
              onClick={() => setAddOpen(true)}
              className="hidden items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-bold text-white lg:flex"
              style={{ background: "var(--accent)" }}
            >
              <Plus size={15} /> Add expense
            </button>
          </div>
        </header>
        <main className="scwrap min-w-0 flex-1 overflow-y-auto overflow-x-hidden p-4 pb-28 sm:p-6 lg:pb-6">
          {children}
        </main>
      </div>

      <BottomNav onMore={() => setDrawerOpen(true)} onAdd={() => setAddOpen(true)} />
      {!isV2 && <AddExpenseSheet open={addOpen} onClose={() => setAddOpen(false)} />}
      {isV2 && addOpen && <EntrySheet onClose={() => setAddOpen(false)} onVoice={() => { setAddOpen(false); setVoiceOpen(true); }} />}
      {isV2 && voiceOpen && <VoiceEntry onClose={() => setVoiceOpen(false)} />}
    </div>
  );
}
