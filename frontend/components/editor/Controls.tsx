import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { HoldButton } from "@/components/ui/Controls";
import { Pager } from "@/components/listings/Changes";
import { LotCover } from "@/components/market/LotPhoto";
import { assetUrl } from "@/lib/api";
import { priceLabel, type FormState } from "./model";

export type Sheet = { title: string; body: ReactNode; style?: string; decision?: boolean };
export type Show = (sheet: Sheet | null) => void;
export function Dialog({ sheet, close }: { sheet: Sheet; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      data-placement={sheet.decision ? "decision" : "drawer"}
      ref={ref}
      aria-labelledby="editor-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div id="sheet" className={sheet.style}>
        <div className="head">
          <h2 id="editor-title">{sheet.title}</h2>
          <button className="circle" aria-label="Close" onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        {sheet.body}
      </div>
    </dialog>
  );
}

export function confirmSheet(
  show: Show,
  title: string,
  description: string,
  action: string,
  commit: () => void,
  hold = false,
) {
  const close = () => show(null);
  const apply = () => {
    close();
    commit();
  };
  show({
    decision: true,
    title,
    body: (
      <>
        <p>{description}</p>
        <div className="buttons">
          <button className="minor" onClick={close}>
            Cancel
          </button>
          {hold ? (
            <HoldButton size="sm" onCommit={apply}>
              {"Hold to " + action.toLowerCase()}
            </HoldButton>
          ) : (
            <button className="cta" onClick={apply}>
              {action}
            </button>
          )}
        </div>
      </>
    ),
  });
}

export function Note({
  children,
  icon = "info",
  tone = "",
}: {
  children: ReactNode;
  icon?: IconName;
  tone?: string;
}) {
  return (
    <div className={"note " + tone}>
      <Icon name={icon} />
      <span>{children}</span>
    </div>
  );
}
type Choice = string | { label: string; value: string };
type Picker = { value: string; options: readonly Choice[]; onPick: (key: string) => void };
const label = (c: Choice) => (typeof c === "string" ? c || "None" : c.label);
const id = (c: Choice) => (typeof c === "string" ? c : c.value);
function Options({ options, value, onPick }: Picker) {
  const [page, setPage] = useState(0);
  const count = 6;
  return (
    <>
      <div className="choices">
        {options.slice(page * count, page * count + count).map((c) => (
          <button
            className={"option " + (id(c) === value ? "selected" : "")}
            key={id(c)}
            onClick={() => onPick(id(c))}
          >
            <span>{label(c)}</span>
            {id(c) === value && <Icon name="check" />}
          </button>
        ))}
      </div>
      {options.length > count && <Pager page={page} total={Math.ceil(options.length / count)} go={setPage} />}
    </>
  );
}
export function Pick({
  show,
  title,
  options,
  value,
  onPick,
  inline = false,
}: Picker & { show: Show; title: string; inline?: boolean }) {
  const current = options.find((c) => id(c) === value);
  const open = () =>
    show({
      title,
      body: (
        <Options
          options={options}
          value={value}
          onPick={(v) => {
            show(null);
            onPick(v);
          }}
        />
      ),
    });
  const displayValue = current && value ? label(current) : value || "Optional";
  const control = (
    <button
      aria-label={title + ", " + displayValue}
      className={"well pick " + (value ? "" : "muted")}
      aria-haspopup="dialog"
      onClick={open}
    >
      <span>{displayValue}</span>
      <Icon name="chevron-down" />
    </button>
  );
  return inline ? (
    control
  ) : (
    <div className="editorField">
      <span>{title}</span>
      {control}
    </div>
  );
}

export function Cover({ form, index = 0 }: { form: FormState; index?: number }) {
  return (
    <span className="coverPhoto">
      <LotCover src={assetUrl(form.photos[index])} category={form.category} />
    </span>
  );
}
export function Buyer({
  form: f,
  show,
  state,
  compact = false,
  expanded = false,
}: {
  form: FormState;
  show: Show;
  state: string;
  compact?: boolean;
  expanded?: boolean;
}) {
  const title = f.name || "Your product";
  const price = priceLabel(f);
  const expand = () =>
    show({
      title: "Buyer preview",
      style: "expanded",
      body: <Buyer show={show} form={f} state={state} expanded />,
    });
  const photo = <Cover form={f} />;
  if (compact)
    return (
      <button className="strip" onClick={expand} aria-haspopup="dialog" title="Expand buyer preview">
        {photo}
        <span>
          <small>
            <Icon name="eye" />
            Buyer preview
          </small>
          <b>{title}</b>
        </span>
        <em>{f.priceMin ? price : f.category}</em>
        <Icon name="arrow-up-right" />
      </button>
    );
  return (
    <>
      <div className="hero">
        {photo}
        {!expanded && (
          <div className="herotop">
            <span>
              <Icon name="eye" />
              Buyer preview
            </span>
            <button className="glass" aria-label="Expand buyer preview" onClick={expand}>
              <Icon name="arrow-up-right" />
            </button>
          </div>
        )}
        <div className="caption">
          <small>
            {f.category} · {f.grade || f.variety || "Grade pending"}
          </small>
          <h2>{title}</h2>
          <span>
            <Icon name="pin" />
            {[f.originState, f.originCountry === "IN" ? "India" : f.originCountry].filter(Boolean).join(", ")}
          </span>
        </div>
      </div>
      <div className="supply">
        <div className="cost">
          <div>
            <small>Price per {f.unit === "MT" ? "metric ton" : f.unit}</small>
            <strong title={price}>{f.priceMin ? price : "Add pricing"}</strong>
          </div>
          <span className="badge">{state}</span>
        </div>
        <div className="facts">
          {(
            [
              ["sack", "Available", f.quantity && f.quantity + " " + f.unit],
              ["grid", "Min. order", f.moq && f.moq + " " + f.unit],
              ["clock", "Lead time", f.leadTimeDays && f.leadTimeDays + " days"],
              ["ship", "Loading port", f.portOfLoading],
            ] as const
          ).map(([icon, k, v]) => (
            <div className="fact" key={k}>
              <Icon name={icon} />
              <div>
                <small>{k}</small>
                <b>{v || "—"}</b>
              </div>
            </div>
          ))}
        </div>
        <div className="fine">
          <Icon name={f.photos.length ? "shield" : "image"} />
          {f.photos.length ? "Seller identity is masked" : "Sample image · Add a cover photo"}
        </div>
      </div>
    </>
  );
}
