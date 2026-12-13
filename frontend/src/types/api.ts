// Shared API contract types — mirror the FastAPI Pydantic schemas and the
// composite view payloads built in app/services/{rollup,carryforward}.py.

/** Category sections are either consumption ("spending") or retained wealth ("investment"). */
export type CategoryKind = "spending" | "investment";

/** Plan-vs-actual budget health, derived server-side from YTD spend ratio. */
export type BudgetStatus = "OK" | "Watch" | "Over";

// ---- Users / settings ----
export interface User {
  id: number;
  email: string;
  display_name: string;
  currency: string;
  /** False until the first-run onboarding wizard is completed. */
  onboarded: boolean;
}

// ---- Lifestyle profile (optional "About your life" wizard step) ----
export interface LifestyleProfile {
  family_size?: number;
  dependents?: number;
  earners?: "single" | "dual";
  city_tier?: "metro" | "tier2" | "tier3";
  short_term_goals?: string;
  long_term_goals?: string;
  emergency_fund?: "none" | "building" | "three_to_six" | "six_plus";
  other_loans?: "none" | "small" | "significant";
  savings_level?: "just_starting" | "some_cushion" | "comfortable";
}

// ---- Onboarding ----
export interface OnboardingSection {
  name: string;
  kind: CategoryKind;
  items: string[];
}

export interface FixedBill {
  name: string;
  amount: number;
}

export interface OnboardingPayload {
  sections: OnboardingSection[];
  employment_type?: "salaried" | "business";
  monthly_income?: number;
  fixed_bills?: FixedBill[];
  /** Optional lifestyle profile; persisted server-side. */
  profile?: LifestyleProfile;
}

export interface UserUpdate {
  display_name?: string;
  currency?: string;
}

// ---- Years ----
export interface Year {
  id: number;
  year: number;
  /** 1 = classic sections app (2026 and earlier), 2 = flat-category v2 (2027+). */
  version: 1 | 2;
  /** A year with a classic and a v2 copy (2026 while it moves onto v2) opens on its live one. */
  live: boolean;
}

/** First year that runs on v2 (flat categories). Mirrors backend `V2_FIRST_YEAR`. */
export const V2_FIRST_YEAR = 2027;

export interface YearCreate {
  year: number;
  copy_structure_from?: number | null;
  /** With copy_structure_from: which of that year's items to carry over (omit = all). */
  subcategory_ids?: number[] | null;
}

// ---- Categories / subcategories ----
export interface Category {
  id: number;
  name: string;
  sort_order: number;
  kind: CategoryKind;
}

export interface CategoryCreate {
  /** The budget year the section is added to (and only that year). */
  year: number;
  name: string;
  sort_order?: number;
  kind?: CategoryKind;
}

export interface CategoryUpdate {
  id: number;
  name?: string;
  sort_order?: number;
  kind?: CategoryKind;
}

export interface Subcategory {
  id: number;
  category_id: number;
  name: string;
  sort_order: number;
  archived: boolean;
  /** Archived items stay visible in years before this one (null = hidden everywhere). */
  archived_from_year?: number | null;
  /** Opt-in envelope rollover: unspent budget carries into next month. */
  rollover: boolean;
}

export interface SubcategoryCreate {
  /** The budget year the item is added to (and only that year). */
  year: number;
  category_id: number;
  name: string;
  sort_order?: number;
}

export interface SubcategoryUpdate {
  id: number;
  name?: string;
  category_id?: number;
  sort_order?: number;
  archived?: boolean;
  rollover?: boolean;
}

// ---- Annual budget (GET /years/{year}/annual-budget) ----
export interface AnnualBudgetRow {
  subcategory_id: number;
  category_id: number;
  name: string;
  initial_annual: number;
  revised_annual: number;
  ytd_revised: number;
}

export interface AnnualBudgetSet {
  subcategory_id: number;
  initial_amount: number;
}

export interface AnnualBudgetSetResult {
  subcategory_id: number;
  initial_annual: number;
  per_month: number;
}

export interface AnnualRevisedPatch {
  subcategory_id: number;
  revised_amount: number;
}

export interface AnnualRevisedResult {
  subcategory_id: number;
  revised_amount: number;
}

export interface MonthlyBudgetPatch {
  month: number;
  subcategory_id: number;
  revised_amount: number;
}

export interface MonthlyBudgetResult {
  subcategory_id: number;
  month: number;
  revised_amount: number;
}

// ---- Transactions ----
export interface Transaction {
  id: number;
  subcategory_id: number;
  txn_date: string;
  amount: number;
  note: string | null;
  /** Set when auto-posted by a subscription. */
  subscription_id?: number | null;
}

export interface TransactionCreate {
  subcategory_id: number;
  txn_date: string;
  amount: number;
  note?: string | null;
}

export interface TransactionUpdate {
  id: number;
  subcategory_id?: number;
  txn_date?: string;
  amount?: number;
  note?: string | null;
}

// A `type` alias (not interface) so it carries an implicit index signature and
// stays assignable to the axios query-params record.
export type TransactionFilter = {
  month?: number;
  subcategory_id?: number;
};

// ---- Income ----
export interface Income {
  id: number;
  month: number;
  source: string;
  amount: number;
  income_date: string | null;
  note: string | null;
}

export interface IncomeCreate {
  month: number;
  source: string;
  amount: number;
  income_date?: string | null;
  note?: string | null;
}

export interface IncomeUpdate {
  id: number;
  month?: number;
  source?: string;
  amount?: number;
  income_date?: string | null;
  note?: string | null;
}

// ---- Monthly settings ----
export interface MonthlySettingPatch {
  month: number;
  spend_limit?: number | null;
  opening_carry_forward?: number | null;
  notes?: string | null;
}

export interface MonthlySettingResult {
  month: number;
  spend_limit: number | null;
  opening_carry_forward: number | null;
  notes: string | null;
}

// ---- Carry forward ----
export interface CarryForwardRow {
  month: number;
  month_name?: string;
  carry_in: number;
  income: number;
  spent: number;
  invested: number;
  net: number;
  carry_out: number;
}

// ---- Month view ----
export interface MonthItem {
  subcategory_id: number;
  name: string;
  /** Whether envelope rollover is active for this item. */
  rollover: boolean;
  initial: number;
  revised: number;
  spent: number;
  /** Surplus/deficit carried in from prior months (0 unless rollover). */
  rolled_in: number;
  /** revised + rolled_in — the spendable envelope this month. */
  available: number;
  /** available - spent — carries into next month when rollover is on. */
  rolled_out: number;
  remaining: number;
}

export interface MonthSectionTotals {
  initial: number;
  revised: number;
  spent: number;
  rolled_in: number;
  available: number;
  remaining: number;
}

export interface MonthSection {
  category_id: number;
  name: string;
  kind: CategoryKind;
  items: MonthItem[];
  totals: MonthSectionTotals;
}

export interface MonthSummary {
  income: number;
  budget_total: number;
  spent: number;
  invested: number;
  section_totals: Record<string, number>;
  /** This month's cash flow only: income − spent − invested. */
  remaining_in_bank: number;
  /** True liquid balance through this month, carry-forward inclusive (matches the dashboard). */
  available_cash: number;
  /** Days remaining in the month (0 for past months, full length for future). */
  days_left: number;
  /** Remaining spending budget paced over days left, capped by available_cash. */
  safe_to_spend_today: number;
  carry_forward: CarryForwardRow;
  spend_limit: number | null;
  notes: string | null;
}

export interface MonthView {
  year: number;
  month: number;
  month_name: string;
  sections: MonthSection[];
  summary: MonthSummary;
}

// ---- Annual rollup ----
export interface RollupItem {
  subcategory_id: number;
  name: string;
  initial: number;
  revised: number;
  spent: number;
  set_aside: number;
  /** Elapsed-month overspend (sum of max(0, spent - revised)), surfaced explicitly. */
  overspent: number;
  /** Net budget slack after overspend is netted out: set_aside - overspent. */
  available: number;
  current: number;
  remaining: number;
}

export interface RollupTotals {
  initial: number;
  revised: number;
  spent: number;
  set_aside: number;
  overspent: number;
  available: number;
  current: number;
  remaining: number;
}

export interface RollupSection {
  category_id: number;
  name: string;
  kind: CategoryKind;
  items: RollupItem[];
  totals: RollupTotals;
}

export interface PlanVsActualRow {
  section: string;
  kind: CategoryKind;
  annual_plan: number;
  ytd_budget: number;
  ytd_spent: number;
  variance: number;
  pct_of_ytd_budget: number;
  status: BudgetStatus;
  /** Year-end spend projected from the elapsed-month burn rate. */
  projected_annual: number;
  /** annual_plan - projected_annual (positive = under plan). */
  projected_variance: number;
}

export interface Rollup {
  year: number;
  /** Set when the rollup was scoped to one month (sections/items/totals cover only it). */
  month: number | null;
  month_names: string[];
  sections: RollupSection[];
  spend_grid: Record<string, number[]>;
  budget_grid: Record<string, number[]>;
  income_by_month: number[];
  plan_vs_actual: PlanVsActualRow[];
  totals: {
    annual_plan: number;
    spent: number;
    current: number;
    overspent: number;
    available: number;
    invested: number;
    income: number;
  };
  carry_forward: CarryForwardRow[];
}

// ---- Assets / net worth ----
export interface AssetHolding {
  id: number;
  category: string;
  name: string | null;
  amount: number;
  /** ISO "yyyy-MM-dd" — when this holding's value was last updated. */
  as_of_date: string;
  /** Whose it is (You, Anjali, Papa, ...); null when not set. */
  owner: string | null;
}

/** Net worth at the end of a month it changed (month = first day, "yyyy-MM-dd"). */
export interface NetWorthPoint {
  month: string;
  amount: number;
}

// as_of_date is stamped server-side (the day of the edit), so it's not sent.
export interface AssetHoldingCreate {
  category: string;
  name?: string | null;
  amount: number;
  owner?: string | null;
}

export interface AssetHoldingUpdate {
  id: number;
  category?: string;
  name?: string | null;
  amount?: number;
  owner?: string | null;
}

// ---- Subscriptions / recurring payments ----
export type Frequency = "weekly" | "monthly" | "quarterly" | "semiannual" | "yearly";
export type SubscriptionKind = "subscription" | "insurance" | "bill" | "emi" | "investment";

export interface Subscription {
  id: number;
  name: string;
  kind: SubscriptionKind;
  subcategory_id: number;
  amount: number;
  frequency: Frequency;
  /** ISO date anchoring the schedule (deduction day of month / weekday). */
  start_date: string;
  /** Next date the charge will be auto-posted. Server-derived. */
  next_due_date: string;
  end_date: string | null;
  active: boolean;
}

export interface SubscriptionCreate {
  name: string;
  kind?: SubscriptionKind;
  subcategory_id: number;
  amount: number;
  frequency: Frequency;
  start_date: string;
  end_date?: string | null;
}

export interface SubscriptionUpdate extends Partial<SubscriptionCreate> {
  id: number;
  active?: boolean;
}

export interface UpcomingCharge {
  subscription_id: number;
  name: string;
  kind: SubscriptionKind;
  subcategory_id: number;
  amount: number;
  due_date: string;
}

// ---- Dashboard ----
export interface DashboardKpis {
  income: number;
  annual_plan: number;
  spent: number;
  invested: number;
  current: number;
  overspent: number;
  remaining_in_bank: number;
  /** Year-end spend projected from the elapsed-month burn rate. */
  projected_spend: number;
  /** income - projected_spend. */
  projected_remaining_in_bank: number;
  elapsed_months: number;
  /** invested / income over elapsed months; null when no income yet. */
  savings_rate_ytd: number | null;
}

export interface SectionSplit {
  name: string;
  kind: CategoryKind;
  spent: number;
  revised: number;
  current: number;
}

export interface MonthlyTrendPoint {
  month: string;
  budget: number;
  spent: number;
  invested: number;
  income: number;
}

/** Liquid bank balance per month: actual through elapsed months, straight-line projection after. */
export interface CashTrajectoryPoint {
  month: number;
  month_name: string;
  actual: number | null;
  projected: number | null;
}

export interface TopCategoryRow {
  subcategory_id: number;
  name: string;
  section: string;
  ytd_spent: number;
  this_month: number;
  /** null in January (no prior month to compare). */
  last_month: number | null;
  mom_change: number | null;
}

export interface AttentionItem {
  subcategory_id: number;
  name: string;
  section: string;
  overspent: number;
  spent: number;
  revised: number;
}

export interface Dashboard {
  year: number;
  kpis: DashboardKpis;
  section_split: SectionSplit[];
  monthly_trend: MonthlyTrendPoint[];
  plan_vs_actual: PlanVsActualRow[];
  cash_trajectory: CashTrajectoryPoint[];
  top_categories: TopCategoryRow[];
  needs_attention: AttentionItem[];
}

// ---- v2 (2027+): flat categories ----
export interface BudgetCategory {
  id: number;
  name: string;
  /** Key into lib/v2/icons. */
  icon: string;
  /** Key into lib/v2/colors. */
  color: string;
  is_investment: boolean;
  sort_order: number;
  archived: boolean;
}

export interface BudgetCategoryCreate {
  name: string;
  icon: string;
  color: string;
  is_investment?: boolean;
}

export interface BudgetCategoryUpdate extends Partial<BudgetCategoryCreate> {
  id: number;
  sort_order?: number;
  archived?: boolean;
}

export interface V2MonthRow {
  category_id: number;
  /** null = not budgeted this month. */
  amount: number | null;
  spent: number;
  /** Set when the category is in the annual budget; otherwise null. */
  annual: number | null;
  /** Annual amount left to allocate (negative = over annual). */
  pool: number | null;
  /** Largest amount that keeps the pool at or above zero; null = no cap. */
  slider_max: number | null;
  /** Recurring expenses due in this category this month (pre-fills a draft). */
  recurring: number;
  recurring_names: string[];
}

export interface V2Month {
  year: number;
  month: number;
  created: boolean;
  rows: V2MonthRow[];
}

export interface V2YearMonth {
  month: number;
  created: boolean;
  /** Budget and spent exclude Savings/investment categories. */
  budget: number;
  spent: number;
  invested: number;
  income: number;
}

export interface V2YearCategory {
  category_id: number;
  is_investment: boolean;
  annual: number | null;
  allocated: number;
  /** For a Savings category, what was saved. */
  spent: number;
  /** Actual: spent beyond the annual amount (null without one). For Savings, saved beyond plan. */
  over: number | null;
  /** Forecast: the year's use if open months spend their budgets in full (null without an annual amount). */
  projected: number | null;
  pool: number | null;
  /** Jan..Dec */
  budget_by_month: number[];
  spent_by_month: number[];
}

/** The year's totals, spending and savings kept apart. A plan is the annual amount, or the month budgets without one. */
export interface V2YearTotals {
  spending_plan: number;
  spent: number;
  savings_plan: number;
  saved: number;
  income: number;
}

export interface V2Year {
  year: number;
  months: V2YearMonth[];
  categories: V2YearCategory[];
  totals: V2YearTotals;
}

/** v2 Home insights for one month (GET /v2/years/{year}/insights/{month}). */
export interface V2Insights {
  year: number;
  month: number;
  created: boolean;
  is_current: boolean;
  day: number; // days counted so far (0 = future month)
  days_in_month: number;
  budget: number; // excludes Savings/investment categories
  spent: number; // excludes Savings/investment categories
  invested: number;
  income: number;
  safe_to_spend: { left: number; upcoming: number; days_left: number; per_day: number } | null;
  /** Budget and spending with recurring payments taken out: what the pace marker measures. */
  flex: { budget: number; spent: number };
  /** The month's plan against its income (logged, plus recurring income still to come). */
  plan: { spending: number; savings: number; income: number };
  /** Month budgets above an even 1/12 share of their annual amounts. */
  above_share: number;
  pace: { this_month: number[]; last_month: number[] | null };
  compare: { last_month: number | null; average: number | null; average_months: number };
  categories: {
    category_id: number; spent: number; budget: number | null; last_month: number | null; average: number | null;
    /** Recurring payments scheduled this month, and the part due by the counted day. */
    fixed: number; fixed_to_date: number;
  }[];
  upcoming: { name: string; category_id: number | null; date: string; amount: number; is_investment: boolean }[];
  insights: V2Insight[];
}

export interface V2Insight {
  kind: "over_budget" | "heading_over" | "above_usual" | "unplanned" | "pool_over" | "pool_burn" | "recurring_changed" | "biggest" | "under_budget" | "savings_up";
  tone: "bad" | "warn" | "info" | "good";
  category_id: number | null;
  amount: number | null;
  pct: number | null;
  previous: number | null;
  count: number | null;
  of: number | null;
  months_left: number | null;
  /** "month": this month's budgets; "year": the year's annual budgets. */
  scope: "month" | "year";
}

/** A suggested category for a note: from the user's own history, or from the AI model. */
export interface V2Suggestion {
  category_id: number | null;
  source: "history" | "ai" | null;
}

/** An entry filed under Others, with a suggested category if one fits. */
export interface V2OthersEntry extends V2Suggestion {
  id: number;
  entry_date: string;
  amount: number;
  note: string | null;
}

export interface V2Entry {
  id: number;
  category_id: number;
  entry_date: string;
  amount: number;
  note: string | null;
  /** No budget for this category in the entry's month. */
  unplanned: boolean;
  /** Auto-posted by a recurring payment. */
  recurring: boolean;
}

export interface V2EntryCreate {
  category_id: number;
  entry_date: string;
  amount: number;
  note?: string | null;
}

export interface V2EntryUpdate extends Partial<V2EntryCreate> {
  id: number;
}

/** One spoken expense, prefilled into the Add spending sheet. Never saved by the parse call. */
export interface VoiceDraft {
  amount: number;
  category_id: number;
  entry_date: string;
  note: string | null;
}

export interface VoiceParseResult {
  transcript: string;
  drafts: VoiceDraft[];
  warnings: string[];
}

export type RecurringKind = "expense" | "income";

export interface V2Recurring {
  id: number;
  kind: RecurringKind;
  name: string;
  category_id: number | null;
  amount: number;
  frequency: Frequency;
  start_date: string;
  next_due_date: string;
  end_date: string | null;
  active: boolean;
}

export interface V2RecurringCreate {
  kind: RecurringKind;
  name: string;
  category_id: number | null;
  amount: number;
  frequency: Frequency;
  start_date: string;
  end_date?: string | null;
}

export interface V2RecurringUpdate {
  id: number;
  name?: string;
  category_id?: number | null;
  amount?: number;
  end_date?: string | null;
  active?: boolean;
}

export interface V2Income {
  id: number;
  entry_date: string;
  source: string;
  amount: number;
  note: string | null;
  recurring: boolean;
}

export interface V2IncomeCreate {
  entry_date: string;
  source: string;
  amount: number;
  note?: string | null;
}

// ---- Moving a classic year onto v2 (/api/v2/migrate/{year}) ----
/** One classic item on the mapping sheet and where it goes. */
export interface MigrateProposalRow {
  subcategory_id: number;
  item: string;
  section: string;
  /** The item's section is an investment section. */
  is_investment: boolean;
  txns: number;
  /** Suggested existing v2 category, or null with a suggested new category name. */
  category_id: number | null;
  new_name: string | null;
}

export interface MigrateStatus {
  year: number;
  has_classic: boolean;
  has_new: boolean;
  /** Which copy the app opens and recurring items post into. */
  live_version: 1 | 2;
  proposal: MigrateProposalRow[];
}

export interface MigrateRow {
  subcategory_id: number;
  category_id: number | null;
  new_name: string | null;
  is_investment: boolean;
  /** New categories only: show in this year, hide from later years' pickers. */
  archived: boolean;
}

export interface MigrateCheck {
  label: string;
  classic: number;
  new: number;
  ok: boolean;
}

export interface MigrateResult {
  summary: {
    categories: {
      category_id: number; name: string; is_investment: boolean; new: boolean; archived: boolean;
      entries: number; spent: number; budget: number; annual: number | null;
    }[];
    income_entries: number;
    income: number;
  };
  verify: {
    ok: boolean;
    checks: MigrateCheck[];
    months: { month: number; spent: MigrateCheck; invested: MigrateCheck; budget: MigrateCheck; income: MigrateCheck }[];
    problems: string[];
    /** Entries logged straight into the new copy (not copied from classic). */
    logged_in_new: number;
  };
}
