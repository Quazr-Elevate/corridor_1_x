/** The list of edits: what they do to the page, and how they read when copied. */

import type { Screen } from "./samples";

export type Device = "laptop" | "phone";
export type Mode = "light" | "dark";

export interface Change {
  device: Device;
  /** Colours differ by theme, so a colour edit belongs to one. Sizes apply to both. */
  mode: Mode | null;
  /** The page it belongs to. Null means every page. */
  path: string | null;
  /** Null for a shared CSS variable. */
  selector: string | null;
  label: string;
  prop: string;
  from: string;
  to: string;
  /** The variable that set the old value. */
  variable: string | null;
  /** The page it was made on, for the copied text. */
  madeOn: string;
}

export const keyOf = (c: Pick<Change, "device" | "mode" | "path" | "selector" | "prop">) =>
  [c.device, c.mode, c.path, c.selector, c.prop].join("|");

export const isColour = (prop: string) => /color|background|shadow/.test(prop) || /^--(?!text|font|radius|page|logo|switch|control|ui)/.test(prop);

export function withChange(list: Change[], next: Change): Change[] {
  const key = keyOf(next);
  const old = list.find((c) => keyOf(c) === key);
  if (!old) return next.from === next.to ? list : [...list, next];
  if (old.from === next.to) return list.filter((c) => c !== old);
  return list.map((c) => (c === old ? { ...old, to: next.to } : c));
}

const THEMED = ":root:root:root, :root [data-mode], :root [data-night], :root [data-dark], :root [data-surface]";

export function toCss(list: Change[], device: Device, mode: Mode, path: string): string {
  return list
    .filter((c) => c.device === device && (!c.mode || c.mode === mode) && (c.path === null || c.path === path))
    .map((c) => {
      // The id never exists. It only lifts the rule above every page style.
      const where = c.selector ? `:is(${c.selector}, #ci#ci#ci)` : c.mode ? THEMED : ":root:root:root";
      return `${where} { ${c.prop}: ${c.to} !important; }`;
    })
    .join("\n");
}

export function toText(list: Change[], screens: Screen[]): string {
  const nameOf = (path: string) => {
    const s = screens.find((x) => x.path === path);
    return s ? `${s.group}, ${s.name} (${path})` : path;
  };
  const groups = new Map<string, string[]>();
  for (const c of list) {
    const title = [
      c.selector ? (c.path === null ? "Every page with this component" : nameOf(c.path)) : "Shared values, every page",
      c.device === "laptop" ? "laptop" : "phone",
      c.mode ? `${c.mode} theme` : "both themes",
    ].join(" · ");
    const line = c.selector
      ? `- ${c.label}: ${c.prop} ${c.from} → ${c.to}${c.variable ? ` (was ${c.variable})` : ""}\n  ${c.path === null ? `seen on ${nameOf(c.madeOn)}, ` : ""}selector: ${c.selector}`
      : `- ${c.prop}: ${c.from} → ${c.to}`;
    groups.set(title, [...(groups.get(title) ?? []), line]);
  }
  return ["Component interactor changes", ...[...groups].map(([title, lines]) => `\n${title}\n${lines.join("\n")}`)].join("\n");
}
