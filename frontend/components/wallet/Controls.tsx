import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useReducedMotion } from "framer-motion";
import { Icon, type IconName } from "@/components/ui/Icon";

export function Switch<T extends string>({
  options,
  current,
  onChange,
  label,
}: {
  options: readonly T[];
  current: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="seg switch"
      style={{ "--n": options.length, "--pos": options.indexOf(current) } as CSSProperties}
    >
      {options.map((v) => (
        <button key={v} aria-pressed={v === current} onClick={() => onChange(v)}>
          {v}
        </button>
      ))}
    </div>
  );
}
export function Pager({
  index,
  pages,
  go,
  more = false,
  disabled = false,
}: {
  index: number;
  pages: number;
  go: (i: number) => void;
  more?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="pager">
      <button
        className="mini"
        aria-label="Previous page"
        disabled={disabled || index <= 0}
        onClick={() => go(index - 1)}
      >
        <Icon name="chevron-left" />
      </button>
      <span className="pageText" aria-live="polite">
        {index + 1} / {Math.max(1, pages)}
        {more ? "+" : ""}
      </span>
      <button
        className="mini"
        aria-label="Next page"
        disabled={disabled || (!more && index >= pages - 1)}
        onClick={() => go(index + 1)}
      >
        <Icon name="chevron-right" />
      </button>
    </div>
  );
}
export function Pair({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="pair">
      <small>{label}</small>
      <b>{children}</b>
    </div>
  );
}
export function Tile({ icon, color }: { icon: IconName; color: string }) {
  return (
    <i className={"tile " + color}>
      <Icon name={icon} />
    </i>
  );
}
export function Compass() {
  return (
    <div aria-hidden="true" className="dial">
      <div className="needle" />
      <div className="crystal" />
    </div>
  );
}
export function Slab({ value, caption }: { value: string; caption: string }) {
  return (
    <div className="slab">
      <small>{caption}</small>
      <strong>{value}</strong>
      <Compass />
    </div>
  );
}
export function Counter({ value, from }: { value: number; from?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef(from ?? value);
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    const start = last.current;
    last.current = value;
    if (!el) return;
    if (start === value || reduced) {
      el.textContent = value.toLocaleString("en-IN");
      return;
    }
    const at = performance.now();
    let frame = 0;
    function tick(t: number) {
      const k = Math.min(1, Math.max(0, (t - at) / 790));
      if (el) el.textContent = Math.round(start + (value - start) * (1 - (1 - k) ** 3)).toLocaleString("en-IN");
      if (k < 1) frame = requestAnimationFrame(tick);
    }
    tick(at);
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);
  return (
    <span ref={ref} aria-label={String(value)}>
      {value.toLocaleString("en-IN")}
    </span>
  );
}

export function Sheet({
  step,
  title,
  close,
  back,
  children,
  locked = false,
  center = false,
}: {
  step: string;
  title: string;
  close: () => void;
  back?: () => void;
  children: ReactNode;
  locked?: boolean;
  center?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    let height = 0;
    let transition: Animation | undefined;
    const observer = new ResizeObserver(() => {
      const next = dialog.firstElementChild!.getBoundingClientRect().height;
      if (height && Math.abs(next - height) > 2 && !reduced) {
        const start = transition?.playState === "running" ? dialog.offsetHeight : height;
        transition?.cancel();
        transition = dialog.animate([{ height: start + "px" }, { height: next + "px" }], {
          duration: 325,
          easing: "cubic-bezier(.2,.8,.26,1)",
        });
      }
      height = next;
    });
    observer.observe(dialog.firstElementChild!);
    return () => {
      observer.disconnect();
      transition?.cancel();
      dialog.close();
    };
  }, [reduced]);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, [step]);
  function exit() {
    const dialog = ref.current;
    if (!dialog || locked || dialog.classList.contains("closing")) return;
    if (reduced) {
      close();
      return;
    }
    dialog.classList.add("closing");
    const anim = dialog
      .getAnimations()
      .find((a) => a instanceof CSSAnimation && a.animationName === "wallet-drawerOut");
    if (anim) anim.onfinish = close;
    else close();
  }
  return (
    <dialog
      id="modal"
      ref={ref}
      data-step={step}
      aria-labelledby="wallet-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) exit();
      }}
      onCancel={(e) => {
        e.preventDefault();
        exit();
      }}
    >
      <div id="sheet">
        <div className="detailHead">
          {back && (
            <button className="circle" aria-label="Back" onClick={back}>
              <Icon name="arrow-left" />
            </button>
          )}
          <h2 id="wallet-title">{title}</h2>
          {!locked && (
            <button className="circle" onClick={exit} aria-label="Close">
              <Icon name="close" />
            </button>
          )}
        </div>
        <div key={step} className={"sheetContent " + (center ? "center" : "stack")}>
          {children}
        </div>
      </div>
    </dialog>
  );
}
