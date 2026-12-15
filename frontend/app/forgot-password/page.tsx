"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { preload } from "react-dom";
import { api, ApiError } from "@/lib/api";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { AuthPassword, AuthSubmit, TraderAuth } from "@/components/auth/TraderAuth";
import {
  CODE_LENGTH,
  RESEND_COOLDOWN_S,
  VerificationCode,
  PasswordMeter,
  nextField,
  passwordError,
  useCodeClock,
} from "@/components/auth/AuthFields";
import { useSignInTransition } from "@/components/auth/SignInTransition";
import { press, PressLink } from "@/components/motion/Press";
import { Input } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import auth from "@/components/auth/TraderAuth.module.css";
import s from "./recovery.module.css";

async function requestCode(email: string) {
  const { expiresInSec, devCode } = await api.forgotPassword(email);
  const now = Date.now();
  return {
    email,
    expiresAt: now + expiresInSec * 1000,
    resendAt: now + RESEND_COOLDOWN_S * 1000,
    devCode,
  };
}

type Sent = Awaited<ReturnType<typeof requestCode>>;

function message(error: unknown) {
  if (error instanceof ApiError) return error.message;
  return "We couldn’t connect. Check your connection and try again.";
}

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState<Sent | null>(null);
  const [email, setEmail] = useState("");
  const reduce = useReducedMotion();

  return (
    <TraderAuth
      recovery
      step={sent ? 1 : 0}
      helpContent={
        <>
          <h3>Where’s my code?</h3>
          <p>
            Check the work email you used to register, including your spam folder. If the address is
            incorrect, choose Change. You can request another code after one minute.
          </p>
          <h3>Which code should I use?</h3>
          <p>Use the most recent six-digit code. Keep it private, even if someone asks you for it.</p>
          <h3>What happens after I reset?</h3>
          <p>You’ll be signed out on every device. Sign in again with your new password.</p>
        </>
      }
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={sent ? "reset" : "request"}
          initial={reduce ? false : { opacity: 0, x: sent ? 10 : -10 }}
          animate={{ opacity: 1, x: 0, transition: { duration: reduce ? 0 : 0.35, ease: "easeOut" } }}
          exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.125 } }}
        >
          {sent ? (
            <Reset sent={sent} onChangeEmail={() => setSent(null)} />
          ) : (
            <Request email={email} onEmail={setEmail} onSent={setSent} />
          )}
        </motion.div>
      </AnimatePresence>
    </TraderAuth>
  );
}

function Request({
  email,
  onEmail,
  onSent,
}: {
  email: string;
  onEmail: (email: string) => void;
  onSent: (sent: Sent) => void;
}) {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const field = event.currentTarget.elements.namedItem("email") as HTMLInputElement;
    const address = field.value.trim().toLowerCase();
    if (!address || field.validity.typeMismatch) {
      setError("Enter a valid work email.");
      field.focus();
      return;
    }
    onEmail(address);
    setError(undefined);
    setBusy(true);
    try {
      onSent(await requestCode(address));
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  return (
    <form className={s.request} method="post" onSubmit={submit} noValidate aria-busy={busy}>
      <div className={s.lock} aria-hidden="true" />
      <h1>Forgot your password?</h1>
      <p className={s.lead}>Enter your work email to request a 6-digit code.</p>
      <Input
        id="email"
        label="Work email"
        name="email"
        type="email"
        autoComplete="username"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        required
        autoFocus={!!email}
        readOnly={busy}
        error={error}
        value={email}
        onChange={(e) => {
          onEmail(e.target.value);
          setError(undefined);
        }}
        placeholder="you@company.com"
        className={auth.field}
        leading={<Icon name="mail" />}
      />
      <AuthSubmit busy={busy}>{busy ? "Requesting code…" : "Send code"}</AuthSubmit>
      <div className={s.back}>
        <PressLink {...press} href="/login">
          <Icon name="arrow-left" size={17} />
          Back to sign in
        </PressLink>
      </div>
    </form>
  );
}

type Errors = Partial<Record<"code" | "password" | "confirm" | "form", string>>;

function Reset({ sent, onChangeEmail }: { sent: Sent; onChangeEmail: () => void }) {
  preload("/media/recovery/unlock.webp", { as: "image" });
  const router = useRouter();
  const begin = useSignInTransition();
  const [dark] = useTraderTheme();
  const [delivery, setDelivery] = useState(sent);
  const { email, expiresAt, resendAt, devCode } = delivery;
  const { cooldown, remaining, expired, setClock } = useCodeClock(expiresAt, resendAt);
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [action, setAction] = useState<"reset" | "resend" | null>(null);
  const pending = !!action;

  async function resend() {
    if (pending || Date.now() < resendAt) return;
    setAction("resend");
    setErrors({});
    try {
      const next = await requestCode(email);
      setDelivery(next);
      setCode("");
      input.current?.focus();
    } catch (err) {
      setErrors({ form: message(err) });
    } finally {
      setClock(Date.now());
      setAction(null);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || Date.now() >= expiresAt) return;
    const form = event.currentTarget;
    const issues: Errors = {};
    if (code.length !== CODE_LENGTH) issues.code = "Enter all six digits.";
    const problem = passwordError(password);
    if (problem) issues.password = problem;
    else if (confirm !== password) issues.confirm = "The passwords don’t match.";
    setErrors(issues);
    if (issues.code || issues.password || issues.confirm) {
      const first = issues.code ? "code" : issues.password ? "password" : "confirmPassword";
      form.querySelector<HTMLInputElement>(`[name=${first}]`)?.focus();
      return;
    }

    setAction("reset");
    try {
      await api.resetPassword({ email, code, newPassword: password });
    } catch (err) {
      setAction(null);
      if (err instanceof ApiError && err.status === 400) {
        setErrors({ code: err.message });
        input.current?.select();
      } else {
        setErrors({ form: message(err) });
      }
      return;
    }
    if (!form.isConnected) return;
    setPassword("");
    setConfirm("");
    setCode("");
    const destination = "/login?reset=1";
    begin({ dark, from: "/forgot-password", destination, email });
    router.replace(destination);
  }

  return (
    <form method="post" className={s.reset} noValidate onSubmit={submit} aria-busy={pending}>
      <h1>Reset your password</h1>
      <p className={s.lead}>If an account exists, we’ll send a code to</p>
      <div className={s.address}>
        <strong>{email}</strong>
        <motion.button
          {...press}
          type="button"
          disabled={pending}
          onClick={onChangeEmail}
          aria-label="Change email"
        >
          Change
        </motion.button>
      </div>
      <VerificationCode
        inputRef={input}
        code={code}
        pending={pending}
        cooldown={cooldown}
        remaining={remaining}
        resending={action === "resend"}
        resend={resend}
        error={expired ? "This code has expired. Request a new one." : errors.code}
        onChange={(digits) => {
          setCode(digits);
          setErrors({ ...errors, code: undefined, form: undefined });
          if (digits.length === CODE_LENGTH && !expired) {
            input.current?.form?.querySelector<HTMLInputElement>("[name=password]")?.focus();
          }
        }}
      />
      <div className={s.status} role="status">
        {delivery !== sent && "If another code arrives, use the latest one."}
        {devCode && (
          <>
            {" "}
            Debug verification code <strong>{devCode}</strong>
          </>
        )}
      </div>
      <AuthPassword
        label="New password"
        name="password"
        autoComplete="new-password"
        placeholder="At least 8 characters"
        required
        readOnly={pending}
        value={password}
        error={errors.password}
        aria-describedby="password-min"
        enterKeyHint="next"
        onKeyDown={(e) => nextField(e, "[name=confirmPassword]")}
        onChange={(e) => {
          setPassword(e.target.value);
          setErrors({ code: errors.code });
        }}
      />
      <PasswordMeter password={password} />
      <AuthPassword
        label="Confirm new password"
        name="confirmPassword"
        autoComplete="new-password"
        placeholder="Repeat password"
        required
        readOnly={pending}
        value={confirm}
        error={errors.confirm}
        onChange={(e) => {
          setConfirm(e.target.value);
          setErrors({ ...errors, confirm: undefined, form: undefined });
        }}
      />
      <p className={s.devices}>
        <Icon name="shield" size={17} />
        This signs you out on all devices.
      </p>
      {errors.form && (
        <p className={auth.failure} role="alert">
          {errors.form}
        </p>
      )}
      <AuthSubmit busy={action === "reset"} disabled={expired || action === "resend"}>
        {action === "reset" ? "Resetting password…" : "Reset password"}
      </AuthSubmit>
    </form>
  );
}
