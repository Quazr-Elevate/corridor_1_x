"use client";

import Link from "next/link";
import { useState, useMemo, useEffect } from "react";
import { api, type Me } from "@/lib/api";
import { money, type DealDocument } from "@/lib/trade";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useResource } from "@/lib/useResource";
import { itemPath, paymentPath, letterPath, productionPath, termPath } from "@/lib/sellerHome";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Icon } from "@/components/ui/Icon";
import { HoldButton, Checkbox } from "@/components/ui/Controls";
import { Input } from "@/components/ui/Field";
import { Dialog, Pager } from "@/components/quotation/Fields";
import { LotCover } from "@/components/market/LotPhoto";
import { fields } from "@/components/terms/model";
import { TextPages } from "@/components/negotiation/Conversation";
import { useSellerDocuments, type Feed } from "@/components/loi/model";
import { Reader, Seal, useReader } from "@/components/loi/Reader";
import { indexContract, matchingSheet } from "./clauses";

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
  issued: "Ready for review",
  party_signed: "Awaiting Corridor",
  signed: "Awaiting activation",
  effective: "Contract in effect",
  void: "Contract voided",
};
type Model = ReturnType<typeof useSellerDocuments>;
type Sheet =
  | "History"
  | "Commercial summary"
  | "Key obligations"
  | "Review progress"
  | "Signing authority"
  | "Sign purchase contract"
  | "Why was it voided?";

export function SellerContract({ me, id }: { me: Me; id: string }) {
  const [dark, setDark] = useTraderTheme(),
    toggle = () => setDark(!dark);
  const { data: wallet } = useResource(api.getWallet);
  const [panel, setPanel] = useState<Panel | null>(null);
  const model = useSellerDocuments(id, "contract");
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
      <div className="terms loi purchase">
        <div className="ts-bar">
          <Link href={itemPath(id) + "/trade"} className="ts-circle" aria-label="Back to negotiation">
            <Icon name="arrow-left" />
          </Link>
          <h1>Purchase contract</h1>
          {data && <small>{data.code}</small>}
          <Theme {...{ dark, toggle }} />
          <button
            className="ts-circle"
            disabled={busy}
            onClick={() => void refresh()}
            aria-label="Refresh contract"
          >
            <Icon name="refresh" />
          </button>
        </div>
        {data && doc ? (
          <Contract
            key={[
              doc.id,
              doc.status,
              doc.contentSha256,
              doc.expiresAt,
              doc.currency,
              doc.valueMinor,
              data.writable,
              data.documents[0].id,
            ].join(":")}
            {...{ data, doc, id, model, select }}
          />
        ) : data ? (
          <div className="paper pc-status">
            <Cover code={data.code} title={data.category} />
            <section>
              <Seal />
              <h2>Awaiting your contract</h2>
              <p>
                Corridor One X can issue the purchase contract once both letters of intent are fully signed.
              </p>
              <Link className="ts-main" href={letterPath(id)}>
                View letter of intent <Icon name="arrow-right" />
              </Link>
            </section>
          </div>
        ) : (
          <section className="paper ts-blank" role="status">
            <h2>{error || "Loading contract…"}</h2>
            {error && (
              <button className="ts-pill" onClick={() => void refresh()}>
                Try again
              </button>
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

function Cover({ code, title, value }: { code: string; title: string; value?: string }) {
  return (
    <div className="pc-cover">
      <small>{code} · SELLER COPY</small>
      <h2>{title}</h2>
      {value && <b>{value}</b>}
    </div>
  );
}

function Record({ doc }: { doc: DealDocument }) {
  return (
    <div className="loi-record">
      {[
        ["Issued", doc.issuedAt],
        ["Your signature", doc.youSignedAt],
        ["Corridor One X", doc.corridorSignedAt],
        ["In effect", doc.effectiveAt],
      ].map(([label, at]) => (
        <div key={label}>
          <i data-signed={!!at}>
            <Icon name={at ? "check" : "clock"} />
          </i>
          <b>{label}</b>
          <small>{at ? stamp(at) : doc.status === "void" ? "—" : "Pending"}</small>
        </div>
      ))}
    </div>
  );
}

function Contract({
  data,
  doc,
  id,
  model,
  select,
}: {
  data: Feed;
  doc: DealDocument;
  id: string;
  model: Model;
  select: (id: string) => void;
}) {
  const { busy, sign } = model;
  const [sheet, show] = useState<Sheet>();
  const [reading, read] = useState(doc.status === "issued");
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
  const index = useMemo(() => indexContract(doc.body, data.code), [doc.body, data.code]);
  const t = matchingSheet(doc, data.terms, index.reference);
  const title = t?.product || data.category;
  const value = money(doc.valueMinor, doc.currency) + " " + doc.currency;
  const earlier = data.documents[0].id !== doc.id;
  const canSign = doc.status === "issued" && data.writable && !expired && !earlier && !!doc.body.trim();
  const status = doc.status === "issued" && !canSign ? (expired ? "Expired" : "Read only") : labels[doc.status];
  const authorised = authority && role.trim().length >= 2 && role.length <= 100;
  const close = () => {
    if (!busy) show(undefined);
  };
  const latest = (
    <button className="ts-second" onClick={() => select(data.documents[0].id)}>
      Latest contract
    </button>
  );
  const history = (
    <button className="ts-second" onClick={() => show("History")}>
      <Icon name="clock" /> History
    </button>
  );
  const summary = (
    <div className="loi-summary">
      <div className="loi-value">
        <small>Contract value</small>
        <strong>{value}</strong>
      </div>
      {t &&
        fields(t)
          .slice(0, 4)
          .map((f) => (
            <div key={f.label} className="loi-fact">
              <small>{f.label}</small>
              <b>{f.value}</b>
            </div>
          ))}
      <Link className="ts-second" href={termPath(id)}>
        {t ? "Agreed terms · v" + t.version : "Review term sheet"} <Icon name="chevron-right" />
      </Link>
    </div>
  );
  return (
    <>
      {reading ? (
        <Review
          {...{ doc, data, canSign, status, index, summary, title, value, show, sheet, close }}
          quality={t?.quality}
          readOnlyAction={
            earlier ? (
              latest
            ) : doc.status === "issued" ? (
              history
            ) : (
              <button className="ts-second" onClick={() => read(false)}>
                View record
              </button>
            )
          }
        />
      ) : (
        <div className="paper pc-status">
          <Cover code={data.code} title={title} value={value} />
          <section>
            <div className="ts-line">
              {doc.status === "effective" && !earlier ? (
                <Link className="ts-pill" href={paymentPath(id, "contract")}>Payments <Icon name="chevron-right" /></Link>
              ) : <small>{data.code} · SELLER</small>}
              <button className="ts-pill" onClick={() => show("History")}>
                <Icon name="clock" />
                History
              </button>
            </div>
            <h2>{status}</h2>
            {doc.status === "void" ? (
              <button className="ts-pill" onClick={() => show("Why was it voided?")}>
                Why void? <Icon name="chevron-right" />
              </button>
            ) : (
              <p>
                {doc.status === "party_signed"
                  ? "You signed. Corridor One X must countersign by " + stamp(doc.expiresAt) + "."
                  : doc.status === "signed"
                    ? "Both parties signed this copy. The trade activates once both contracts are fully signed."
                    : "Your contract is active. Check the production requirements and shipment window."}
              </p>
            )}
            <Record doc={doc} />
            <div className="pc-actions">
              <button className="ts-second" onClick={() => read(true)}>
                Read contract
              </button>
              {earlier ? (
                latest
              ) : doc.status === "effective" ? (
                <Link className="ts-main" href={productionPath(id)}>
                  View production
                </Link>
              ) : doc.status === "void" ? (
                <Link className="ts-main" href={termPath(id)}>
                  Term sheet
                </Link>
              ) : null}
            </div>
          </section>
        </div>
      )}
      {sheet === "History" && (
        <Dialog title={sheet} close={close}>
          <div className="loi-history">
            {data.documents.slice(historyPage * 3, historyPage * 3 + 3).map((d) => (
              <button
                key={d.id}
                aria-pressed={d.id === doc.id}
                onClick={() => {
                  select(d.id);
                  close();
                }}
              >
                <div>
                  <b>{d.id === data.documents[0].id ? "Latest contract" : "Earlier contract"}</b>
                  <small>{stamp(d.issuedAt)}</small>
                </div>
                <span>{d.id === doc.id ? status : labels[d.status]}</span>
              </button>
            ))}
          </div>
          <Pager page={historyPage} count={Math.ceil(data.documents.length / 3)} set={setHistoryPage} />
          {doc.status === "void" && (
            <button className="ts-second" onClick={() => show("Why was it voided?")}>
              Why void?
            </button>
          )}
        </Dialog>
      )}
      {sheet === "Why was it voided?" && (
        <Dialog title={sheet} close={close}>
          <TextPages text={doc.voidReason || "This contract can no longer be signed."} />
        </Dialog>
      )}
      {sheet === "Commercial summary" && (
        <Dialog title={sheet} close={close}>
          {summary}
        </Dialog>
      )}
      {(sheet === "Signing authority" || sheet === "Sign purchase contract") && (
        <Dialog key={sheet} title={sheet} close={close}>
          {!canSign ? (
            <p role="alert">This contract is no longer available to sign.</p>
          ) : sheet === "Signing authority" ? (
            <>
              <div className="loi-form">
                <Input
                  label="Your role"
                  placeholder="e.g. Director"
                  value={role}
                  maxLength={100}
                  onChange={(e) => setRole(e.target.value)}
                  autoComplete="off"
                />
                <Checkbox
                  checked={authority}
                  onChange={confirm}
                  label="I’m authorised to sign for my company."
                />
              </div>
              <button className="ts-main" disabled={!authorised} onClick={() => show("Sign purchase contract")}>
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
                  <h3>Purchase contract</h3>
                  <strong>{value}</strong>
                  <div>{role.trim()}</div>
                </div>
              </div>
              <p>
                Signing binds your company to this contract with Corridor One X. Activation follows when both
                contracts are signed.
              </p>
              <div className="pc-actions">
                <button
                  className="ts-circle"
                  disabled={busy}
                  aria-label="Edit role"
                  onClick={() => show("Signing authority")}
                >
                  <Icon name="arrow-left" />
                </button>
                <HoldButton
                  tone="commit"
                  icon="pen"
                  block
                  className="ts-hold"
                  holdMs={1000}
                  loading={busy}
                  disabled={!authorised}
                  onCommit={async () => {
                    await sign(doc, role, authority);
                    show(undefined);
                  }}
                >
                  Hold to sign
                </HoldButton>
              </div>
            </>
          )}
        </Dialog>
      )}
    </>
  );
}

type ReviewProps = {
  doc: DealDocument;
  data: Feed;
  canSign: boolean;
  status: string;
  index: ReturnType<typeof indexContract>;
  summary: React.ReactNode;
  title: string;
  quality?: string | null;
  value: string;
  show: (sheet: Sheet) => void;
  sheet?: Sheet;
  close: () => void;
  readOnlyAction: React.ReactNode;
};
function Review({
  doc,
  data,
  canSign,
  status,
  index,
  summary,
  title,
  quality,
  value,
  show,
  sheet,
  close,
  readOnlyAction,
}: ReviewProps) {
  const reader = useReader(doc.body, index.breaks);
  const count = reader.reviewed.filter(Boolean).length + " / " + index.groups.length;
  const action = canSign ? (
    <button
      className="ts-main"
      disabled={!reader.current}
      onClick={() => {
        if (reader.unread) reader.jump(reader.unread.start);
        else if (reader.ready) show("Signing authority");
      }}
    >
      {reader.ready ? "Sign contract" : "Continue"} <Icon name="arrow-right" />
    </button>
  ) : (
    readOnlyAction
  );
  const progress = (
    <div className="pc-progress">
      {index.groups.map((name, i) => (
        <button
          key={name}
          disabled={!reader.current}
          aria-pressed={reader.current?.group === i}
          onClick={() => {
            reader.jump(index.breaks[i]);
            close();
          }}
        >
          <i data-done={reader.reviewed[i]}>
            {reader.reviewed[i] ? <Icon name="check" size={16} /> : "0" + (i + 1)}
          </i>
          {name}
          <Icon name="chevron-right" size={16} />
        </button>
      ))}
    </div>
  );
  const risks = index.risks.length > 0 && (
    <div className="pc-risks">
      {index.risks.map((r) => (
        <button
          key={r.number}
          disabled={!reader.current}
          onClick={() => {
            reader.jump(r.offset);
            close();
          }}
        >
          <div>
            {r.label}
            <small>
              {r.detail} · §{r.number}
            </small>
          </div>
          <b>{r.value}</b>
          <Icon name="chevron-right" size={15} />
        </button>
      ))}
    </div>
  );
  return (
    <div className="loi-grid">
      <section className="paper loi-commercial">
        <div className="loi-photo">
          <LotCover category={data.category} priority />
          <div className="loi-goods">
            <small>{data.code} · SELLER</small>
            <h2>{title}</h2>
            {quality && <span>{quality}</span>}
          </div>
        </div>
        {summary}
      </section>
      <div className="loi-mobile ts-line">
        <button className="ts-pill" aria-label="Commercial summary" onClick={() => show("Commercial summary")}>
          <span>{title}</span>
          <Icon name="chevron-down" />
        </button>
        {risks && (
          <button className="ts-pill pc-alert" onClick={() => show("Key obligations")}>
            Key risks
          </button>
        )}
        <button className="ts-pill" aria-label="Review progress" onClick={() => show("Review progress")}>
          {count}
          <Icon name="chevron-down" />
        </button>
      </div>
      <Reader reader={reader} text={doc.body} history={() => show("History")} contract={index} />
      <section className="paper loi-sign">
        <div className="ts-line">
          <h3>Review progress</h3>
          <b className="ts-tag" data-ready={reader.ready}>
            {count}
          </b>
        </div>
        {progress}
        {risks}
        {canSign ? (
          <div className="loi-deadline">
            <i>
              <Icon name="calendar" />
            </i>
            <div>
              <small>Sign by</small>
              <b>{stamp(doc.expiresAt)}</b>
            </div>
          </div>
        ) : (
          <b>{status}</b>
        )}
        <div>{action}</div>
      </section>
      <div className="paper loi-mobile loi-dock">
        <button className="ts-circle" aria-label="Contract history" onClick={() => show("History")}>
          <Icon name="clock" />
        </button>
        <div>
          <small>{canSign ? "By " + stamp(doc.expiresAt) : status}</small>
          <b>{value}</b>
        </div>
        {action}
      </div>
      {sheet === "Review progress" && (
        <Dialog title={sheet} close={close}>
          {progress}
        </Dialog>
      )}
      {sheet === "Key obligations" && (
        <Dialog title={sheet} close={close}>
          {risks}
        </Dialog>
      )}
    </div>
  );
}
