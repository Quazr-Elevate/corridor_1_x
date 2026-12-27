import { useState } from "react";
import { motion } from "framer-motion";
import { assetUrl } from "@/lib/api";
import { useMe } from "@/lib/useMe";
import { photoUrl, type PublicProductDetail } from "@/lib/publicApi";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ApproxPrice } from "@/components/fx/FxContext";
import { formatQty, listingCode, specValue } from "@/components/products/format";
import { Ask, LotPhoto, Pager, Sheet } from "./Controls";
import { listed, minimum, origin, photo, price, terms, warning, type Lot } from "./model";

type Detail = PublicProductDetail;
type Fact = [IconName, string, string];

function Gallery({ lot, detail, close }: { lot: Lot; detail?: Detail; close: () => void }) {
  const [index, set] = useState(0);
  const [zoom, toggle] = useState(false);
  const images = detail?.photos.length ? detail.photos.map(p => photoUrl(p)!) : [photo(lot, true)];
  return <Sheet title={lot.name} close={close}>
    <button className="zoom" onClick={() => toggle(!zoom)} aria-label={zoom ? "Zoom out" : "Zoom in"}>
      <LotPhoto lot={lot} src={images[index]} large zoom={zoom} />
    </button>
    <div className="between"><small>{lot.photo || detail?.photos.length ? "Lot photo" : "Illustrative photo"}</small>
      <Pager offset={index} size={1} total={images.length} go={i => { set(i); toggle(false); }} /></div>
  </Sheet>;
}

function Documents({ detail }: { detail: Detail }) {
  const { me } = useMe();
  const [index, set] = useState(0);
  const cert = detail.certificates[index];
  const canOpen = me?.verification.status === "verified";
  return <div className="facts cert">
    {cert ? <>
      {canOpen ? <a href={assetUrl(cert.url)} target="_blank" rel="noopener noreferrer">
        <Icon name="doc-check" /><b>{cert.name}</b><Icon name="external" />
      </a> : <span><Icon name="lock" />{cert.name}</span>}
      <div className="between"><small>{canOpen ? "Downloads are logged." : "Verify to open documents."}</small>
        <Pager offset={index} size={1} total={detail.certificates.length} go={set} /></div>
    </> : <p>No public certificates for this lot.</p>}
  </div>;
}

function Specifications({ detail }: { detail: Detail }) {
  const [index, set] = useState(0);
  const rows = [
    ...detail.specs.map(s => [s.name, [specValue(s.value, s.unit, s.operator), s.testMethod].filter(Boolean).join(" · ")]),
    ["Category", detail.category], ["Grade", detail.grade], ["Variety", detail.variety],
    ["Monthly capacity", formatQty(detail.capacityPerMonth, detail.capacityUnit || detail.unit)],
    ["Description", detail.description],
  ].flatMap(([name, value]) => value ? (value.match(/[\s\S]{1,86}/gu) ?? []).map(text => ({ name, text })) : []);
  return <div className="facts cert">
    <div className="between"><b>{rows[index]?.name}</b>
      <Pager offset={index} size={1} total={rows.length} go={set} /></div>
    <p key={index}>{rows[index]?.text}</p>
  </div>;
}

export function Inspection({ lot, detail, compare, back, start, quantity, retry, direct, index }: {
  lot: Lot; detail: Detail | null | undefined; compare: () => void; back: () => void;
  start: (lot: Lot) => void; quantity?: string; retry: () => void; direct: boolean; index: number;
}) {
  const [tab, set] = useState(0);
  const [gallery, open] = useState(false);
  const [full, expand] = useState("");
  const facts: Fact[] = [["sack", "Listed quantity", listed(lot)], ["scale", "Minimum order", minimum(lot)],
    ["grid", "Packaging", lot.packaging || "—"], ["ship", "Trade terms", terms(lot)]];
  const priced = lot.priceVisible && lot.priceMin;
  const amount = price(lot);
  const validUntil = lot.priceValidUntil && new Date(lot.priceValidUntil).toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
  const warningText = warning(lot, quantity);
  return <section className="paper inspect" aria-label="Product details">
    <div className="hero" style={{ "--photo": "product" + index } as React.CSSProperties}>
      <LotPhoto lot={lot} large />
      <div className="between">
        <button className={"glass " + (direct ? "" : "back")} aria-label="Back to results" onClick={back}><Icon name="arrow-left" /></button>
        <span className="glass"><Icon name="shield" size={16} /><span>Verified supplier</span>{lot.seller.companyCode && " · " + lot.seller.companyCode}</span>
        <button aria-label="View photo" className="glass" onClick={() => open(true)}><Icon name="image" /></button>
      </div>
      <button className="identity-text" onClick={() => expand([listingCode(lot.id), lot.name, origin(lot), lot.grade, lot.variety, lot.category].filter(Boolean).join(" · "))}>
        <span className="lot-name">{lot.name}</span>
        <span className="meta"><strong>{listingCode(lot.id)}</strong> · <Icon name="pin" size={17} />{[origin(lot), lot.grade || lot.variety].filter(Boolean).join(" · ")}</span>
      </button>
    </div>
    <div className="lower">
      <div className="segment spec">{["Overview", "Specifications", "Certificates"].map((t, i) =>
        <button key={t} aria-pressed={tab === i} onClick={() => set(i)}>
          {tab === i && <motion.span className="slider" layoutId="market-tab" transition={{ type: "spring", stiffness: 360, damping: 34 }} />}{t}
        </button>)}</div>
      {detail === null ? <div className="empty"><p>Lot details unavailable.</p><button onClick={retry}>Retry</button></div>
        : !tab ? <div className="facts">{facts.map(([icon, label, value]) =>
          <button key={label} title={value} onClick={() => expand(label + " · " + value)}>
            <span><Icon name={icon} size={21} /></span><div><small>{label}</small><b>{value}</b></div>
          </button>)}</div>
          : !detail ? <div className="empty" role="status">Loading details…</div>
            : tab === 1 ? <Specifications detail={detail} /> : <Documents detail={detail} />}
      {warningText && <div className="warning">{warningText} · Requested {quantity} {lot.unit}</div>}
      <div className="purchase">
        <button className="quote" onClick={() => expand([amount, priced && lot.currency, priced && lot.priceValidUntil && "Valid until " + lot.priceValidUntil].filter(Boolean).join(" · "))}>
          <small>{priced ? <>Indicative · {lot.currency}{validUntil && <span className="valid">Until {validUntil}</span>}</> : lot.priceVisible ? "Price" : "Verify for prices"}</small>
          <span className="price" title={amount}>{amount}</span>
        </button>
        <div className="actions"><button onClick={compare}><Icon name="match" />Compare</button>
          {detail === null ? <button onClick={retry}>Refresh</button> : <Ask lot={lot} start={start} />}</div>
      </div>
    </div>
    {gallery && <Gallery lot={lot} detail={detail ?? undefined} close={() => open(false)} />}
    {full && <Sheet title="Lot details" close={() => expand("")}><p>{full}</p>
      {priced && <ApproxPrice amount={lot.priceMin} currency={lot.currency} variant="line" />}</Sheet>}
  </section>;
}
