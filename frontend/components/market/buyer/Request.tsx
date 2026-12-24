import { useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/lib/api";
import { trade } from "@/lib/trade";
import { Input } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { LotPhoto, Sheet } from "./Controls";
import { listed, minimum, warning, type Lot } from "./model";

export function Request({ lot, quantity, close }: { lot: Lot; quantity?: string; close: () => void }) {
  const router = useRouter();
  const [amount, set] = useState(quantity || lot.moq || "");
  const [review, show] = useState(false);
  const [busy, saving] = useState(false);
  const [error, fail] = useState("");
  const valid = /^\d{1,10}(\.\d{1,2})?$/.test(amount) && Number(amount) > 0;
  async function create() {
    if (!valid || busy) return;
    saving(true);
    fail("");
    try {
      const draft = await trade.createRfq({ kind: "listing", listingId: lot.id, quantity: amount });
      router.push("/dashboard/requests/" + encodeURIComponent(draft.id));
    } catch (e) {
      fail(e instanceof ApiError ? e.message : "Couldn’t confirm creation. Check Requests before trying again.");
      saving(false);
    }
  }
  return <Sheet title={review ? "Review RFQ" : "Start RFQ"} close={close} busy={busy}>
    <div className="mini"><LotPhoto lot={lot} /><div><b>{lot.name}</b><small>{lot.seller.companyCode} · {lot.category}</small></div></div>
    {review ? <h3>{amount} {lot.unit}</h3> : <Input label={"Quantity · " + lot.unit} inputMode="decimal"
      value={amount} onChange={e => set(e.target.value)} error={amount && !valid ? "Use a positive quantity with up to two decimals." : undefined} />}
    <small>Minimum {minimum(lot)} · Listed {listed(lot)}</small>
    {warning(lot, amount) && <strong className="warning">
      {lot.moq && Number(amount) < Number(lot.moq)
        ? "Increase the quantity to at least " + minimum(lot) + " before submitting."
        : warning(lot, amount) + ". Confirm availability before submitting."}
    </strong>}
    <p>A draft is free. You can edit it before submitting. Submission requires verification.</p>
    {error && <p role="alert">{error}</p>}
    <div className="actions">
      <button disabled={busy} onClick={() => review ? show(false) : close()}>{review ? "Edit" : "Cancel"}</button>
      <button className="primary" disabled={!valid || busy} onClick={() => review ? void create() : show(true)}>
        {busy ? "Creating…" : review ? "Create draft" : "Review RFQ"}<Icon name="arrow-right" />
      </button>
    </div>
  </Sheet>;
}
