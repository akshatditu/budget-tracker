"""v2 Yearly pool math (services/allocation.py)."""
from datetime import date

from app.services.allocation import closed_months, slider_max, yearly_pool

MAR_2027 = date(2027, 3, 10)  # Jan + Feb closed, Mar current


def test_closed_months():
    assert closed_months(2027, MAR_2027) == 2
    assert closed_months(2026, MAR_2027) == 12
    assert closed_months(2028, MAR_2027) == 0


def test_plan_example_fuel():
    """Fuel 40,000: Jan alloc 2,000 spent 5,000; Feb alloc 10,000 spent 8,000 -> 27,000 left."""
    p = yearly_pool(40000, {1: 2000, 2: 10000}, {1: 5000, 2: 8000}, 2027, MAR_2027)
    assert p["pool"] == 27000
    assert p["over_annual"] == 0
    assert slider_max(3, p) == 27000


def test_overspend_shrinks_pool_and_unspent_returns():
    over = yearly_pool(12000, {1: 1000}, {1: 3000}, 2027, MAR_2027)
    under = yearly_pool(12000, {1: 1000}, {1: 400}, 2027, MAR_2027)
    assert over["pool"] == 9000
    assert under["pool"] == 11600


def test_current_month_counts_larger_of_alloc_and_spent():
    planned = yearly_pool(12000, {3: 2000}, {3: 500}, 2027, MAR_2027)
    blown = yearly_pool(12000, {3: 2000}, {3: 2600}, 2027, MAR_2027)
    assert planned["pool"] == 10000
    assert blown["pool"] == 9400


def test_future_allocations_reserve_pool():
    p = yearly_pool(12000, {3: 1000, 6: 5000}, {}, 2027, MAR_2027)
    assert p["pool"] == 6000
    # Raising June can take the whole pool on top of what June already holds.
    assert slider_max(6, p) == 11000
    assert slider_max(1, p) is None  # closed month: no cap


def test_negative_pool_is_reported_not_blocked():
    p = yearly_pool(5000, {1: 2000}, {1: 7000}, 2027, MAR_2027)
    assert p["pool"] == -2000
    assert p["over_annual"] == 2000
    assert slider_max(3, p) == 0


def test_unplanned_spend_in_closed_month_counts():
    p = yearly_pool(10000, {}, {2: 1500}, 2027, MAR_2027)
    assert p["pool"] == 8500
