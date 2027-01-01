"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { trade, paymentLabel, money, type Rfq, type RfqSellerView } from "@/lib/trade";
import { requests, quantity } from "@/components/buyer/model";
import { publicApi } from "@/lib/publicApi";
import { PRODUCT_CATEGORIES, productExample } from "@/components/editor/model";
import { COUNTRIES } from "@/components/account/countries";
import { Field, Frame, Hero, Icon, Notice, Pick, Facts, photo, useAction, useRead, Wait, type Pair } from "./Kit";

export const sections = ["Product", "Quality", "Quantity", "Delivery", "Terms", "Review"];
export const country = (code: string | null) => COUNTRIES.find((x) => x.code === code)?.name ?? code;
export const dates = (a: string | null, b: string | null) => [a, b].filter(Boolean).join(" – ");
export function sellerRows(r: RfqSellerView): Pair[] {
  return [
    ["Product", r.productName],
    ["Category", r.category],
    ["Variety", r.variety],
    ["Grade", r.grade],
    ...r.specs.map((s): Pair => [
      s.name,
      { MIN: "≥", MAX: "≤", EQ: "=" }[s.operator] + " " + s.value + " " + (s.unit ?? ""),
    ]),
    ["Quantity", quantity(r.quantity, r.unit)],
    ["Packaging", r.packaging],
    ["Certificates", r.certificates.map((c) => c.name).join(", ")],
    ["Country", country(r.deliveryCountry)],
    ["Destination", r.destinationPort],
    ["Delivery", dates(r.deliveryFrom, r.deliveryTo)],
    ["Incoterms", r.incoterms.join(", ")],
    ["Payment", r.paymentTerms && paymentLabel(r.paymentTerms)],
    ["Notes", r.notes],
    ["Buyer", [r.buyerCode, r.buyerCountry].filter(Boolean).join(" · ")],
  ];
}
export function requestRows(r: Rfq): Pair[] {
  const rows = sellerRows(r);
  if (r.targetPriceMin != null)
    rows.unshift([
      "Private target",
      [money(r.targetPriceMin, r.currency), r.targetPriceMax != null && money(r.targetPriceMax, r.currency)]
        .filter(Boolean)
        .join(" – ") +
        " / " +
        r.unit,
    ]);
  return rows;
}
export function Steps({ index, go }: { index: number; go?: (n: number) => void }) {
  return (
    <aside aria-label="Request steps" className="bs-card bs-steps">
      <h3>Create RFQ</h3>
      <small>Request for quotation</small>
      <div>
        {sections.map((v, i) => (
          <button key={v} aria-current={index === i ? "step" : undefined} disabled={!go} onClick={() => go?.(i)}>
            <i>{i + 1}</i>
            {v}
          </button>
        ))}
      </div>
    </aside>
  );
}
export function Start({ listing }: { listing: string | null }) {
  const [category, select] = useState("Rice"),
    [name, N] = useState("");
  const lot = useRead(listing ?? "", () => publicApi.getProduct(listing!));
  const { busy, run } = useAction(),
    router = useRouter();
  const [created, C] = useState(false);
  const title = lot.data?.name ?? name.trim();
  const cat = lot.data?.category ?? category;
  function create() {
    return run(async () => {
      const r = await trade.createRfq(
        listing ? { kind: "listing", listingId: listing } : { kind: "open", category, productName: title },
      );
      C(true);
      router.replace(requests + "/" + r.id + "?edit=quality");
    });
  }
  return (
    <Frame title="New request">
      <div className="bs-grid">
        <Steps index={0} />
        <section className="bs-card bs-main">
          <div className="bs-content">
            <div className="bs-kicker">
              <b>01 / 06</b>Start request
            </div>
            <h1>What do you need?</h1>
            {listing ? (
              lot.data ? (
                <>
                  <h3>{title}</h3>
                  <p>
                    {cat} · {lot.data.unit} · {lot.data.seller.companyCode}
                  </p>
                </>
              ) : (
                <Wait {...lot} />
              )
            ) : (
              <>
                <div className="bs-tabs">
                  <button aria-pressed>Open request</button>
                  <Link href="/products">
                    Market listing <Icon name="arrow-up-right" size={15} />
                  </Link>
                </div>
                <div className="bs-crops">
                  {["Rice", "Wheat", "Pulses", "Spices", "Sugar"].map((c) => (
                    <button key={c} aria-pressed={c === category} onClick={() => select(c)}>
                      <i style={{ backgroundImage: "url(" + photo(c) + ")" }} />
                      {c}
                      {c === category && <Icon name="check" size={15} />}
                    </button>
                  ))}
                </div>
                <div className="two start">
                  <Pick label="Category" values={PRODUCT_CATEGORIES} value={category} change={select} />
                  <Field label="Product" value={name} limit={200} change={N} placeholder={productExample(category)} />
                </div>
              </>
            )}
            <Notice icon="shield">Drafts are free. Verification is required to submit.</Notice>
          </div>
          <footer>
            <Link className="minor" href={listing ? "/products" : requests}>
              Cancel
            </Link>
            <button
              className="primary"
              disabled={busy || created || (listing ? !lot.data : title.length < 2)}
              onClick={create}
            >
              Create draft <Icon name="arrow-right" />
            </button>
          </footer>
        </section>
        <aside className="bs-card bs-summary">
          <Hero src={photo(cat)} eyebrow={listing ? "Market listing" : "Open request"} title={title || cat} />
          <div className="bs-inset">
            <h2 className="section-caption">Before you start</h2>
            <p>Set the quality, volume and delivery dates you need. The trade desk checks suitable suppliers.</p>
            <Notice icon="lock">
              Sellers see your company code and country. Your target price stays private.
            </Notice>
          </div>
        </aside>
      </div>
    </Frame>
  );
}
