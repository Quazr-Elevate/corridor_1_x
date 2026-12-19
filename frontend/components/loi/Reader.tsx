import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "@/components/ui/Icon";
import { XMark } from "@/components/ui/Logo";

export function Seal() {
  return (
    <span className="loi-seal" aria-hidden="true">
      <svg viewBox="0 0 120 120" fill="none" stroke="currentColor" strokeWidth=".75">
        {Array.from({ length: 24 }, (_, i) => (
          <ellipse key={i} cx="60" cy="60" rx="54" ry="32" transform={`rotate(${i * 7.5} 60 60)`} />
        ))}
        <circle cx="60" cy="60" r="28" />
        <circle cx="60" cy="60" r="58" />
      </svg>
      <XMark size={18} />
    </span>
  );
}

type Page = { start: number; end: number; group: number };
function sections(text: string) {
  // Break the original body at offsets, never reconstruct the legal wording from commercial data.
  const payment = text.search(/^2\. Price and payment\s*$/m);
  const next = text.search(/^4\. Next step\s*$/m);
  return payment > 0 && next > payment ? [0, payment, next, text.length] : [0, text.length];
}
function measure(text: string, probe: HTMLElement, height: number) {
  const breaks = sections(text);
  const pages: Page[] = [];
  for (let group = 0; group < breaks.length - 1; group++) {
    let start = breaks[group];
    const limit = breaks[group + 1];
    while (start < limit) {
      let low = start,
        high = limit;
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        probe.textContent = text.slice(start, middle);
        if (probe.offsetHeight <= height - 1) low = middle;
        else high = middle - 1;
      }
      let end = low;
      if (end < limit) {
        const tail = text.slice(start, end);
        const boundary = Math.max(tail.lastIndexOf(" "), tail.lastIndexOf("\n")) + 1;
        if (boundary > tail.length * 0.6) end = start + boundary;
        if (end > start && /[\uDC00-\uDFFF]/.test(text[end])) end--;
      }
      if (end === start) return []; // Wait for a usable line box during rotation or resize.
      pages.push({ start, end, group });
      start = end;
    }
  }
  probe.textContent = "";
  return pages;
}

type Progress = { pages: Page[]; page: number; seen: Set<number> };
// Keep coverage by text offset so changing text size or orientation never skips a clause.
function visit(pages: Page[], page: number, seen: Set<number>): Progress {
  const current = pages[page];
  const next = new Set(seen);
  if (current) for (let i = current.start; i < current.end; i++) next.add(i);
  return { pages, page, seen: next };
}

export function useReader(text: string) {
  const area = useRef<HTMLDivElement>(null),
    probe = useRef<HTMLDivElement>(null);
  const [large, enlarge] = useState(false);
  const [{ pages, page, seen }, setProgress] = useState<Progress>({ pages: [], page: 0, seen: new Set() });
  const current = pages[page];
  function jump(start: number) {
    setProgress((old) =>
      visit(
        old.pages,
        Math.max(
          0,
          old.pages.findIndex((p) => p.start === start),
        ),
        old.seen,
      ),
    );
  }
  useLayoutEffect(() => {
    const node = area.current!,
      sample = probe.current!;
    let live = true;
    const resize = () => {
      if (!live || !node.clientWidth || !node.clientHeight) return;
      const result = measure(text, sample, node.clientHeight);
      setProgress((old) => {
        const offset = old.pages[old.page]?.start ?? 0;
        const index = result.findIndex((p) => offset >= p.start && offset < p.end);
        return visit(result, Math.max(0, index), old.seen);
      });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    resize();
    document.fonts.ready.then(resize);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [large, text]);
  const unread = pages.find((p) => {
    for (let i = p.start; i < p.end; i++) if (!seen.has(i)) return true;
    return false;
  });
  return { area, probe, large, enlarge, pages, page, current, jump, unread, ready: !!current && !unread };
}

export function Reader({
  reader,
  text,
  history,
}: {
  reader: ReturnType<typeof useReader>;
  text: string;
  history: () => void;
}) {
  const { area, probe, pages, current, page, large, enlarge, jump } = reader;
  const touch = useRef<{ x: number; y: number } | null>(null);
  function turn(delta: number) {
    if (pages[page + delta]) jump(pages[page + delta].start);
  }
  const tabs = sections(text).length === 4;
  const body = current ? text.slice(current.start, current.end) : "";
  return (
    <article className="loi-page" aria-label="Issued letter">
      <div className="loi-title">
        <Seal />
        <h2>Letter of intent to sell</h2>
        <button className="ts-pill" onClick={history}>
          <Icon name="clock" />
          History
        </button>
      </div>
      {tabs && (
        <div className="loi-tabs" style={{ "--index": current?.group ?? 0 } as CSSProperties}>
          {["Goods", "Payment", "Obligations"].map((name, i) => (
            <button
              key={name}
              disabled={!current}
              aria-pressed={current?.group === i}
              onClick={() => jump(pages.find((p) => p.group === i)!.start)}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <div
        ref={area}
        className="loi-area"
        data-large={large}
        onTouchStart={({ touches }) => {
          touch.current = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null;
        }}
        onTouchEnd={({ changedTouches }) => {
          if (!touch.current) return;
          const dx = changedTouches[0].clientX - touch.current.x,
            dy = changedTouches[0].clientY - touch.current.y;
          touch.current = null;
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) turn(dx > 0 ? -1 : 1);
        }}
      >
        <div className="loi-copy loi-probe" ref={probe} aria-hidden="true" />
        <div className="loi-copy" key={current?.start} aria-live="polite">
          {body
            .split(/^(Between|[1-4]\. [^\n]{1,32}|6\. Notes|LETTER OF INTENT TO SELL)$/gm)
            .map((part, i) => (i % 2 ? <span key={i}>{part}</span> : part))}
        </div>
      </div>
      <div className="loi-controls">
        <button className="ts-circle" aria-label="Previous page" disabled={!page} onClick={() => turn(-1)}>
          <Icon name="chevron-left" />
        </button>
        <b>
          Page {page + 1} of {pages.length || 1}
        </b>
        <button
          className="ts-circle"
          aria-label="Next page"
          disabled={page + 1 >= pages.length}
          onClick={() => turn(1)}
        >
          <Icon name="chevron-right" />
        </button>
        <button
          className="ts-circle"
          aria-label="Larger text"
          aria-pressed={large}
          onClick={() => enlarge(!large)}
        >
          Aa
        </button>
      </div>
    </article>
  );
}
