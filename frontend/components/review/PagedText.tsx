import { useLayoutEffect, useRef, useState } from "react";
import { Pager } from "@/components/quotation/Fields";

type Props = {
  text: string;
  placeholder?: string;
  label: string;
  max?: number;
  change?: (value: string) => void;
};

// Page by measured lines. Keep offsets into the original text so the exact reviewed
// description is sent, even after a resize, paste or edit on an earlier page.
function boundaries(text: string, probe: HTMLElement, height: number) {
  const ends: number[] = [0];
  let start = 0;
  while (start < text.length) {
    let lo = start,
      hi = text.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      probe.textContent = text.slice(start, mid) + "\u200b";
      if (probe.offsetHeight <= height - 2) lo = mid;
      else hi = mid - 1;
    }
    if (lo < text.length && /[\uDC00-\uDFFF]/.test(text[lo])) lo--;
    if (lo === start) break;
    ends.push(lo);
    start = lo;
  }
  probe.textContent = "";
  return ends;
}

export function PagedText({ text, change, label, max = 2000, placeholder }: Props) {
  const box = useRef<HTMLDivElement>(null),
    probe = useRef<HTMLDivElement>(null),
    field = useRef<HTMLTextAreaElement>(null);
  const caret = useRef<number | null>(null);
  const [ends, measure] = useState([0]);
  const [anchor, turn] = useState(0);
  const index = ends.findIndex((end) => end > anchor);
  const page = Math.max(0, index < 0 ? ends.length - 2 : index - 1);
  const start = ends[page],
    end = ends[page + 1] ?? text.length;
  useLayoutEffect(() => {
    const area = box.current!,
      sample = probe.current!;
    function fit() {
      if (area.clientHeight && area.clientWidth)
        measure(boundaries(text, sample, area.clientHeight - 2 * sample.offsetTop));
    }
    const observer = new ResizeObserver(fit);
    observer.observe(area);
    fit();
    void document.fonts.ready.then(() => {
      if (area.isConnected) fit();
    });
    return () => observer.disconnect();
  }, [text]);
  useLayoutEffect(() => {
    if (caret.current === null || !field.current) return;
    // Wait for the new page boundaries before restoring the insertion point.
    if (ends.at(-1) !== text.length) return;
    const at = caret.current - start;
    field.current.setSelectionRange(at, at);
    field.current.scrollTop = 0;
    caret.current = null;
  }, [ends, start, text]);
  // On phones the on-screen keyboard can cover the bottom actions without resizing dvh.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const editor = field.current;
    const panel = editor?.closest<HTMLElement>(".rv-flow");
    if (!viewport || !editor || !panel) return;
    const resize = () => {
      if (viewport.scale === 1 && window.innerHeight - viewport.height > 100) {
        panel.style.setProperty("--visible-height", viewport.height + "px");
        panel.style.setProperty("--visible-top", viewport.offsetTop + "px");
        panel.classList.add("rv-keyboard");
      } else panel.classList.remove("rv-keyboard");
    };
    resize();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", resize);
      panel.classList.remove("rv-keyboard");
    };
  }, []);
  const value = text.slice(start, end);
  return (
    <div className="rv-copy">
      <div className="rv-page" ref={box}>
        <div aria-hidden="true" ref={probe} className="rv-probe" />
        {change ? (
          <textarea
            ref={field}
            aria-label={label}
            maxLength={max - text.length + value.length}
            placeholder={
              placeholder ?? (max === 500
                ? "What went well or could improve?"
                : "Include when and how the buyer contacted you.")
            }
            value={value}
            onChange={(e) => {
              const offset = start + e.currentTarget.selectionStart;
              caret.current = offset;
              turn(Math.max(0, offset - 1));
              change(text.slice(0, start) + e.currentTarget.value + text.slice(end));
            }}
          />
        ) : (
          <div aria-label={label} className="rv-read">
            {value}
          </div>
        )}
      </div>
      <div className="rv-pagefoot">
        {change && (
          <small>
            {!placeholder && max === 2000 && text.trim().length < 20 ? "20 min · " : ""}
            {text.length} / {max}
          </small>
        )}
        <Pager page={page} count={ends.length - 1} set={(p) => turn(ends[p])} />
      </div>
    </div>
  );
}
