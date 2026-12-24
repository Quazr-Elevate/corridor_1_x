"use client";

import { useState } from "react";
import { useTower } from "@/components/shell/TowerShell";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { Work, Views } from "@/components/admin/Work";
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
  const { me } = useTower();
  const perms = me?.permissions ?? [];
  const [code, setCode] = useState("");
  const [open, setOpen] = useState("");
  return (
    <Work
      title="Trade execution"
      actions={
        open ? (
          <button className="ct-secondary" onClick={() => setOpen("")}>
            {open}
            <Icon name="search" size={16} />
          </button>
        ) : null
      }
    >
      {!open ? (
        <section className="op-launch">
          <div>
            <Icon name="ship" size={36} />
            <h2>Find a shipment</h2>
            <p>Enter the deal code to check its journey, inspection, documents and claims.</p>
            <form
              className="op-tools"
              onSubmit={(e) => {
                e.preventDefault();
                setOpen(code.trim().toUpperCase());
              }}
            >
              <Input
                label="Deal code"
                value={code}
                placeholder="DL-12345678"
                onChange={(e) => setCode(e.target.value)}
                inputClassName="t-code"
              />
              <Button type="submit" disabled={!code.trim()}>
                Open deal
              </Button>
            </form>
          </div>
        </section>
      ) : (
        <Views
          key={open}
          label="Deal stages"
          views={[
            { name: "Journey", icon: "route", body: <DeskTimelinePanel key={open} dealCode={open} changeDeal={() => setOpen("")} /> },
            {
              name: "Production",
              icon: "building",
              body: <DeskProductionPanel key={open} dealCode={open} canManage={perms.includes("execution.manage")} />,
            },
            {
              name: "Inspection",
              icon: "shield",
              body: (
                <DeskInspectionPanel
                  key={`i-${open}`}
                  dealCode={open}
                  canManage={perms.includes("execution.manage")}
                  canCancel={perms.includes("rfqs.triage")}
                />
              ),
            },
            {
              name: "Shipment",
              icon: "ship",
              body: (
                <DeskShipmentPanel key={`s-${open}`} dealCode={open} canManage={perms.includes("execution.manage")} />
              ),
            },
            {
              name: "Delivery",
              icon: "truck",
              body: (
                <DeskAcceptancePanel
                  key={`a-${open}`}
                  dealCode={open}
                  canManage={perms.includes("execution.manage")}
                  canSettle={perms.includes("deals.settle")}
                />
              ),
            },
            { name: "Claims", icon: "file", body: <DeskClaimPanel key={`c-${open}`} dealCode={open} perms={perms} /> },
          ]}
        />
      )}
    </Work>
  );
}
