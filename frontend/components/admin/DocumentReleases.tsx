"use client";

import { PanelLoad } from "@/components/admin/Work";

import { useCallback, useEffect, useState } from "react";
import { adminApi, errorMessage, type AdminPermission, type DocumentRelease } from "@/lib/adminApi";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { RejectSheet } from "@/components/admin/RejectSheet";

type State = Awaited<ReturnType<typeof adminApi.documentReleaseState>>;

/**
 * Releasing the buyer's documents (CX-120). Finance asks; a finance manager
 * and logistics approve, two people, neither the asker. Refused while the
 * buyer's payment due before the documents hasn't cleared.
 */
export function DocumentReleases({ perms }: { perms: AdminPermission[] }) {
  const toast = useToast();
  const [items, setItems] = useState<DocumentRelease[] | null>(null);
  const [code, setCode] = useState("");
  const [state, setState] = useState<State | null>(null);
  const [deciding, setDeciding] = useState<{ release: DocumentRelease; side: "finance" | "logistics"; decision: "approve" | "reject" } | null>(null);
  const sides = (["finance", "logistics"] as const).filter((s) => perms.includes(`releases.approve_${s}`));

  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setItems(await adminApi.waitingDocumentReleases());
    } catch {
      setLoadFailed(true);
      setItems(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (loadFailed || items === null) return <PanelLoad failed={loadFailed} retry={load} />;
  return (
    <section aria-labelledby="docrel-h" className="relief rounded-[26px] p-5">
      <h2 id="docrel-h" className="t-title3 text-fg">Document releases to approve · {items.length}</h2>
      <p className="t-sub mt-1 text-fg-3">The buyer’s bill of lading and insurance go only on cleared funds, after two approvals.</p>
      <ul className="mt-4 space-y-3">
        {items.map((r) => {
          const given = new Set(r.approvals.map((a) => a.side));
          return (
            <li key={r.id} className="well rounded-[18px] p-4">
              <p className="t-body text-fg">
                <span className="t-code">{r.dealCode}</span> · {r.dealStatus.toLowerCase()} · asked {formatDay(r.requestedAt)}
              </p>
              <p className="t-sub mt-1 text-fg-3">
                Finance {given.has("finance") ? "approved" : "waiting"} · Logistics {given.has("logistics") ? "approved" : "waiting"}
              </p>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                {sides.filter((s) => !given.has(s)).map((side) => (
                  <span key={side} className="flex gap-2">
                    <Button size="sm" variant="danger" onClick={() => setDeciding({ release: r, side, decision: "reject" })}>Refuse…</Button>
                    <Button size="sm" variant="secondary" onClick={() => setDeciding({ release: r, side, decision: "approve" })}>
                      Approve as {side}…
                    </Button>
                  </span>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      {perms.includes("releases.request") ? (
        <div className="mt-5 space-y-3">
          <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => {
            e.preventDefault();
            try {
              setState(await adminApi.documentReleaseState(code.trim().toUpperCase()));
            } catch (err) {
              setState(null);
              toast(errorMessage(err, "No deal with that code."), "frozen");
            }
          }}>
            <Input label="Deal code" value={code} placeholder="DL-12345678" onChange={(e) => setCode(e.target.value)} inputClassName="t-code" />
            <Button size="sm" variant="secondary" type="submit">Check documents</Button>
          </form>
          {state ? (
            <div className="well rounded-[18px] p-4">
              {state.release ? (
                <p className="t-body text-fg">Release {state.release.status}{state.release.sentAt ? ` on ${formatDay(state.release.sentAt)}` : ""}.</p>
              ) : state.unpaid.length ? (
                <p className="t-body text-fg">Waiting for the buyer: {state.unpaid.join(", ")}.</p>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="t-body text-fg">Funds cleared. The documents can be released.</p>
                  <Button size="sm" onClick={async () => {
                    try {
                      setState(await adminApi.requestDocumentRelease(state.dealCode));
                      toast("Release asked for; it now needs two approvals", "verified");
                      await load();
                    } catch (e) {
                      toast(errorMessage(e, "Couldn’t ask for it."), "frozen");
                    }
                  }}>
                    Ask for release
                  </Button>
                </div>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
      <RejectSheet
        open={deciding !== null}
        onClose={() => setDeciding(null)}
        title={deciding?.decision === "approve" ? `Approve as ${deciding.side}` : "Refuse this release"}
        description={deciding?.decision === "approve" ? "Say what you checked: the cleared payment, the document set." : "Finance reads this and may ask again."}
        submitLabel={deciding?.decision === "approve" ? "Approve" : "Refuse"}
        onSubmit={async (note) => {
          if (!deciding) return;
          try {
            const r = await adminApi.decideDocumentRelease(deciding.release.id, deciding.side, deciding.decision, note);
            toast(r.status === "sent" ? "Documents released to the buyer" : r.status === "rejected" ? "Refused" : "Approved; waiting for the other side");
            await load();
          } catch (e) {
            toast(errorMessage(e, "Couldn’t record that."), "frozen");
          }
        }}
      />
    </section>
  );
}
