"use client";

import { useState } from "react";
import { adminApi, errorMessage } from "@/lib/adminApi";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { RejectSheet } from "@/components/admin/RejectSheet";

type Pack = Awaited<ReturnType<typeof adminApi.bankPack>>;

/**
 * The bank-presentable document pack (CX-118): whether each leg's
 * documents are complete, and the zip for the AD bank (recorded with a reason).
 */
export function BankPackSection() {
  const toast = useToast();
  const [code, setCode] = useState("");
  const [pack, setPack] = useState<Pack | null>(null);
  const [leg, setLeg] = useState<"buyer" | "seller" | null>(null);

  return (
    <section aria-labelledby="pack-h" className="relief rounded-[26px] p-5">
      <h2 id="pack-h" className="t-title3 text-fg">Document packs for the bank</h2>
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={async (e) => {
        e.preventDefault();
        try {
          setPack(await adminApi.bankPack(code.trim().toUpperCase()));
        } catch (err) {
          setPack(null);
          toast(errorMessage(err, "No deal with that code."), "frozen");
        }
      }}>
        <Input label="Deal code" value={code} placeholder="DL-12345678" onChange={(e) => setCode(e.target.value)} inputClassName="t-code" />
        <Button size="sm" variant="secondary" type="submit">Check</Button>
      </form>
      {pack ? (
        <ul className="mt-4 space-y-2">
          {pack.legs.map((l) => (
            <li key={l.leg} className="well flex flex-wrap items-center justify-between gap-2 rounded-[18px] p-4">
              <div>
                <p className="t-body text-fg">{l.leg === "buyer" ? "Buyer’s leg" : "Seller’s leg"}</p>
                {!l.complete ? (
                  <p className="t-sub mt-1 text-fg-3">
                    {[l.missing.length ? `Missing: ${l.missing.join(", ")}` : "", l.failing.length ? `Failing checks: ${l.failing.join(", ")}` : ""]
                      .filter(Boolean).join(" · ")}
                  </p>
                ) : null}
              </div>
              <span className="flex items-center gap-2">
                <Chip tone={l.complete ? "verified" : "frozen"}>{l.complete ? "Complete" : "Incomplete"}</Chip>
                {l.complete ? <Button size="sm" onClick={() => setLeg(l.leg)}>Download…</Button> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <RejectSheet
        open={leg !== null}
        onClose={() => setLeg(null)}
        title="Download the document pack"
        description="Why you need it. This is recorded."
        quickReasons={["Presenting documents to the AD bank."]}
        submitLabel="Download"
        onSubmit={async (reason) => {
          if (!pack || !leg) return;
          try {
            const blob = await adminApi.bankPackZip(pack.dealCode, leg, reason);
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `${pack.dealCode}-${leg}-pack.zip`;
            a.click();
            URL.revokeObjectURL(url);
          } catch (e) {
            toast(errorMessage(e, "Couldn’t build the pack."), "frozen");
          }
        }}
      />
    </section>
  );
}
