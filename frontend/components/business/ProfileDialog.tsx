import { useLayoutEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

/** Close before React detaches the dialog so the browser can restore focus to the opener. */
export function ProfileDialog({ title, close, children, decision = false }: { decision?: boolean; title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      className="bp-sheet"
      data-placement={decision ? "decision" : "drawer"}
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="sheetBody">
        <div className="head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="circle" onClick={close} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
