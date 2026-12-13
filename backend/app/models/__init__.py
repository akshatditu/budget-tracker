"""SQLAlchemy models. All money columns use Numeric(14,2) to avoid float drift.

Every domain table carries user_id so multi-user auth can be added later without a
schema migration (phase 2). For now a single seeded user owns everything.
"""
from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    exists,
    func,
    select,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.crypto import EncryptedNumeric
from app.core.database import Base

# Money values are encrypted at rest (see app/core/crypto.py): stored as opaque
# Fernet tokens, decrypted transparently on read so the rollup math is unchanged.
# (Pre-encryption these were Numeric(14,2); that precision still applies in-app.)
MONEY = EncryptedNumeric


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    display_name: Mapped[str] = mapped_column(String(120))
    currency: Mapped[str] = mapped_column(String(8), default="INR")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # NULL until the user finishes the onboarding wizard; gates the first-run flow.
    onboarded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # True once the default v2 categories were created, so deleting them doesn't re-seed.
    v2_defaults_seeded: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")

    @property
    def onboarded(self) -> bool:
        return self.onboarded_at is not None


class UserProfile(Base):
    """Optional lifestyle profile collected by the wizard's "About your life" step.

    One row per user; every field is nullable ("prefer not to say"). Reused by both
    the Build allocation and the Revise context so the user is never re-asked.
    Debt/savings are deliberately coarse buckets — no exact money values are stored
    here, which is why these columns are plaintext rather than EncryptedNumeric.
    """

    __tablename__ = "user_profiles"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True
    )
    # Household & dependents
    family_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    dependents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    earners: Mapped[str | None] = mapped_column(String(10), nullable=True)  # single | dual
    # Cost of living
    city_tier: Mapped[str | None] = mapped_column(String(10), nullable=True)  # metro | tier2 | tier3
    # Goals & horizon — short free text; may mention rough amounts/dates.
    short_term_goals: Mapped[str | None] = mapped_column(String(500), nullable=True)
    long_term_goals: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # Debt & savings picture — coarse buckets by design.
    emergency_fund: Mapped[str | None] = mapped_column(String(20), nullable=True)  # none|building|three_to_six|six_plus
    other_loans: Mapped[str | None] = mapped_column(String(20), nullable=True)  # none|small|significant
    savings_level: Mapped[str | None] = mapped_column(String(20), nullable=True)  # just_starting|some_cushion|comfortable
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class BudgetYear(Base):
    __tablename__ = "budget_years"
    # A year can hold one copy per version (e.g. classic 2026 and its v2 copy side by side).
    __table_args__ = (
        UniqueConstraint("user_id", "year", "version", name="uq_year_version_per_user"),
        Index("uq_live_year_per_user", "user_id", "year", unique=True,
              postgresql_where=text("live"), sqlite_where=text("live")),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    year: Mapped[int] = mapped_column(Integer)
    # 1 = classic sections/sub-items app (2026 and earlier), 2 = flat-category v2 (2027+).
    # Picks which tables, API (/api/v2) and screens serve this year.
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    # When a year has two copies, the live one is what the app opens and where recurring
    # items post. Exactly one copy per year is live (partial unique index in the migration).
    live: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Category(Base):
    """A section (Bills, Needs, Wants, Investments, ...). Shown per year via BudgetYearCategory."""

    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(80))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    # "spending" (consumed) or "investment" (retained wealth, never shown as spent).
    kind: Mapped[str] = mapped_column(String(20), default="spending", server_default="spending")

    subcategories: Mapped[list[Subcategory]] = relationship(
        back_populates="category", cascade="all, delete-orphan"
    )

    @classmethod
    def visible_in(cls, year: int):
        """SQL filter for sections that belong to ``year`` (see BudgetYearCategory)."""
        return exists(
            select(BudgetYearCategory.id)
            .join(BudgetYear, BudgetYear.id == BudgetYearCategory.budget_year_id)
            .where(
                BudgetYearCategory.category_id == cls.id,
                BudgetYear.user_id == cls.user_id,
                BudgetYear.year == year,
            )
        )


class Subcategory(Base):
    __tablename__ = "subcategories"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    # Legacy global archive flags. Which years show an item is now decided by
    # BudgetYearSubcategory; these are kept only for history and the Recurring picker.
    archived_from_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Envelope rollover: unspent budget carries into this sub's next month (and
    # overspend borrows forward). On by default; turn off per-sub for flat items.
    rollover: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")

    category: Mapped[Category] = relationship(back_populates="subcategories")

    @classmethod
    def visible_in(cls, year: int):
        """SQL filter for sub-items that belong to ``year`` (see BudgetYearSubcategory)."""
        return exists(
            select(BudgetYearSubcategory.id)
            .join(BudgetYear, BudgetYear.id == BudgetYearSubcategory.budget_year_id)
            .where(
                BudgetYearSubcategory.subcategory_id == cls.id,
                BudgetYear.user_id == cls.user_id,
                BudgetYear.year == year,
            )
        )


class BudgetYearCategory(Base):
    """A section's membership in one budget year. Sections are shared rows across years,
    but each year shows only the sections linked here, so adding or removing a section in
    one year never touches another."""

    __tablename__ = "budget_year_categories"
    __table_args__ = (UniqueConstraint("budget_year_id", "category_id", name="uq_year_category"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    budget_year_id: Mapped[int] = mapped_column(ForeignKey("budget_years.id", ondelete="CASCADE"), index=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id", ondelete="CASCADE"), index=True)


class BudgetYearSubcategory(Base):
    """A sub-item's membership in one budget year (same idea as BudgetYearCategory)."""

    __tablename__ = "budget_year_subcategories"
    __table_args__ = (UniqueConstraint("budget_year_id", "subcategory_id", name="uq_year_subcategory"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    budget_year_id: Mapped[int] = mapped_column(ForeignKey("budget_years.id", ondelete="CASCADE"), index=True)
    subcategory_id: Mapped[int] = mapped_column(ForeignKey("subcategories.id", ondelete="CASCADE"), index=True)


class AnnualBudget(Base):
    """Yearly 'Initial Budget' per sub-item; split /12 into monthly initials."""

    __tablename__ = "annual_budgets"
    __table_args__ = (
        UniqueConstraint("budget_year_id", "subcategory_id", name="uq_annual_budget"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    budget_year_id: Mapped[int] = mapped_column(ForeignKey("budget_years.id", ondelete="CASCADE"), index=True)
    subcategory_id: Mapped[int] = mapped_column(ForeignKey("subcategories.id", ondelete="CASCADE"), index=True)
    initial_amount: Mapped[float] = mapped_column(MONEY, default=0)


class MonthlyBudget(Base):
    """Per sub-item per month. revised_amount is the editable lever; the annual
    revised total is the sum of these across the 12 months."""

    __tablename__ = "monthly_budgets"
    __table_args__ = (
        UniqueConstraint("budget_year_id", "subcategory_id", "month", name="uq_monthly_budget"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    budget_year_id: Mapped[int] = mapped_column(ForeignKey("budget_years.id", ondelete="CASCADE"), index=True)
    subcategory_id: Mapped[int] = mapped_column(ForeignKey("subcategories.id", ondelete="CASCADE"), index=True)
    month: Mapped[int] = mapped_column(Integer)  # 1..12
    initial_amount: Mapped[float] = mapped_column(MONEY, default=0)
    revised_amount: Mapped[float] = mapped_column(MONEY, default=0)


class Transaction(Base):
    __tablename__ = "transactions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    budget_year_id: Mapped[int] = mapped_column(ForeignKey("budget_years.id", ondelete="CASCADE"), index=True)
    subcategory_id: Mapped[int] = mapped_column(ForeignKey("subcategories.id", ondelete="CASCADE"), index=True)
    txn_date: Mapped[date] = mapped_column(Date, index=True)
    amount: Mapped[float] = mapped_column(MONEY)
    note: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # Set when the row was auto-posted by a Subscription; history survives its deletion.
    subscription_id: Mapped[int | None] = mapped_column(
        ForeignKey("subscriptions.id", ondelete="SET NULL"), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Subscription(Base):
    """A recurring payment (Netflix, phone bill, SIP, ...). On each due date a Transaction
    is auto-posted by services/subscriptions.post_due. `start_date` anchors the schedule
    (day of month / weekday); `next_due_date` is the posting cursor."""

    __tablename__ = "subscriptions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    subcategory_id: Mapped[int] = mapped_column(ForeignKey("subcategories.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    amount: Mapped[float] = mapped_column(MONEY)
    frequency: Mapped[str] = mapped_column(String(20))  # weekly|monthly|quarterly|semiannual|yearly
    # subscription|insurance|bill|emi|investment — groups the Recurring page; no effect on posting.
    kind: Mapped[str] = mapped_column(String(20), default="subscription", server_default="subscription")
    start_date: Mapped[date] = mapped_column(Date)
    next_due_date: Mapped[date] = mapped_column(Date, index=True)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Income(Base):
    __tablename__ = "incomes"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    budget_year_id: Mapped[int] = mapped_column(ForeignKey("budget_years.id", ondelete="CASCADE"), index=True)
    month: Mapped[int] = mapped_column(Integer)  # 1..12
    source: Mapped[str] = mapped_column(String(120), default="Salary")
    amount: Mapped[float] = mapped_column(MONEY)
    income_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    note: Mapped[str | None] = mapped_column(String(255), nullable=True)


class MonthlySetting(Base):
    """Per-month knobs that keep the monthly summary editable rather than rigid."""

    __tablename__ = "monthly_settings"
    __table_args__ = (
        UniqueConstraint("budget_year_id", "month", name="uq_monthly_setting"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    budget_year_id: Mapped[int] = mapped_column(ForeignKey("budget_years.id", ondelete="CASCADE"), index=True)
    month: Mapped[int] = mapped_column(Integer)  # 1..12
    spend_limit: Mapped[float | None] = mapped_column(MONEY, nullable=True)
    opening_carry_forward: Mapped[float | None] = mapped_column(MONEY, nullable=True)
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)


class BudgetRevisionDraft(Base):
    """A pending (or accepted) AI budget revision for a year. The AI reads the user's
    actual spending and proposes new revised amounts per sub-item; nothing touches the
    live budget until the user accepts. Only one row with status="pending" may exist per
    (user, year) — enforced in the router. Accepted rows are retained as revision history."""

    __tablename__ = "budget_revision_drafts"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    budget_year_id: Mapped[int] = mapped_column(ForeignKey("budget_years.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(20), default="pending", server_default="pending")
    user_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    # JSON-encoded list[str] of AI insights — advisory prose, not a money value.
    insights: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    items: Mapped[list[BudgetRevisionItem]] = relationship(
        back_populates="draft", cascade="all, delete-orphan"
    )


class BudgetRevisionItem(Base):
    """One sub-item's proposed change within a draft: current annual revised budget vs the
    AI's revised annual figure, with the AI's reason. Amounts stay encrypted at rest."""

    __tablename__ = "budget_revision_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    draft_id: Mapped[int] = mapped_column(ForeignKey("budget_revision_drafts.id", ondelete="CASCADE"), index=True)
    subcategory_id: Mapped[int] = mapped_column(ForeignKey("subcategories.id", ondelete="CASCADE"), index=True)
    current_annual: Mapped[float] = mapped_column(MONEY, default=0)
    revised_annual: Mapped[float] = mapped_column(MONEY, default=0)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    draft: Mapped[BudgetRevisionDraft] = relationship(back_populates="items")


class AssetHolding(Base):
    """A manually-entered asset/investment holding for the net-worth view. Not tied to a
    budget year — it's a current point-in-time picture. `as_of_date` records when the value
    was last updated so stale figures are visible. `amount` is encrypted at rest like all money."""

    __tablename__ = "asset_holdings"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    category: Mapped[str] = mapped_column(String(50))  # Stocks, MF, PPF, FD, Bank Balance, Cash, ...
    name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    amount: Mapped[float] = mapped_column(MONEY)
    as_of_date: Mapped[date] = mapped_column(Date, index=True)
    owner: Mapped[str | None] = mapped_column(String(60), nullable=True)  # whose it is (You, Anjali, Papa, ...)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class NetWorthSnapshot(Base):
    """The user's net worth total for a month, kept for the over-time chart. Written on
    every holding change (the month's row is overwritten), so history starts with the
    first change after this table exists. `amount` is encrypted like all money."""

    __tablename__ = "net_worth_snapshots"
    __table_args__ = (UniqueConstraint("user_id", "month", name="uq_net_worth_snapshot_month"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    month: Mapped[date] = mapped_column(Date)  # first day of the month
    amount: Mapped[float] = mapped_column(MONEY)


# ---------------------------------------------------------------------------
# v2 (2027+): flat categories, Monthly/Yearly budgets, month gate, entries.
# Separate tables so nothing a v2 year does can touch a v1 (2026) year.
# ---------------------------------------------------------------------------

V2_FIRST_YEAR = 2027


class BudgetCategory(Base):
    """A v2 category (Rent, Fuel, ...): the user's library, shared across v2 years.

    A category is just a category: any of them can get an annual amount for a year
    (months then draw from it) and/or amounts per month. `is_investment` keeps the
    retained-wealth rule: excluded from spent and from the carry-forward pool."""

    __tablename__ = "budget_categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(80))
    icon: Mapped[str] = mapped_column(String(40))  # key into the frontend icon registry
    color: Mapped[str] = mapped_column(String(20))  # key into the frontend colour palette
    is_investment: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Set on a category created by moving a classic year onto v2; rolling that move back removes it.
    migrated_for_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    @property
    def archived(self) -> bool:
        return self.archived_at is not None


class CategoryYearBudget(Base):
    """A category's annual amount in one v2 year (the pool its months draw from)."""

    __tablename__ = "category_year_budgets"
    __table_args__ = (UniqueConstraint("budget_year_id", "category_id", name="uq_cat_year_budget"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    budget_year_id: Mapped[int] = mapped_column(ForeignKey("budget_years.id", ondelete="CASCADE"), index=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("budget_categories.id", ondelete="CASCADE"), index=True)
    amount: Mapped[float] = mapped_column(MONEY)


class CategoryMonthBudget(Base):
    """A category's budget for one month of a v2 year."""

    __tablename__ = "category_month_budgets"
    __table_args__ = (
        UniqueConstraint("budget_year_id", "category_id", "month", name="uq_cat_month_budget"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    budget_year_id: Mapped[int] = mapped_column(ForeignKey("budget_years.id", ondelete="CASCADE"), index=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("budget_categories.id", ondelete="CASCADE"), index=True)
    month: Mapped[int] = mapped_column(Integer)  # 1..12
    amount: Mapped[float] = mapped_column(MONEY)


class BudgetMonth(Base):
    """A created month of a v2 year. Its existence is the gate that opens logging."""

    __tablename__ = "budget_months"
    __table_args__ = (UniqueConstraint("budget_year_id", "month", name="uq_budget_month"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    budget_year_id: Mapped[int] = mapped_column(ForeignKey("budget_years.id", ondelete="CASCADE"), index=True)
    month: Mapped[int] = mapped_column(Integer)  # 1..12
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Entry(Base):
    """The v2 ledger. Spent is always summed from entries. "Unplanned" is derived (no
    CategoryMonthBudget for that category and month), never stored."""

    __tablename__ = "entries"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    budget_year_id: Mapped[int] = mapped_column(ForeignKey("budget_years.id", ondelete="CASCADE"), index=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("budget_categories.id", ondelete="CASCADE"), index=True)
    entry_date: Mapped[date] = mapped_column(Date, index=True)
    amount: Mapped[float] = mapped_column(MONEY)
    note: Mapped[str | None] = mapped_column(String(255), nullable=True)
    recurring_id: Mapped[int | None] = mapped_column(
        ForeignKey("recurring_payments.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # The classic transaction this entry was copied from (2026 moving onto v2). No FK: it
    # outlives the classic year being deleted.
    source_transaction_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class RecurringPayment(Base):
    """A v2 recurring item. `kind="expense"` posts an Entry into its category (counting
    against that category's budget); `kind="income"` posts an IncomeEntry. Posting is lazy
    and cursor-based, like v1 subscriptions (see services/v2_recurring.py)."""

    __tablename__ = "recurring_payments"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(10), default="expense", server_default="expense")
    name: Mapped[str] = mapped_column(String(120))
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("budget_categories.id", ondelete="CASCADE"), nullable=True, index=True
    )
    amount: Mapped[float] = mapped_column(MONEY)
    frequency: Mapped[str] = mapped_column(String(20))  # weekly|monthly|quarterly|semiannual|yearly
    start_date: Mapped[date] = mapped_column(Date)
    next_due_date: Mapped[date] = mapped_column(Date, index=True)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class IncomeEntry(Base):
    """v2 income: a dated amount from a source (salary, freelance, ...)."""

    __tablename__ = "income_entries"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    budget_year_id: Mapped[int] = mapped_column(ForeignKey("budget_years.id", ondelete="CASCADE"), index=True)
    entry_date: Mapped[date] = mapped_column(Date, index=True)
    source: Mapped[str] = mapped_column(String(120))
    amount: Mapped[float] = mapped_column(MONEY)
    note: Mapped[str | None] = mapped_column(String(255), nullable=True)
    recurring_id: Mapped[int | None] = mapped_column(
        ForeignKey("recurring_payments.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # The classic income row this was copied from (2026 moving onto v2). No FK, as above.
    source_income_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
