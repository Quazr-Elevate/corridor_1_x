"use client";

import { useEffect, useRef, useState, type PointerEvent, type RefObject, type WheelEvent } from "react";
import { fontName, hasText, nameOf } from "./inspect";
import css from "./interactor.module.css";

export interface Overlays {
  columns: boolean;
  rows: boolean;
  grids: boolean;
  text: boolean;
}

export interface Columns {
  count: number;
  gutter: number;
  margin: number;
  rowHeight: number;
  rowGap: number;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

const px = (value: string) => parseFloat(value) || 0;
const round = (n: number) => Math.round(n * 10) / 10;
const sides = ["top", "right", "bottom", "left"] as const;
const spacing = (c: CSSStyleDeclaration, kind: "padding" | "margin") => sides.map((s) => px(c.getPropertyValue(`${kind}-${s}`)));

/** The columns and rows of each CSS grid on the page, largest first. */
function cssGrids(doc: Document) {
  return Array.from(doc.body.querySelectorAll("*"))
    .flatMap((el) => {
      const c = getComputedStyle(el);
      if (!c.display.endsWith("grid") || !el.checkVisibility()) return [];
      const box = boxOf(el);
      const columns = c.gridTemplateColumns.split(" ").map(px).filter(Boolean);
      const rows = c.gridTemplateRows.split(" ").map(px).filter(Boolean);
      if (box.w < 160 || box.h < 60 || columns.length + rows.length < 3) return [];
      const at = (sizes: number[], start: number, gap: number) =>
        sizes.map((size, i) => ({ size, from: start + sizes.slice(0, i).reduce((a, b) => a + b + gap, 0) }));
      return [{
        box,
        columns: at(columns, box.x + px(c.borderLeftWidth) + px(c.paddingLeft), px(c.columnGap)),
        rows: at(rows, box.y + px(c.borderTopWidth) + px(c.paddingTop), px(c.rowGap)),
      }];
    })
    .sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h)
    .slice(0, 8);
}

/** Rows down the page, in view. They move with the page as it scrolls. */
function rowGuide({ margin, rowHeight, rowGap }: Columns, scrolled: number, height: number) {
  const step = rowHeight + rowGap;
  const first = Math.max(0, Math.floor((scrolled - margin) / step));
  return Array.from({ length: Math.ceil(height / step) + 2 }, (_, i) => ({ number: first + i + 1, y: margin + (first + i) * step - scrolled }))
    .filter((r) => r.y < height && r.y + rowHeight > 0);
}

/** The size and font of each piece of text that can be seen. */
function textSpecs(doc: Document, width: number, height: number) {
  return Array.from(doc.body.querySelectorAll("*")).filter((el) => hasText(el) && el.checkVisibility({ opacityProperty: true, visibilityProperty: true })).flatMap((el) => {
    const box = boxOf(el);
    if (box.w < 8 || box.h < 6 || box.x < 0 || box.y < 0 || box.x > width || box.y > height) return [];
    const top = doc.elementFromPoint(box.x + box.w / 2, box.y + box.h / 2);
    if (top && !el.contains(top) && !top.contains(el)) return [];
    const c = getComputedStyle(el);
    const font = fontName(c.fontFamily);
    return px(c.fontSize) ? [{ box, text: `${round(px(c.fontSize))}${font === "DM Sans" ? "" : ` ${font}`}` }] : [];
  }).slice(0, 150);
}

/** The page at its real size, scaled to fit, with the measurements drawn over it. */
export function Stage({ frame, src, width, height, zoom, inspecting, overlays, columns, doc, selected, tick, onLoad, onSelect }: {
  frame: RefObject<HTMLIFrameElement | null>;
  src: string;
  width: number;
  height: number;
  /** 0 fits the page into the space. */
  zoom: number;
  inspecting: boolean;
  overlays: Overlays;
  columns: Columns;
  doc: Document | null;
  selected: Element | null;
  tick: number;
  onLoad: () => void;
  onSelect: (el: Element | null) => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<Element | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const [, redraw] = useState(0);

  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setRoom({ w: e.contentRect.width, h: e.contentRect.height }));
    watch.observe(area.current!);
    return () => watch.disconnect();
  }, []);

  // Pages move after loading: data arrives, panels open, lists scroll.
  useEffect(() => {
    const again = () => redraw((n) => n + 1);
    const timer = setInterval(again, 400);
    doc?.addEventListener("scroll", again, { capture: true, passive: true });
    return () => {
      clearInterval(timer);
      doc?.removeEventListener("scroll", again, { capture: true });
    };
  }, [doc]);

  useEffect(() => {
    const alt = (e: KeyboardEvent) => {
      if (e.key === "Alt") {
        e.preventDefault();
        setMeasuring(e.type === "keydown");
      }
    };
    window.addEventListener("keydown", alt);
    window.addEventListener("keyup", alt);
    return () => {
      window.removeEventListener("keydown", alt);
      window.removeEventListener("keyup", alt);
    };
  }, []);

  const scale = zoom || Math.min(1, room.w / width, room.h / height) || 1;

  const under = (e: PointerEvent | WheelEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const el = doc?.elementFromPoint((e.clientX - r.left) / scale, (e.clientY - r.top) / scale) ?? null;
    return el?.closest("svg") ?? (el === doc?.documentElement ? doc?.body ?? null : el);
  };

  const scroll = (e: WheelEvent) => {
    for (let at = under(e); at; at = at.parentElement) {
      const c = getComputedStyle(at);
      const canY = at.scrollHeight > at.clientHeight + 1 && (/auto|scroll/.test(c.overflowY) || at === doc?.body);
      const canX = at.scrollWidth > at.clientWidth + 1 && /auto|scroll/.test(c.overflowX);
      if (!canY && !canX) continue;
      if (at === doc?.body) doc.defaultView?.scrollBy(e.deltaX, e.deltaY);
      else at.scrollBy(e.deltaX, e.deltaY);
      return;
    }
    doc?.defaultView?.scrollBy(e.deltaX, e.deltaY);
  };

  const place = (b: Box) => ({ left: b.x * scale, top: b.y * scale, width: b.w * scale, height: b.h * scale });
  const hovered = inspecting && hover?.isConnected && hover !== selected ? hover : null;
  const chosen = selected?.isConnected ? selected : null;
  const main = chosen ?? hovered;
  const columnWidth = (width - columns.margin * 2 - columns.gutter * (columns.count - 1)) / columns.count;

  return (
    <div className={css.area} ref={area} data-tick={tick}>
      <div className={css.page} style={{ width: width * scale, height: height * scale }}>
        <iframe ref={frame} name="component-interactor" title="Page preview" src={src} onLoad={onLoad}
          style={{ width, height, transform: `scale(${scale})` }} />
        <div className={css.over} data-inspecting={inspecting}
          onPointerMove={(e) => setHover(under(e))} onPointerLeave={() => setHover(null)} onWheel={scroll}
          onPointerDown={(e) => e.button === 0 && onSelect(under(e))}>
          {overlays.columns && Array.from({ length: columns.count }, (_, i) => (
            <div key={i} className={css.column} style={place({ x: columns.margin + i * (columnWidth + columns.gutter), y: 0, w: columnWidth, h: height })}>
              <span>{i + 1}</span>
            </div>
          ))}
          {overlays.rows && rowGuide(columns, doc?.defaultView?.scrollY ?? 0, height).map((r) => (
            <div key={r.number} className={css.rowGuide} style={place({ x: 0, y: r.y, w: width, h: columns.rowHeight })}>
              <span>{r.number}</span>
            </div>
          ))}
          {overlays.grids && doc && cssGrids(doc).map((grid, g) => (
            <div key={g}>
              <div className={css.grid} style={place(grid.box)} />
              {grid.columns.length > 1 && grid.columns.map((c, i) => (
                <div key={`c${i}`} className={css.track} style={place({ x: c.from, y: grid.box.y, w: c.size, h: grid.box.h })}><span>{Math.round(c.size)}</span></div>
              ))}
              {grid.rows.length > 1 && grid.rows.map((r, i) => (
                <div key={`r${i}`} className={css.row} style={place({ x: grid.box.x, y: r.from, w: grid.box.w, h: r.size })}><span>{Math.round(r.size)}</span></div>
              ))}
            </div>
          ))}
          {overlays.text && doc && textSpecs(doc, width, height).map((t, i) => (
            <span key={i} className={css.spec} style={{ left: t.box.x * scale, top: t.box.y * scale }}>{t.text}</span>
          ))}
          {main && <Spacing el={main} scale={scale} />}
          {hovered && <div className={css.hover} style={place(boxOf(hovered))} />}
          {chosen && <div className={css.chosen} style={place(boxOf(chosen))} />}
          {hovered && !measuring && <Tip el={hovered} scale={scale} width={width} />}
          {chosen && !hovered && <Tip el={chosen} scale={scale} width={width} />}
          {measuring && chosen && hovered && <Distances a={boxOf(chosen)} b={boxOf(hovered)} scale={scale} />}
        </div>
      </div>
    </div>
  );
}

function Tip({ el, scale, width }: { el: Element; scale: number; width: number }) {
  const b = boxOf(el);
  const c = getComputedStyle(el);
  const above = b.y * scale > 24;
  return (
    <div className={css.tip} style={{ top: above ? b.y * scale - 23 : (b.y + b.h) * scale + 3, ...(b.x > width * .6 ? { right: Math.max(0, (width - b.x - b.w) * scale) } : { left: Math.max(0, b.x * scale) }) }}>
      <b>{nameOf(el)}</b> {round(b.w)} × {round(b.h)}{el.textContent && <> · {round(px(c.fontSize))}px {fontName(c.fontFamily)}</>}
    </div>
  );
}

/** Padding in green inside the box, margin in amber outside it. */
function Spacing({ el, scale }: { el: Element; scale: number }) {
  const b = boxOf(el);
  const c = getComputedStyle(el);
  const line = sides.map((s) => px(c.getPropertyValue(`border-${s}-width`)));
  const bands = (kind: "padding" | "margin") => {
    const [t, r, bt, l] = spacing(c, kind);
    const o: Box = kind === "margin"
      ? { x: b.x - l, y: b.y - t, w: b.w + l + r, h: b.h + t + bt }
      : { x: b.x + line[3], y: b.y + line[0], w: b.w - line[1] - line[3], h: b.h - line[0] - line[2] };
    return [
      { size: t, x: o.x, y: o.y, w: o.w, h: t },
      { size: r, x: o.x + o.w - r, y: o.y + t, w: r, h: o.h - t - bt },
      { size: bt, x: o.x, y: o.y + o.h - bt, w: o.w, h: bt },
      { size: l, x: o.x, y: o.y + t, w: l, h: o.h - t - bt },
    ].filter((x) => x.size > 0 && x.w > 0 && x.h > 0).map((x, i) => (
      <div key={kind + i} className={css[kind]} style={{ left: x.x * scale, top: x.y * scale, width: x.w * scale, height: x.h * scale }}><span>{round(x.size)}</span></div>
    ));
  };
  return <>{bands("margin")}{bands("padding")}</>;
}

/** Hold Alt: how far the element under the pointer is from the selected one. */
function Distances({ a, b, scale }: { a: Box; b: Box; scale: number }) {
  const inside = (o: Box, i: Box) => i.x >= o.x && i.y >= o.y && i.x + i.w <= o.x + o.w && i.y + i.h <= o.y + o.h;
  const [inner, outer] = inside(a, b) ? [b, a] : [a, b];
  const lines: Box[] = [];
  const cx = inner.x + inner.w / 2;
  const cy = inner.y + inner.h / 2;
  if (inside(outer, inner)) {
    lines.push({ x: outer.x, y: cy, w: inner.x - outer.x, h: 0 }, { x: inner.x + inner.w, y: cy, w: outer.x + outer.w - inner.x - inner.w, h: 0 },
      { x: cx, y: outer.y, w: 0, h: inner.y - outer.y }, { x: cx, y: inner.y + inner.h, w: 0, h: outer.y + outer.h - inner.y - inner.h });
  } else {
    if (b.x >= a.x + a.w) lines.push({ x: a.x + a.w, y: cy, w: b.x - a.x - a.w, h: 0 });
    if (a.x >= b.x + b.w) lines.push({ x: b.x + b.w, y: cy, w: a.x - b.x - b.w, h: 0 });
    if (b.y >= a.y + a.h) lines.push({ x: cx, y: a.y + a.h, w: 0, h: b.y - a.y - a.h });
    if (a.y >= b.y + b.h) lines.push({ x: cx, y: b.y + b.h, w: 0, h: a.y - b.y - b.h });
  }
  return lines.filter((l) => l.w + l.h > 0).map((l, i) => (
    <div key={i} className={css.distance} style={{ left: l.x * scale, top: l.y * scale, width: l.w * scale, height: l.h * scale }}><span>{round(l.w + l.h)}</span></div>
  ));
}
