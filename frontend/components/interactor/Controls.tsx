"use client";

import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { fontName, toHex, variableFor, withAlpha, type Shared } from "./inspect";
import css from "./interactor.module.css";

type Set = (prop: string, value: string) => void;

const number = (value: string) => parseFloat(value);
const tidy = (n: number) => String(Math.round(n * 100) / 100);

/** A value with − and + buttons. Arrow keys work too, and Shift moves by ten. */
export function Stepper({ label, value, base = 0, step = 1, unit = "px", min, onChange }: {
  label: string;
  value: string;
  /** Where to start from when the value is a word such as "normal". */
  base?: number;
  step?: number;
  unit?: string;
  min?: number;
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = Number.isNaN(number(value)) || /\s/.test(value) ? value : tidy(number(value)) + (value.endsWith("%") ? "%" : "");
  const move = (by: number) => {
    const now = Number.isNaN(number(value)) ? base : number(value);
    setDraft(null);
    onChange(tidy(Math.max(min ?? -Infinity, now + by)) + unit);
  };
  const commit = () => {
    if (draft === null) return;
    const text = draft.trim();
    setDraft(null);
    if (text && text !== shown) onChange(/^-?[\d.]+$/.test(text) ? text + unit : text);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Enter") commit();
    if (e.key === "Escape") setDraft(null);
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      move((e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1));
    }
  };
  return (
    <div className={css.stepper}>
      <label>
        <span>{label}</span>
        <input value={draft ?? shown} onChange={(e) => setDraft(e.target.value)} onFocus={(e) => e.target.select()} onBlur={commit} onKeyDown={keys} />
      </label>
      <button type="button" aria-label={`Decrease ${label}`} onClick={() => move(-step)}>−</button>
      <button type="button" aria-label={`Increase ${label}`} onClick={() => move(step)}>+</button>
    </div>
  );
}

function Choice({ label, value, options, onChange }: { label: string; value: string; options: [value: string, text: string][]; onChange: (value: string) => void }) {
  return (
    <label className={css.choice}>
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {!options.some(([v]) => v === value) && <option value={value}>{value}</option>}
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
}

export function Colour({ label, value, palette, onChange }: { label: string; value: string; palette: Shared[]; onChange: (value: string) => void }) {
  const list = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const { hex, alpha } = toHex(value);
  const commit = () => {
    if (draft?.trim() && CSS.supports("color", draft.trim())) onChange(draft.trim());
    setDraft(null);
  };
  return (
    <div className={css.colour}>
      <span>{label}</span>
      <input type="color" aria-label={`${label} picker`} value={hex} onChange={(e) => onChange(withAlpha(e.target.value, alpha || 1))} />
      <input aria-label={label} list={list} value={draft ?? (alpha ? withAlpha(hex, alpha) : "none")} onFocus={(e) => e.target.select()}
        onChange={(e) => {
          // Choosing from the list gives a whole variable, so there is nothing more to type.
          if (palette.some((p) => `var(${p.name})` === e.target.value)) {
            onChange(e.target.value);
            setDraft(null);
          } else setDraft(e.target.value);
        }}
        onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />
      <datalist id={list}>{palette.map((p) => <option key={p.name} value={`var(${p.name})`}>{p.name.slice(2)} {p.value}</option>)}</datalist>
    </div>
  );
}

function Group({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className={css.group}>
      <h3>{title}{note && <small>{note}</small>}</h3>
      {children}
    </section>
  );
}

const sides = ["top", "right", "bottom", "left"];

function Sides({ title, prefix, style, used, set }: { title: string; prefix: string; style: CSSStyleDeclaration; used: (prop: string) => string | null; set: (props: string[], value: string) => void }) {
  const [linked, setLinked] = useState(false);
  const props = sides.map((s) => `${prefix}-${s}`);
  return (
    <Group title={title} note={used(props[0])}>
      <label className={css.check}><input type="checkbox" checked={linked} onChange={(e) => setLinked(e.target.checked)} /> Change all four together</label>
      <div className={css.pair}>
        {props.map((p, i) => (
          <Stepper key={p} label={sides[i][0].toUpperCase() + sides[i].slice(1)} value={style.getPropertyValue(p)} min={prefix === "padding" ? 0 : undefined}
            onChange={(v) => set(linked ? props : [p], v)} />
        ))}
      </div>
    </Group>
  );
}

const COLOUR = /(?:rgba?|hsla?|color|oklch|oklab)\([^()]*\)|#[\da-f]{3,8}\b/gi;

function Gradient({ value, palette, onChange }: { value: string; palette: Shared[]; onChange: (value: string) => void }) {
  const stops = [...value.matchAll(COLOUR)];
  const angle = value.match(/(-?[\d.]+)deg/);
  return (
    <>
      {angle && <Stepper label="Angle" value={angle[1]} unit="" step={5} onChange={(v) => onChange(value.replace(angle[0], `${v}deg`))} />}
      {stops.slice(0, 8).map((stop, i) => (
        <Colour key={i} label={`Stop ${i + 1}`} value={stop[0]} palette={palette}
          onChange={(v) => onChange(value.slice(0, stop.index) + v + value.slice(stop.index + stop[0].length))} />
      ))}
      <textarea key={value} className={css.code} aria-label="Gradient" defaultValue={value} rows={3} spellCheck={false}
        onBlur={(e) => e.target.value !== value && CSS.supports("background-image", e.target.value) && onChange(e.target.value)} />
    </>
  );
}

const WEIGHTS: [string, string][] = ["400", "500", "600", "700", "800"].map((w) => [w, w]);

/** Every control for one element. `set` takes CSS property names. */
export function ElementControls({ el, shared, set }: { el: Element; shared: Shared[]; set: Set }) {
  const c = getComputedStyle(el);
  const get = (p: string) => c.getPropertyValue(p);
  const palette = shared.filter((s) => s.group === "Colours" || s.group === "Surfaces");
  const pick = (group: string): [string, string][] => shared.filter((s) => s.group === group).map((s) => [`var(${s.name})`, `${s.name.slice(2)} · ${group === "Fonts" ? fontName(s.value) : tidy(number(s.value)) + "px"}`]);
  const used = (p: string) => variableFor(el, p);
  const all = (props: string[], value: string) => props.forEach((p) => set(p, value));
  const size = number(c.fontSize);
  const image = c.backgroundImage;
  const fontUsed = used("font-family");
  const sizeUsed = used("font-size");
  const cornerUsed = used("border-top-left-radius");
  const [x = "0px", y = "0px"] = c.translate === "none" ? [] : c.translate.split(" ");
  const flex = c.display.endsWith("flex");
  const grid = c.display.endsWith("grid");

  return (
    <>
      <Group title="Text">
        <Choice label="Font" value={fontUsed ? `var(${fontUsed})` : fontName(c.fontFamily)} options={pick("Fonts")} onChange={(v) => set("font-family", v)} />
        <Choice label="Shared size" value={sizeUsed ? `var(${sizeUsed})` : "Not a shared size"} options={pick("Text sizes")} onChange={(v) => set("font-size", v)} />
        <div className={css.pair}>
          <Stepper label="Size" value={c.fontSize} min={1} onChange={(v) => set("font-size", v)} />
          <Choice label="Weight" value={c.fontWeight} options={WEIGHTS} onChange={(v) => set("font-weight", v)} />
          <Stepper label="Line height" value={c.lineHeight} base={Math.round(size * 1.25)} min={0} onChange={(v) => set("line-height", v)} />
          <Stepper label="Letter gap" value={c.letterSpacing} step={.1} onChange={(v) => set("letter-spacing", v)} />
        </div>
        <Choice label="Align" value={c.textAlign} options={[["start", "Left"], ["center", "Centre"], ["end", "Right"]]} onChange={(v) => set("text-align", v)} />
        <Colour label="Colour" value={c.color} palette={palette} onChange={(v) => set("color", v)} />
      </Group>
      <Sides title="Padding" prefix="padding" style={c} used={used} set={all} />
      <Sides title="Margin" prefix="margin" style={c} used={used} set={all} />
      {(flex || grid) && (
        <Group title={grid ? "Grid" : "Row or stack"}>
          <div className={css.pair}>
            <Stepper label="Row gap" value={c.rowGap} min={0} onChange={(v) => set("row-gap", v)} />
            <Stepper label="Column gap" value={c.columnGap} min={0} onChange={(v) => set("column-gap", v)} />
          </div>
          {grid && (
            <label className={css.long}>Columns
              <textarea key={c.gridTemplateColumns} className={css.code} defaultValue={c.gridTemplateColumns} rows={2} spellCheck={false}
                onBlur={(e) => e.target.value !== c.gridTemplateColumns && CSS.supports("grid-template-columns", e.target.value) && set("grid-template-columns", e.target.value)} />
            </label>
          )}
          {flex && <Choice label="Direction" value={c.flexDirection} options={[["row", "Row"], ["column", "Stack"]]} onChange={(v) => set("flex-direction", v)} />}
          <Choice label="Spread" value={c.justifyContent} options={[["normal", "Normal"], ["flex-start", "Start"], ["center", "Centre"], ["flex-end", "End"], ["space-between", "Space between"]]} onChange={(v) => set("justify-content", v)} />
          <Choice label="Line up" value={c.alignItems} options={[["normal", "Normal"], ["stretch", "Stretch"], ["flex-start", "Start"], ["center", "Centre"], ["flex-end", "End"]]} onChange={(v) => set("align-items", v)} />
        </Group>
      )}
      <Group title="Size and position">
        <div className={css.pair}>
          <Stepper label="Width" value={c.width} base={el.getBoundingClientRect().width} min={0} onChange={(v) => set("width", v)} />
          <Stepper label="Height" value={c.height} base={el.getBoundingClientRect().height} min={0} onChange={(v) => set("height", v)} />
          <Stepper label="Min height" value={c.minHeight} min={0} onChange={(v) => set("min-height", v)} />
          <Stepper label="Max width" value={c.maxWidth} base={el.getBoundingClientRect().width} min={0} onChange={(v) => set("max-width", v)} />
          <Stepper label="Move across" value={x} onChange={(v) => set("translate", `${v} ${y}`)} />
          <Stepper label="Move down" value={y} onChange={(v) => set("translate", `${x} ${v}`)} />
        </div>
      </Group>
      <Group title="Background">
        <Colour label="Colour" value={c.backgroundColor} palette={palette} onChange={(v) => set("background-color", v)} />
        {image.includes("gradient") ? <Gradient value={image} palette={palette} onChange={(v) => set("background-image", v)} /> : image === "none" && (
          <button type="button" className={css.quiet} onClick={() => set("background-image", `linear-gradient(180deg, ${withAlpha(toHex(c.backgroundColor).hex, 1)}, #00000020)`)}>Add a gradient</button>
        )}
      </Group>
      <Group title="Border and corners">
        <Choice label="Shared corner" value={cornerUsed ? `var(${cornerUsed})` : "Not a shared corner"} options={pick("Corners")} onChange={(v) => set("border-radius", v)} />
        <div className={css.pair}>
          <Stepper label="Corner" value={c.borderTopLeftRadius} min={0} onChange={(v) => set("border-radius", v)} />
          <Stepper label="Border" value={c.borderTopWidth} min={0} onChange={(v) => {
            if (c.borderTopStyle === "none") set("border-style", "solid");
            set("border-width", v);
          }} />
        </div>
        <Colour label="Colour" value={c.borderTopColor} palette={palette} onChange={(v) => set("border-color", v)} />
      </Group>
      <Group title="Effects">
        <Stepper label="Opacity %" value={tidy(number(c.opacity) * 100)} unit="" step={5} min={0} onChange={(v) => set("opacity", String(Math.min(100, number(v)) / 100))} />
        <label className={css.long}>Shadow
          <textarea key={get("box-shadow")} className={css.code} defaultValue={get("box-shadow")} rows={2} spellCheck={false}
            onBlur={(e) => e.target.value !== get("box-shadow") && CSS.supports("box-shadow", e.target.value) && set("box-shadow", e.target.value)} />
        </label>
        <button type="button" className={css.quiet} onClick={() => set("display", "none")}>Hide this</button>
      </Group>
    </>
  );
}

/** The CSS variables every page reads. One edit here changes the whole portal. */
export function SharedControls({ shared, set }: { shared: Shared[]; set: Set }) {
  const groups = [...new Set(shared.map((s) => s.group))];
  const palette = shared.filter((s) => s.group === "Colours");
  const fonts: [string, string][] = ["DM Sans", "Nunito Sans", "Switzer", "Fragment Mono"].map((f) => [f, f]);
  return groups.map((group) => (
    <Group key={group} title={group}>
      {shared.filter((s) => s.group === group).map(({ name, value }) =>
        group === "Colours" || group === "Surfaces" ? <Colour key={name} label={name.slice(2)} value={value} palette={palette.filter((p) => p.name !== name)} onChange={(v) => set(name, v)} />
          : group === "Fonts" ? <Choice key={name} label={name.slice(2)} value={fontName(value)} options={fonts} onChange={(v) => set(name, `"${v}", sans-serif`)} />
            : name === "--ui-scale" ? <Stepper key={name} label="Size of everything" value={value} unit="" step={.01} min={.5} onChange={(v) => set(name, v)} />
              : <Stepper key={name} label={name.slice(2)} value={value} min={0} onChange={(v) => set(name, v)} />)}
    </Group>
  ));
}
