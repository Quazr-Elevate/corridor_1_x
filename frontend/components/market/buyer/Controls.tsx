import Image from "next/image";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { useMe } from "@/lib/useMe";
import { photo, lotUrl, type Lot } from "./model";

export function Pager({ offset, size, total, go }: {
  offset: number; size: number; total: number; go: (offset: number) => void;
}) {
  return <div className="paging">
    <button disabled={!offset} aria-label="Previous page" onClick={() => go(Math.max(0, offset - size))}><Icon name="chevron-left" size={16} /></button>
    <span>{total ? Math.floor(offset / size) + 1 : 0} / {Math.ceil(total / size)}</span>
    <button disabled={offset + size >= total} aria-label="Next page" onClick={() => go(offset + size)}><Icon name="chevron-right" size={16} /></button>
  </div>;
}

export function Sheet({ title, close, children, busy }: {
  title: string; close: () => void; children: ReactNode; busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return <dialog ref={ref} className="market-sheet" data-placement="drawer" aria-label={title}
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}
    onClick={e => { if (e.target === e.currentTarget && !busy) close(); }}>
    <div className="sheet">
      <div className="between"><h2>{title}</h2><button className="round" aria-label="Close" disabled={busy} onClick={close}><Icon name="close" /></button></div>
      {children}
    </div>
  </dialog>;
}

export function Ask({ lot, start }: { lot: Lot; start: (lot: Lot) => void }) {
  const { me, loading } = useMe();
  const router = useRouter();
  const own = !!lot.seller.companyCode && lot.seller.companyCode === me?.companyCode;
  return <button className="primary" disabled={loading || own}
    aria-label={(own ? "Your listing" : me ? "Start RFQ" : "Sign in") + " · " + lot.name}
    onClick={() => me ? start(lot) : router.push("/login?next=" + encodeURIComponent(lotUrl(lot)))}>
    {own ? "Your listing" : me ? "Start RFQ" : "Sign in"}{!own && <Icon name="arrow-right" />}
  </button>;
}

// Page arbitrary-length lists, including reference data from the server.
export function Choices({ options, select, value }: {
  options: { label: string; id: string }[]; select: (id: string) => void; value?: string;
}) {
  const [offset, setOffset] = useState(0);
  return <>
    {options.slice(offset, offset + 4).map(o => <button className="option" key={o.id}
      aria-pressed={value === o.id} onClick={() => select(o.id)}>
      {o.label}{value === o.id && <Icon name="check" />}
    </button>)}
    {options.length > 4 && <Pager offset={offset} size={4} total={options.length} go={setOffset} />}
  </>;
}

// Uploaded photos are served through the authenticated media proxy. Bypass
// Next's image cache so it never serves another viewer's response.
export function LotPhoto({ lot, large = false, src, zoom = false }: {
  lot: Lot; large?: boolean; src?: string; zoom?: boolean;
}) {
  const url = src || photo(lot, large);
  const [broken, setBroken] = useState("");
  const fallback = photo({ ...lot, photo: null }, large);
  return <Image unoptimized alt={large ? lot.name : ""} src={broken === url ? fallback : url}
    width={large ? 1280 : 160} height={large ? 720 : 160} loading="eager"
    onError={() => setBroken(url)} style={zoom ? { scale: 1.6 } : undefined} />;
}
