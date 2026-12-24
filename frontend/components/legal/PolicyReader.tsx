"use client";

import { Children, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import s from "./PolicyReader.module.css";

type Props = {
  title: string;
  updated: string;
  subtitle: string;
  contact: string;
  media: "portDay" | "warehouse";
  titles: string[];
  children: ReactNode;
};

export function PolicyReader({ title, updated, subtitle, media, contact, titles, children }: Props) {
  const [current, setCurrent] = useState(0);
  const article = useRef<HTMLElement>(null);
  const hash = (n: number) => "#section-" + n;

  useEffect(() => {
    function follow() {
      const index = titles.findIndex((_, i) => hash(i) === window.location.hash);
      setCurrent(index < 0 ? 0 : index);
      article.current?.scrollTo(0, 0);
    }
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [titles]);

  function go(index: number) {
    if (index >= 0 && index < titles.length) window.location.hash = hash(index);
  }

  return (
    <main className={s.reader}>
      <aside>
        <div className={s.cover} data-photo={media}>
          <h1>{title}</h1>
          <p>Updated {updated}</p>
        </div>
        <nav aria-label="Contents">
          {titles.map((label, i) => (
            <a key={label} href={hash(i)} aria-current={current === i ? "location" : undefined}>{label}</a>
          ))}
        </nav>
        <select aria-label="Contents" value={current} onChange={e => go(Number(e.target.value))}>
          {titles.map((label, i) => <option key={label} value={i}>{label}</option>)}
        </select>
        <div className={s.tools}>
          <a href={"mailto:" + contact} aria-label={"Email " + contact} title={contact}>
            <Icon name="mail" /><span>Email</span>
          </a>
          <button onClick={() => window.print()} aria-label="Print full document" title="Print full document">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM16 11.5h2" />
            </svg>
            <span>Print</span>
          </button>
        </div>
      </aside>
      <div className={s.body}>
        <article tabIndex={0} ref={article} aria-label={titles[current]}>
          {Children.map(children, (section, i) => (
            <div className={s.page} hidden={current !== i}>
              {i === 0 && <h2>{subtitle}</h2>}
              {section}
            </div>
          ))}
        </article>
        <div className={s.controls}>
          <button onClick={() => go(current - 1)} disabled={!current}><Icon name="arrow-left" /> Previous</button>
          <span aria-live="polite">{current + 1} / {titles.length}<span className="sr-only"> · {titles[current]}</span></span>
          <button onClick={() => go(current + 1)} disabled={current === titles.length - 1}>Next <Icon name="arrow-right" /></button>
        </div>
      </div>
    </main>
  );
}
