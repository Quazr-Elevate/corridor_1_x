"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { HoldButton } from "@/components/ui/Controls";
import { Icon } from "@/components/ui/Icon";
import { ProfileDialog } from "./ProfileDialog";

type Ask = (what: string) => Promise<boolean>;

const Ctx = createContext<Ask>(async () => true);

/**
 * A verified business changing something KYB checked (company name,
 * address, country, a required document) goes back to review — and its
 * listings leave the market until Corridor ops re-approves. Ask first.
 *
 * `const confirmReview = useReviewConfirm(); if (!(await confirmReview("your GSTIN"))) return;`
 */
export function ReviewConfirmProvider({ verified, children }: { verified: boolean; children: ReactNode }) {
  const [what, setWhat] = useState<string | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const ask = useCallback<Ask>(
    (w) => {
      if (!verified) return Promise.resolve(true);
      setWhat(w);
      return new Promise<boolean>((resolve) => {
        resolver.current = resolve;
      });
    },
    [verified],
  );

  const close = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setWhat(null);
  };

  return (
    <Ctx.Provider value={ask}>
      {children}
      {what && (
        <ProfileDialog decision title="Send back for review?" close={() => close(false)}>
          <div className="notice warning">
            <Icon name="alert" />
            <p>
              Changing {what} pauses your Verified badge and removes your listings from the market until Corridor
              approves the change.
            </p>
          </div>
          <div className="actions">
            <button type="button" className="quiet" onClick={() => close(false)}>
              Cancel
            </button>
            <HoldButton size="md" onCommit={() => close(true)}>
              Confirm change
            </HoldButton>
          </div>
        </ProfileDialog>
      )}
    </Ctx.Provider>
  );
}

export function useReviewConfirm(): Ask {
  return useContext(Ctx);
}
