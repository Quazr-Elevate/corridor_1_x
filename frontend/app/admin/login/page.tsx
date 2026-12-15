"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { adminApi, errorStatus } from "@/lib/adminApi";
import { useSignInTransition } from "@/components/auth/SignInTransition";
import { AuthPassword, AuthSubmit } from "@/components/auth/TraderAuth";
import auth from "@/components/auth/TraderAuth.module.css";
import { press } from "@/components/motion/Press";
import { Input } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Bridge, TraderLink } from "./Bridge";
import s from "./bridge.module.css";

const minimum = 12;

function message(err: unknown) {
  switch (errorStatus(err)) {
    case 401:
      return "The email or password is incorrect. Please try again.";
    case 403:
      return "Control Tower is unavailable on this network. Connect to an approved network.";
    case 423:
      return err instanceof Error
        ? err.message
        : "Account locked. Contact your administrator.";
    case 429:
      return "Too many attempts. Please wait before trying again.";
    default:
      return "We couldn’t connect. Check your connection and try again.";
  }
}

function PasswordGuide({ password }: { password: string }) {
  const length = Array.from(password).length;
  const left = minimum - length;
  return (
    <div className={s.rules} id="password-rules">
      <div aria-hidden="true">
        {[3, 6, 9, 12].map((n) => (
          <b key={n} data-met={length >= n} />
        ))}
      </div>
      {length > 72
        ? "72 characters maximum"
        : left <= 0
          ? "Minimum length met"
          : !length
            ? "12 characters minimum"
            : left + " more character" + (left === 1 ? "" : "s")}
    </div>
  );
}

type Operation = "checking" | "login" | "save" | "logout" | null;
type Field =
  | "email"
  | "password"
  | "current-password"
  | "new-password"
  | "confirm-password";

export default function AdminLoginPage() {
  const router = useRouter();
  const begin = useSignInTransition();
  const [pending, setPending] = useState<Operation>("checking");
  const busy = useRef(false);
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState<Field>();
  const [setup, setSetup] = useState(false);
  const [email, setEmail] = useState("");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let active = true;
    adminApi
      .me()
      .then((me) => {
        if (!active) return;
        if (!me.mustChangePassword) return router.replace("/admin");
        setSetup(true);
        setPending(null);
      })
      .catch((err) => {
        if (!active) return;
        if (errorStatus(err) !== 401) setError(message(err));
        setPending(null);
      });
    return () => {
      active = false;
    };
  }, [router]);

  function reset() {
    setCurrent("");
    setNext("");
    setSetup(false);
    setInvalid(undefined);
    setError("");
  }

  async function switchAccount() {
    if (pending || busy.current) return;
    busy.current = true;
    setPending("logout");
    try {
      await adminApi.logout();
      reset();
      setEmail("");
    } catch {
      setError("Couldn’t sign out. Check your connection and try again.");
    } finally {
      setPending(null);
      busy.current = false;
    }
  }

  function reject(field: Field, reason: string) {
    setInvalid(field);
    setError(reason);
    form.current
      ?.querySelector<HTMLInputElement>('[name="' + field + '"]')
      ?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || busy.current) return;
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password") ?? "");
    if (setup) {
      if (!current)
        return reject("current-password", "Enter your temporary password.");
      const length = Array.from(next).length;
      if (length < minimum || length > 72)
        return reject("new-password", "Use 12 to 72 characters.");
      if (current === next)
        return reject("new-password", "Choose a different password.");
      if (next !== fields.get("confirm-password"))
        return reject("confirm-password", "The passwords don’t match.");
    } else {
      const input =
        event.currentTarget.querySelector<HTMLInputElement>("[name=email]");
      if (!email.trim() || input?.validity.typeMismatch)
        return reject("email", "Enter a valid work email.");
      if (!password) return reject("password", "Enter your password.");
    }
    setInvalid(undefined);
    setError("");
    busy.current = true;
    setPending(setup ? "save" : "login");
    let navigating = false;
    try {
      const me = setup
        ? await adminApi.changePassword(current, next)
        : await adminApi.login(email.trim().toLowerCase(), password);
      if (!form.current) return;
      if (me.mustChangePassword) {
        setCurrent(password);
        setSetup(true);
        return;
      }
      setCurrent("");
      setNext("");
      form.current.reset();
      begin({ from: "/admin/login", dark: true, destination: "/admin" });
      router.replace("/admin");
      navigating = true;
    } catch (err) {
      const status = errorStatus(err);
      if (setup && status === 401) {
        // Both an expired session and a wrong temporary password return 401.
        // Check the session without depending on the wording of the API error.
        try {
          await adminApi.me();
          reject("current-password", "Check your temporary password.");
        } catch (checkError) {
          if (errorStatus(checkError) === 401) {
            reset();
            setError("Your session expired. Sign in again to continue.");
          } else {
            setError(message(checkError));
          }
        }
      } else if (setup && (status === 400 || status === 422))
        reject(
          "new-password",
          "Choose a different password with 12 to 72 characters.",
        );
      else setError(message(err));
    } finally {
      if (!navigating) {
        busy.current = false;
        setPending(null);
      }
    }
  }

  function field(name: Field) {
    return {
      name,
      required: true,
      readOnly: !!pending,
      error: invalid === name ? error : null,
    };
  }

  return (
    <Bridge setup={setup}>
      <form
        ref={form}
        method="post"
        key={setup ? "setup" : "login"}
        noValidate
        aria-busy={!!pending}
        onSubmit={submit}
        onChange={() => {
          setInvalid(undefined);
          setError("");
        }}
      >
        <div className={s.caption}>
          <Icon name="shield" size={19} />
          {setup ? "Control Tower" : "Staff sign-in"}
        </div>
        <h1>{setup ? "Set your password" : "Control Tower"}</h1>
        <p className={s.lead}>
          {setup
            ? "Replace your temporary password."
            : "Use your Corridor staff account."}
        </p>
        {setup ? (
          <>
            <AuthPassword
              {...field("current-password")}
              label="Temporary password"
              autoComplete="current-password"
              autoFocus={!current}
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              placeholder="Temporary password"
            />
            <AuthPassword
              {...field("new-password")}
              label="New password"
              autoComplete="new-password"
              autoFocus={!!current}
              value={next}
              onChange={(e) => setNext(e.target.value)}
              placeholder="12–72 characters"
              aria-describedby="password-rules"
            />
            <PasswordGuide password={next} />
            <AuthPassword
              {...field("confirm-password")}
              label="Confirm new password"
              autoComplete="new-password"
              placeholder="Repeat password"
            />
          </>
        ) : (
          <>
            <Input
              {...field("email")}
              label="Work email"
              type="email"
              autoComplete="username"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={200}
              className={auth.field}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              leading={<Icon name="mail" />}
              placeholder="you@company.com"
            />
            <AuthPassword
              {...field("password")}
              label="Password"
              autoComplete="current-password"
              placeholder="Enter your password"
            />
          </>
        )}
        {error && !invalid && (
          <p role="alert" className={auth.failure}>
            {error}
          </p>
        )}
        <AuthSubmit
          busy={pending === "login" || pending === "save"}
          disabled={!!pending}
        >
          {pending === "checking"
            ? "Checking session…"
            : pending === "login"
              ? "Signing in…"
              : pending === "save"
                ? "Saving password…"
                : setup
                  ? "Save and enter"
                  : "Sign in to Control Tower"}
        </AuthSubmit>
        {setup ? (
          <motion.button
            {...press}
            className={s.switch}
            type="button"
            disabled={!!pending}
            onClick={switchAccount}
          >
            <Icon name="arrow-left" size={16} />
            {pending === "logout" ? "Signing out…" : "Use another account"}
          </motion.button>
        ) : (
          <>
            <p className={s.device}>
              <svg
                width="19"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <path d="M12 17H3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2M9 17v4m-4 0h7" />
                <rect x="15" y="10" width="8" height="12" rx="1.5" />
              </svg>
              This signs you out on your other device.
            </p>
            <TraderLink />
          </>
        )}
      </form>
    </Bridge>
  );
}
