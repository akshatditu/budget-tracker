import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api } from "../lib/api";
import type {
  V2OthersEntry,
  V2Suggestion,
  AnnualBudgetRow,
  AnnualBudgetSet,
  AnnualBudgetSetResult,
  AnnualRevisedPatch,
  AnnualRevisedResult,
  AssetHolding,
  NetWorthPoint,
  AssetHoldingCreate,
  AssetHoldingUpdate,
  BudgetCategory,
  BudgetCategoryCreate,
  BudgetCategoryUpdate,
  MigrateResult,
  MigrateRow,
  MigrateStatus,
  V2Entry,
  V2Income,
  V2IncomeCreate,
  V2Recurring,
  V2RecurringCreate,
  V2RecurringUpdate,
  V2EntryCreate,
  V2EntryUpdate,
  V2Month,
  V2Year,
  Category,
  CategoryCreate,
  CategoryUpdate,
  Dashboard,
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
  Rollup,
  Subcategory,
  Subscription,
  SubscriptionCreate,
  SubscriptionUpdate,
  SubcategoryCreate,
  SubcategoryUpdate,
  Transaction,
  TransactionCreate,
  TransactionFilter,
  TransactionUpdate,
  UpcomingCharge,
  User,
  UserUpdate,
  VoiceParseResult,
  Year,
  YearCreate,
  V2Insights,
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

// ---- assets / net worth ----
// User-scoped (a current point-in-time picture spanning years), so no year in the key.
export const useAssets = () =>
  useQuery({ queryKey: ["assets"], queryFn: () => get<AssetHolding[]>("/assets") });

/** Monthly net worth totals, oldest first. Every holding change rewrites this month's
 *  point, so the asset mutations' ["assets"] invalidation refreshes it too. */
export const useAssetHistory = () =>
  useQuery({ queryKey: ["assets", "history"], queryFn: () => get<NetWorthPoint[]>("/assets/history") });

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


// ---- v2 (2027+) ----
export const useV2Categories = (includeArchived = false) =>
  useQuery({
    queryKey: ["v2-categories", includeArchived],
    queryFn: () => get<BudgetCategory[]>(`/v2/categories${includeArchived ? "?include_archived=true" : ""}`),
  });

export const useV2CategoryMutations = () => {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ["v2-categories"] });
  return {
    create: useMutation({
      mutationFn: (b: BudgetCategoryCreate) => api.post<BudgetCategory>("/v2/categories", b).then((r) => r.data),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, ...b }: BudgetCategoryUpdate) => api.patch<BudgetCategory>(`/v2/categories/${id}`, b).then((r) => r.data),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.delete(`/v2/categories/${id}`),
      onSuccess: done,
    }),
  };
};

const invalidateV2Budget = (qc: QueryClient, year: number) => {
  qc.invalidateQueries({ queryKey: ["v2-year", year] });
  qc.invalidateQueries({ queryKey: ["v2-month", year] });
  qc.invalidateQueries({ queryKey: ["v2-insights", year] });
};

export const useV2Year = (year: number) =>
  useQuery({ queryKey: ["v2-year", year], queryFn: () => get<V2Year>(`/v2/years/${year}/budget`) });

export const useV2Month = (year: number, month: number, enabled = true) =>
  useQuery({
    queryKey: ["v2-month", year, month],
    queryFn: () => get<V2Month>(`/v2/years/${year}/months/${month}`),
    enabled,
  });

export const useV2BudgetMutations = (year: number) => {
  const qc = useQueryClient();
  const done = () => invalidateV2Budget(qc, year);
  return {
    setAnnual: useMutation({
      mutationFn: ({ categoryId, amount }: { categoryId: number; amount: number | null }) =>
        api.put<V2Year>(`/v2/years/${year}/categories/${categoryId}/annual`, { amount }).then((r) => r.data),
      onSuccess: done,
    }),
    addToAnnual: useMutation({
      mutationFn: (categoryIds: number[]) =>
        api.post<V2Year>(`/v2/years/${year}/annual`, { category_ids: categoryIds }).then((r) => r.data),
      onSuccess: done,
    }),
    createMonth: useMutation({
      mutationFn: ({ month, rows }: { month: number; rows: { category_id: number; amount: number }[] }) =>
        api.post<V2Month>(`/v2/years/${year}/months/${month}`, { rows }).then((r) => r.data),
      onSuccess: done,
    }),
    setMonthAmount: useMutation({
      mutationFn: ({ month, categoryId, amount }: { month: number; categoryId: number; amount: number | null }) =>
        api.put<V2Month>(`/v2/years/${year}/months/${month}/categories/${categoryId}`, { amount }).then((r) => r.data),
      onSuccess: done,
    }),
  };
};

export const useV2Insights = (year: number, month: number) =>
  useQuery({
    queryKey: ["v2-insights", year, month],
    queryFn: () => get<V2Insights>(`/v2/years/${year}/insights/${month}`),
    placeholderData: keepPreviousData,
  });

export const useV2Entries = (year: number, month?: number) =>
  useQuery({
    queryKey: ["v2-entries", year, month ?? "all"],
    queryFn: () => get<V2Entry[]>(`/v2/years/${year}/entries`, month ? { month } : undefined),
  });

// ---- v2 voice entry (returns drafts only; saving goes through useV2EntryMutations) ----
export const useVoiceParse = (year: number) => ({
  audio: useMutation({
    mutationFn: ({ blob, filename }: { blob: Blob; filename: string }) => {
      const form = new FormData();
      form.append("year", String(year));
      form.append("audio", blob, filename);
      return api.post<VoiceParseResult>("/v2/voice/parse", form).then((r) => r.data);
    },
  }),
  text: useMutation({
    mutationFn: (text: string) => api.post<VoiceParseResult>("/v2/voice/parse-text", { year, text }).then((r) => r.data),
  }),
});

/** History-only suggestion for one note (cheap; safe to ask as the user types). */
export const useSuggestCategory = (note: string, enabled: boolean) =>
  useQuery({
    queryKey: ["v2-suggest", note.trim().toLowerCase()],
    queryFn: () => api.post<V2Suggestion>("/v2/suggest-category", { note: note.trim() }).then((r) => r.data),
    enabled: enabled && note.trim().length >= 3,
    staleTime: Infinity,
  });

/** The year's Others entries with suggestions. AI-backed, so fetched once per visit. */
export const useV2Others = (year: number) =>
  useQuery({
    queryKey: ["v2-others", year],
    queryFn: () => get<{ entries: V2OthersEntry[] }>(`/v2/years/${year}/others`).then((r) => r.entries),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useV2EntryMutations = (year: number) => {
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: ["v2-entries", year] });
    invalidateV2Budget(qc, year);
  };
  return {
    create: useMutation({
      mutationFn: (b: V2EntryCreate) => api.post<V2Entry>(`/v2/years/${year}/entries`, b).then((r) => r.data),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, ...b }: V2EntryUpdate) => api.patch<V2Entry>(`/v2/years/${year}/entries/${id}`, b).then((r) => r.data),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.delete(`/v2/years/${year}/entries/${id}`),
      onSuccess: done,
    }),
  };
};

export const useV2Recurring = () =>
  useQuery({ queryKey: ["v2-recurring"], queryFn: () => get<V2Recurring[]>("/v2/recurring") });

export const useV2RecurringMutations = () => {
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: ["v2-recurring"] });
    qc.invalidateQueries({ queryKey: ["v2-month"] });
    qc.invalidateQueries({ queryKey: ["v2-insights"] });
  };
  return {
    create: useMutation({
      mutationFn: (b: V2RecurringCreate) => api.post<V2Recurring>("/v2/recurring", b).then((r) => r.data),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, ...b }: V2RecurringUpdate) => api.patch<V2Recurring>(`/v2/recurring/${id}`, b).then((r) => r.data),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.delete(`/v2/recurring/${id}`),
      onSuccess: done,
    }),
  };
};

/** Post v2 recurring payments that fell due since the last visit (lazy catch-up). */
export const useV2RecurringSync = () => {
  const qc = useQueryClient();
  const { mutate } = useMutation({
    mutationFn: () => api.post<{ posted: number }>("/v2/recurring/sync").then((r) => r.data),
    onSuccess: ({ posted }) => {
      if (!posted) return;
      ["v2-entries", "v2-income", "v2-year", "v2-month", "v2-recurring", "v2-insights"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
  });
  useEffect(() => mutate(), [mutate]);
};

export const useV2Income = (year: number) =>
  useQuery({ queryKey: ["v2-income", year], queryFn: () => get<V2Income[]>(`/v2/years/${year}/income`) });

export const useV2IncomeMutations = (year: number) => {
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: ["v2-income", year] });
    qc.invalidateQueries({ queryKey: ["v2-year", year] });
    qc.invalidateQueries({ queryKey: ["v2-insights", year] });
  };
  return {
    create: useMutation({
      mutationFn: (b: V2IncomeCreate) => api.post<V2Income>(`/v2/years/${year}/income`, b).then((r) => r.data),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.delete(`/v2/years/${year}/income/${id}`),
      onSuccess: done,
    }),
  };
};

// ---- Moving a classic year onto v2 ----
export const useMigrateStatus = (year: number) =>
  useQuery({ queryKey: ["migrate", year], queryFn: () => get<MigrateStatus>(`/v2/migrate/${year}`) });

export const useMigrateVerify = (year: number, enabled: boolean) =>
  useQuery({ queryKey: ["migrate-verify", year], queryFn: () => get<MigrateResult>(`/v2/migrate/${year}/verify`), enabled });

export const useMigrateActions = (year: number) => {
  const qc = useQueryClient();
  // A copy appearing, going away or going live changes the year list and every screen of that year.
  const refresh = () => qc.invalidateQueries();
  return {
    dryRun: useMutation({
      mutationFn: (rows: MigrateRow[]) => api.post<MigrateResult>(`/v2/migrate/${year}/dry-run`, { rows }).then((r) => r.data),
    }),
    run: useMutation({
      mutationFn: (rows: MigrateRow[]) => api.post<MigrateResult>(`/v2/migrate/${year}/run`, { rows }).then((r) => r.data),
      onSuccess: refresh,
    }),
    rollback: useMutation({
      mutationFn: () => api.post(`/v2/migrate/${year}/rollback`).then((r) => r.data),
      onSuccess: refresh,
    }),
    catchUp: useMutation({
      mutationFn: (rows: MigrateRow[]) =>
        api.post<{ entries: number; incomes: number }>(`/v2/migrate/${year}/catch-up`, { rows }).then((r) => r.data),
      onSuccess: refresh,
    }),
    deleteClassic: useMutation({
      mutationFn: (confirm: string) => api.post(`/v2/migrate/${year}/delete-classic`, { confirm }).then((r) => r.data),
      onSuccess: refresh,
    }),
    setLive: useMutation({
      mutationFn: (version: 1 | 2) => api.post(`/v2/migrate/${year}/live`, { version }).then((r) => r.data),
      onSuccess: refresh,
    }),
  };
};
