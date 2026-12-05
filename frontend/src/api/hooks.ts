import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api } from "../lib/api";
import type {
  AnnualBudgetRow,
  AnnualBudgetSet,
  AnnualBudgetSetResult,
  AnnualRevisedPatch,
  AnnualRevisedResult,
  AssetHolding,
  AssetHoldingCreate,
  AssetHoldingUpdate,
  BalanceSnapshot,
  BalanceSnapshotCreate,
  BudgetRevisionDraft,
  Category,
  CategoryCreate,
  CategoryUpdate,
  Dashboard,
  Goal,
  GoalContribution,
  GoalContributionCreate,
  GoalCreate,
  GoalSubcategoryLinkCreate,
  GoalUpdate,
  GenerateBudgetPayload,
  Income,
  IncomeCreate,
  IncomeUpdate,
  LifestyleProfile,
  MonthlyBudgetPatch,
  MonthlyBudgetResult,
  MonthlySettingPatch,
  MonthlySettingResult,
  MonthView,
  OnboardingPayload,
  RevisionGeneratePayload,
  Rollup,
  Subcategory,
  Subscription,
  SubscriptionCreate,
  SubscriptionUpdate,
  SubcategoryCreate,
  SubcategoryUpdate,
  SubcatUnspent,
  Transaction,
  TransactionCreate,
  TransactionFilter,
  TransactionUpdate,
  UpcomingCharge,
  User,
  UserUpdate,
  Year,
  YearCreate,
} from "../types/api";

type QueryParams = Record<string, string | number | boolean | undefined>;

const get = <T>(url: string, params?: QueryParams): Promise<T> =>
  api.get<T>(url, { params }).then((r) => r.data);

// ---- user / settings ----
export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => get<User>("/me") });
export const useUpdateMe = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UserUpdate) => api.patch<User>("/me", body).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
};

// ---- lifestyle profile (saved by the wizard's "About your life" step) ----
export const useProfile = () =>
  useQuery({
    queryKey: ["profile"],
    queryFn: () => get<LifestyleProfile | null>("/me/profile"),
  });

// ---- onboarding ----
export const useCompleteOnboarding = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: OnboardingPayload) => api.post<User>("/onboarding", body).then((r) => r.data),
    onSuccess: () => {
      // Refetch auth (flips `onboarded` true) and the freshly-created catalog.
      qc.invalidateQueries({ queryKey: ["auth", "me"] });
      ["categories", "subcategories", "profile"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
  });
};

// ---- years ----
export const useYears = () => useQuery({ queryKey: ["years"], queryFn: () => get<Year[]>("/years") });
export const useCreateYear = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: YearCreate) => api.post<Year>("/years", body).then((r) => r.data),
    // Returned so callers switch to the new year only after `years` has refetched.
    onSuccess: () => Promise.all(["years", "categories", "subcategories"].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  });
};

// ---- catalog ----
/** Pass `year` to get only the sections that belong to that year. */
export const useCategories = (year?: number) =>
  useQuery({ queryKey: ["categories", year], queryFn: () => get<Category[]>("/categories", { year }) });
/** Pass `year` to get only the sub-items that belong to that year. */
export const useSubcategories = (includeArchived = false, year?: number) =>
  useQuery({
    queryKey: ["subcategories", includeArchived, year],
    queryFn: () => get<Subcategory[]>("/subcategories", { include_archived: includeArchived, year }),
  });

const invalidateAll = (qc: QueryClient, year: number) => {
  ["categories", "subcategories"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  qc.invalidateQueries({ queryKey: ["year", year] });
  // Catalog edits (rollover toggle, rename, archive) change the derived views too.
  ["month", "rollup", "dashboard"].forEach((k) => qc.invalidateQueries({ queryKey: [k, year] }));
};

export const useCatalogMutations = (year: number) => {
  const qc = useQueryClient();
  const done = () => invalidateAll(qc, year);
  return {
    createCategory: useMutation({
      mutationFn: (b: Omit<CategoryCreate, "year">) => api.post<Category>("/categories", { ...b, year }),
      onSuccess: done,
    }),
    updateCategory: useMutation({
      mutationFn: ({ id, ...b }: CategoryUpdate) => api.patch<Category>(`/categories/${id}`, b),
      onSuccess: done,
    }),
    deleteCategory: useMutation({
      // Removes the section from the selected year only; other years keep it.
      mutationFn: (id: number) => api.delete<void>(`/categories/${id}`, { params: { year } }),
      onSuccess: done,
    }),
    createSubcategory: useMutation({
      mutationFn: (b: Omit<SubcategoryCreate, "year">) => api.post<Subcategory>("/subcategories", { ...b, year }),
      onSuccess: done,
    }),
    updateSubcategory: useMutation({
      mutationFn: ({ id, ...b }: SubcategoryUpdate) => api.patch<Subcategory>(`/subcategories/${id}`, b),
      onSuccess: done,
    }),
    deleteSubcategory: useMutation({
      // Removes the item from the selected year only; refused while that year has transactions on it.
      mutationFn: (id: number) => api.delete<void>(`/subcategories/${id}`, { params: { year } }),
      onSuccess: done,
    }),
  };
};

// ---- AI budget regeneration (existing users) ----
export const useRegenerateBudget = (year: number) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: GenerateBudgetPayload) =>
      api.post(`/years/${year}/generate-budget`, body).then((r) => r.data),
    onSuccess: () => {
      invalidateAll(qc, year); // categories, subcategories, year, month/rollup/dashboard
      ["annual-budget", "incomes"].forEach((k) => qc.invalidateQueries({ queryKey: [k, year] }));
      qc.invalidateQueries({ queryKey: ["profile"] });
    },
  });
};

// ---- AI budget revision (existing users, behaviour-driven) ----
export const useBudgetRevisionDraft = (year: number) =>
  useQuery({
    queryKey: ["budget-revision", year],
    queryFn: () => get<BudgetRevisionDraft | null>(`/years/${year}/budget-revision`),
    enabled: !!year,
  });

export const useGenerateRevision = (year: number) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: RevisionGeneratePayload) =>
      api.post<BudgetRevisionDraft>(`/years/${year}/budget-revision`, body).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["budget-revision", year] }),
  });
};

export const useAcceptRevision = (year: number) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.post<BudgetRevisionDraft>(`/years/${year}/budget-revision/accept`).then((r) => r.data),
    onSuccess: () => {
      invalidateAll(qc, year); // categories, subcategories, year, month/rollup/dashboard
      ["annual-budget", "budget-revision"].forEach((k) => qc.invalidateQueries({ queryKey: [k, year] }));
    },
  });
};

export const useDiscardRevision = (year: number) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete<void>(`/years/${year}/budget-revision`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["budget-revision", year] }),
  });
};

// ---- budgets ----
export const useAnnualBudget = (year: number) =>
  useQuery({
    queryKey: ["annual-budget", year],
    queryFn: () => get<AnnualBudgetRow[]>(`/years/${year}/annual-budget`),
    enabled: !!year,
  });

export const useBudgetMutations = (year: number) => {
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: ["annual-budget", year] });
    qc.invalidateQueries({ queryKey: ["month", year] });
    qc.invalidateQueries({ queryKey: ["rollup", year] });
    qc.invalidateQueries({ queryKey: ["dashboard", year] });
  };
  return {
    setAnnual: useMutation({
      mutationFn: ({ subcategory_id, initial_amount }: AnnualBudgetSet) =>
        api.put<AnnualBudgetSetResult>(`/years/${year}/annual-budget/${subcategory_id}`, { initial_amount }),
      onSuccess: done,
    }),
    setAnnualRevised: useMutation({
      mutationFn: ({ subcategory_id, revised_amount }: AnnualRevisedPatch) =>
        api.patch<AnnualRevisedResult>(`/years/${year}/annual-budget/${subcategory_id}/revised`, { revised_amount }),
      onSuccess: done,
    }),
    patchMonthly: useMutation({
      mutationFn: ({ month, subcategory_id, revised_amount }: MonthlyBudgetPatch) =>
        api.patch<MonthlyBudgetResult>(`/years/${year}/months/${month}/budget/${subcategory_id}`, { revised_amount }),
      onSuccess: done,
    }),
  };
};

// ---- month view ----
export const useMonth = (year: number, month: number) =>
  useQuery({
    queryKey: ["month", year, month],
    queryFn: () => get<MonthView>(`/years/${year}/months/${month}`),
    enabled: !!year && !!month,
  });

// ---- transactions ----
export const useTransactions = (year: number, params: TransactionFilter = {}) =>
  useQuery({
    queryKey: ["transactions", year, params],
    queryFn: () => get<Transaction[]>(`/years/${year}/transactions`, params),
    enabled: !!year,
  });

export const useTransactionMutations = (year: number) => {
  const qc = useQueryClient();
  const done = () => {
    ["transactions", "month", "rollup", "dashboard"].forEach((k) =>
      qc.invalidateQueries({ queryKey: [k, year] })
    );
  };
  return {
    create: useMutation({
      mutationFn: (b: TransactionCreate) => api.post<Transaction>(`/years/${year}/transactions`, b),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, ...b }: TransactionUpdate) => api.patch<Transaction>(`/years/${year}/transactions/${id}`, b),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.delete<void>(`/years/${year}/transactions/${id}`),
      onSuccess: done,
    }),
  };
};

// ---- incomes ----
export const useIncomes = (year: number, month?: number) =>
  useQuery({
    queryKey: ["incomes", year, month ?? "all"],
    queryFn: () => get<Income[]>(`/years/${year}/incomes`, month ? { month } : {}),
    enabled: !!year,
  });

export const useIncomeMutations = (year: number) => {
  const qc = useQueryClient();
  const done = () => {
    ["incomes", "month", "rollup", "dashboard"].forEach((k) =>
      qc.invalidateQueries({ queryKey: [k, year] })
    );
  };
  return {
    create: useMutation({
      mutationFn: (b: IncomeCreate) => api.post<Income>(`/years/${year}/incomes`, b),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, ...b }: IncomeUpdate) => api.patch<Income>(`/years/${year}/incomes/${id}`, b),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.delete<void>(`/years/${year}/incomes/${id}`),
      onSuccess: done,
    }),
  };
};

// ---- monthly settings ----
export const useMonthSettingMutation = (year: number) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ month, ...b }: MonthlySettingPatch) =>
      api.patch<MonthlySettingResult>(`/years/${year}/months/${month}/settings`, b),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["month", year] });
      qc.invalidateQueries({ queryKey: ["rollup", year] });
    },
  });
};

// ---- goals (sinking funds) ----
// Goals are user-scoped (span years), so the query key carries no year.
export const useGoals = (includeArchived = false) =>
  useQuery({
    queryKey: ["goals", includeArchived],
    queryFn: () => get<Goal[]>("/goals", { include_archived: includeArchived }),
  });

export const useSubcatUnspent = (subcatId: number | null) =>
  useQuery({
    queryKey: ["subcat-unspent", subcatId],
    queryFn: () => get<SubcatUnspent>(`/goals/subcategory-unspent?subcategory_id=${subcatId}`),
    enabled: subcatId !== null,
    staleTime: 0, // always refetch — value changes as budget/spend changes
  });

export const useGoalContributions = (goalId: number | null) =>
  useQuery({
    queryKey: ["goal-contributions", goalId],
    queryFn: () => get<GoalContribution[]>(`/goals/${goalId}/contributions`),
    enabled: !!goalId,
  });

export const useGoalMutations = () => {
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: ["goals"] });
    qc.invalidateQueries({ queryKey: ["goal-contributions"] });
  };
  return {
    create: useMutation({
      mutationFn: (b: GoalCreate) => api.post<Goal>("/goals", b),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, ...b }: GoalUpdate) => api.patch<Goal>(`/goals/${id}`, b),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.delete<void>(`/goals/${id}`),
      onSuccess: done,
    }),
    addContribution: useMutation({
      mutationFn: ({ goalId, ...b }: GoalContributionCreate & { goalId: number }) =>
        api.post<Goal>(`/goals/${goalId}/contributions`, b),
      onSuccess: done,
    }),
    removeContribution: useMutation({
      mutationFn: ({ goalId, id }: { goalId: number; id: number }) =>
        api.delete<void>(`/goals/${goalId}/contributions/${id}`),
      onSuccess: done,
    }),
    addLink: useMutation({
      mutationFn: ({ goalId, ...b }: GoalSubcategoryLinkCreate & { goalId: number }) =>
        api.post<Goal>(`/goals/${goalId}/links`, b),
      onSuccess: done,
    }),
    removeLink: useMutation({
      mutationFn: ({ goalId, linkId }: { goalId: number; linkId: number }) =>
        api.delete<void>(`/goals/${goalId}/links/${linkId}`),
      onSuccess: done,
    }),
  };
};

// ---- reconciliation ----
export const useReconciliations = (year: number) =>
  useQuery({
    queryKey: ["reconciliations", year],
    queryFn: () => get<BalanceSnapshot[]>(`/years/${year}/reconciliations`),
    enabled: !!year,
  });

export const useReconciliationMutations = (year: number) => {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ["reconciliations", year] });
  return {
    create: useMutation({
      mutationFn: (b: BalanceSnapshotCreate) => api.post<BalanceSnapshot>(`/years/${year}/reconciliations`, b),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.delete<void>(`/years/${year}/reconciliations/${id}`),
      onSuccess: done,
    }),
  };
};

// ---- assets / net worth ----
// User-scoped (a current point-in-time picture spanning years), so no year in the key.
export const useAssets = () =>
  useQuery({ queryKey: ["assets"], queryFn: () => get<AssetHolding[]>("/assets") });

export const useAssetMutations = () => {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ["assets"] });
  return {
    create: useMutation({
      mutationFn: (b: AssetHoldingCreate) => api.post<AssetHolding>("/assets", b),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, ...b }: AssetHoldingUpdate) => api.patch<AssetHolding>(`/assets/${id}`, b),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.delete<void>(`/assets/${id}`),
      onSuccess: done,
    }),
  };
};

// ---- rollup / dashboard ----
/** `month` scopes sections/items/totals to that month; omit it for the whole year. */
export const useRollup = (year: number, month?: number) =>
  useQuery({
    queryKey: month ? ["rollup", year, month] : ["rollup", year],
    queryFn: () => get<Rollup>(`/years/${year}/rollup`, month ? { month } : undefined),
    enabled: !!year,
    placeholderData: keepPreviousData,
  });
export const useDashboard = (year: number) =>
  useQuery({ queryKey: ["dashboard", year], queryFn: () => get<Dashboard>(`/years/${year}/dashboard`), enabled: !!year });

// ---- subscriptions / recurring payments ----
// User-scoped (they span years), so no year in the key.
export const useSubscriptions = () =>
  useQuery({ queryKey: ["subscriptions"], queryFn: () => get<Subscription[]>("/subscriptions") });

export const useUpcomingCharges = (year: number, month: number) =>
  useQuery({
    queryKey: ["subscriptions-upcoming", year, month],
    queryFn: () => get<UpcomingCharge[]>("/subscriptions/upcoming", { year, month }),
    enabled: !!year && !!month,
  });

export const useSubscriptionMutations = () => {
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: ["subscriptions"] });
    qc.invalidateQueries({ queryKey: ["subscriptions-upcoming"] });
  };
  return {
    create: useMutation({
      mutationFn: (b: SubscriptionCreate) => api.post<Subscription>("/subscriptions", b),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, ...b }: SubscriptionUpdate) => api.patch<Subscription>(`/subscriptions/${id}`, b),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.delete<void>(`/subscriptions/${id}`),
      onSuccess: done,
    }),
  };
};

/** Posts any due subscription charges to the ledger. Fired once when the app shell
 *  mounts; when something was posted, every view derived from transactions refreshes. */
export const useSubscriptionSync = () => {
  const qc = useQueryClient();
  const { mutate } = useMutation({
    mutationFn: () => api.post<{ posted: number }>("/subscriptions/sync").then((r) => r.data),
    onSuccess: ({ posted }) => {
      if (!posted) return;
      ["transactions", "month", "rollup", "dashboard", "subscriptions", "subscriptions-upcoming"].forEach((k) =>
        qc.invalidateQueries({ queryKey: [k] })
      );
    },
  });
  useEffect(() => mutate(), [mutate]);
};
