"use client";

import { PanelLoad } from "@/components/admin/Work";

import { useCallback, useEffect, useState } from "react";
import { adminApi, errorMessage, type DealInspections, type Inspection } from "@/lib/adminApi";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Chip, type ChipTone } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { RejectSheet } from "@/components/admin/RejectSheet";

const STATUS: Record<Inspection["status"], { label: string; tone: ChipTone }> = {
  booked: { label: "Booked", tone: "move" },
  passed: { label: "Passed, to confirm", tone: "move" },
  failed: { label: "Failed", tone: "frozen" },
  confirmed: { label: "Confirmed", tone: "verified" },
};
const OP: Record<string, string> = { MAX: "at most", MIN: "at least", EQ: "exactly" };
const lines = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);

/**
 * Pre-shipment inspection (CX-116): book, record the certificate and its
 * values (the server decides pass or fail against the buyer's limits),
 * confirm a pass with the loading numbers and the hub's retained seal.
 */
export function DeskInspectionPanel({ dealCode, canManage, canCancel }: { dealCode: string; canManage: boolean; canCancel: boolean }) {
  const toast = useToast();
  const [data, setData] = useState<DealInspections | null>(null);
  const [when, setWhen] = useState("");
  const [fee, setFee] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState({ containers: "", seals: "", retained: "" });
  const [cancelling, setCancelling] = useState(false);

  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setData(await adminApi.dealInspections(dealCode));
    } catch {
      setLoadFailed(true);
      setData(null);
    }
  }, [dealCode]);
  useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<DealInspections>, done: string) => {
    try {
      setData(await fn());
      toast(done, "verified");
    } catch (e) {
      toast(errorMessage(e, "Couldn’t do that."), "frozen");
    }
  };

  if (loadFailed || data === null) return <PanelLoad failed={loadFailed} retry={load} />;
  const current = data.inspections.at(-1);
  const canBook = data.dealStatus === "IN_PRODUCTION" && (!current || (current.status === "failed" && current.attempt === 1));
  const reinspection = current?.status === "failed";

  return (
    <section aria-labelledby={`insp-${dealCode}`} className="well rounded-[18px] p-4">
      <h3 id={`insp-${dealCode}`} className="t-title3 text-fg">Inspection</h3>
      {data.limits.length ? (
        <p className="t-sub mt-1 text-fg-3">
          Checked against the buyer’s limits: {data.limits.map((l) => `${l.name} ${OP[l.operator] ?? ""} ${l.value}`).join(" · ")}
        </p>
      ) : null}

      <ul className="mt-3 space-y-3">
        {data.inspections.map((i) => (
          <li key={i.id} className="relief rounded-[14px] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="t-body text-fg">
                Attempt {i.attempt} · {i.agency} at {i.inspectionPoint} · {formatDay(i.scheduledFor)}
              </span>
              <Chip tone={STATUS[i.status].tone}>{STATUS[i.status].label}</Chip>
            </div>
            {i.reinspectionFeeMinor ? (
              <p className="t-sub mt-1 text-fg-3">Re-inspection paid by the seller: {i.reinspectionFeeMinor / 100} {i.reinspectionFeeCurrency}</p>
            ) : null}
            {i.results ? (
              <ul className="mt-2 space-y-1">
                {i.results.map((r) => (
                  <li key={r.parameterId} className={`t-sub ${r.meets ? "text-fg-2" : "text-danger"}`}>
                    {r.name}: <span className="t-code">{r.value}</span> ({OP[r.operator] ?? ""} {r.limit}) {r.meets ? "✓" : "✗"}
                  </li>
                ))}
              </ul>
            ) : null}
            {i.certificateFilename ? (
              <a className="t-sub mt-2 inline-block text-fg underline" href={adminApi.inspectionCertificateUrl(i.id)} target="_blank" rel="noreferrer">
                Open certificate
              </a>
            ) : null}
            {i.containerNos ? (
              <p className="t-sub t-code mt-1 text-fg-3">
                {i.containerNos.join(", ")} · seals {i.sealNos?.join(", ")} · retained {i.retainedSealNo}
              </p>
            ) : null}

            {canManage && i.status === "booked" ? (
              <div className="mt-3 space-y-2">
                {data.limits.map((l) => (
                  <Input key={l.parameterId} label={l.name} value={values[l.parameterId] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [l.parameterId]: e.target.value }))} />
                ))}
                <input type="file" accept="application/pdf,image/*" aria-label="Inspection certificate" className="t-sub"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                <div className="flex justify-end">
                  <Button size="sm" disabled={!file} onClick={() => file && act(() => adminApi.inspectionResult(i.id, values, file), "Result recorded")}>
                    Record result
                  </Button>
                </div>
              </div>
            ) : null}

            {canManage && i.status === "passed" ? (
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <Input label="Container numbers" value={loading.containers} placeholder="MSKU1234565, …" onChange={(e) => setLoading((x) => ({ ...x, containers: e.target.value }))} />
                <Input label="Seal numbers" value={loading.seals} onChange={(e) => setLoading((x) => ({ ...x, seals: e.target.value }))} />
                <Input label="Retained sample seal" value={loading.retained} onChange={(e) => setLoading((x) => ({ ...x, retained: e.target.value }))} />
                <div className="flex justify-end sm:col-span-3">
                  <Button size="sm" onClick={() => act(() => adminApi.confirmInspection(i.id, {
                    containerNos: lines(loading.containers), sealNos: lines(loading.seals), retainedSealNo: loading.retained.trim(),
                  }), "Inspection confirmed; the deal is inspected")}>
                    Confirm pass
                  </Button>
                </div>
              </div>
            ) : null}
          </li>
        ))}
      </ul>

      {canManage && canBook ? (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Input label={reinspection ? "Re-inspection on" : "Inspection on"} type="date" value={when} onChange={(e) => setWhen(e.target.value)} />
          {reinspection ? <Input label="Seller’s fee (₹)" value={fee} inputMode="decimal" onChange={(e) => setFee(e.target.value)} /> : null}
          <Button size="sm" variant="secondary" disabled={!when} onClick={() => act(() => adminApi.bookInspection(dealCode, {
            scheduledFor: when,
            ...(reinspection ? { reinspectionFeeMinor: Math.round(Number(fee) * 100), reinspectionFeeCurrency: "INR" } : {}),
          }), "Inspection booked")}>
            {reinspection ? "Book re-inspection" : "Book inspection"}
          </Button>
        </div>
      ) : null}

      {canCancel && data.canCancel ? (
        <div className="mt-3 flex justify-end">
          <Button size="sm" variant="danger" onClick={() => setCancelling(true)}>Cancel the deal…</Button>
        </div>
      ) : null}
      <RejectSheet
        open={cancelling}
        onClose={() => setCancelling(false)}
        title="Cancel after two failed inspections"
        description="Both parties are told the deal is cancelled. Say why."
        submitLabel="Cancel deal"
        onSubmit={async (reason) => {
          await act(() => adminApi.cancelAfterInspection(dealCode, reason), "Deal cancelled");
        }}
      />
    </section>
  );
}
