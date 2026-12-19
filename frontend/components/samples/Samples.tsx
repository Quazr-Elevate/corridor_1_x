"use client";
import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, type Me } from "@/lib/api";
import { itemPath, matchedPath } from "@/lib/sellerHome";
import { useResource } from "@/lib/useResource";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useUnsavedGuard } from "@/lib/useUnsavedGuard";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Icon } from "@/components/ui/Icon";
import { Dialog } from "@/components/quotation/Fields";
import { TextPages } from "@/components/negotiation/Conversation";
import { Journey, RequestQueue, Receipt } from "./Journey";
import { Dispatch } from "./Dispatch";
import { useSamples, status, when } from "./model";
import { type Sample } from "@/lib/trade";

type Sheet =
  | { name: "Requests" | "Sample history" | "Product details" }
  | { name: "Sample details"; row: Sample }
  | { name: "Dispatch recorded" | "Check dispatch"; message: string };

export function Samples({ me, id }: { me: Me; id: string }) {
  const router = useRouter();
  const [dark, setDark] = useTraderTheme();
  const toggle = () => setDark(!dark);
  const { data: wallet } = useResource(api.getWallet);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [sheet, show] = useState<Sheet | null>(null);
  const { isDirty, confirmIfDirty } = useUnsavedGuard();
  const unopened = useCallback(
    () => router.replace(matchedPath + "#match-" + encodeURIComponent(id)),
    [id, router],
  );
  const model = useSamples(id, unopened);
  const { data, busy, error, refresh } = model;
  const row = data?.items[0];
  const href = itemPath(id) + "/trade";
  const history = () => show({ name: "Sample history" });
  const requests = () => show({ name: "Requests" });
  const close = () => show(null);
  const result = (success: boolean, message: string) =>
    show({ name: success ? "Dispatch recorded" : "Check dispatch", message });
  return (
    <div
      className="seller-home sample-home"
      data-mode={dark ? "dark" : "light"}
      onClickCapture={(e) => {
        const link = (e.target as Element).closest("a");
        if (!link || link.target === "_blank" || e.metaKey || e.ctrlKey) return;
        if (busy) e.preventDefault();
        else if (isDirty) {
          e.preventDefault();
          confirmIfDirty(() => router.push(link.href));
        }
      }}
    >
      <Navigation
        {...{ me, dark, toggle, setPanel }}
        credits={wallet?.balance ?? null}
        alerts={Number(me.verification.status === "rejected")}
      />
      <div className="samples" data-mode={dark ? "dark" : "light"}>
        <div className="pagehead">
          <div className="pname">
            <Link href={href} className="circle" aria-label="Back to negotiation">
              <Icon name="arrow-left" />
            </Link>
            <h1>Samples</h1>
            <button className="mini requests" onClick={requests} aria-label="Sample requests">
              <Icon name="list" />
              <span>Requests</span>
            </button>
          </div>
          <div className="options">
            {row && (
              <button className="mini history" onClick={history} aria-label="Sample history">
                <Icon name="clock" />
                <span>History</span>
              </button>
            )}
            <Theme {...{ dark, toggle }} />
            <button
              className="circle"
              disabled={busy}
              onClick={() => {
                refresh();
                model.loadQueue(model.offset);
              }}
              aria-label="Refresh samples"
            >
              <Icon name="refresh" />
            </button>
          </div>
        </div>
        <main className="sampleDesk" data-empty={!row}>
          <RequestQueue {...{ model, id }} />
          {data && row ? (
            <>
              <Journey context={data} {...{ row, history }} product={() => show({ name: "Product details" })} />
              <Dispatch
                key={row.id + "-" + row.status + "-" + (row.hubAddress ?? "")}
                {...{ model, row, result, history, requests }}
              />
            </>
          ) : (
            <section className="panel blank" role="status">
              <Icon name="inbox" size={34} />
              <h2>{error || (data ? "No sample requests" : "Opening samples…")}</h2>
              {error ? (
                <button className="primary" onClick={refresh}>
                  Try again
                </button>
              ) : (
                data && <p>New requests for this trade will appear here.</p>
              )}
              <Link className="secondary" href={href}>
                Back to negotiation
              </Link>
            </section>
          )}
        </main>
        {sheet && (data || sheet.name === "Requests") && (
          <Dialog key={sheet.name} title={sheet.name} close={close}>
            {sheet.name === "Requests" && <RequestQueue {...{ id, model, close }} />}
            {sheet.name === "Product details" && data && (
              <>
                <TextPages
                  text={[data.rfq.productName, data.rfq.variety, data.rfq.grade, data.code]
                    .filter(Boolean)
                    .join(" · ")}
                />
                <Link className="primary" href={itemPath(id)}>
                  View quotation
                </Link>
              </>
            )}
            {sheet.name === "Sample history" && data && row && (
              <Receipt items={data.items} code={data.code} read={(row) => show({ name: "Sample details", row })} />
            )}
            {sheet.name === "Sample details" && (
              <>
                <TextPages
                  text={[
                    status(sheet.row),
                    when(sheet.row.createdAt),
                    sheet.row.courierRef && "Courier · " + sheet.row.courierRef,
                    sheet.row.reviewNote && "Buyer · " + sheet.row.reviewNote,
                  ]
                    .filter(Boolean)
                    .join(" — ")}
                />
                <button className="secondary" onClick={history}>
                  Back to history
                </button>
              </>
            )}
            {"message" in sheet && (
              <>
                {sheet.name === "Dispatch recorded" && (
                  <i className="seal">
                    <Icon name="check" />
                  </i>
                )}
                <p role="status">{sheet.message}</p>
                <button className="primary" onClick={close}>
                  Done
                </button>
              </>
            )}
          </Dialog>
        )}
      </div>
      {panel && <SellerPanel {...{ panel, me, setPanel, wallet }} summary={null} alerts={[]} />}
    </div>
  );
}
