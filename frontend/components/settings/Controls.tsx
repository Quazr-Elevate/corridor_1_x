import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ApiError } from "@/lib/api";

export { useResource, type Resource } from "@/lib/useResource";

export function errorText(e: unknown, fallback: string) {
  return e instanceof ApiError && e.status < 500 ? e.message : fallback;
}

export function Labels({ title, sub }: { title: ReactNode; sub?: ReactNode }) {
  return (
    <span className="labels">
      <b>{title}</b>
      {sub && <small>{sub}</small>}
    </span>
  );
}
export function Tile({ name, tone = "slate" }: { name: IconName; tone?: string }) {
  return (
    <span className={"tile " + tone}>
      <Icon name={name} />
    </span>
  );
}
export function Tag({ children, tone = "mint", name }: { children: ReactNode; tone?: string; name?: IconName }) {
  return (
    <span className={"tag " + tone}>
      {name && <Icon name={name} />}
      {children}
    </span>
  );
}
export function Arrow() {
  return (
    <span className="circle">
      <Icon name="arrow-up-right" />
    </span>
  );
}
export function Head({ title, sub, children }: { title: ReactNode; sub?: string; children?: ReactNode }) {
  return (
    <div className="rowHead">
      <Labels title={title} sub={sub} />
      {children}
    </div>
  );
}
export function Fact({ name, title, sub }: { name: IconName; title: string; sub: string }) {
  return (
    <div className="fact">
      <Tile name={name} />
      <Labels title={title} sub={sub} />
    </div>
  );
}
export function Info({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="detailField">
      <small>{title}</small>
      <b>{children}</b>
    </div>
  );
}
export function Caution({ children, tone = "amber" }: { children: ReactNode; tone?: string }) {
  return (
    <div className={"caution " + tone}>
      <Icon name="info" />
      <span>{children}</span>
    </div>
  );
}
export function Load({ failed, reload, label }: { failed: boolean; reload: () => void; label: string }) {
  return (
    <div role="status" className="loadBox panel">
      {failed ? (
        <>
          <p>Couldn’t load {label}.</p>
          <button className="pill secondary" onClick={reload}>
            Try again
          </button>
        </>
      ) : (
        <p>Loading {label}…</p>
      )}
    </div>
  );
}

export function Pager({
  title,
  index,
  count,
  onChange,
}: {
  title: string;
  index: number;
  count: number;
  onChange: (n: number) => void;
}) {
  if (count <= 1) return null;
  return (
    <div className="pager">
      <button
        type="button"
        className="circle"
        aria-label={"Previous " + title}
        onClick={() => onChange((index + count - 1) % count)}
      >
        <Icon name="chevron-left" />
      </button>
      <small aria-live="polite">
        {index + 1} / {count}
      </small>
      <button
        type="button"
        className="circle"
        aria-label={"Next " + title}
        onClick={() => onChange((index + 1) % count)}
      >
        <Icon name="chevron-right" />
      </button>
    </div>
  );
}

export function Selector<T extends string>({
  label,
  items,
  selected,
  choose,
  disabled = false,
}: {
  label: string;
  items: readonly T[];
  selected: T;
  choose: (key: T) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={"selector " + (items.length === 2 ? "country" : "")}
      style={{ "--i": items.indexOf(selected) } as CSSProperties}
    >
      {items.map((k) => (
        <button type="button" key={k} aria-pressed={selected === k} disabled={disabled} onClick={() => choose(k)}>
          {k === "INR" ? <span>₹</span> : k === "AED" ? <span>د.إ</span> : k === "USD" ? <span>$</span> : null}
          {k === "IN" ? "India" : k === "AE" ? "UAE" : k}
        </button>
      ))}
    </div>
  );
}

export function Sheet({
  drawer = false,
  title,
  close,
  busy = false,
  children,
  footer,
  error,
}: {
  title: string;
  close: () => void;
  busy?: boolean;
  children: ReactNode;
  drawer?: boolean;
  footer?: ReactNode;
  error?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    // Native keyboards shrink the visible viewport on mobile, even when 100dvh is unchanged.
    const vv = window.visualViewport;
    function resize() {
      if (!vv || vv.scale !== 1) return;
      node.style.setProperty("--visible", vv.height + "px");
      node.style.setProperty("--offset", vv.offsetTop + "px");
      node.classList.toggle("keyboard", vv.height < window.innerHeight - 80);
    }
    resize();
    vv?.addEventListener("resize", resize);
    vv?.addEventListener("scroll", resize);
    return () => {
      node.close();
      vv?.removeEventListener("resize", resize);
      vv?.removeEventListener("scroll", resize);
    };
  }, []);
  return (
    <dialog
      ref={ref}
      data-placement={drawer ? "drawer" : "decision"}
      aria-labelledby="settingsTitle"
      aria-busy={busy}
      onClick={(e) => {
        if (e.target === ref.current && !busy) close();
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="sheet">
        <div className="sheetTitle">
          <h2 id="settingsTitle">{title}</h2>
          <button type="button" className="circle" aria-label="Close" disabled={busy} onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        <div className="sheetBody" key={title}>
          {children}
        </div>
        {error && (
          <p role="alert" className="errorText">
            {error}
          </p>
        )}
        {footer && <div className="sheetFoot">{footer}</div>}
      </div>
    </dialog>
  );
}

// A single local announcement clears on navigation and never captures taps.
type Notice = { message: string; tone: "verified" | "frozen" };
const NoticeContext = createContext<(message: string, tone: Notice["tone"]) => void>(() => {});
export const useNotice = () => useContext(NoticeContext);
export function Feedback({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timeout);
  }, [notice]);
  return (
    <NoticeContext.Provider value={(message, tone) => setNotice({ message, tone })}>
      {children}
      <div role="status" aria-live="polite" className="settingsNotice">
        {notice && (
          <span className={notice.tone === "verified" ? "mint" : "red"}>
            <Icon name={notice.tone === "verified" ? "check" : "alert"} />
            {notice.message}
          </span>
        )}
      </div>
    </NoticeContext.Provider>
  );
}
