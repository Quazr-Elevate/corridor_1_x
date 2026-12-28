"use client";

import { usePageTitle } from "@/components/providers/BrowserAppearance";

import Link from "next/link";
import { motion } from "framer-motion";
import { press, PressLink } from "@/components/motion/Press";
import { Icon } from "@/components/ui/Icon";
import { PublicShell } from "./PublicShell";
import s from "./Public.module.css";

export function Recovery({ retry, digest }: { retry?: () => void; digest?: string }) {
  usePageTitle(retry ? "Page unavailable" : "Page not found");
  return (
    <PublicShell>
      <main className={s.hero}>
        <div className={s.copy}>
          <p className={s.kicker}><Icon name="radar" /> {retry ? "Connection interrupted" : "404 · Page not found"}</p>
          <h1>{retry ? <>We lost the<br />signal.</> : <>Off the<br />corridor.</>}</h1>
          <p>{retry
            ? "This page couldn’t load. Try again or return home to choose another page."
            : "This link may be out of date. Return home or explore the latest listings."}</p>
          <div className={s.actions}>
            {retry ? (
              <motion.button {...press} onClick={retry} className={s.primary}><Icon name="refresh" /> Try again</motion.button>
            ) : (
              <PressLink {...press} href="/products" className={s.primary}>Browse market</PressLink>
            )}
            <PressLink {...press} href="/" className={s.secondary}>Back home</PressLink>
          </div>
          <div className={s.help}>
            {retry ? digest && <span>Reference · {digest}</span> : <Link href="/dashboard">Go to my dashboard →</Link>}
          </div>
        </div>
      </main>
    </PublicShell>
  );
}
