"use client";

import { motion } from "framer-motion";
import { useRef, type ReactNode } from "react";
import { Appearance, Brand } from "@/components/auth/TraderAuth";
import { press, PressLink } from "@/components/motion/Press";
import { Icon } from "@/components/ui/Icon";
import { useStaffTheme } from "@/lib/useTraderTheme";
import s from "./bridge.module.css";

// Decorative contacts on the static chart. Each pulse follows the ten-second sweep.
const echoes = [
  [33.72, 30.6, -2.22],
  [65.56, 38.69, -9.61],
  [31.46, 77.48, -5.17],
  [74.9, 52.18, -8.47],
  [59.76, 86.43, -6.53],
  [67.54, 70.18, -7.25],
  [39.07, 14.24, -1.58],
];

function Radar() {
  return (
    <div className={s.navscreen} aria-hidden="true">
      <div className={s.scope}>
        <div className={s.sweep} />
        <div className={s.echoes}>
          {echoes.map(([left, top, delay]) => (
            <b
              key={left}
              style={{
                left: left + "%",
                top: top + "%",
                animationDelay: delay + "s",
              }}
            />
          ))}
        </div>
        <svg className={s.vessel} viewBox="0 0 36 36">
          <path
            d="M18 3 28 30 18 25 8 30Z"
            stroke="white"
            strokeLinejoin="round"
            strokeWidth="1.5"
            fill="#d4ed5c"
          />
        </svg>
      </div>
      <div className={s.voyage}>
        Mundra
        <i />
        Jebel Ali
      </div>
    </div>
  );
}

export function TraderLink() {
  return (
    <PressLink {...press} className={s.trader} href="/login">
      <Icon name="arrow-left" size={17} />
      Trader sign-in
    </PressLink>
  );
}

export function Bridge({
  children,
  setup,
}: {
  children: ReactNode;
  setup: boolean;
}) {
  const [dark, setDark] = useStaffTheme();
  const help = useRef<HTMLDialogElement>(null);
  return (
    <div className={s.shell} data-dark={dark} data-setup={setup}>
      <div className={s.bridge} aria-hidden="true">
        <div className={s.day} />
        <div className={s.night} />
      </div>
      <div className={s.mount} aria-hidden="true" />
      <motion.div
        className={s.instrument}
        layout="position"
        layoutDependency={setup}
        transition={{ layout: { duration: 0.42, ease: [0.16, 1, 0.3, 1] } }}
      >
        <div className={s.screws} aria-hidden="true">
          <b />
          <b />
          <b />
          <b />
        </div>
        <div className={s.glass}>
          <header className={s.row}>
            <Brand />
            <TraderLink />
            <Appearance dark={dark} setDark={setDark} className={s.modes} />
          </header>
          <div className={s.console}>
            <Radar />
            <main>{children}</main>
          </div>
          <footer>
            <motion.button
              {...press}
              type="button"
              aria-haspopup="dialog"
              onClick={() => help.current?.showModal()}
            >
              <Icon name="info" size={16} /> Sign-in help
            </motion.button>
            <PressLink {...press} href="/privacy">
              Privacy
            </PressLink>
            <PressLink {...press} href="/terms">
              Terms
            </PressLink>
          </footer>
        </div>
        <div className={s.edge} aria-hidden="true">
          <span />
          <b />
          <span />
        </div>
      </motion.div>
      <dialog
        ref={help}
        data-placement="bottom"
        aria-labelledby="staff-help"
        onClick={(e) => {
          if (e.target === help.current) help.current.close();
        }}
      >
        <section>
          <div>
            <h2 id="staff-help">Sign-in help</h2>
            <motion.button
              {...press}
              type="button"
              aria-label="Close"
              onClick={() => help.current?.close()}
            >
              <Icon name="close" />
            </motion.button>
          </div>
          <p>
            Use the work email assigned to your Corridor staff account. On your
            first visit, replace your temporary password with a new one.
          </p>
          <p>
            If you forgot your password or your account is locked, contact your
            Corridor administrator.
          </p>
          <p>
            Only one device can be signed in at a time. Sessions end after 30
            minutes of inactivity or 8 hours in total.
          </p>
          <TraderLink />
        </section>
      </dialog>
    </div>
  );
}
