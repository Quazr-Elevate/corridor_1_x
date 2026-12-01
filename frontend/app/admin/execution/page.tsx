"use client";

import { useEffect, useState } from "react";
import { adminApi, type AdminPermission } from "@/lib/adminApi";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { LaneHeader } from "@/components/admin/tower";
import { DeskProductionPanel } from "@/components/admin/DeskProduction";
import { DeskInspectionPanel } from "@/components/admin/DeskInspection";
import { DeskShipmentPanel } from "@/components/admin/DeskShipment";
import { DeskTimelinePanel } from "@/components/admin/DeskTimeline";
import { DeskAcceptancePanel } from "@/components/admin/DeskAcceptance";
import { DeskClaimPanel } from "@/components/admin/DeskClaim";

/**
 * Execution (M5 · S11, A-086): logistics moves a deal from production to
 * shipment. Deals are found by their code; businesses appear as codes.
 */
export default function ExecutionPage() {
  const [perms, setPerms] = useState<AdminPermission[] | null>(null);
  const [code, setCode] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    adminApi.me().then((me) => setPerms(me.permissions)).catch(() => setPerms([]));
  }, []);
  if (perms === null) return null;
  return (
    <div>
      <LaneHeader eyebrow="Execution" title="Production and shipment" subtitle="Open a deal by its code to follow production, inspection and shipment." />
      <div className="mt-6 space-y-6">
        <section className="relief rounded-[26px] p-5">
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); setOpen(code.trim().toUpperCase() || null); }}>
            <Input label="Deal code" value={code} placeholder="DL-12345678" onChange={(e) => setCode(e.target.value)} inputClassName="t-code" />
            <Button size="sm" variant="secondary" type="submit">Open</Button>
          </form>
          {open ? (
            <div className="mt-4 space-y-4">
              <DeskTimelinePanel key={`t-${open}`} dealCode={open} />
              <DeskProductionPanel key={open} dealCode={open} canManage={perms.includes("execution.manage")} />
              <DeskInspectionPanel key={`i-${open}`} dealCode={open} canManage={perms.includes("execution.manage")}
                canCancel={perms.includes("rfqs.triage")} />
              <DeskShipmentPanel key={`s-${open}`} dealCode={open} canManage={perms.includes("execution.manage")} />
              <DeskAcceptancePanel key={`a-${open}`} dealCode={open} canManage={perms.includes("execution.manage")}
                canSettle={perms.includes("deals.settle")} />
              <DeskClaimPanel key={`c-${open}`} dealCode={open} perms={perms} />
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
