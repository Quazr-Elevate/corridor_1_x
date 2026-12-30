"use client";

import { signupPolicies } from "@/lib/signupPolicies";
import { motion } from "framer-motion";
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { press, PressButton, PressLink } from "@/components/motion/Press";
import { Input, type InputProps } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { useTraderTheme } from "@/lib/useTraderTheme";
import s from "./TraderAuth.module.css";

export function Brand() {
  return <span className={s.brand} role="img" aria-label="Corridor One X" />;
}

function ThemeIcon({ sun }: { sun: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {sun ? (
        <>
          <circle cx="12" cy="12" r="4.5" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
        </>
      ) : (
        <path d="M21 14A9.2 9.2 0 0 1 10 3 9.2 9.2 0 1 0 21 14Z" />
      )}
    </svg>
  );
}

export function Appearance({
  dark,
  setDark,
  className,
}: {
  dark: boolean;
  setDark: (dark: boolean) => void;
  className: string;
}) {
  return (
    <div className={className} role="group" aria-label="Appearance">
      <motion.button
        {...press}
        type="button"
        onClick={() => setDark(false)}
        aria-label="Daybreak"
        aria-pressed={!dark}
      >
        <ThemeIcon sun />
      </motion.button>
      <motion.button
        {...press}
        type="button"
        onClick={() => setDark(true)}
        aria-label="Night Passage"
        aria-pressed={dark}
      >
        <ThemeIcon sun={false} />
      </motion.button>
    </div>
  );
}

function Harbour() {
  return (
    <aside className={s.harbour} aria-label="Mundra, India to Jebel Ali, United Arab Emirates">
      <div className={s.day} />
      <div className={s.night} />
      <div className={s.route} aria-hidden="true">
        <div>
          <strong>Mundra</strong>
          <small>India</small>
        </div>
        <div className={s.lane}>
          <span>
            <Icon name="ship" size={25} />
          </span>
        </div>
        <div>
          <strong>Jebel Ali</strong>
          <small>UAE</small>
        </div>
      </div>
    </aside>
  );
}

const wideLayout = "(min-width: 900px)";

function subscribeLayout(update: () => void) {
  const media = window.matchMedia(wideLayout);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

export function TraderAuth({
  children,
  helpContent,
  step,
  recovery = false,
}: {
  children: ReactNode;
  helpContent: ReactNode;
  step?: number;
  recovery?: boolean;
}) {
  const [dark, setDark] = useTraderTheme();
  const drawer = useSyncExternalStore(
    subscribeLayout,
    () => window.matchMedia(wideLayout).matches,
    () => false,
  );
  const [helpOpen, setHelpOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const multiStep = step !== undefined;
  const helpTitle = recovery ? "Recovery help" : multiStep ? "Registration help" : "Sign-in help";

  useLayoutEffect(() => {
    if (!helpOpen) return;
    const dialog = sheet.current;
    if (dialog) {
      dialog.showModal();
      return () => dialog.close();
    }
    closeButton.current?.focus({ preventScroll: true });
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") closeHelp();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [helpOpen, drawer]);

  function closeHelp() {
    sheet.current?.close();
    setHelpOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  const helpBody = (
    <section aria-labelledby="auth-help">
      <div>
        <h2 id="auth-help">{helpTitle}</h2>
        <motion.button
          {...press}
          ref={closeButton}
          type="button"
          className={s.round}
          onClick={closeHelp}
          aria-label="Close"
        >
          <Icon name="close" />
        </motion.button>
      </div>
      {helpContent}
    </section>
  );

  return (
    <div
      className={s.auth}
      data-dark={dark}
      data-step={step}
      data-recovery={recovery || undefined}
    >
      <header>
        <Brand />
        {multiStep ? (
          <PressLink {...press} href="/login">
            <Icon name="arrow-left" size={17} />
            Back to sign in
          </PressLink>
        ) : (
          <MarketLink />
        )}
        <motion.button
          {...press}
          type="button"
          className={s.round}
          onClick={() => setDark(!dark)}
          aria-label={dark ? "Switch to Daybreak" : "Switch to Night Passage"}
        >
          <ThemeIcon sun={dark} />
        </motion.button>
      </header>
      <Harbour />
      <main>
        <div className={s.content} inert={drawer && helpOpen}>
          <div className={s.identity}>
            <Brand />
            <Appearance dark={dark} setDark={setDark} className={s.modes} />
          </div>
          {children}
        </div>
        {drawer && (
          <div id="auth-drawer" className={s.drawer} inert={!helpOpen}>
            {helpBody}
          </div>
        )}
      </main>
      <footer>
        <motion.button
          {...press}
          type="button"
          ref={trigger}
          onClick={() => helpOpen ? closeHelp() : setHelpOpen(true)}
          aria-haspopup={drawer ? undefined : "dialog"}
          aria-controls={drawer ? "auth-drawer" : undefined}
          aria-expanded={drawer ? helpOpen : undefined}
        >
          <Icon name="info" size={17} />
          {helpTitle}
        </motion.button>
        {(multiStep || recovery) && <PressLink {...press} href="/products">Market</PressLink>}
        <PressLink {...press} href={signupPolicies.privacy}>
          Privacy
        </PressLink>
        <PressLink {...press} href={signupPolicies.terms}>
          Terms
        </PressLink>
      </footer>
      {!drawer && (
        <dialog
          ref={sheet}
          aria-labelledby="auth-help"
          onCancel={closeHelp}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeHelp();
          }}
        >
          {helpBody}
        </dialog>
      )}
    </div>
  );
}

export function MarketLink({ mobile = false }: { mobile?: boolean }) {
  return (
    <PressLink {...press} href="/products" className={mobile ? s.market : undefined}>
      Browse the market <Icon name="arrow-up-right" size={17} />
    </PressLink>
  );
}

export function AuthSubmit({
  busy,
  disabled,
  children,
}: {
  busy: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <PressButton
      {...press}
      type="submit"
      size="lg"
      block
      disabled={disabled}
      loading={busy}
      iconRight="arrow-right"
      className={s.submit}
    >
      {children}
    </PressButton>
  );
}

export function AuthPassword(props: Omit<InputProps, "type" | "trailing" | "leading">) {
  const [revealed, setRevealed] = useState(false);
  const label = props.name === "confirmPassword" ? "confirmed password"
    : typeof props.label === "string" ? props.label.toLowerCase() : "password";
  return (
    <Input
      {...props}
      className={s.field}
      type={revealed ? "text" : "password"}
      autoCapitalize="none"
      spellCheck={false}
      leading={<Icon name="lock" />}
      trailing={
        <motion.button
          {...press}
          type="button"
          className={s.reveal}
          aria-pressed={revealed}
          aria-label={revealed ? "Hide " + label : "Show " + label}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => setRevealed(!revealed)}
        >
          <Icon name={revealed ? "eye-off" : "eye"} size={21} />
        </motion.button>
      }
    />
  );
}
