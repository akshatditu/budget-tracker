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


# ---- Goals (sinking funds) ----
class GoalSubcategoryLinkCreate(BaseModel):
    subcategory_id: int


class GoalSubcategoryLinkOut(BaseModel):
    id: int
    subcategory_id: Optional[int]
    subcategory_name: Optional[str]
    auto_weight: float


class SubcatUnspentOut(BaseModel):
    unspent: float
    claimed: float
    available: float


class GoalCreate(BaseModel):
    name: str
    target_amount: float = 0
    target_date: Optional[date] = None


class GoalUpdate(BaseModel):
    name: Optional[str] = None
    target_amount: Optional[float] = None
    target_date: Optional[date] = None
    archived: Optional[bool] = None


class GoalOut(BaseModel):
    """Goal + ledger-derived figures (saved/remaining/monthly_required/on_track)."""

    id: int
    name: str
    target_amount: float
    target_date: Optional[date]
    archived: bool
    links: list[GoalSubcategoryLinkOut]
    saved: float
    remaining: float
    pct: float
    monthly_required: Optional[float]
    on_track: Optional[bool]


class GoalContributionCreate(BaseModel):
    amount: float
    contrib_date: date
    note: Optional[str] = None


class GoalContributionOut(ORMModel):
    id: int
    goal_id: int
    amount: float
    contrib_date: date
    note: Optional[str]


# ---- Reconciliation ----
class BalanceSnapshotCreate(BaseModel):
    as_of_date: date
    actual_balance: float
    note: Optional[str] = None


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
