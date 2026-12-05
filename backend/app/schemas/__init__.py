"""Pydantic v2 request/response schemas. Money is exposed as float for a simple
frontend contract (stored as Numeric server-side)."""
from __future__ import annotations

from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---- Users / settings ----
class UserOut(ORMModel):
    id: int
    email: str
    display_name: str
    currency: str
    onboarded: bool = False


# ---- Lifestyle profile (optional "About your life" wizard step) ----
class LifestyleProfileIn(BaseModel):
    family_size: Optional[int] = Field(default=None, ge=1, le=20)
    dependents: Optional[int] = Field(default=None, ge=0, le=20)
    earners: Optional[str] = None  # "single" | "dual"
    city_tier: Optional[str] = None  # "metro" | "tier2" | "tier3"
    short_term_goals: Optional[str] = Field(default=None, max_length=500)
    long_term_goals: Optional[str] = Field(default=None, max_length=500)
    emergency_fund: Optional[str] = None  # "none" | "building" | "three_to_six" | "six_plus"
    other_loans: Optional[str] = None  # "none" | "small" | "significant"
    savings_level: Optional[str] = None  # "just_starting" | "some_cushion" | "comfortable"


class LifestyleProfileOut(LifestyleProfileIn):
    model_config = ConfigDict(from_attributes=True)


# ---- Onboarding ----
class OnboardingSection(BaseModel):
    name: str
    kind: str = "spending"
    items: list[str] = []


class FixedBill(BaseModel):
    name: str
    amount: float  # exact monthly amount (rent, EMI, ...) — assigned directly, not AI-allocated


class OnboardingPayload(BaseModel):
    sections: list[OnboardingSection]
    employment_type: Optional[str] = None  # "salaried" | "business"
    monthly_income: Optional[float] = None
    fixed_bills: list[FixedBill] = []
    # Optional lifestyle profile; when present it is upserted server-side and
    # reused by later Build/Revise runs without re-asking.
    profile: Optional[LifestyleProfileIn] = None


class GenerateBudgetPayload(OnboardingPayload):
    # How to apply the new amounts to a year that already has numbers:
    #   "replace" — overwrite Initial + Revised for all 12 months
    #   "forward" — update Initial; reset Revised only for the current + future months
    override_mode: str = "forward"


# ---- AI budget revision ----
class RevisionGeneratePayload(BaseModel):
    # Free-text "what's changed since the last budget" — optional; empty means nothing changed.
    user_note: Optional[str] = None


class RevisionItemOut(BaseModel):
    subcategory_id: int
    name: str
    section: str
    kind: str
    current_annual: float
    revised_annual: float
    delta: float  # revised_annual - current_annual
    reason: Optional[str] = None


class BudgetRevisionDraftOut(BaseModel):
    id: int
    year: int
    status: str
    user_note: Optional[str] = None
    created_at: datetime
    items: list[RevisionItemOut] = []
    insights: list[str] = []


class UserUpdate(BaseModel):
    display_name: Optional[str] = None
    currency: Optional[str] = None


# ---- Years ----
class YearOut(ORMModel):
    id: int
    year: int
    version: int  # 1 = classic sections app, 2 = flat-category v2 (2027+)


class YearCreate(BaseModel):
    year: int
    copy_structure_from: Optional[int] = Field(
        default=None, description="Optional source year to copy annual budgets from"
    )
    subcategory_ids: Optional[list[int]] = Field(
        default=None,
        description="With copy_structure_from: which of that year's items to carry over (None = all)",
    )


# ---- Categories / subcategories ----
class CategoryOut(ORMModel):
    id: int
    name: str
    sort_order: int
    kind: str


class CategoryCreate(BaseModel):
    year: int  # the budget year the new section is added to (and only that year)
    name: str
    sort_order: int = 0
    kind: str = "spending"


class CategoryUpdate(BaseModel):
    name: Optional[str] = None
    sort_order: Optional[int] = None
    kind: Optional[str] = None


class SubcategoryOut(ORMModel):
    id: int
    category_id: int
    name: str
    sort_order: int
    archived: bool
    archived_from_year: Optional[int] = None
    rollover: bool = True


class SubcategoryCreate(BaseModel):
    year: int  # the budget year the new item is added to (and only that year)
    category_id: int
    name: str
    sort_order: int = 0


class SubcategoryUpdate(BaseModel):
    name: Optional[str] = None
    category_id: Optional[int] = None
    sort_order: Optional[int] = None
    archived: Optional[bool] = None
    rollover: Optional[bool] = None


# ---- Budgets ----
class AnnualBudgetSet(BaseModel):
    initial_amount: float


class AnnualRevisedPatch(BaseModel):
    revised_amount: float


class MonthlyBudgetPatch(BaseModel):
    revised_amount: float


# ---- Transactions ----
class TransactionCreate(BaseModel):
    subcategory_id: int
    txn_date: date
    amount: float
    note: Optional[str] = None


class TransactionUpdate(BaseModel):
    subcategory_id: Optional[int] = None
    txn_date: Optional[date] = None
    amount: Optional[float] = None
    note: Optional[str] = None


class TransactionOut(ORMModel):
    id: int
    subcategory_id: int
    txn_date: date
    amount: float
    note: Optional[str]
    subscription_id: Optional[int] = None


# ---- Income ----
class IncomeCreate(BaseModel):
    month: int = Field(ge=1, le=12)
    source: str = "Salary"
    amount: float
    income_date: Optional[date] = None
    note: Optional[str] = None


class IncomeUpdate(BaseModel):
    month: Optional[int] = Field(default=None, ge=1, le=12)
    source: Optional[str] = None
    amount: Optional[float] = None
    income_date: Optional[date] = None
    note: Optional[str] = None


class IncomeOut(ORMModel):
    id: int
    month: int
    source: str
    amount: float
    income_date: Optional[date]
    note: Optional[str]


# ---- Monthly settings ----
class MonthlySettingPatch(BaseModel):
    spend_limit: Optional[float] = None
    opening_carry_forward: Optional[float] = None
    notes: Optional[str] = None


# ---- Assets / net worth ----
# as_of_date is stamped server-side to "today" on every create/update, so the
# client never sends it — the date always reflects the day the holding was edited.
class AssetHoldingCreate(BaseModel):
    category: str
    name: Optional[str] = None
    amount: float


class AssetHoldingUpdate(BaseModel):
    category: Optional[str] = None
    name: Optional[str] = None
    amount: Optional[float] = None


class AssetHoldingOut(ORMModel):
    id: int
    category: str
    name: Optional[str]
    amount: float
    as_of_date: date


# ---- Subscriptions / recurring payments ----
# next_due_date is derived server-side (first occurrence on/after today), never sent.
Frequency = Literal["weekly", "monthly", "quarterly", "semiannual", "yearly"]
Kind = Literal["subscription", "insurance", "bill", "emi", "investment"]


class SubscriptionCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    kind: Kind = "subscription"
    subcategory_id: int
    amount: float = Field(gt=0)
    frequency: Frequency
    start_date: date
    end_date: Optional[date] = None


class SubscriptionUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    kind: Optional[Kind] = None
    subcategory_id: Optional[int] = None
    amount: Optional[float] = Field(default=None, gt=0)
    frequency: Optional[Frequency] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    active: Optional[bool] = None


class SubscriptionOut(ORMModel):
    id: int
    name: str
    kind: Kind
    subcategory_id: int
    amount: float
    frequency: Frequency
    start_date: date
    next_due_date: date
    end_date: Optional[date]
    active: bool


class UpcomingChargeOut(BaseModel):
    subscription_id: int
    name: str
    kind: Kind
    subcategory_id: int
    amount: float
    due_date: date


# ---- v2 (2027+): flat categories ----
CategoryMode = Literal["monthly", "yearly"]


class BudgetCategoryOut(ORMModel):
    id: int
    name: str
    icon: str
    color: str
    mode: CategoryMode
    is_investment: bool
    sort_order: int
    archived: bool


class BudgetCategoryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    icon: str = Field(min_length=1, max_length=40)
    color: str = Field(min_length=1, max_length=20)
    mode: CategoryMode = "monthly"
    is_investment: bool = False


class BudgetCategoryUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=80)
    icon: Optional[str] = Field(default=None, min_length=1, max_length=40)
    color: Optional[str] = Field(default=None, min_length=1, max_length=20)
    mode: Optional[CategoryMode] = None
    is_investment: Optional[bool] = None
    sort_order: Optional[int] = None
    archived: Optional[bool] = None  # false restores an archived category


class V2AmountIn(BaseModel):
    amount: Optional[float] = Field(default=None, ge=0)  # null removes it


class V2MonthRowIn(BaseModel):
    category_id: int
    amount: float = Field(ge=0)


class V2MonthCreate(BaseModel):
    rows: list[V2MonthRowIn]


class V2MonthRow(BaseModel):
    category_id: int
    amount: Optional[float]  # null = not budgeted this month
    spent: float
    annual: Optional[float]  # Yearly categories with an annual amount
    pool: Optional[float]  # annual left to allocate (can be negative)
    slider_max: Optional[float]  # largest amount that keeps the pool >= 0 (null = no cap)
    recurring: float  # recurring expenses due in this category this month
    recurring_names: list[str]


class V2MonthOut(BaseModel):
    year: int
    month: int
    created: bool
    rows: list[V2MonthRow]


class V2YearMonth(BaseModel):
    month: int
    created: bool
    budget: float  # excludes Savings/investment categories
    spent: float  # excludes Savings/investment categories
    invested: float
    income: float


class V2YearCategory(BaseModel):
    category_id: int
    annual: Optional[float]
    allocated: float
    spent: float
    pool: Optional[float]
    budget_by_month: list[float]  # Jan..Dec
    spent_by_month: list[float]  # Jan..Dec


class V2YearOut(BaseModel):
    year: int
    months: list[V2YearMonth]
    categories: list[V2YearCategory]


class V2EntryIn(BaseModel):
    category_id: int
    entry_date: date
    amount: float = Field(gt=0)
    note: Optional[str] = Field(default=None, max_length=255)


class V2EntryUpdate(BaseModel):
    category_id: Optional[int] = None
    entry_date: Optional[date] = None
    amount: Optional[float] = Field(default=None, gt=0)
    note: Optional[str] = Field(default=None, max_length=255)


class V2EntryOut(BaseModel):
    id: int
    category_id: int
    entry_date: date
    amount: float
    note: Optional[str]
    unplanned: bool  # no budget for this category in the entry's month
    recurring: bool = False  # auto-posted by a recurring payment


RecurringKind = Literal["expense", "income"]


class V2RecurringIn(BaseModel):
    kind: RecurringKind = "expense"
    name: str = Field(min_length=1, max_length=120)
    category_id: Optional[int] = None  # required for expense
    amount: float = Field(gt=0)
    frequency: Frequency
    start_date: date
    end_date: Optional[date] = None


class V2RecurringUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    category_id: Optional[int] = None
    amount: Optional[float] = Field(default=None, gt=0)
    end_date: Optional[date] = None
    active: Optional[bool] = None


class V2RecurringOut(ORMModel):
    id: int
    kind: RecurringKind
    name: str
    category_id: Optional[int]
    amount: float
    frequency: Frequency
    start_date: date
    next_due_date: date
    end_date: Optional[date]
    active: bool


class V2IncomeIn(BaseModel):
    entry_date: date
    source: str = Field(min_length=1, max_length=120)
    amount: float = Field(gt=0)
    note: Optional[str] = Field(default=None, max_length=255)


class V2IncomeUpdate(BaseModel):
    entry_date: Optional[date] = None
    source: Optional[str] = Field(default=None, min_length=1, max_length=120)
    amount: Optional[float] = Field(default=None, gt=0)
    note: Optional[str] = Field(default=None, max_length=255)


class V2IncomeOut(ORMModel):
    id: int
    entry_date: date
    source: str
    amount: float
    note: Optional[str]
    recurring: bool = False
