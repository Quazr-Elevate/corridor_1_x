import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { api, type ProductRead as Lot, type ProductWrite } from "@/lib/api";
import { Icon } from "@/components/ui/Icon";
import { Input } from "@/components/ui/Field";
import { HoldButton } from "@/components/ui/Controls";
import { Details, Mini } from "./Details";
import { Pages, Pager, QuickEdit, Revision } from "./Changes";
import { actions, editable, filters, initial, message, pending, type Query, type View } from "./model";

export type Sheet = { view: View; lot: Lot } | { view: "filters" | "search" };
function Dialog({
  title,
  kind,
  close,
  busy = false,
  children,
}: {
  title: string;
  kind: string;
  close: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, [kind]);
  return (
    <dialog
      data-placement={kind === "details" || kind in actions ? "decision" : "drawer"}
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) close();
      }}
    >
      <div key={kind} id="sheet" className={kind === "details" ? "feature" : "interior " + kind}>
        {kind !== "details" && (
          <div className="head">
            <h2>{title}</h2>
            <button type="button" className="circle" aria-label="Close" disabled={busy} onClick={close}>
              <Icon name="close" />
            </button>
          </div>
        )}
        {children}
      </div>
    </dialog>
  );
}

// Page long category lists instead of putting a scrolling select inside a small sheet.
export function Find({
  query,
  items,
  search,
  apply,
  close,
}: {
  query: Query;
  items: Lot[];
  search: boolean;
  apply: (q: Query) => void;
  close: () => void;
}) {
  const [q, set] = useState(query);
  const [choice, choose] = useState<"tab" | "sort" | "category" | null>(null);
  const [page, go] = useState(0);
  const sorts = { recent: "Most recent", price: "Lowest price", expiry: "Earliest expiry", name: "Product name" };
  const options =
    choice === "tab"
      ? Object.entries(filters)
      : choice === "sort"
        ? Object.entries(sorts)
        : [
            ["", "All categories"],
            ...Array.from(new Set(items.map((p) => p.category)))
              .sort()
              .map((c) => [c, c]),
          ];
  const back = () => (choice ? choose(null) : close());
  const button = (key: NonNullable<typeof choice>, label: string, value: string) => (
    <button
      type="button"
      className="option"
      onClick={() => {
        go(0);
        choose(key);
      }}
    >
      {label}
      <span>{value}</span>
      <Icon name="chevron-right" />
    </button>
  );
  return (
    <Dialog
      title={
        choice
          ? "Select " + (choice === "tab" ? "status" : choice)
          : search
            ? "Search listings"
            : "Filter and sort"
      }
      kind={choice ? "choice" : "findSheet"}
      close={back}
    >
      {choice ? (
        <>
          <div className="choices">
            {options.slice(page * 4, page * 4 + 4).map(([key, label]) => (
              <button
                className={"option " + (q[choice] === key ? "chosen" : "")}
                key={key}
                onClick={() => {
                  set({ ...q, [choice]: key });
                  choose(null);
                }}
              >
                <span>{label}</span>
                {q[choice] === key && <Icon name="check" />}
              </button>
            ))}
          </div>
          {options.length > 4 && <Pager page={page} total={Math.ceil(options.length / 4)} go={go} />}
        </>
      ) : (
        <form
          id="quick"
          onSubmit={(e) => {
            e.preventDefault();
            apply(q);
          }}
        >
          {search ? (
            <Input
              label="Product, grade, origin or listing code"
              value={q.term}
              name="term"
              autoComplete="off"
              onChange={(e) => set({ ...q, term: e.target.value })}
            />
          ) : (
            <div>
              {button("tab", "Status", filters[q.tab])}
              {button("category", "Category", q.category || "All categories")}
              {button("sort", "Order", sorts[q.sort])}
            </div>
          )}
          <div className="buttons">
            <button type="submit" className="cta">
              {search ? "Search" : "Apply filters"}
            </button>
            <button type="button" className="minor" onClick={() => apply(initial)}>
              Reset all
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
const titles = {
  details: "Listing details",
  revision: "Changes in review",
  update: "Price & stock",
  options: "Listing actions",
  feedback: "Listing notes",
};
export function ProductSheet({
  lot: p,
  view,
  open,
  close,
  changed,
}: {
  lot: Lot;
  view: View;
  open: (v: View) => void;
  close: () => void;
  changed: (p: Lot | void, text: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const edit = "/dashboard/products/" + p.id;
  const active = useRef(false);
  async function run(patch?: ProductWrite) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    fail("");
    try {
      if (patch) {
        const result = await api.updateProduct(p.id, patch);
        changed(result, pending(result) ? "Price sent for review" : "Listing updated");
      } else if (view in actions) {
        const action = actions[view as keyof typeof actions];
        changed(await action[2](p.id), action[3]);
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : "Could not save. Please try again.");
      active.current = false;
      setBusy(false);
    }
  }
  function option(v: View, label: string) {
    return (
      <button className="option" onClick={() => open(v)}>
        {label}
        <Icon name="chevron-right" />
      </button>
    );
  }
  const confirm = view in actions ? actions[view as keyof typeof actions] : null;
  const title = confirm ? confirm[0] : titles[view as keyof typeof titles];
  return (
    <Dialog kind={view} title={title} busy={busy} close={close}>
      {view === "details" && <Details lot={p} open={open} close={close} />}
      {view === "options" && (
        <div className="choices">
          <Link className="option" href={edit}>
            {p.status === "under_review" ? "Open listing" : "Edit listing"}
            <Icon name="arrow-up-right" />
          </Link>
          {pending(p) ? option("revision", "Compare changes") : editable(p) && option("update", "Price & stock")}
          {p.status === "published" && option("pause", "Pause listing")}
          {p.status === "paused" && option("resume", "Resume listing")}
          {p.status === "under_review" && option("withdraw", "Withdraw listing")}
          {option("delete", "Delete listing")}
        </div>
      )}
      {view === "feedback" && (
        <>
          <Pages text={message(p)?.[2] || ""} />
          <Link className="cta" href={edit}>
            Open listing
          </Link>
        </>
      )}
      {view === "update" && <QuickEdit lot={p} busy={busy} error={error} save={run} close={close} />}
      {view === "revision" && <Revision lot={p} discard={() => open("discard")} close={close} />}
      {confirm && (
        <>
          <Mini lot={p} />
          {error ? <p role="alert">{error}</p> : <p>{confirm[1]}</p>}
          <div className="buttons">
            {view === "delete" || view === "discard" ? (
              <HoldButton tone="danger" size="sm" loading={busy} onCommit={() => run()}>
                Hold to {view}
              </HoldButton>
            ) : (
              <button className="cta" disabled={busy} onClick={() => run()}>
                {busy ? "Saving…" : title}
              </button>
            )}
            <button className="minor" disabled={busy} onClick={close}>
              Cancel
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
