"""Starting values of ``trade_settings``. The client decides most of them
(decisions A-037, A-040); those rows are placeholders until an admin sets
them."""
from __future__ import annotations

from decimal import Decimal

RFQ_OPEN_DAYS = "rfq_open_days"
QUOTE_VALID_DAYS = "quote_valid_days"
MIN_MARGIN_PCT = "min_margin_pct"
FX_BUFFER_PCT = "fx_buffer_pct"
FREIGHT_MAX_AGE_DAYS = "freight_max_age_days"
MAX_MARGIN_PCT = "max_margin_pct"
FX_MAX_AGE_DAYS = "fx_max_age_days"
OUTLAY_CAP_MONTHS = "outlay_cap_months"
RETENTION_PCT = "retention_pct"
PAYOUT_COOLING_OFF_HOURS = "payout_cooling_off_hours"
COMPLETION_MONTHS = "merchanting_completion_months"
FM_NOTICE_DAYS = "force_majeure_notice_days"
REORDER_CYCLE_DAYS = "reorder_cycle_days"
REPORT_CREDIT = "report_credit"
KYB_RETENTION_YEARS = "kyb_retention_years"

# key, value, placeholder
_SETTINGS = (
    (RFQ_OPEN_DAYS, "14", True),
    (QUOTE_VALID_DAYS, "7", True),
    (MIN_MARGIN_PCT, "5", True),
    (FX_BUFFER_PCT, "2", True),
    (FREIGHT_MAX_AGE_DAYS, "7", False),  # plan 6.3: a freight quote older than this is refused
    (MAX_MARGIN_PCT, "25", True),  # CX-182: above this, a desk manager approves
    (FX_MAX_AGE_DAYS, "3", True),  # CX-181: an older rate needs a desk manager
    (OUTLAY_CAP_MONTHS, "4", True),  # A-083: until the AD bank answers CX-078 (four or six)
    (RETENTION_PCT, "10", True),  # A-083: held from the seller until acceptance
    (PAYOUT_COOLING_OFF_HOURS, "72", True),  # A-083: a newly verified account waits this long for payouts
    (COMPLETION_MONTHS, "9", True),  # A-084: merchanting completion; to be confirmed with the AD bank
    (FM_NOTICE_DAYS, "7", True),  # A-086: to check against the contracts' force-majeure clause
    (REORDER_CYCLE_DAYS, "90", True),  # A-088: quiet longer than this, a pair goes to the desk's watch
    (REPORT_CREDIT, "5", True),  # A-088: credits for a confirmed report of a direct approach
    (KYB_RETENTION_YEARS, "5", True),  # A-088: KYB kept this long after an account closes; to confirm with counsel
)


def default_setting_rows() -> list[dict]:
    return [{"key": k, "value": Decimal(v), "is_placeholder": p} for k, v, p in _SETTINGS]
