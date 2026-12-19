"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { api, type Me } from "@/lib/api";
import { money, type DealDocument } from "@/lib/trade";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useResource } from "@/lib/useResource";
import { itemPath, termPath } from "@/lib/sellerHome";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Icon } from "@/components/ui/Icon";
import { HoldButton, Checkbox } from "@/components/ui/Controls";
import { Input } from "@/components/ui/Field";
import { Dialog, Pager } from "@/components/quotation/Fields";
import { LotCover } from "@/components/market/LotPhoto";
import { fields } from "@/components/terms/model";
import { TextPages } from "@/components/negotiation/Conversation";
import { referencedTerms, useSellerDocuments, type Feed } from "./model";
import { Reader, Seal, useReader } from "./Reader";

const date = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});
const stamp = (value: string) => date.format(new Date(value)) + " IST";
const labels = {
  issued: "Ready to sign",
  party_signed: "Awaiting Corridor",
  signed: "Signed",
  effective: "In effect",
  void: "Void",
};
type Model = ReturnType<typeof useSellerDocuments>;

export function SellerLetter({ me, id }: { me: Me; id: string }) {
  const [dark, setDark] = useTraderTheme(),
    toggle = () => setDark(!dark);
  const { data: wallet } = useResource(api.getWallet);
  const [panel, setPanel] = useState<Panel | null>(null);
  const model = useSellerDocuments(id, "loi");
  const { data, refresh, error, busy, notice, setNotice } = model;
  const [selected, select] = useState<string>();
  const doc = data?.documents.find((d) => d.id === selected) ?? data?.documents[0];
  return (
    <div className="seller-home term-home loi-home" data-mode={dark ? "dark" : "light"}>
      <Navigation
        {...{ me, dark, toggle, setPanel }}
        credits={wallet?.balance ?? null}
        alerts={Number(me.verification.status === "rejected")}
      />
      <div className="terms loi">
        <div className="ts-bar">
          <Link href={itemPath(id) + "/trade"} className="ts-circle" aria-label="Back to negotiation">
            <Icon name="arrow-left" />
          </Link>
          <h1>Letter of intent</h1>
          {data && <small>{data.code}</small>}
          <Theme {...{ dark, toggle }} />
          <button
            className="ts-circle"
            disabled={busy}
            onClick={() => void refresh()}
            aria-label="Refresh letter"
          >
            <Icon name="refresh" />
          </button>
        </div>
        {data && doc ? (
          <Workspace
            key={[
              doc.id,
              doc.status,
              doc.contentSha256,
              doc.expiresAt,
              data.writable,
              data.documents[0].id,
            ].join(":")}
            {...{ data, doc, select, id, model }}
          />
        ) : (
          <section className="paper ts-blank" role="status">
            <Icon name="file" size={36} />
            <h2>{error || (data ? "Awaiting your letter" : "Loading letter…")}</h2>
            {error ? (
              <button className="ts-pill" onClick={() => void refresh()}>
                Try again
              </button>
            ) : (
              data && (
                <>
                  <p>Corridor One X can issue your letter once both sides agree to the terms.</p>
                  <Link className="ts-pill" href={termPath(id)}>
                    Review term sheet
                  </Link>
                </>
              )
            )}
          </section>
        )}
        {notice && !busy && (
          <Dialog title={notice.title} close={() => setNotice(undefined)}>
            {notice.ok && (
              <div className="loi-imprint">
                <Seal />
              </div>
            )}
            <p role="status">{notice.message}</p>
            <button className="ts-main" onClick={() => setNotice(undefined)}>
              Done
            </button>
          </Dialog>
        )}
      </div>
      {panel && <SellerPanel {...{ panel, me, setPanel, wallet }} summary={null} alerts={[]} />}
    </div>
  );
}

function SignatureRecord({ doc }: { doc: DealDocument }) {
  return (
    <div className="loi-record">
      {[
        ["Issued", doc.issuedAt],
        ["Your signature", doc.youSignedAt],
        ["Corridor One X", doc.corridorSignedAt],
      ].map(([name, at]) => (
        <div key={name}>
          <i data-signed={!!at}>
            <Icon name={at ? "check" : "clock"} />
          </i>
          <div>
            <b>{name}</b>
            <small>{at ? stamp(at) : doc.status === "void" ? "Not signed" : "Pending"}</small>
          </div>
        </div>
      ))}
    </div>
  );
}

type Sheet =
  | "History"
  | "Commercial summary"
  | "Signing authority"
  | "Sign this letter?"
  | "Letter voided"
  | "Signature record";
function Workspace({
  data,
  doc,
  id,
  select,
  model,
}: {
  data: Feed;
  doc: DealDocument;
  id: string;
  select: (id: string) => void;
  model: Model;
}) {
  const { busy, sign } = model;
  const [sheet, show] = useState<Sheet>();
  const [role, setRole] = useState("");
  const [authority, confirm] = useState(false);
  const [historyPage, setHistoryPage] = useState(0);
  const [expired, expire] = useState(() => !(Date.parse(doc.expiresAt) > Date.now()));
  useEffect(() => {
    if (expired || doc.status !== "issued") return;
    const timer = setInterval(() => {
      if (Date.now() >= Date.parse(doc.expiresAt)) expire(true);
    }, 1000);
    return () => clearInterval(timer);
  }, [doc.expiresAt, doc.status, expired]);
  const title = "LETTER OF INTENT TO SELL";
  const standard = doc.body.startsWith(title + "\n");
  const body = standard ? doc.body.slice(title.length) : doc.body;
  const reader = useReader(body);
  const earlier = data.documents[0].id !== doc.id;
  const status =
    doc.status === "issued"
      ? expired
        ? "Expired"
        : !data.writable || earlier
          ? "Read only"
          : labels.issued
      : labels[doc.status];
  const canSign = doc.status === "issued" && !expired && data.writable && !earlier && !!body.trim();
  const authorised = authority && role.trim().length >= 2 && role.length <= 100;
  const t = referencedTerms(doc, data.terms);
  const value = money(doc.valueMinor, doc.currency) + " " + doc.currency;
  const summary = (
    <div className="loi-summary">
      <div className="loi-value">
        <small>Letter value</small>
        <strong>{value}</strong>
      </div>
      {t &&
        fields(t)
          .slice(0, 4)
          .map((f) => (
            <div className="loi-fact" key={f.label}>
              <small>{f.label}</small>
              <b>{f.value}</b>
            </div>
          ))}
      <Link className="ts-second" href={termPath(id)}>
        {t ? "Agreed terms · v" + t.version : "Review term sheet"} <Icon name="chevron-right" />
      </Link>
    </div>
  );
  const form = (
    <div className="loi-form">
      <Input
        label="Your role"
        placeholder="e.g. Director"
        value={role}
        maxLength={100}
        onChange={(e) => setRole(e.target.value)}
        autoComplete="off"
      />
      <Checkbox checked={authority} onChange={confirm} label="I’m authorised to sign for my company." />
    </div>
  );
  const close = () => {
    if (!busy) show(undefined);
  };
  const record = () => show(doc.status === "void" ? "Letter voided" : "Signature record");
  const signature = sheet === "Signing authority" || sheet === "Sign this letter?";
  const action = (compact: boolean) => {
    if (earlier)
      return (
        <button className="ts-second" onClick={() => select(data.documents[0].id)}>
          Latest letter
        </button>
      );
    if (!canSign)
      return (
        <button className="ts-second" onClick={record}>
          {doc.status === "void" ? "Why void?" : "View record"}
        </button>
      );
    return (
      <button
        className="ts-main"
        disabled={busy || (!reader.unread && (!reader.ready || (!compact && !authorised)))}
        onClick={() => {
          if (reader.unread) reader.jump(reader.unread.start);
          else show(compact ? "Signing authority" : "Sign this letter?");
        }}
      >
        {reader.ready ? (compact ? "Sign letter" : "Review & sign") : "Continue"} <Icon name="arrow-right" />
      </button>
    );
  };
  const deadline = doc.status === "issued" || doc.status === "party_signed";
  return (
    <div className="loi-grid">
      <section className="paper loi-commercial">
        <div className="loi-photo">
          <LotCover category={data.category} priority />
          <div className="loi-goods">
            <small>{data.code} · SELLER</small>
            <h2>{t?.product || data.category}</h2>
            {t?.quality && <span>{t.quality}</span>}
          </div>
        </div>
        {summary}
      </section>
      <div className="loi-mobile ts-line">
        <button className="ts-pill" onClick={() => show("Commercial summary")}>
          <span>{t?.product || "Summary"}</span>
          <Icon name="chevron-down" />
        </button>
        <b className="ts-tag" data-ready={canSign}>
          {status}
        </b>
      </div>
      <Reader reader={reader} text={body} history={() => show("History")} />
      <section className="paper loi-sign">
        <div className="ts-line">
          <h3>Signature</h3>
          <b className="ts-tag" data-ready={canSign}>
            {status}
          </b>
        </div>
        {deadline && (
          <div className="loi-deadline">
            <i>
              <Icon name="calendar" />
            </i>
            <div>
              <small>
                {doc.status === "party_signed" ? "Countersign by" : expired ? "Expired" : "Sign by"}
              </small>
              <b>{stamp(doc.expiresAt)}</b>
            </div>
          </div>
        )}
        {canSign ? sheet !== "Signing authority" && form : <SignatureRecord doc={doc} />}
        <div>{action(false)}</div>
      </section>
      <div className="paper loi-mobile loi-dock">
        <button
          className="ts-circle"
          aria-label={doc.status === "void" ? "Why void?" : "Signature record"}
          onClick={record}
        >
          <Icon name="stamp" />
        </button>
        <div>
          <small>{deadline ? stamp(doc.expiresAt) : status}</small>
          <b>{value}</b>
        </div>
        {action(true)}
      </div>
      {sheet && (
        <Dialog key={sheet} title={sheet} close={close}>
          {sheet === "History" && (
            <>
              <div className="loi-history">
                {data.documents.slice(historyPage * 3, historyPage * 3 + 3).map((d, i) => (
                  <button
                    key={d.id}
                    aria-pressed={d.id === doc.id}
                    onClick={() => {
                      select(d.id);
                      close();
                    }}
                  >
                    <div>
                      <b>{i === 0 && historyPage === 0 ? "Latest letter" : "Earlier letter"}</b>
                      <small>{stamp(d.issuedAt)}</small>
                    </div>
                    <span>{d.id === doc.id ? status : labels[d.status]}</span>
                  </button>
                ))}
              </div>
              <Pager page={historyPage} count={Math.ceil(data.documents.length / 3)} set={setHistoryPage} />
              <button className="ts-second" onClick={record}>
                {doc.status === "void" ? "Why void?" : "Signature record"}
              </button>
            </>
          )}
          {sheet === "Letter voided" && (
            <TextPages text={doc.voidReason || "This letter can no longer be signed."} />
          )}
          {sheet === "Signature record" && (
            <>
              <SignatureRecord doc={doc} />
              <p>
                {status} · {value}
              </p>
            </>
          )}
          {sheet === "Commercial summary" && summary}
          {signature &&
            (!canSign ? (
              <p role="alert">This letter is no longer available to sign.</p>
            ) : sheet === "Signing authority" ? (
              <>
                {form}
                <button className="ts-main" disabled={!authorised} onClick={() => show("Sign this letter?")}>
                  Review & sign <Icon name="arrow-right" />
                </button>
              </>
            ) : (
              <>
                <div className="loi-ceremony">
                  <div className="loi-folio" aria-hidden="true">
                    SELLER COPY
                  </div>
                  <div className="loi-receipt">
                    <Seal />
                    <small>{data.code} · SELLER</small>
                    <h3>Letter of intent to sell</h3>
                    <strong>{value}</strong>
                    <div>{role.trim()}</div>
                  </div>
                </div>
                <p>Signing binds your company to this letter. Corridor One X countersigns next.</p>
                <HoldButton
                  tone="commit"
                  icon="pen"
                  block
                  className="ts-hold"
                  holdMs={1000}
                  loading={busy}
                  disabled={!authorised || !reader.ready}
                  onCommit={async () => {
                    await sign(doc, role, authority);
                    show(undefined);
                  }}
                >
                  Hold to sign
                </HoldButton>
              </>
            ))}
        </Dialog>
      )}
    </div>
  );
}
