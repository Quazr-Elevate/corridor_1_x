"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { Suspense, useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api";
import { useSignInTransition } from "@/components/auth/SignInTransition";
import { press, PressButton, PressLink } from "@/components/motion/Press";
import { Input } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { useTraderTheme } from "@/lib/useTraderTheme";
import s from "./login.module.css";

function safeNext(raw: string | null) {
  if (!raw?.startsWith("/") || raw.startsWith("//") || /[\\\x00-\x1f]/.test(raw)) return "/dashboard";
  const path = new URL(raw, window.location.origin).pathname;
  if (path.startsWith("//") || /^\/login\/*$/i.test(path)) return "/dashboard";
  return raw;
}

function loginError(err: unknown) {
  if (err instanceof ApiError) {
    if (err.status === 401) return "That email and password don’t match.";
    if (err.status === 429) return "Too many attempts. Wait a minute, then try again.";
    return err.message;
  }
  return "We couldn’t connect. Check your connection and try again.";
}

function Brand() {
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

function Credentials({ dark }: { dark: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const begin = useSignInTransition();
  const prefill = params.get("email") ?? "";
  const reset = params.get("reset") === "1";
  const verified = params.get("verified") === "1";
  const busy = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; message?: string }>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const email = form.elements.namedItem("email") as HTMLInputElement;
    const password = form.elements.namedItem("password") as HTMLInputElement;
    const emailError = !email.value.trim()
      ? "Enter your work email."
      : email.validity.typeMismatch
        ? "Enter a valid work email."
        : undefined;
    const passwordError = password.value ? undefined : "Enter your password.";
    setErrors({ email: emailError, password: passwordError });
    if (emailError || passwordError) {
      (emailError ? email : password).focus();
      return;
    }
    busy.current = true;
    setSubmitting(true);
    try {
      await api.login({ email: email.value.trim().toLowerCase(), password: password.value });
    } catch (err) {
      busy.current = false;
      setSubmitting(false);
      setErrors({ message: loginError(err) });
      if (err instanceof ApiError && err.status === 401) {
        password.value = "";
        setRevealed(false);
        password.focus();
      }
      return;
    }
    if (!form.isConnected) return;
    password.value = "";
    const destination = safeNext(params.get("next"));
    begin({ dark, destination });
    router.replace(destination);
  }

  return (
    <>
      {(reset || verified) && (
        <p className={s.success} role="status">
          <Icon name="check" />
          {reset ? "Password reset. Sign in with your new password." : "Email verified. Sign in to continue."}
        </p>
      )}
      <form onSubmit={submit} noValidate method="post" aria-busy={submitting}>
        <Input
          id="email"
          name="email"
          label="Work email"
          type="email"
          autoComplete="username"
          inputMode="email"
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              const field = event.currentTarget.form?.elements.namedItem("password");
              if (field instanceof HTMLInputElement && !field.value) {
                event.preventDefault();
                field.focus();
              }
            }
          }}
          enterKeyHint="next"
          autoCapitalize="none"
          spellCheck={false}
          required
          readOnly={submitting}
          defaultValue={prefill}
          placeholder="you@company.com"
          leading={<Icon name="mail" />}
          className={s.field}
          error={errors.email}
          onChange={() => setErrors(({ password }) => ({ password }))}
        />
        <div className={s.password}>
          <Input
            id="password"
            name="password"
            label="Password"
            type={revealed ? "text" : "password"}
            autoComplete="current-password"
            enterKeyHint="go"
            autoFocus={!!prefill}
            required
            readOnly={submitting}
            placeholder="Enter your password"
            leading={<Icon name="lock" />}
            className={s.field}
            error={errors.password}
            onChange={() => setErrors(({ email }) => ({ email }))}
            trailing={
              <motion.button
                {...press}
                type="button"
                className={s.reveal}
                aria-pressed={revealed}
                aria-label={revealed ? "Hide password" : "Show password"}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => setRevealed(!revealed)}
              >
                <Icon name={revealed ? "eye-off" : "eye"} size={21} />
              </motion.button>
            }
          />
          <PressLink {...press} href="/forgot-password" className={s.forgot}>
            Forgot password?
          </PressLink>
        </div>
        {errors.message && (
          <p className={s.failure} role="alert">
            <Icon name="alert" />
            {errors.message}
          </p>
        )}
        <PressButton
          {...press}
          type="submit"
          size="lg"
          block
          loading={submitting}
          iconRight="arrow-right"
          className={s.submit}
        >
          {submitting ? "Signing in…" : "Sign in"}
        </PressButton>
      </form>
    </>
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

export default function LoginPage() {
  const [dark, setDark] = useTraderTheme();
  const help = useRef<HTMLDialogElement>(null);
  const market = (
    <>
      Browse the market <Icon name="arrow-up-right" size={17} />
    </>
  );
  return (
    <div className={s.login} data-dark={dark}>
      <header>
        <Brand />
        <PressLink {...press} href="/products">
          {market}
        </PressLink>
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
        <div className={s.content}>
          <div className={s.identity}>
            <Brand />
            <div className={s.modes} role="group" aria-label="Appearance">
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
          </div>
          <h1>Welcome back</h1>
          <p>Sign in to your trader account.</p>
          <Suspense fallback={<div className={s.placeholder} aria-label="Loading sign in" />}>
            <Credentials dark={dark} />
          </Suspense>
          <PressLink {...press} href="/products" className={s.market}>
            {market}
          </PressLink>
          <div className={s.signup}>
            New to Corridor?{" "}
            <PressLink {...press} href="/signup">
              Register your company
            </PressLink>
          </div>
        </div>
      </main>
      <footer>
        <motion.button
          {...press}
          type="button"
          onClick={() => help.current?.showModal()}
          aria-haspopup="dialog"
        >
          <Icon name="info" size={17} />
          Sign-in help
        </motion.button>
        <PressLink {...press} href="/privacy">
          Privacy
        </PressLink>
        <PressLink {...press} href="/terms">
          Terms
        </PressLink>
      </footer>
      <dialog
        ref={help}
        aria-labelledby="signin-help"
        onClick={(e) => {
          if (e.target === help.current) help.current.close();
        }}
      >
        <section>
          <div>
            <h2 id="signin-help">Sign-in help</h2>
            <motion.button
              {...press}
              type="button"
              className={s.round}
              onClick={() => help.current?.close()}
              aria-label="Close"
            >
              <Icon name="close" />
            </motion.button>
          </div>
          <h3>Which email should I use?</h3>
          <p>Use the work email you registered with your company.</p>
          <h3>How many devices can I use?</h3>
          <p>
            You can stay signed in on up to five devices. Signing in on a sixth ends your oldest active session.
          </p>
          <PressLink {...press} href="/forgot-password">
            Forgot password? <Icon name="arrow-right" />
          </PressLink>
        </section>
      </dialog>
    </div>
  );
}
