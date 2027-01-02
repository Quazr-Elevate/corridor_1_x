/** Reads a page inside the interactor's frame: what an element is, where its values come from, what is shared. */

interface Found {
  selector: string;
  style: CSSStyleDeclaration;
}

const rulesOf = new WeakMap<Document, Found[]>();

function collect(win: Window, list: CSSRuleList, parent: string, out: Found[]) {
  for (const rule of Array.from(list)) {
    const r = rule as CSSStyleRule & CSSMediaRule;
    let scope = parent;
    if (r.media && !win.matchMedia(r.media.mediaText).matches) continue;
    if (r.selectorText) {
      scope = !parent ? r.selectorText : r.selectorText.includes("&") ? r.selectorText.replaceAll("&", `:is(${parent})`) : `:is(${parent}) ${r.selectorText}`;
    }
    if (r.style && scope) out.push({ selector: scope, style: r.style });
    if (r.cssRules) collect(win, r.cssRules, scope, out);
  }
}

/** Every rule that can apply at this size, nested ones written out in full. */
function rules(doc: Document): Found[] {
  const known = rulesOf.get(doc);
  if (known) return known;
  const out: Found[] = [];
  for (const sheet of Array.from(doc.styleSheets)) {
    if ((sheet.ownerNode as Element | null)?.id === STYLE_ID) continue;
    try {
      collect(doc.defaultView!, sheet.cssRules, "", out);
    } catch {
      // A stylesheet from another site can't be read.
    }
  }
  rulesOf.set(doc, out);
  return out;
}

/** Call after the frame changes size: different media rules apply. */
export const forgetRules = (doc: Document) => rulesOf.delete(doc);

export const STYLE_ID = "component-interactor";

const INHERITED = new Set(["font-size", "font-family", "font-weight", "line-height", "letter-spacing", "color", "text-align"]);

function shorthands(prop: string): string[] {
  if (/^font-|^line-height/.test(prop)) return ["font"];
  if (/^(padding|margin)-/.test(prop)) return [prop.split("-")[0], `${prop.split("-")[0]}-${/left|right/.test(prop) ? "inline" : "block"}`];
  if (prop === "background-color") return ["background"];
  if (/^border-.*-radius$/.test(prop)) return ["border-radius"];
  if (/-gap$/.test(prop)) return ["gap"];
  if (/^border-/.test(prop)) return ["border"];
  return [];
}

/** What a value works out to on this element, as the browser would report it. */
function resolve(el: Element, prop: string, value: string) {
  const probe = el.ownerDocument.createElement("i");
  probe.style.cssText = `position:absolute;visibility:hidden;border-style:solid;${prop}:${value}`;
  el.ownerDocument.body.append(probe);
  const result = getComputedStyle(probe).getPropertyValue(prop);
  probe.remove();
  return result;
}

/** The CSS variable that sets this property, such as --text-body, or null if the value is written by hand. */
export function variableFor(el: Element, prop: string): string | null {
  const now = getComputedStyle(el).getPropertyValue(prop);
  const props = [prop, ...shorthands(prop)];
  for (let at: Element | null = el; at; at = INHERITED.has(prop) ? at.parentElement : null) {
    if (getComputedStyle(at).getPropertyValue(prop) !== now) return null;
    for (const { selector, style } of rules(el.ownerDocument).toReversed()) {
      const declared = props.map((p) => style.getPropertyValue(p)).find(Boolean);
      if (!declared) continue;
      try {
        if (!at.matches(selector)) continue;
      } catch {
        continue;
      }
      for (const [, name] of declared.matchAll(/var\((--[\w-]+)/g)) {
        const value = getComputedStyle(at).getPropertyValue(name).trim();
        if (value && resolve(at, prop, value) === now) return name;
      }
    }
  }
  return null;
}

export interface Shared {
  name: string;
  group: string;
  value: string;
}

const GROUPS: [RegExp, string][] = [
  [/^--(page-pad|logo|switch-[wh]|control-h|ui-scale)$/, "Page"],
  [/^--text-/, "Text sizes"],
  [/^--font-(text|heading|code|sans|toggle)$/, "Fonts"],
  [/^--radius-/, "Corners"],
  [/^--color-/, "Colours"],
];

/** The values every page reads, grouped as they are in the shared stylesheets. */
export function sharedValues(doc: Document): Shared[] {
  const names = new Set<string>();
  for (const { selector, style } of rules(doc)) {
    if (selector.includes(":root")) for (const name of Array.from(style)) if (name.startsWith("--")) names.add(name);
  }
  const body = getComputedStyle(doc.body);
  const scope = getComputedStyle(doc.querySelector("[data-mode],[data-night],[data-dark],[data-surface]") ?? doc.body);
  return [...names].flatMap((name) => {
    const group = GROUPS.find(([pattern]) => pattern.test(name))?.[1] ??
      (/^(#|rgb|color\()/.test(body.getPropertyValue(name).trim()) && !name.startsWith("--tw") ? "Surfaces" : null);
    if (!group) return [];
    const raw = (/Colours|Surfaces/.test(group) ? scope : body).getPropertyValue(name).trim();
    const value = /calc|clamp|max\(|min\(/.test(raw) && group !== "Fonts" ? resolve(doc.body, "width", raw) : raw;
    return [{ name, group, value }];
  }).sort((a, b) => order(a.group) - order(b.group));
}

const order = (group: string) => [...GROUPS.map(([, g]) => g), "Surfaces"].indexOf(group);

const classes = (el: Element) => Array.from(el.classList).filter((c) => !/^(is-|active|open|selected)/.test(c));

/** One element, by its place on the page. It survives a re-render, which a marker attribute might not. */
export function placeSelector(el: Element): string {
  const parts: string[] = [];
  for (let at: Element | null = el; at && at !== at.ownerDocument.documentElement; at = at.parentElement) {
    const same = Array.from(at.parentElement?.children ?? []).filter((x) => x.tagName === at!.tagName);
    parts.unshift(at.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(at) + 1})` : ""));
  }
  return parts.join(" > ");
}

/** Every element built the same way, on any page. */
export function alikeSelector(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const own = classes(el);
  if (own.length) return tag + own.map((c) => `.${CSS.escape(c)}`).join("");
  const parent = el.parentElement;
  return parent && parent !== el.ownerDocument.body ? `${alikeSelector(parent)} > ${tag}` : tag;
}

/** "Button “Sign in”", or the class when there is no text. */
export function nameOf(el: Element): string {
  const kinds: Record<string, string> = { A: "Link", BUTTON: "Button", INPUT: "Input", IMG: "Photo", svg: "Icon", H1: "Heading", H2: "Heading", H3: "Heading", P: "Text", SPAN: "Text", LABEL: "Label", HEADER: "Header", FOOTER: "Footer", NAV: "Navigation", FORM: "Form", BODY: "Page", SELECT: "Select" };
  const kind = kinds[el.tagName] ?? "Box";
  const text = (el.getAttribute("aria-label") || (el as HTMLInputElement).placeholder || el.textContent || "").trim().replace(/\s+/g, " ");
  if (text && text.length < 42 && el.tagName !== "BODY") return `${kind} “${text}”`;
  const first = classes(el)[0]?.replace(/^.*?__?(?=[a-zA-Z])/, "");
  return first ? `${kind} .${first}` : kind;
}

export const hasText = (el: Element) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim());

export const fontName = (family: string) => family.split(",")[0].replace(/["']/g, "");

let canvas: CanvasRenderingContext2D | null = null;
/** Any CSS colour as #rrggbb, with its opacity from 0 to 1. */
export function toHex(colour: string): { hex: string; alpha: number } {
  canvas ??= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })!;
  canvas.clearRect(0, 0, 1, 1);
  canvas.fillStyle = "#000";
  canvas.fillStyle = colour;
  canvas.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
  return { hex: `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`, alpha: Math.round((a / 255) * 100) / 100 };
}

export const withAlpha = (hex: string, alpha: number) =>
  alpha >= 1 ? hex : hex + Math.round(alpha * 255).toString(16).padStart(2, "0");
