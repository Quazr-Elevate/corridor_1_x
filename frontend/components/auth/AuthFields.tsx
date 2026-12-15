"use client";

import { motion } from "framer-motion";
import { useEffect, useState, type KeyboardEvent, type RefObject } from "react";
import { press } from "@/components/motion/Press";
import s from "./AuthFields.module.css";

export const RESEND_COOLDOWN_S = 60;
export const CODE_LENGTH = 6;
const PASSWORD_MIN = 8;
const PASSWORD_MAX_BYTES = 72;

export function passwordError(value: string) {
  if (Array.from(value).length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (new TextEncoder().encode(value).length > PASSWORD_MAX_BYTES) return "That password is too long.";
}

export function nextField(event: KeyboardEvent<HTMLInputElement>, selector: string) {
  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
  const next = event.currentTarget.form?.querySelector<HTMLElement>(selector);
  if (!next) return;
  event.preventDefault();
  next.focus();
}

// Recalculate deadlines when a trader returns from their mail app.
export function useCodeClock(expiresAt: number, resendAt: number) {
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    const update = () => setClock(Date.now());
    const timer = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const cooldown = Math.max(0, Math.ceil((resendAt - clock) / 1000));
  const remaining = Math.ceil((expiresAt - clock) / 1000);
  return { cooldown, remaining, expired: remaining <= 0, setClock };
}

export function VerificationCode({
  inputRef,
  code,
  onChange,
  error,
  pending,
  resending,
  resend,
  cooldown,
  remaining,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  code: string;
  onChange: (digits: string) => void;
  error?: string;
  pending: boolean;
  resending: boolean;
  resend: () => void;
  cooldown: number;
  remaining: number;
}) {
  const [cursor, setCursor] = useState(0);
  const expired = remaining <= 0;
  function onCodeChange(raw: string) {
    // Handles typing and pasting ("123 456", "123-456" …) alike.
    const digits = raw.replace(/\D/g, "").slice(0, CODE_LENGTH);
    setCursor(digits.length);
    onChange(digits);
  }

  return (
    <>
      <label className={s.codeLabel} htmlFor="code">
        Verification code
      </label>
      <div className={s.digits}>
        <input
          ref={inputRef}
          type="text"
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={CODE_LENGTH + 4}
          required
          readOnly={pending}
          value={code}
          aria-invalid={!!error}
          aria-describedby="code-error expiry"
          onChange={(e) => onCodeChange(e.target.value)}
          onClick={(event) => {
            // The single autofill input covers all six positions. Tapping a digit selects it for correction.
            const input = event.currentTarget;
            const bounds = input.getBoundingClientRect();
            const slot = Math.floor(((event.clientX - bounds.left) * CODE_LENGTH) / bounds.width);
            const index = Math.max(0, Math.min(slot, code.length, CODE_LENGTH - 1));
            input.setSelectionRange(index, Math.min(index + 1, code.length));
          }}
          onSelect={(e) => setCursor(e.currentTarget.selectionStart ?? code.length)}
          onPaste={(e) => {
            if (!pending) {
              e.preventDefault();
              onCodeChange(e.clipboardData.getData("text"));
            }
          }}
        />
        {Array.from({ length: CODE_LENGTH }, (_, i) => (
          <span
            key={i}
            aria-hidden="true"
            className={i === Math.min(cursor, code.length, CODE_LENGTH - 1) ? s.here : undefined}
          >
            {code[i]}
          </span>
        ))}
      </div>
      <p role="alert" id="code-error" className={s.error}>
        {error}
      </p>
      <div className={s.resend}>
        <p id="expiry">
          {expired
            ? "Code expired"
            : remaining > 60
              ? "Expires in " + Math.ceil(remaining / 60) + " minutes"
              : "Expires in " + remaining + "s"}
        </p>
        <motion.button {...press} type="button" onClick={resend} disabled={pending || cooldown > 0}>
          {resending ? "Sending…" : cooldown > 0 ? "Resend in " + cooldown + "s" : "Resend code"}
        </motion.button>
      </div>
    </>
  );
}

export function PasswordMeter({ password }: { password: string }) {
  const length = Array.from(password).length;
  return (
    <div className={s.rules}>
      <div className={s.meter} aria-hidden="true">
        {[2, 4, 6, 8].map((n) => (
          <b key={n} className={length >= n ? s.lit : undefined} />
        ))}
      </div>
      <span id="password-min">
        {length >= PASSWORD_MIN
          ? "Minimum length met"
          : length === 0
            ? "8 characters minimum"
            : PASSWORD_MIN - length + " more character" + (length === PASSWORD_MIN - 1 ? "" : "s")}
      </span>
    </div>
  );
}
