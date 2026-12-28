"use client";

import { useLayoutEffect, useRef } from "react";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { Button } from "./Button";
import { HoldButton } from "./Controls";

/** Can be opened over a native menu as well as directly from a form. */
export function DiscardChanges({ stay, leave }: { stay: () => void; leave: () => void }) {
  const [dark] = useTraderTheme();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const staff = document.documentElement.dataset.surface;
  return (
    <dialog
      ref={ref}
      data-placement="decision"
      data-surface={staff || "trader"}
      data-night={!staff && dark}
      aria-labelledby="discard-title"
      aria-describedby="discard-note"
      className="discard-changes m-auto max-h-[94dvh] w-[min(430px,94vw)] rounded-card bg-surface p-0 text-fg shadow-xl"
      onClick={(e) => { if (e.target === e.currentTarget) stay(); }}
      onCancel={(e) => { e.preventDefault(); stay(); }}
    >
      <div className="p-5 sm:p-6">
        <h2 id="discard-title">Discard unsaved changes?</h2>
        <p id="discard-note" className="mt-2 text-sm text-fg-2">Your last save will stay intact.</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="quiet" size="md" onClick={stay}>Keep editing</Button>
          <HoldButton size="md" tone="danger" icon="trash" onCommit={leave}>Discard</HoldButton>
        </div>
      </div>
    </dialog>
  );
}
