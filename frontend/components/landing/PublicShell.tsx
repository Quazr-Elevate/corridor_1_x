"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Appearance, Brand } from "@/components/auth/TraderAuth";
import { press, PressLink } from "@/components/motion/Press";
import { useTraderTheme } from "@/lib/useTraderTheme";
import s from "./Public.module.css";

export function PublicShell({ children, home = false }: { children: ReactNode; home?: boolean }) {
  const [dark, setDark] = useTraderTheme();
  return (
    <div className={s.shell} data-surface={dark ? "tower" : "trader"}>
      <header>
        <Link href="/" className={s.brand}><Brand /></Link>
        {!home && <Link className={s.market} href="/products">Market</Link>}
        <Appearance dark={dark} setDark={setDark} className={s.appearance} />
        <PressLink {...press} href="/login" className={s.signin}>Sign in</PressLink>
      </header>
      {children}
      <footer>
        <span>© {new Date().getFullYear()} Corridor One X</span>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
      </footer>
    </div>
  );
}
