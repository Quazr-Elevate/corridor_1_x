"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isColour, keyOf, toCss, toText, withChange, type Change, type Mode } from "./changes";
import { ElementControls, SharedControls, Stepper } from "./Controls";
import { alikeSelector, forgetRules, nameOf, placeSelector, sharedValues, STYLE_ID, variableFor } from "./inspect";
import css from "./interactor.module.css";
import { answer, type Samples, type Screen } from "./samples";
import { Stage } from "./Stage";

declare global {
  interface Window {
    /** Called by the pages in the frame in place of fetch. See app/layout.tsx. */
    interactorFetch?: (input: RequestInfo | URL, init: RequestInit | undefined, send: typeof fetch) => Promise<Response>;
  }
}

const SIZES = {
  Laptop: [1440, 900],
  "Large screen": [1920, 1080],
  "Small laptop": [1280, 720],
  Tablet: [768, 1024],
  Phone: [390, 844],
  "Small phone": [360, 740],
} as const;
type Size = keyof typeof SIZES;

const SAVED = "cor1x:interactor";

function saved(): Change[] {
  try {
    return JSON.parse(localStorage.getItem(SAVED) ?? "[]") as Change[];
  } catch {
    return [];
  }
}

export function Interactor() {
  const frame = useRef<HTMLIFrameElement>(null);
  const [samples, setSamples] = useState<Samples | null>(null);
  const [failed, setFailed] = useState(false);
  const [screen, setScreen] = useState<Screen | null>(null);
  // The frame keeps the address it was opened at, or following a link inside it would load the page twice.
  const [opened, setOpened] = useState({ count: 0, src: "" });
  const [size, setSize] = useState<Size>("Laptop");
  const [mode, setMode] = useState<Mode>("light");
  const [zoom, setZoom] = useState(0);
  const [inspecting, setInspecting] = useState(true);
  const [overlays, setOverlays] = useState({ columns: true, rows: false, grids: false, text: false });
  const [columns, setColumns] = useState({ count: 12, gutter: 16, margin: 10, rowHeight: 48, rowGap: 16 });
  const [doc, setDoc] = useState<Document | null>(null);
  const [picked, setPicked] = useState<{ el: Element; place: string } | null>(null);
  const [alike, setAlike] = useState(false);
  const [tab, setTab] = useState<"element" | "shared">("element");
  const [tick, setTick] = useState(0);
  const [changes, setChanges] = useState<Change[]>([]);
  const [past, setPast] = useState<Change[][]>([]);
  const [future, setFuture] = useState<Change[][]>([]);
  const [copied, setCopied] = useState(false);
  const last = useRef({ key: "", at: 0 });
  const current = useRef<Screen | null>(null);

  const [width, height] = SIZES[size];
  const device = width > 900 ? "laptop" : "phone";
  const path = screen?.path ?? "";

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const res = await fetch("/interactor/samples.json");
        if (!res.ok) throw new Error("No samples");
        const data = (await res.json()) as Samples;
        if (!live) return;
        window.interactorFetch = async (input, init, send) => {
          const url = new URL(input instanceof Object && "url" in input ? input.url : String(input), location.href);
          if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) return send(input, init);
          const shown = current.current;
          const at = frame.current?.contentWindow?.location.pathname;
          const here = shown && shown.path.split(/[?#]/)[0] === at ? shown : data.screens.find((s) => s.path.split(/[?#]/)[0] === at);
          const method = (init?.method ?? (input instanceof Object && "method" in input ? input.method : "GET")).toUpperCase();
          return answer(data, here ?? shown ?? undefined, method, url);
        };
        document.cookie = "cor1x_interactor=1; path=/dashboard; samesite=lax";
        for (const key of ["cor1x:trader-theme", "cor1x:staff-theme"]) localStorage.setItem(key, "light");
        current.current = data.screens[0];
        setChanges(saved());
        setSamples(data);
        setScreen(data.screens[0]);
        setOpened({ count: 0, src: data.screens[0].path });
      } catch {
        if (live) setFailed(true);
      }
    })();
    return () => {
      live = false;
      delete window.interactorFetch;
    };
  }, []);

  const open = (next: Screen) => {
    current.current = next;
    setScreen(next);
    setDoc(null);
    setPicked(null);
    setOpened((o) => ({ count: o.count + 1, src: next.path }));
  };

  const show = (next: Mode) => {
    for (const key of ["cor1x:trader-theme", "cor1x:staff-theme"]) localStorage.setItem(key, next);
    setMode(next);
    if (screen) open(screen);
  };

  const loaded = useCallback(() => {
    const page = frame.current?.contentDocument;
    if (!page?.body) return;
    setPicked(null);
    setDoc(page);
    setTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!doc?.head) return;
    let style = doc.getElementById(STYLE_ID);
    if (!style) {
      style = doc.createElement("style");
      style.id = STYLE_ID;
      doc.head.append(style);
    }
    style.textContent = toCss(changes, device, mode, path);
    // Read the values again now, and once more when any transition has finished.
    const again = () => setTick((n) => n + 1);
    const soon = requestAnimationFrame(again);
    const later = setTimeout(again, 450);
    return () => {
      cancelAnimationFrame(soon);
      clearTimeout(later);
    };
  }, [doc, changes, device, mode, path]);

  useEffect(() => {
    if (samples) localStorage.setItem(SAVED, JSON.stringify(changes));
  }, [samples, changes]);

  useEffect(() => {
    if (!doc) return;
    forgetRules(doc);
    const again = setTimeout(() => setTick((n) => n + 1), 300);
    return () => clearTimeout(again);
  }, [doc, width, height]);

  // Follow links clicked inside the page, and find the element again after a re-render.
  useEffect(() => {
    const timer = setInterval(() => {
      const at = frame.current?.contentWindow?.location;
      if (doc && at && samples && at.pathname !== path.split(/[?#]/)[0]) {
        const next = samples.screens.find((s) => s.path === at.pathname + at.search + at.hash) ?? samples.screens.find((s) => s.path.split(/[?#]/)[0] === at.pathname);
        const shown = next ?? { group: "Public", name: "Other page", path: at.pathname, replies: {} };
        current.current = shown;
        setScreen(shown);
        setPicked(null);
      }
      setPicked((p) => {
        if (!p || p.el.isConnected) return p;
        const el = doc?.querySelector(p.place);
        return el ? { ...p, el } : null;
      });
    }, 400);
    return () => clearInterval(timer);
  }, [doc, samples, path]);

  const commit = useCallback((next: Change[], key = "") => {
    // One drag of the colour picker, or a run of + presses, is one step to undo.
    const now = Date.now();
    if (!key || key !== last.current.key || now - last.current.at > 700) setPast((p) => [...p.slice(-99), changes]);
    last.current = { key, at: now };
    setFuture([]);
    setChanges(next);
    setCopied(false);
  }, [changes]);

  const undo = useCallback(() => {
    if (!past.length) return;
    setFuture((f) => [changes, ...f]);
    setChanges(past[past.length - 1]);
    setPast(past.slice(0, -1));
  }, [past, changes]);
  const redo = useCallback(() => {
    if (!future.length) return;
    setPast((p) => [...p, changes]);
    setChanges(future[0]);
    setFuture(future.slice(1));
  }, [future, changes]);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (e.key === "Escape" && !(e.target instanceof HTMLInputElement)) setPicked(null);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [undo, redo]);

  const el = picked?.el ?? null;
  const alikeAt = el ? alikeSelector(el) : "";
  const count = doc && el ? doc.querySelectorAll(alikeAt).length : 0;
  const shared = useMemo(() => (doc && tick ? sharedValues(doc) : []), [doc, tick]);

  // Padding is set a side at a time, so several properties can change in one go.
  const batch = useRef<Change[] | null>(null);
  const record = (change: Change) => {
    const base = batch.current ?? changes;
    batch.current = withChange(base, change);
    queueMicrotask(() => {
      if (batch.current) commit(batch.current, keyOf(change));
      batch.current = null;
    });
  };

  const setElement = (prop: string, to: string) => {
    if (!el || !picked) return;
    const base = {
      device, mode: isColour(prop) ? mode : null, path: alike ? null : path,
      selector: alike ? alikeAt : picked.place, prop,
    } as const;
    const from = getComputedStyle(el).getPropertyValue(prop) || "not set";
    record({ ...base, label: nameOf(el), from, to, variable: variableFor(el, prop), madeOn: path });
  };

  const setShared = (name: string, to: string) => {
    const from = shared.find((s) => s.name === name)?.value ?? "";
    record({ device, mode: isColour(name) ? mode : null, path: null, selector: null, label: name, prop: name, from, to, variable: null, madeOn: path });
  };

  const copy = async () => {
    const text = toText(changes, samples?.screens ?? []);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      window.prompt("Copy these changes", text);
    }
  };

  const trail: Element[] = [];
  for (let at = el; at && at.tagName !== "HTML"; at = at.parentElement) trail.unshift(at);

  if (failed) return <p className={css.message}>The sample data didn’t load. Reload the page to try again.</p>;

  return (
    <main className={css.shell}>
      <p className={css.small}>The component interactor needs a laptop screen.</p>
      <section className={css.left} aria-label="Page">
        <header className={css.bar}>
          <select aria-label="Page" value={samples?.screens.indexOf(screen!) ?? -1} onChange={(e) => samples && open(samples.screens[+e.target.value])}>
            {screen && !samples?.screens.includes(screen) && <option value={-1}>{screen.path}</option>}
            {[...new Set(samples?.screens.map((s) => s.group))].map((g) => (
              <optgroup key={g} label={g}>
                {samples?.screens.map((s, i) => s.group === g && <option key={i} value={i}>{s.name}</option>)}
              </optgroup>
            ))}
          </select>
          <div className={css.pick} role="group" aria-label="Device">
            <button type="button" aria-pressed={device === "laptop"} onClick={() => { setSize("Laptop"); setColumns((c) => ({ ...c, count: 12, margin: 10 })); }}>Web</button>
            <button type="button" aria-pressed={device === "phone"} onClick={() => { setSize("Phone"); setColumns((c) => ({ ...c, count: 4, margin: 16 })); }}>Mobile</button>
          </div>
          <select aria-label="Screen size" value={size} onChange={(e) => setSize(e.target.value as Size)}>
            {Object.entries(SIZES).map(([name, [w, h]]) => <option key={name} value={name}>{name} {w} × {h}</option>)}
          </select>
          <div className={css.pick} role="group" aria-label="Theme">
            <button type="button" aria-pressed={mode === "light"} onClick={() => show("light")}>Light</button>
            <button type="button" aria-pressed={mode === "dark"} onClick={() => show("dark")}>Dark</button>
          </div>
          <div className={css.pick} role="group" aria-label="What a click does">
            <button type="button" aria-pressed={inspecting} onClick={() => setInspecting(true)} title="A click selects an element">Inspect</button>
            <button type="button" aria-pressed={!inspecting} onClick={() => setInspecting(false)} title="The page works as normal">Use page</button>
          </div>
          <div className={css.ticks} role="group" aria-label="Show on the page">
            {([["columns", "Columns"], ["rows", "Grid lines"], ["grids", "Page blocks"], ["text", "Text sizes"]] as const).map(([key, text]) => (
              <label key={key} className={css.check}><input type="checkbox" checked={overlays[key]} onChange={(e) => setOverlays({ ...overlays, [key]: e.target.checked })} /> {text}</label>
            ))}
          </div>
          <select aria-label="Zoom" value={zoom} onChange={(e) => setZoom(+e.target.value)}>
            <option value={0}>Fit</option>
            {[.5, .75, 1, 1.5].map((z) => <option key={z} value={z}>{z * 100}%</option>)}
          </select>
        </header>
        {screen
          ? <Stage key={opened.count} frame={frame} src={opened.src} width={width} height={height} zoom={zoom} inspecting={inspecting} overlays={overlays}
              columns={columns} doc={doc} selected={el} tick={tick} onLoad={loaded}
              onSelect={(next) => { setPicked(next && { el: next, place: placeSelector(next) }); setTab("element"); }} />
          : <p className={css.message}>Loading pages…</p>}
      </section>

      <aside className={css.right}>
        <section className={css.controls} aria-label="Controls">
          <div className={css.tabs} role="tablist">
            <button type="button" role="tab" aria-selected={tab === "element"} onClick={() => setTab("element")}>Element</button>
            <button type="button" role="tab" aria-selected={tab === "shared"} onClick={() => setTab("shared")}>Shared values</button>
          </div>
          <div className={css.scroll} key={tab + (picked?.place ?? "")}>
            {tab === "shared" && <><p className={css.note}>These are the CSS variables. A change here shows on every page.</p><SharedControls shared={shared} set={setShared} /></>}
            {tab === "element" && el && (
              <>
                <div className={css.head}>
                  <h2>{nameOf(el)}</h2>
                  <nav className={css.trail} aria-label="Outer elements">
                    {trail.slice(-5).map((t, i, list) => (
                      <button key={i} type="button" aria-current={i === list.length - 1} onClick={() => setPicked({ el: t, place: placeSelector(t) })}>{t.tagName.toLowerCase()}</button>
                    ))}
                  </nav>
                  <div className={css.pick} role="group" aria-label="What to change">
                    <button type="button" aria-pressed={!alike} onClick={() => setAlike(false)}>Only this</button>
                    <button type="button" aria-pressed={alike} onClick={() => setAlike(true)} title="Also on other pages">All like this ({count})</button>
                  </div>
                </div>
                <ElementControls el={el} shared={shared} set={setElement} />
              </>
            )}
            {tab === "element" && !el && (
              <>
                <p className={css.note}>Click anything on the page to change it. Hold Alt and point at something else to measure the space between them.</p>
                <div className={css.head}><h2>Columns and grid lines</h2></div>
                <div className={css.pair}>
                  <Stepper label="Columns" value={String(columns.count)} unit="" min={1} onChange={(v) => setColumns({ ...columns, count: Math.min(24, Math.max(1, Math.round(+v) || 1)) })} />
                  <Stepper label="Gutter" value={`${columns.gutter}px`} min={0} onChange={(v) => setColumns({ ...columns, gutter: parseFloat(v) || 0 })} />
                  <Stepper label="Page edge" value={`${columns.margin}px`} min={0} onChange={(v) => setColumns({ ...columns, margin: parseFloat(v) || 0 })} />
                  <Stepper label="Row height" value={`${columns.rowHeight}px`} min={4} onChange={(v) => setColumns({ ...columns, rowHeight: Math.max(4, parseFloat(v) || 4) })} />
                  <Stepper label="Row gap" value={`${columns.rowGap}px`} min={0} onChange={(v) => setColumns({ ...columns, rowGap: Math.max(0, parseFloat(v) || 0) })} />
                </div>
                <p className={css.note}>Columns run down the page and grid lines run across it. They are only rulers and don’t change the page.</p>
                <p className={css.note}>Page blocks shows the columns and rows the page is built on, with their widths and heights. Text sizes shows each size in pixels, and the font when it isn’t DM Sans.</p>
              </>
            )}
          </div>
        </section>

        <section className={css.changes} aria-label="Changes">
          <header>
            <h2>Changes <small>{changes.length}</small></h2>
            <button type="button" onClick={undo} disabled={!past.length}>Undo</button>
            <button type="button" onClick={redo} disabled={!future.length}>Redo</button>
            <button type="button" onClick={() => commit([])} disabled={!changes.length}>Clear</button>
          </header>
          <ol className={css.scroll}>
            {!changes.length && <li className={css.note}>Nothing changed yet.</li>}
            {changes.toReversed().map((c) => (
              <li key={keyOf(c)} data-elsewhere={c.path !== null && c.path !== path}>
                <b>{c.selector ? c.label : "Shared value"}</b>
                <code>{c.prop}: <s>{c.from}</s> → {c.to}</code>
                <small>{[c.device === "laptop" ? "Web" : "Mobile", c.mode, c.path === null ? "every page" : samples?.screens.find((s) => s.path === c.path)?.name ?? c.path].filter(Boolean).join(" · ")}</small>
                <button type="button" aria-label={`Remove ${c.prop} change`} onClick={() => commit(changes.filter((x) => x !== c))}>×</button>
              </li>
            ))}
          </ol>
          <button type="button" className={css.copy} onClick={() => void copy()} disabled={!changes.length}>{copied ? "Copied" : "Copy changes"}</button>
        </section>
      </aside>
    </main>
  );
}
