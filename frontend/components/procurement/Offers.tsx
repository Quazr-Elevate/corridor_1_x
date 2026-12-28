import { useState } from "react";
import { PASSPORT_PATH } from "@/lib/verification";
import { useMe } from "@/lib/useMe";
import Link from "next/link";
import { money, paymentLabel, trade, type Rfq, type Offer } from "@/lib/trade";
import { quantity, newRequest, orderTotal } from "@/components/buyer/model";
import { CompanyRatingBadge } from "@/components/trade/DealRating";
import { Facts, Hero, Pager, Spend, Notice, HoldButton, photo, useAction, type Pair } from "./Kit";

function lines(o: Offer): Pair[] {
  return [
    ["Specifications", o.specsMet + " of " + o.specsTotal],
    ["Lead time", o.leadTimeDays + " days"],
    ["Incoterm", o.incoterm],
    ["Valid through", o.validUntil],
    ["Origin", o.sellerState],
    ...(o.unlocked
      ? ([
          ["Quantity", quantity(o.quantity, o.unit)],
          ["Goods value", orderTotal(o)],
          ["Loading", o.portOfLoading],
          ["Payment", o.paymentTerms?.map(paymentLabel).join(", ")],
        ] as Pair[])
      : []),
  ];
}
export function Offers({
  rfq,
  offers,
  chosen,
  refreshing,
  refresh,
}: {
  rfq: Rfq;
  offers: Offer[];
  chosen: boolean;
  refreshing: boolean;
  refresh: () => void;
}) {
  const { me } = useMe();
  const [id, pick] = useState(() => window.location.hash.replace(/^#offer-/, ""));
  const { busy, run } = useAction();
  const index = Math.max(
    0,
    offers.findIndex((x) => x.id === id),
  );
  const o = offers[index];
  const live = !!o && o.status === "published" && o.validUntil >= new Date().toISOString().slice(0, 10);
  const [info, show] = useState(false);
  if (!o) {
    const awaiting = rfq.tracking === "awaiting";
    const feedback =
      rfq.rejectionReason ??
      (awaiting
        ? "Corridor One X is checking suitable suppliers."
        : rfq.tracking === "unmatched"
          ? "No matching supplier. Try widening the limits."
          : "No offers available.");
    return (
      <>
        <Hero src={photo(rfq.category)} eyebrow={rfq.dealCode ?? "RFQ"} title={rfq.productName} />
        <h2>
          {awaiting
            ? "Awaiting offers"
            : rfq.tracking === "quoted"
              ? "No current offers"
              : "Request " + rfq.tracking}
        </h2>
        <Facts
          items={[
            ["Desk update", feedback],
            ["Expires", rfq.expiresAt],
            ["Quantity", quantity(rfq.quantity, rfq.unit)],
          ]}
        />
        <footer>
          {!awaiting && (
            <Link className="minor" href={newRequest}>
              New RFQ
            </Link>
          )}
          <button className="primary" onClick={refresh}>
            Check status
          </button>
        </footer>
      </>
    );
  }
  return (
    <>
      <div className="spread">
        <h3>{o.sellerCode ?? "Verified seller"}</h3>
        <Pager count={offers.length} page={index} set={(n) => pick(offers[n].id)} />
      </div>
      <div className="bs-price">
        <div>
          <small>
            {chosen && o.status === "published"
              ? "Selected offer"
              : live
                ? "Unit price"
                : o.status.replaceAll("_", " ")}
          </small>
          <h2>{o.unlocked ? money(o.priceMinor, o.currency) + " / " + o.unit : "Price locked"}</h2>
        </div>
        <CompanyRatingBadge key={o.id} companyCode={o.sellerCode} />
      </div>
      <Facts key={o.id} items={lines(o)} />
      {!refreshing && !chosen && live && rfq.dealCode && (
        <footer key={o.id}>
          {me?.verification.status !== "verified" ? (
            <Link className="primary" href={PASSPORT_PATH}>
              Verify business
            </Link>
          ) : o.unlocked ? (
            <>
              <button className="minor" onClick={() => show(!info)}>
                What happens?
              </button>
              <HoldButton
                size="sm"
                loading={busy}
                onCommit={() =>
                  run(async () => {
                    await trade.chooseOffer(rfq.dealCode!, o.id);
                    refresh();
                  }, "Offer chosen")
                }
              >
                Choose offer
              </HoldButton>
            </>
          ) : (
            <Spend
              label="Unlock offer"
              busy={busy}
              action="OFFER_UNLOCK"
              commit={() =>
                run(async () => {
                  await trade.unlockOffer(o.id);
                  refresh();
                }, "Offer unlocked")
              }
            />
          )}
        </footer>
      )}
      {info && <Notice>Choosing opens negotiation with this supplier and closes the other offers.</Notice>}
    </>
  );
}
