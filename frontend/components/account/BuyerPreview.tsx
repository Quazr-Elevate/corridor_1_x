import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { photoUrl, publicApi, type PublicProductCard, type PublicSeller } from "@/lib/publicApi";
import { PASSPORT_PATH } from "@/lib/verification";
import { Icon } from "@/components/ui/Icon";
import { LotCover } from "@/components/market/LotPhoto";
import { formatQty } from "@/components/products/format";
import { countryName } from "./countries";

export function Seal() {
  return (
    <span className="seal">
      <Icon name="shield" />
      Verified
    </span>
  );
}

function PublicListing({ item }: { item: PublicProductCard }) {
  const qty = formatQty(item.moq, item.unit);
  return (
    <article className="product">
      <div className="grain">
        <LotCover src={photoUrl(item.photo)} category={item.category} priority />
      </div>
      <div className="productbody">
        <h3 title={item.name}>{item.name}</h3>
        <div className="productmeta">
          {item.originCountry && (
            <span>
              Origin <b>{countryName(item.originCountry)}</b>
            </span>
          )}
          {qty && (
            <span>
              Min. order <b>{qty}</b>
            </span>
          )}
        </div>
        <div className="supplier">
          <Seal />
          <strong>{item.seller.companyCode}</strong>
          <span>{item.seller.state}</span>
        </div>
      </div>
    </article>
  );
}

function Listing({ code }: { code: string | null }) {
  const [item, setItem] = useState<PublicProductCard | null>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!code) return;
    let active = true;
    async function load() {
      // Only the id crosses from the owner's inventory to the listing preview.
      const published = (await api.listProducts()).find((row) => row.status === "published");
      if (!active) return;
      if (!published) {
        setItem(null);
        return;
      }
      const product = await publicApi.getProduct(published.id);
      if (!active) return;
      if (!product.seller.verified || product.seller.companyCode !== code) throw new Error("Seller mismatch");
      setItem(product);
    }
    load().catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [code, attempt]);
  if (code && item) return <PublicListing item={item} />;
  return (
    <div className="product blocked" role="status">
      {!code ? (
        <>
          <p>Your seller identity is hidden until verification.</p>
          <Link className="mild wide" href={PASSPORT_PATH}>
            Business profile <Icon name="arrow-right" />
          </Link>
        </>
      ) : failed ? (
        <>
          <p>Couldn’t load the public listing.</p>
          <button
            className="wide mild"
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            Retry
          </button>
        </>
      ) : item === null ? (
        <>
          <p>You don’t have a published listing yet.</p>
          <Link href="/dashboard/products" className="wide mild">
            View listings <Icon name="arrow-right" />
          </Link>
        </>
      ) : (
        <p>Loading your public listing…</p>
      )}
    </div>
  );
}

export function BuyerPreview({ seller, privacy }: { seller: PublicSeller; privacy: () => void }) {
  return (
    <>
      <aside className="account panel">
        <h2>Seller visibility</h2>
        <div className="facts">
          <div>
            <small>Company code</small>
            <b>{seller.companyCode || "Unavailable"}</b>
          </div>
          <div>
            <small>State / region</small>
            <b>{seller.state || "Hidden"}</b>
          </div>
          <div>
            <small>Verification</small>
            {seller.verified ? <Seal /> : <b>Not verified</b>}
          </div>
        </div>
        <div className="private">
          <b>
            <Icon name="eye-off" />
            Hidden on listings
          </b>
          <p>Company name, contact details, registered address and verification documents.</p>
        </div>
        <button onClick={privacy} className="wide mild">
          How privacy works
          <Icon name="chevron-right" />
        </button>
      </aside>
      <section className="panel editor" aria-label="Listing preview">
        <div className="heading">
          <h2>Listing preview</h2>
        </div>
        <Listing key={seller.companyCode} code={seller.companyCode} />
        <div className="hint bottomNote">
          <Icon name="lock" />
          Your name and contact details stay private.
        </div>
        <button className="privacyBtn" onClick={privacy}>
          <Icon name="lock" />
          What stays private?
          <Icon name="chevron-right" />
        </button>
      </section>
    </>
  );
}
