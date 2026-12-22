"use client";

import { PanelLoad } from "@/components/admin/Work";

import { useCallback, useEffect, useState } from "react";
import { adminApi, errorMessage, type DealShipment, type ShipmentBooking, type ShippingDocument } from "@/lib/adminApi";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input, Select } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";

const KIND: Record<ShippingDocument["kind"], string> = {
  commercial_invoice: "Commercial invoice",
  packing_list: "Packing list",
  bill_of_lading: "Bill of lading",
  insurance: "Insurance certificate",
};
const LEG = { buyer: "Buyer’s leg", seller: "Seller’s leg" } as const;
const EMPTY: ShipmentBooking = { carrier: "", bookingRef: "", vessel: "", voyage: "", portOfLoading: "", portOfDischarge: "", etd: "", eta: "" };
const list = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);

/**
 * Shipment and documents (CX-117): the booking in Corridor One X's name,
 * each leg's generated invoice and packing list, and the B/L and insurance
 * checked on upload. Nothing ships until every document passes.
 */
export function DeskShipmentPanel({ dealCode, canManage }: { dealCode: string; canManage: boolean }) {
  const toast = useToast();
  const [data, setData] = useState<DealShipment | null>(null);
  const [booking, setBooking] = useState<ShipmentBooking>(EMPTY);
  const [upload, setUpload] = useState({
    kind: "bill_of_lading" as "bill_of_lading" | "insurance", leg: "buyer" as "buyer" | "seller", number: "",
    shipper: "", consignee: "", notify: "", onBoard: "", containers: "", seals: "", insurer: "", amount: "", currency: "INR",
  });
  const [file, setFile] = useState<File | null>(null);

  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const d = await adminApi.dealShipment(dealCode);
      setData(d);
      if (d.carrier) {
        setBooking({ carrier: d.carrier, bookingRef: d.bookingRef ?? "", vessel: d.vessel ?? "", voyage: d.voyage ?? "",
          portOfLoading: d.portOfLoading ?? "", portOfDischarge: d.portOfDischarge ?? "", etd: d.etd ?? "", eta: d.eta ?? "" });
      }
    } catch {
      setLoadFailed(true);
      setData(null);
    }
  }, [dealCode]);
  useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<DealShipment>, done: string) => {
    try {
      setData(await fn());
      toast(done, "verified");
    } catch (e) {
      toast(errorMessage(e, "Couldn’t do that."), "frozen");
    }
  };

  if (loadFailed || data === null) return <PanelLoad failed={loadFailed} retry={load} />;
  const editable = ["IN_PRODUCTION", "INSPECTED"].includes(data.dealStatus);
  const set = (k: keyof ShipmentBooking) => (e: { target: { value: string } }) => setBooking((b) => ({ ...b, [k]: e.target.value }));
  const u = (k: keyof typeof upload) => (e: { target: { value: string } }) => setUpload((x) => ({ ...x, [k]: e.target.value }));

  const fields = () =>
    upload.kind === "bill_of_lading"
      ? { number: upload.number, shipper: upload.shipper, consignee: upload.consignee, notify_party: upload.notify,
          on_board_date: upload.onBoard, container_nos: list(upload.containers), seal_nos: list(upload.seals) }
      : { number: upload.number, insurer: upload.insurer, insured_amount_minor: Math.round(Number(upload.amount) * 100),
          currency: upload.currency };

  return (
    <section aria-labelledby={`ship-${dealCode}`} className="well rounded-[18px] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`ship-${dealCode}`} className="t-title3 text-fg">Shipment and documents</h3>
        {data.shippedAt ? <Chip tone="verified">Shipped {formatDay(data.shippedAt)}</Chip> : null}
      </div>
      {data.vessel ? (
        <p className="t-sub mt-1 text-fg-3">
          {data.carrier} · {data.bookingRef} · {data.vessel} {data.voyage} · {data.portOfLoading} → {data.portOfDischarge} ·
          ETD {formatDay(data.etd)} · ETA {formatDay(data.eta)} · in the name of {data.bookedInNameOf}
        </p>
      ) : (
        <p className="t-sub mt-1 text-fg-3">No booking yet.</p>
      )}

      {canManage && editable ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-4">
          <Input label="Carrier" value={booking.carrier} onChange={set("carrier")} />
          <Input label="Booking ref" value={booking.bookingRef} onChange={set("bookingRef")} />
          <Input label="Vessel" value={booking.vessel} onChange={set("vessel")} />
          <Input label="Voyage" value={booking.voyage} onChange={set("voyage")} />
          <Input label="Port of loading" value={booking.portOfLoading} onChange={set("portOfLoading")} />
          <Input label="Port of discharge" value={booking.portOfDischarge} onChange={set("portOfDischarge")} />
          <Input label="ETD" type="date" value={booking.etd} onChange={set("etd")} />
          <Input label="ETA" type="date" value={booking.eta} onChange={set("eta")} />
          <div className="flex flex-wrap justify-end gap-2 sm:col-span-4">
            <Button size="sm" variant="secondary" onClick={() => act(() => adminApi.bookShipment(dealCode, booking), "Booking saved")}>
              Save booking
            </Button>
            {data.dealStatus === "INSPECTED" ? (
              <Button size="sm" variant="secondary" onClick={() => act(() => adminApi.generateShippingDocuments(dealCode), "Invoices and packing lists generated")}>
                Generate invoices and packing lists
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <ul className="mt-3 space-y-2">
        {data.documents.map((d) => (
          <li key={d.id} className="relief rounded-[14px] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <a className="t-body text-fg underline" href={adminApi.shippingDocumentUrl(d.id)} target="_blank" rel="noreferrer">
                {KIND[d.kind]} · <span className="t-code">{d.number}</span>
              </a>
              <span className="flex gap-2">
                <Chip tone="neutral">{LEG[d.leg]}</Chip>
                {d.checks ? <Chip tone={d.passed ? "verified" : "frozen"}>{d.passed ? "Checks pass" : "Checks fail"}</Chip> : null}
              </span>
            </div>
            {d.checks?.filter((c) => !c.passed).map((c) => (
              <p key={c.rule} className="t-sub mt-1 text-danger">{c.message}</p>
            ))}
          </li>
        ))}
      </ul>

      {canManage && editable ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <Select label="Document" value={upload.kind} onChange={u("kind")}
            options={[{ value: "bill_of_lading", label: "Bill of lading" }, { value: "insurance", label: "Insurance certificate" }]} />
          <Select label="Leg" value={upload.leg} onChange={u("leg")}
            options={[{ value: "buyer", label: "Buyer’s leg" }, { value: "seller", label: "Seller’s leg" }]} />
          <Input label="Number" value={upload.number} onChange={u("number")} />
          {upload.kind === "bill_of_lading" ? (
            <>
              <Input label="Shipper" value={upload.shipper} onChange={u("shipper")} />
              <Input label="Consignee" value={upload.consignee} onChange={u("consignee")} />
              <Input label="Notify party" value={upload.notify} onChange={u("notify")} />
              <Input label="Shipped on board" type="date" value={upload.onBoard} onChange={u("onBoard")} />
              <Input label="Containers" value={upload.containers} placeholder="Comma-separated" onChange={u("containers")} />
              <Input label="Seals" value={upload.seals} placeholder="Comma-separated" onChange={u("seals")} />
            </>
          ) : (
            <>
              <Input label="Insurer" value={upload.insurer} onChange={u("insurer")} />
              <Input label="Insured amount" inputMode="decimal" value={upload.amount} onChange={u("amount")} />
              <Input label="Currency" value={upload.currency} onChange={u("currency")} />
            </>
          )}
          <input type="file" accept="application/pdf,image/*" aria-label="Document file" className="t-sub sm:col-span-2"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <div className="flex justify-end">
            <Button size="sm" disabled={!file || !upload.number.trim()} onClick={() => file && act(
              () => adminApi.uploadShippingDocument(dealCode, upload.kind, upload.leg, fields(), file), "Uploaded and checked")}>
              Upload and check
            </Button>
          </div>
        </div>
      ) : null}

      {canManage && data.dealStatus === "INSPECTED" ? (
        <div className="mt-3 flex justify-end">
          <Button size="sm" onClick={() => act(() => adminApi.markShipped(dealCode), "Shipped")}>Mark shipped</Button>
        </div>
      ) : null}
    </section>
  );
}
