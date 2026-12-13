import { Routes, Route, Navigate } from "react-router-dom";
import { AppProvider } from "./lib/AppContext";
import { useIsV2 } from "./lib/v2/useIsV2";
import { ThemeProvider } from "./lib/theme";
import { useAuth, useAuthExpiryListener } from "./lib/auth";
import type { User } from "./types/api";
import Layout from "./components/Layout";
import AppLoader from "./components/AppLoader";
import Login from "./pages/Login";
import Landing from "./pages/Landing";
import Onboarding from "./pages/Onboarding";
import Dashboard from "./pages/Dashboard";
import MonthView from "./pages/MonthView";
import AnnualRollup from "./pages/AnnualRollup";
import BudgetSetup from "./pages/BudgetSetup";
import Transactions from "./pages/Transactions";
import Income from "./pages/Income";
import NetWorth from "./pages/NetWorth";
import Recurring from "./pages/Recurring";
import Settings from "./pages/Settings";
import Home from "./pages/v2/Home";
import Categories from "./pages/v2/Categories";
import Budget from "./pages/v2/Budget";
import MonthBudget from "./pages/v2/MonthBudget";
import Activity from "./pages/v2/Activity";
import SortOthers from "./pages/v2/SortOthers";
import RecurringV2 from "./pages/v2/RecurringV2";
import IncomeV2 from "./pages/v2/IncomeV2";
import MoveToV2 from "./pages/MoveToV2";

// 2026 and earlier keep the classic screens; a v2 year (2027+) gets the v2 screens.
function YearRoutes() {
  if (useIsV2()) {
    return (
      <Routes>
        <Route path="/categories" element={<Categories />} />
        <Route path="/budget" element={<Budget />} />
        <Route path="/budget/:month" element={<MonthBudget />} />
        <Route path="/activity" element={<Activity />} />
        <Route path="/sort-others" element={<SortOthers />} />
        <Route path="/recurring" element={<RecurringV2 />} />
        <Route path="/income" element={<IncomeV2 />} />
        <Route path="/analytics" element={<Navigate to="/dashboard?view=year" replace />} />
        <Route path="/assets" element={<NetWorth />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/move-to-new" element={<MoveToV2 />} />
        <Route path="*" element={<Home />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route path="/month" element={<MonthView />} />
      <Route path="/rollup" element={<AnnualRollup />} />
      <Route path="/setup" element={<BudgetSetup />} />
      <Route path="/transactions" element={<Transactions />} />
      <Route path="/recurring" element={<Recurring />} />
      <Route path="/subscriptions" element={<Navigate to="/dashboard/recurring" replace />} />
      <Route path="/income" element={<Income />} />
      <Route path="/assets" element={<NetWorth />} />
      <Route path="/settings" element={<Settings />} />
      <Route path="/move-to-new" element={<MoveToV2 />} />
    </Routes>
  );
}

// Mounted at /dashboard/*. First-run users build their sections before
// entering the app; everyone else gets the full authenticated shell.
function DashboardApp({ user }: { user: User }) {
  if (!user.onboarded) return <ThemeProvider><Onboarding /></ThemeProvider>;

  return (
    <ThemeProvider>
      <AppProvider>
        <Layout>
          <YearRoutes />
        </Layout>
      </AppProvider>
    </ThemeProvider>
  );
}

export default function App() {
  useAuthExpiryListener();
  const { data: user, isLoading } = useAuth();

  if (isLoading) {
    return <AppLoader />;
  }

  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route
        path="/dashboard/*"
        element={user ? <DashboardApp user={user} /> : <Navigate to="/" replace />}
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
