"""The claims ladder (M6 · S13, CX-124, A-088).

A buyer's claim climbs raised → review → survey → offer → settled, or is
escalated to arbitration, or withdrawn. Raising it moves the deal to
DISPUTED (which holds every unpaid seller payout) and books the amount
claimed in ``claim_reserve``, in one transaction. Child claims say what
Corridor One X will recover: from the seller, taken off its unpaid payments
at settlement, or from the insurer, recorded when the insurer pays. A claim
can't settle above what its children will recover unless a finance manager
has approved the shortfall, with a reason.

Each status change goes through :func:`move`, so every rule about which
rung follows which is in one place."""
from __future__ import annotations

import hashlib
import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import (
    BadRequest,
    Conflict,
    NotFound,
    PayloadTooLarge,
    UnsupportedMediaType,
)
from app.core.time import ensure_aware, utcnow
from app.integrations.storage import DOCUMENT_TYPES, detect, get_storage
from app.models.contract import DealDocument
from app.models.deal import Deal
from app.models.deal import DealStatus as S
from app.models.execution import (
    CLAIM_OPEN,
    ChildClaim,
    ClaimEvidence,
    DealClaim,
    Shipment,
)
from app.models.payment import PaymentMilestone, SellerPayout
from app.models.user import User
from app.modules.deals.machine import Actor, transition
from app.modules.ledger import service as ledger
from app.modules.ledger.service import Line
from app.modules.masking import service as masking
from app.modules.negotiation import service as chat
from app.shared import leakfilter
from app.shared.files import safe_filename

CLAIMABLE = frozenset({S.ARRIVED, S.DELIVERED})
MAX_EVIDENCE_BYTES = 10 * 1024 * 1024
MAX_EVIDENCE_FILES = 20
STORAGE_PREFIX = "claim-evidence"

#: (from, to) → who may make the move. The one table of the ladder.
MOVES: dict[tuple[str, str], str] = {
    ("raised", "review"): "desk",
    ("review", "survey"): "desk",
    ("review", "offer"): "desk",
    ("survey", "offer"): "desk",
    ("offer", "review"): "buyer",       # the buyer turns the offer down
    ("offer", "settled"): "buyer",      # the buyer accepts it
    ("escalated", "settled"): "desk",   # the award is recorded
    **{(s, "escalated"): "desk" for s in ("raised", "review", "survey", "offer")},
    **{(s, "withdrawn"): "buyer" for s in ("raised", "review", "survey", "offer")},
}
LABELS = {"raised": "raised", "review": "under review", "survey": "with the surveyor", "offer": "offered",
          "escalated": "in arbitration", "settled": "settled", "withdrawn": "withdrawn"}


@dataclass(frozen=True)
class Settled:
    claim: DealClaim
    deal: Deal
    deducted: dict[str, int]
    unrecovered_minor: int


def allowed(claim: DealClaim, to: str, by: str) -> None:
    """Refuse, with why, a move the ladder doesn't allow."""
    who = MOVES.get((claim.status, to))
    if who is None:
        raise Conflict(f"A claim that is {LABELS[claim.status]} can't be {LABELS.get(to, to)}.")
    if who != by:
        raise Conflict("Only Corridor One X can do that." if who == "desk" else "Only the buyer can do that.")


def move(claim: DealClaim, to: str, by: str) -> None:
    """Change a claim's rung. Settling and withdrawing go through their own
    functions, which set the outcome in the same step as the status."""
    allowed(claim, to, by)
    claim.status = to


async def open_claim(db: AsyncSession, deal_id: uuid.UUID) -> DealClaim | None:
    return await db.scalar(select(DealClaim).where(DealClaim.deal_id == deal_id, DealClaim.status.in_(CLAIM_OPEN)))


async def claims_of(db: AsyncSession, deal_id: uuid.UUID) -> list[DealClaim]:
    return list(await db.scalars(select(DealClaim).where(DealClaim.deal_id == deal_id).order_by(DealClaim.raised_at)))


async def _sales(db: AsyncSession, deal_id: uuid.UUID) -> DealDocument:
    sales = await db.scalar(select(DealDocument).where(
        DealDocument.deal_id == deal_id, DealDocument.kind == "contract", DealDocument.side == "buyer",
        DealDocument.status == "effective"))
    if sales is None:
        raise Conflict("This deal has no sales contract in effect.")
    return sales


async def _buyer_party(db: AsyncSession, user: User, code: str):
    p = await chat.party(db, user, code)
    if p.side != "buyer":
        raise NotFound("Deal not found.")
    return p


async def _check_text(db: AsyncSession, user: User, value: str) -> None:
    found = leakfilter.check(value, await masking.legal_name_for_text_check(db, user.business_id))
    if found.blocked:
        raise BadRequest(f"Remove the {', '.join(found.reasons)}. Corridor One X carries every contact.")


def _reserve_lines(amount: int, currency: str, sign: int) -> list[Line]:
    return [Line("corridor_margin", sign * amount, currency, "buyer"), Line("claim_reserve", -sign * amount, currency, "buyer")]


async def raise_claim(db: AsyncSession, user: User, code: str, reason: str, amount_minor: int) -> DealClaim:
    """The buyer's claim, inside the window: DISPUTED, and the amount reserved."""
    deal = (await _buyer_party(db, user, code)).deal
    if deal.status not in CLAIMABLE:
        raise Conflict("A claim can be raised once the goods have arrived and before they are accepted.")
    shipment = await db.scalar(select(Shipment).where(Shipment.deal_id == deal.id))
    if shipment is None or (shipment.claim_window_ends_at and utcnow() > ensure_aware(shipment.claim_window_ends_at)):
        raise Conflict("The claim window has closed.")
    sales = await _sales(db, deal.id)
    if amount_minor > sales.value_minor:
        raise BadRequest("A claim can't be for more than the contract's value.")
    await _check_text(db, user, reason)
    claim = DealClaim(id=uuid.uuid4(), deal_id=deal.id, reason=reason, raised_by_user_id=user.id, status="raised",
                      amount_minor=amount_minor, currency=sales.currency, raised_at=utcnow())
    db.add(claim)
    transition(db, deal, S.DISPUTED, actor=Actor.user(user.id), details={"claim": str(claim.id)})
    await db.flush()
    await ledger.post(db, kind="claim_reserve", memo=f"{deal.code}: claim reserved", deal_id=deal.id,
                      idempotency_key=f"claim:{claim.id}:reserve", reference=("deal_claim", str(claim.id)),
                      lines=_reserve_lines(amount_minor, sales.currency, +1))
    return claim


async def get(db: AsyncSession, claim_id: uuid.UUID | None) -> tuple[DealClaim, Deal]:
    claim = await db.get(DealClaim, claim_id, with_for_update=True) if claim_id else None
    if claim is None:
        raise NotFound("Claim not found.")
    return claim, await db.get(Deal, claim.deal_id)


async def buyer_claim(db: AsyncSession, user: User, code: str) -> tuple[DealClaim, Deal]:
    deal = (await _buyer_party(db, user, code)).deal
    claims = await claims_of(db, deal.id)
    if not claims:
        raise NotFound("There's no claim on this deal.")
    return claims[-1], deal


# ── Evidence ─────────────────────────────────────────────────────────


async def add_evidence(db: AsyncSession, claim: DealClaim, kind: str, filename: str | None, content: bytes, *,
                       user_id: uuid.UUID | None = None, admin_id: uuid.UUID | None = None) -> ClaimEvidence:
    if claim.status not in CLAIM_OPEN:
        raise Conflict("Evidence can be added while the claim is open.")
    if kind not in ("photo", "survey", "other"):
        raise BadRequest("Choose photo, survey or other.")
    if not content:
        raise BadRequest("Choose a file to upload.")
    if len(content) > MAX_EVIDENCE_BYTES:
        raise PayloadTooLarge(f"File too large. Max {MAX_EVIDENCE_BYTES // (1024 * 1024)} MB.")
    ftype = detect(content)
    if ftype is None or ftype not in DOCUMENT_TYPES:
        raise UnsupportedMediaType("Only PDF, JPG, PNG or WEBP files are accepted.")
    if len(await evidence_of(db, claim.id)) >= MAX_EVIDENCE_FILES:
        raise Conflict(f"A claim holds at most {MAX_EVIDENCE_FILES} files.")
    key = f"{STORAGE_PREFIX}/{claim.deal_id}/{uuid.uuid4().hex}.{ftype.ext}"
    await get_storage().save(content, key, ftype.mime)
    item = ClaimEvidence(id=uuid.uuid4(), claim_id=claim.id, kind=kind, storage_key=key,
                         content_sha256=hashlib.sha256(content).hexdigest(),
                         filename=safe_filename(filename, default=f"{kind}.{ftype.ext}")[:300],
                         uploaded_by_user_id=user_id, uploaded_by_admin=admin_id, created_at=utcnow())
    db.add(item)
    await db.flush()
    return item


async def evidence_of(db: AsyncSession, claim_id: uuid.UUID) -> list[ClaimEvidence]:
    return list(await db.scalars(select(ClaimEvidence).where(ClaimEvidence.claim_id == claim_id)
                                 .order_by(ClaimEvidence.created_at)))


async def evidence_file(db: AsyncSession, claim_id: uuid.UUID, evidence_id: uuid.UUID | None) -> tuple[ClaimEvidence, bytes]:
    item = await db.get(ClaimEvidence, evidence_id) if evidence_id else None
    if item is None or item.claim_id != claim_id:
        raise NotFound("File not found.")
    return item, await get_storage().open(item.storage_key)


# ── Child claims and the settlement limit ───────────────────────────


async def children_of(db: AsyncSession, claim_id: uuid.UUID) -> list[ChildClaim]:
    return list(await db.scalars(select(ChildClaim).where(ChildClaim.claim_id == claim_id).order_by(ChildClaim.created_at)))


async def recoverable(db: AsyncSession, claim: DealClaim) -> int:
    """What the children will recover, in the claim's currency. A child in
    another currency doesn't count here: settling against it needs approval."""
    return sum(c.recoverable_minor for c in await children_of(db, claim.id)
               if c.status != "rejected" and c.currency == claim.currency)


async def add_child(db: AsyncSession, admin_id: uuid.UUID, claim: DealClaim, against: str, recoverable_minor: int,
                    currency: str, note: str) -> ChildClaim:
    if claim.status not in CLAIM_OPEN:
        raise Conflict("Child claims are added while the claim is open.")
    if against == "seller":
        purchase = await db.scalar(select(DealDocument).where(
            DealDocument.deal_id == claim.deal_id, DealDocument.kind == "contract", DealDocument.side == "seller",
            DealDocument.status == "effective"))
        if purchase is None or currency != purchase.currency:
            raise BadRequest("A claim on the seller is in the purchase contract's currency.")
        if recoverable_minor > purchase.value_minor:
            raise BadRequest("A claim on the seller can't be for more than the purchase contract's value.")
    child = ChildClaim(id=uuid.uuid4(), claim_id=claim.id, against=against, recoverable_minor=recoverable_minor,
                       currency=currency, status="open", applied_minor=0, note=note, created_by=admin_id,
                       created_at=utcnow())
    db.add(child)
    await db.flush()
    return child


async def _check_limit(db: AsyncSession, claim: DealClaim, amount: int) -> None:
    allowed = max(await recoverable(db, claim), claim.shortfall_limit_minor or 0)
    if amount > allowed:
        raise Conflict(
            f"That is more than the child claims will recover ({claim.currency} {allowed / 100:,.2f}). "
            "A finance manager must approve the shortfall first."
        )


def approve_shortfall(admin_id: uuid.UUID, claim: DealClaim, limit_minor: int, reason: str) -> None:
    """A finance manager lets the claim settle up to ``limit_minor``; the gap is Corridor One X's cost."""
    if claim.status not in CLAIM_OPEN:
        raise Conflict("Only an open claim can have a shortfall approved.")
    if claim.amount_minor and limit_minor > claim.amount_minor:
        raise BadRequest("The approval can't be for more than the amount claimed.")
    claim.shortfall_limit_minor, claim.shortfall_reason, claim.shortfall_approved_by = limit_minor, reason, admin_id


# ── The rungs ────────────────────────────────────────────────────────


async def make_offer(db: AsyncSession, claim: DealClaim, amount_minor: int, note: str) -> None:
    if claim.amount_minor and amount_minor > claim.amount_minor:
        raise BadRequest("The offer can't be more than the amount claimed.")
    await _check_limit(db, claim, amount_minor)
    move(claim, "offer", "desk")
    claim.offer_minor, claim.offer_note = amount_minor, note


async def _release_reserve(db: AsyncSession, claim: DealClaim, deal: Deal) -> None:
    if claim.amount_minor:
        await ledger.post(db, kind="claim_reserve_release", memo=f"{deal.code}: claim reserve released",
                          deal_id=deal.id, idempotency_key=f"claim:{claim.id}:release",
                          reference=("deal_claim", str(claim.id)),
                          lines=_reserve_lines(claim.amount_minor, claim.currency, -1))


async def _offset_seller(db: AsyncSession, claim: DealClaim, deal: Deal) -> tuple[dict[str, int], int]:
    """Take each seller child claim off the seller's unpaid payments,
    retention first. What doesn't fit is left to recover another way."""
    deducted: dict[str, int] = {}
    unrecovered = 0
    unpaid = list(await db.scalars(select(PaymentMilestone).where(
        PaymentMilestone.deal_id == deal.id, PaymentMilestone.leg == "seller", PaymentMilestone.status == "open")))
    unpaid.sort(key=lambda m: (m.kind != "retention", -m.sequence))
    for child in await children_of(db, claim.id):
        if child.against != "seller" or child.status != "open":
            continue
        left = child.recoverable_minor
        for m in unpaid:
            if left == 0 or m.currency != child.currency:
                continue
            take = min(left, m.amount_minor - m.deducted_minor)
            if take <= 0:
                continue
            m.deducted_minor += take
            left -= take
            deducted[m.kind] = deducted.get(m.kind, 0) + take
            if m.deducted_minor == m.amount_minor:
                m.status = "void"
            # A payout asked for at the old amount no longer fits.
            for p in await db.scalars(select(SellerPayout).where(
                    SellerPayout.milestone_id == m.id, SellerPayout.status.in_(("requested", "approved")))):
                p.status, p.rejected_reason = "rejected", "A settled claim changed this payment; ask again."
        child.applied_minor = child.recoverable_minor - left
        child.status = "applied"
        unrecovered += left
        if child.applied_minor:
            await ledger.post(db, kind="claim_recovery", memo=f"{deal.code}: claim recovered from the seller",
                              deal_id=deal.id, idempotency_key=f"child:{child.id}:offset",
                              reference=("child_claim", str(child.id)), lines=[
                                  Line("seller_payable", child.applied_minor, child.currency, "seller"),
                                  Line("corridor_margin", -child.applied_minor, child.currency, "seller"),
                              ])
    return deducted, unrecovered


async def _settle(db: AsyncSession, claim: DealClaim, deal: Deal, amount: int, note: str, actor: Actor,
                  admin_id: uuid.UUID | None) -> Settled:
    await _check_limit(db, claim, amount)
    await _release_reserve(db, claim, deal)
    if amount:
        # Corridor One X now owes the buyer the settled amount; the refund pays it.
        await ledger.post(db, kind="claim_settled", memo=f"{deal.code}: claim settled", deal_id=deal.id,
                          idempotency_key=f"claim:{claim.id}:settle", reference=("deal_claim", str(claim.id)),
                          lines=[Line("corridor_margin", amount, claim.currency, "buyer"),
                                 Line("buyer_receivable", -amount, claim.currency, "buyer")])
    deducted, unrecovered = await _offset_seller(db, claim, deal)
    claim.status = "settled"
    claim.settled_minor, claim.settled_at, claim.settled_by, claim.settlement_note = amount, utcnow(), admin_id, note
    transition(db, deal, S.ACCEPTED, actor=actor, details={"claim": str(claim.id), "settled_minor": amount})
    await db.flush()
    return Settled(claim, deal, deducted, unrecovered)


async def accept_offer(db: AsyncSession, user: User, code: str) -> Settled:
    claim, deal = await buyer_claim(db, user, code)
    allowed(claim, "settled", "buyer")
    return await _settle(db, claim, deal, claim.offer_minor, f"Offer accepted by the buyer. {claim.offer_note or ''}".strip(),
                         Actor.user(user.id), None)


async def reject_offer(db: AsyncSession, user: User, code: str, note: str) -> DealClaim:
    claim, _ = await buyer_claim(db, user, code)
    await _check_text(db, user, note)
    move(claim, "review", "buyer")
    claim.offer_note = f"Turned down: {note}"
    return claim


async def withdraw(db: AsyncSession, user: User, code: str) -> DealClaim:
    """The buyer drops the claim: the goods count as accepted and the reserve goes back."""
    claim, deal = await buyer_claim(db, user, code)
    allowed(claim, "withdrawn", "buyer")
    claim.status, claim.settled_at = "withdrawn", utcnow()
    await _release_reserve(db, claim, deal)
    transition(db, deal, S.ACCEPTED, actor=Actor.user(user.id), details={"claim": str(claim.id), "withdrawn": True})
    return claim


async def record_award(db: AsyncSession, admin_id: uuid.UUID, claim: DealClaim, deal: Deal, amount_minor: int,
                       note: str) -> Settled:
    """The arbitration award on an escalated claim."""
    allowed(claim, "settled", "desk")
    return await _settle(db, claim, deal, amount_minor, note, Actor.admin(admin_id), admin_id)


def reject_child(child: ChildClaim, note: str) -> None:
    if child.status != "open":
        raise Conflict("Only an open child claim can be dropped.")
    child.status, child.note = "rejected", f"{child.note} · Dropped: {note}"[:500]


async def record_insurer_recovery(db: AsyncSession, admin_id: uuid.UUID, child: ChildClaim, bank_reference: str) -> ChildClaim:
    """The insurer paid: post it, with the bank's reference."""
    if child.against != "insurer" or child.status != "open":
        raise Conflict("Only an open claim on the insurer can be recorded as recovered.")
    claim = await db.get(DealClaim, child.claim_id)
    if claim.status != "settled":
        raise Conflict("Record the insurer's payment once the buyer's claim is settled.")
    deal = await db.get(Deal, claim.deal_id)
    child.status, child.bank_reference, child.applied_minor = "recovered", bank_reference, child.recoverable_minor
    await ledger.post(db, kind="claim_recovery", memo=f"{deal.code}: insurer paid ({bank_reference})", deal_id=deal.id,
                      idempotency_key=f"child:{child.id}:insurer", reference=("child_claim", str(child.id)),
                      admin_id=admin_id, lines=[Line("bank", child.recoverable_minor, child.currency),
                                                Line("corridor_margin", -child.recoverable_minor, child.currency, "corridor")])
    return child
