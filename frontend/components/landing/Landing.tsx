"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { press, PressLink } from "@/components/motion/Press";
import { Icon } from "@/components/ui/Icon";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { PublicShell } from "./PublicShell";
import s from "./Public.module.css";

const CorridorMap = dynamic(() => import("@/components/art/CorridorMap").then(m => m.CorridorMap));
const categories = ["Rice", "Sugar", "Wheat", "Pulses", "Spices"];

function Guide() {
  const [dark] = useTraderTheme();
  return (
    <div className={s.guide}>
      <div>
        <h2 id="guide-title">How it works</h2>
        <ol>
          <li><b>Verify your business</b>Register as a buyer, a seller or both. Submit your documents for review.</li>
          <li><b>Find a match</b>List a commodity or request a quote. Compare offers using verified company codes.</li>
          <li><b>Agree on terms</b>Negotiate through the trade desk, sign your contract and track shipments and payments.</li>
        </ol>
        <PressLink {...press} href="/signup" className={s.primary}>Get verified <Icon name="arrow-right" /></PressLink>
      </div>
      <div className={s.map}><CorridorMap surface={dark ? "tower" : "trader"} title="India to UAE trade routes" /></div>
    </div>
  );
}

export function Landing({ counts }: { counts: Record<string, number> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const follow = () => {
      if (location.hash === "#how") dialog.current?.showModal();
      else dialog.current?.close();
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  return (
    <PublicShell home>
      <main className={s.home}>
        <section className={s.hero}>
          <div className={s.copy}>
            <p className={s.kicker}><Icon name="corridor" /> India to the UAE</p>
            <h1>Trade direct.<br />Settle certain.</h1>
            <p>Trade commodities with verified businesses. Manage quotes, contracts and shipments in one place.</p>
            <div className={s.actions}>
              <PressLink {...press} href="/signup" className={s.primary}>Get verified <Icon name="arrow-right" /></PressLink>
              <PressLink {...press} href="/products" className={s.secondary}>Browse market</PressLink>
            </div>
          </div>
          <motion.button {...press} className={s.route} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
            <span>Mundra</span><i><Icon name="ship" size={20} /></i><span>Jebel Ali</span>
            <b>How it works <Icon name="arrow-right" size={16} /></b>
          </motion.button>
        </section>
        <nav className={s.crops} aria-label="Browse by commodity">
          {categories.map(name => {
            const key = name.toLowerCase();
            const count = counts[key];
            return (
              <PressLink {...press} key={name} href={`/products?category=${name}`}>
                <i style={{ backgroundImage: `url(/media/gen/${key}-640.webp)` }} />
                <span>{name}<small>{count == null ? "Browse" : `${count} ${count === 1 ? "lot" : "lots"}`}</small></span>
                <Icon name="arrow-right" size={17} />
              </PressLink>
            );
          })}
        </nav>
      </main>
      <dialog ref={dialog} aria-labelledby="guide-title" className={s.dialog} onClose={() => {
        if (location.hash === "#how") history.replaceState(history.state, "", location.pathname + location.search);
      }}>
        <button aria-label="Close guide" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
        <Guide />
      </dialog>
    </PublicShell>
  );
}
