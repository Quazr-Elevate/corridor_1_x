"use client";

import { marketReturnPath } from "@/lib/productFilters";

import { useRouter, useSearchParams } from "next/navigation";
import { TraderAuth, MarketLink, AuthPassword, AuthSubmit } from "@/components/auth/TraderAuth";
import { Suspense, useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api";
import { useResetEmail, useSignInTransition } from "@/components/auth/SignInTransition";
import { press, PressLink } from "@/components/motion/Press";
import { Input } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { useTraderTheme } from "@/lib/useTraderTheme";
import s from "@/components/auth/TraderAuth.module.css";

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

function Credentials({ dark }: { dark: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const market = marketReturnPath(params.get("next"));
  const begin = useSignInTransition();
  const reset = params.get("reset") === "1";
  const resetEmail = useResetEmail();
  const [recoveryEmail] = useState(resetEmail);
  const prefill = reset ? recoveryEmail : params.get("email") ?? "";
  const verified = params.get("verified") === "1";
  const busy = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [passwordKey, setPasswordKey] = useState(0);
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
        setPasswordKey((k) => k + 1);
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
          <AuthPassword
            key={passwordKey}
            id="password"
            name="password"
            label="Password"
            action={
              <PressLink {...press} href="/forgot-password" className={s.forgot}>
                Forgot password?
              </PressLink>
            }
            autoComplete="current-password"
            enterKeyHint="go"
            autoFocus={(!reset && !!prefill) || passwordKey > 0}
            required
            readOnly={submitting}
            placeholder="Enter your password"
            error={errors.password}
            onChange={() => setErrors(({ email }) => ({ email }))}
          />
        </div>
        {errors.message && (
          <p className={s.failure} role="alert">
            <Icon name="alert" />
            {errors.message}
          </p>
        )}
        <AuthSubmit busy={submitting}>{submitting ? "Signing in…" : "Sign in"}</AuthSubmit>
      </form>
      <MarketLink mobile />
      <div className={s.signup}>
        New to Corridor?{" "}
        <PressLink {...press} href={market ? "/signup?next=" + encodeURIComponent(market) : "/signup"}>
          Register your company
        </PressLink>
      </div>
    </>
  );
}

export default function LoginPage() {
  const [dark] = useTraderTheme();
  return (
    <TraderAuth
      helpContent={
        <>
          <h3>Which email should I use?</h3>
          <p>Use the work email you registered with your company.</p>
          <h3>How many devices can I use?</h3>
          <p>
            You can stay signed in on up to five devices. Signing in on a sixth ends your oldest active
            session.
          </p>
          <PressLink {...press} href="/forgot-password">
            Forgot password? <Icon name="arrow-right" />
          </PressLink>
        </>
      }
    >
      <h1>Welcome back</h1>
      <p>Sign in to your trader account.</p>
      <Suspense fallback={<div className={s.placeholder} aria-label="Loading sign in" />}>
        <Credentials dark={dark} />
      </Suspense>
    </TraderAuth>
  );
}
