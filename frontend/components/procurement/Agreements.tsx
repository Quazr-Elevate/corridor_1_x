import { useEffect, useState } from "react";
import { money, trade, type DealDocument } from "@/lib/trade";
import { Checkbox } from "@/components/ui/Controls";
import { fields } from "@/components/terms/model";
import { Seal, useReader } from "@/components/loi/Reader";
import { Facts, Field, HoldButton, Notice, Pager, PagedText, Sheet, Wait, useAction, useRead } from "./Kit";
import type { Context } from "./Workspace";

const titles = { loi: "Letter of intent", contract: "Sales contract", terms: "Term sheet" };
export function Agreements({ ctx, kind }: { ctx: Context; kind: keyof typeof titles }) {
  const { code, write, chat, refresh } = ctx;
  const terms = useRead(kind === "terms" ? code : "", () => trade.listTermSheets(code));
  const docs = useRead(kind === "terms" ? "" : code, () => trade.listDocuments(code));
  const [i, I] = useState(0),
    [decline, D] = useState(false),
    [reason, R] = useState("");
  const { run, busy } = useAction();
  const documents = docs.data
    ?.filter((d) => d.kind === kind)
    .sort((a, b) => Date.parse(b.issuedAt) - Date.parse(a.issuedAt));
  const versions = terms.data?.slice().sort((a, b) => b.version - a.version);
  const data = versions ?? documents;
  if (!data) return <Wait {...(kind === "terms" ? terms : docs)} />;
  if (!data.length)
    return (
      <div className="bs-empty">
        <Seal />
        <h2>{titles[kind]}</h2>
        <p>No document has been issued yet.</p>
      </div>
    );
  const page = Math.min(i, data.length - 1),
    t = versions?.[page],
    doc = documents?.[page];
  const change = () => {
    refresh();
    terms.refresh();
    docs.refresh();
  };
  return (
    <>
      <div className="spread">
        <h2>{titles[kind]}</h2>
        <Pager count={data.length} page={page} set={I} />
      </div>
      {t && (
        <>
          <Notice icon="doc-check">
            Version {t.version} · {t.status} {t.youAccepted ? "· You accepted" : ""}{" "}
            {t.otherAccepted ? "· Seller accepted" : ""}
          </Notice>
          <Facts
            key={t.version}
            items={fields(t)
              .map(({ label, value }) => [label, value] as [string, string | null])
              .concat([
                ["Decline reason", t.declineNote],
                ["Issued", t.issuedAt],
                ["Agreed", t.agreedAt],
              ])}
          />
          {!page && write && t.status === "issued" && !t.youAccepted && (
            <footer>
              <button className="minor" disabled={busy} onClick={() => D(true)}>
                Decline
              </button>
              <HoldButton
                size="sm"
                loading={busy}
                onCommit={() =>
                  run(async () => {
                    await trade.acceptTermSheet(code, t.version, t.contentSha256);
                    change();
                  }, "Terms accepted")
                }
              >
                {"Accept version " + t.version}
              </HoldButton>
            </footer>
          )}
          {decline && (
            <Sheet title="Decline terms" close={() => D(false)} busy={busy}>
              <PagedText
                text={reason}
                label="Reason"
                placeholder="Explain the change needed in at least 10 characters."
                max={500}
                change={R}
              />
              <HoldButton
                size="sm"
                tone="danger"
                loading={busy}
                disabled={reason.trim().length < 10}
                onCommit={() =>
                  run(async () => {
                    await trade.declineTermSheet(code, t.version, reason.trim());
                    D(false);
                    R("");
                    change();
                  }, "Terms declined")
                }
              >
                Decline terms
              </HoldButton>
            </Sheet>
          )}
        </>
      )}
      {doc && (
        <Document
          key={doc.id + doc.contentSha256 + doc.expiresAt}
          {...{ code, doc, change }}
          writable={
            !chat.suspended && doc.status === "issued" && doc === documents?.find((d) => d.status !== "void")
          }
        />
      )}
    </>
  );
}

function Document({
  code,
  doc,
  change,
  writable,
}: {
  code: string;
  doc: DealDocument;
  change: () => void;
  writable: boolean;
}) {
  const { area, probe, current, pages, page, jump, unread, ready } = useReader(doc.body);
  const [panel, M] = useState(""),
    [role, R] = useState(""),
    [authority, A] = useState(false);
  const { run, busy } = useAction();
  const [expired, expire] = useState(() => Date.parse(doc.expiresAt) <= Date.now());
  useEffect(() => {
    const end = Date.parse(doc.expiresAt);
    if (!Number.isFinite(end)) return;
    let timer: number;
    function schedule() {
      timer = window.setTimeout(
        () => {
          if (Date.now() >= end) expire(true);
          else schedule();
        },
        Math.min(2147483647, Math.max(0, end - Date.now())),
      );
    }
    schedule();
    return () => clearTimeout(timer);
  }, [doc.expiresAt]);
  const signable = writable && !expired && !!doc.body.trim();
  return (
    <>
      <div className="spread">
        <small>
          {doc.status.replaceAll("_", " ")} · {money(doc.valueMinor, doc.currency)}
        </small>
        <button className="minor" onClick={() => M("Record")}>
          Details
        </button>
      </div>
      <article className="bs-legal">
        <div ref={area}>
          <div ref={probe} aria-hidden className="bs-probe" />
          <div className="loi-copy" aria-live="polite">{current && doc.body.slice(current.start, current.end)}</div>
        </div>
        <Seal />
      </article>
      <footer>
        <Pager count={pages.length} page={page} set={(n) => jump(pages[n].start)} />
        {signable ? (
          <button
            className="primary"
            disabled={!current}
            onClick={() => (unread ? jump(unread.start) : M("Signature"))}
          >
            {ready ? "Review & sign" : "Continue"}
          </button>
        ) : (
          <small>
            {expired && doc.status === "issued" ? "Expired" : doc.youSignedAt ? "Signed" : "Read only"}
          </small>
        )}
      </footer>
      {panel && (
        <Sheet title={panel} busy={busy} close={() => M("")}>
          {panel === "Record" ? (
            <Facts
              items={[
                ["Issued", doc.issuedAt],
                ["Expires", doc.expiresAt],
                ["You signed", doc.youSignedAt],
                ["Corridor signed", doc.corridorSignedAt],
                ["Effective", doc.effectiveAt],
                ["Void reason", doc.voidReason],
                ["Reference", doc.contentSha256],
              ]}
            />
          ) : (
            <>
              <Notice icon="pen">
                {titles[doc.kind]} · {money(doc.valueMinor, doc.currency)}
              </Notice>
              <Field label="Signing role" placeholder="Director" value={role} change={R} />
              <Checkbox checked={authority} onChange={A} label="I’m authorised to sign for my company." />
              <HoldButton
                size="sm"
                icon="pen"
                disabled={!ready || !signable || role.trim().length < 2 || !authority}
                loading={busy}
                onCommit={() =>
                  run(async () => {
                    await trade.signDocument(code, doc.id, {
                      signerRole: role.trim(),
                      authorityConfirmed: authority,
                      contentSha256: doc.contentSha256,
                    });
                    M("");
                    change();
                  }, "Document signed")
                }
              >
                Sign document
              </HoldButton>
            </>
          )}
        </Sheet>
      )}
    </>
  );
}
