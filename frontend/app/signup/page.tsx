"use client";

import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { api, ApiError, type SignupCodeResponse } from "@/lib/api";
import { publicApi, type OpenCountry } from "@/lib/publicApi";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { AuthPassword, AuthSubmit, TraderAuth } from "@/components/auth/TraderAuth";
import { useSignInTransition } from "@/components/auth/SignInTransition";
import { SignupSteps } from "@/components/auth/SignupSteps";
import { press, PressLink } from "@/components/motion/Press";
import { Input, Select } from "@/components/ui/Field";
import { Checkbox } from "@/components/ui/Controls";
import { Icon } from "@/components/ui/Icon";
import auth from "@/components/auth/TraderAuth.module.css";
import s from "./signup.module.css";

const RESEND_COOLDOWN_S = 60;
const CODE_LENGTH = 6;
const PASSWORD_MIN = 8;
const PASSWORD_MAX_BYTES = 72;
const NETWORK_ERROR = "We couldn’t reach the corridor. Check your connection and try again.";

type Step = "email" | "code" | "details";

// Deadlines keep counting while the trader switches to their mail app.
type CodeSent = { email: string; resendAt: number; expiresAt: number; devCode?: string | null };

function sentCode(response: SignupCodeResponse, email: string): CodeSent {
  const now = Date.now();
  return {
    email: response.email || email,
    resendAt: now + (response.resendInSec ?? RESEND_COOLDOWN_S) * 1000,
    expiresAt: now + (response.expiresInSec ?? 600) * 1000,
    devCode: response.devCode,
  };
}

function nextField(event: KeyboardEvent<HTMLInputElement>, selector: string) {
  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
  const next = event.currentTarget.form?.querySelector<HTMLElement>(selector);
  if (!next) return;
  event.preventDefault();
  next.focus();
}

function focusInvalid(form: HTMLFormElement) {
  requestAnimationFrame(() =>
    form
      .querySelector<HTMLElement>(
        '[aria-invalid="true"]:not(:disabled), input[type="checkbox"]:not(:checked)',
      )
      ?.focus(),
  );
}

/** Pull "42" out of "Please wait 42s before requesting a new code." */
function waitSeconds(message: string): number | null {
  const m = /(\d+)\s*s\b/.exec(message);
  return m ? Number(m[1]) : null;
}

function accountExists(email: string): ReactNode {
  return (
    <>
      An account with this email already exists.{" "}
      <PressLink
        {...press}
        href={`/login?email=${encodeURIComponent(email)}`}
        className="font-medium underline underline-offset-4"
      >
        Sign in instead
      </PressLink>
    </>
  );
}

export default function SignupPage() {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  // Asked on the first screen, not on the business profile: the country
  // decides which KYB documents are mandatory, so the account is created
  // with it and the document list is right from the start.
  const [country, setCountry] = useState("");
  const [sent, setSent] = useState<CodeSent | null>(null);
  const [restartNote, setRestartNote] = useState<ReactNode>(null);

  const reduce = useReducedMotion();
  const current = step === "email" ? 0 : step === "code" ? 1 : 2;

  return (
    <TraderAuth
      step={current}
      helpContent={
        <>
          <h3>Which email should I use?</h3>
          <p>
            Use a work email you can access. Check your spam folder if the code hasn’t arrived. Only the most
            recent code works.
          </p>
          <h3>Which country should I choose?</h3>
          <p>
            Choose the country where your company is registered. This determines which documents you’ll need
            for your business profile.
          </p>
          <h3>What if I made a typo?</h3>
          <p>Choose Change beside the email address. Your company details will stay filled in.</p>
        </>
      }
    >
      <SignupSteps current={current} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          className={s.step}
          initial={reduce ? false : { opacity: 0, x: 10 }}
          animate={{ opacity: 1, x: 0, transition: { duration: reduce ? 0 : 0.3, ease: "easeOut" } }}
          exit={{ opacity: 0, x: reduce ? 0 : -8, transition: { duration: reduce ? 0 : 0.12 } }}
        >
          {step === "email" ? (
            <EmailStep
              email={email}
              onEmailChange={setEmail}
              fullName={fullName}
              onFullNameChange={setFullName}
              companyName={companyName}
              onCompanyNameChange={setCompanyName}
              country={country}
              onCountryChange={setCountry}
              note={restartNote}
              editing={!!sent}
              onSent={(s) => {
                setRestartNote(null);
                setSent(s);
                setEmail(s.email);
                setStep("code");
              }}
            />
          ) : null}
          {step === "code" && sent ? (
            <CodeStep
              sent={sent}
              onResent={setSent}
              onChangeEmail={() => setStep("email")}
              onVerified={() => setStep("details")}
            />
          ) : null}
          {step === "details" && sent ? (
            <DetailsStep
              email={sent.email}
              fullName={fullName}
              companyName={companyName}
              onCompanyNameChange={setCompanyName}
              country={country}
              onRestart={(note) => {
                setRestartNote(note);
                setSent(null);
                setStep("email");
              }}
            />
          ) : null}
        </motion.div>
      </AnimatePresence>
    </TraderAuth>
  );
}

type StartKey = "fullName" | "companyName" | "country" | "email";

function EmailStep({
  email,
  onEmailChange,
  fullName,
  onFullNameChange,
  companyName,
  onCompanyNameChange,
  country,
  onCountryChange,
  note,
  editing,
  onSent,
}: {
  email: string;
  onEmailChange: (v: string) => void;
  fullName: string;
  onFullNameChange: (v: string) => void;
  companyName: string;
  onCompanyNameChange: (v: string) => void;
  country: string;
  onCountryChange: (v: string) => void;
  note: ReactNode;
  editing: boolean;
  onSent: (s: CodeSent) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<StartKey, string>>>({});
  const fieldError = errors.email;
  const setFieldError = (msg: string | undefined) => setErrors((e) => ({ ...e, email: msg }));
  const [formError, setFormError] = useState<ReactNode>(null);
  // The countries admin ops currently onboards from — never a hard-coded
  // list, so opening or pausing a country in /admin changes this form.
  const [countries, setCountries] = useState<OpenCountry[] | null>(null);
  const [countriesFailed, setCountriesFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [explain, setExplain] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    let live = true;
    publicApi
      .countries()
      .then((items) => {
        if (!live) return;
        setCountries(items);
        // One corridor open → nothing to choose.
        if (items.length === 1) onCountryChange(items[0].code);
      })
      .catch(() => live && setCountriesFailed(true));
    return () => {
      live = false;
    };
  }, [onCountryChange, retry]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy.current) return;
    const form = e.currentTarget;
    setFormError(null);
    const clean = email.trim().toLowerCase();
    const fe: Partial<Record<StartKey, string>> = {};
    if (!fullName.trim()) fe.fullName = "Enter your full name.";
    else if (/\d/.test(fullName)) fe.fullName = "Names can’t contain numbers.";
    if (companyName.trim().length < 2) fe.companyName = "Enter your company’s registered name.";
    if (!countries?.some((c) => c.code === country))
      fe.country = "Pick the country your business is registered in.";
    if (!clean) fe.email = "Enter your work email.";
    else if (form.querySelector<HTMLInputElement>("input[type=email]")?.validity.typeMismatch)
      fe.email = "Enter a valid email address.";
    setErrors(fe);
    if (Object.keys(fe).length) return focusInvalid(form);
    busy.current = true;
    setSubmitting(true);
    try {
      const res = await api.signupCode(clean);
      onSent(sentCode(res, clean));
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) setFormError(accountExists(clean));
        else if (err.status === 400) setFieldError(err.message);
        else if (err.status === 422) setFieldError("Enter a valid email address.");
        else setFormError(err.message);
      } else {
        setFormError(NETWORK_ERROR);
      }
      busy.current = false;
      setSubmitting(false);
      focusInvalid(form);
    }
  }

  const noCountries = countries?.length === 0;
  return (
    <form onSubmit={onSubmit} method="post" noValidate aria-busy={submitting} className={s.details}>
      <h1>Register your company</h1>
      <p className={s.lead}>We’ll send a code to your work email.</p>
      {note && (
        <div role="alert" className={auth.failure}>
          {note}
        </div>
      )}
      <Input
        className={auth.field}
        label="Full name"
        name="fullName"
        autoComplete="name"
        enterKeyHint="next"
        onKeyDown={(e) => nextField(e, "[name=organization]")}
        placeholder="Your full name"
        maxLength={100}
        leading={<Icon name="user" />}
        readOnly={submitting}
        required
        value={fullName}
        error={errors.fullName}
        onChange={(e) => {
          onFullNameChange(e.target.value);
          setErrors((x) => ({ ...x, fullName: undefined }));
        }}
      />
      <Input
        className={auth.field}
        label="Company name"
        name="organization"
        autoComplete="organization"
        enterKeyHint="next"
        onKeyDown={(e) => nextField(e, country ? "[name=email]" : "[role=combobox]")}
        placeholder="Registered company name"
        maxLength={200}
        leading={<Icon name="building" />}
        readOnly={submitting}
        required
        value={companyName}
        error={errors.companyName}
        onChange={(e) => {
          onCompanyNameChange(e.target.value);
          setErrors((x) => ({ ...x, companyName: undefined }));
        }}
      />
      <div className={s.country}>
        <Select
          className={auth.field}
          label="Country of registration"
          leading={<Icon name="globe" size={19} />}
          name="country"
          autoComplete="country"
          required
          placeholder={
            countriesFailed || noCountries ? "Unavailable" : countries ? "Select a country" : "Loading…"
          }
          action={
            <motion.button
              {...press}
              type="button"
              aria-label="Why we ask for your country"
              aria-expanded={explain}
              className={s.info}
              onClick={() => setExplain(!explain)}
            >
              <Icon name="info" size={16} />
            </motion.button>
          }
          disabled={!countries?.length || submitting}
          error={countriesFailed || noCountries ? undefined : errors.country}
          value={countries?.some((c) => c.code === country) ? country : ""}
          options={(countries ?? []).map((c) => ({ value: c.code, label: c.name }))}
          onChange={(e) => {
            onCountryChange(e.target.value);
            setErrors((x) => ({ ...x, country: undefined }));
          }}
        />
        {explain && (
          <p className={s.note}>
            Choose the country where your company is registered. This determines which documents you’ll need
            later.
          </p>
        )}
        {(countriesFailed || noCountries) && (
          <div role="alert" className={s.retry}>
            {countriesFailed ? "We couldn’t load the countries." : "Registration is currently unavailable."}
            <motion.button
              type="button"
              {...press}
              onClick={() => {
                setCountriesFailed(false);
                setCountries(null);
                setRetry((n) => n + 1);
              }}
            >
              Try again
            </motion.button>
          </div>
        )}
      </div>
      <Input
        className={auth.field}
        label="Work email"
        type="email"
        name="email"
        autoComplete="email"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        required
        readOnly={submitting}
        autoFocus={editing}
        placeholder="you@company.com"
        leading={<Icon name="mail" />}
        error={fieldError}
        value={email}
        onChange={(e) => {
          onEmailChange(e.target.value);
          setFieldError(undefined);
          setFormError(null);
        }}
      />
      {formError && (
        <div className={auth.failure} role="alert">
          {formError}
        </div>
      )}
      <AuthSubmit busy={submitting} disabled={!countries?.length}>
        {submitting ? "Sending code…" : "Send code"}
      </AuthSubmit>
      <div className={auth.signup}>
        Already have an account?{" "}
        <PressLink {...press} href="/login">
          Sign in
        </PressLink>
      </div>
    </form>
  );
}

function CodeStep({
  sent,
  onResent,
  onChangeEmail,
  onVerified,
}: {
  sent: CodeSent;
  onResent: (s: CodeSent) => void;
  onChangeEmail: () => void;
  onVerified: () => void;
}) {
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [codeError, setCodeError] = useState<string | undefined>();
  const [clock, setClock] = useState(Date.now);
  const [resendAt, setResendAt] = useState(sent.resendAt);
  const cooldown = Math.max(0, Math.ceil((resendAt - clock) / 1000));
  const remaining = Math.ceil((sent.expiresAt - clock) / 1000);
  const expired = remaining <= 0;
  const busy = useRef(false);
  const [cursor, setCursor] = useState(0);
  const [resending, setResending] = useState(false);
  const [status, setStatus] = useState<{ tone: "verified" | "frozen"; text: ReactNode } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastTried = useRef<string | null>(null);

  useEffect(() => {
    const update = () => setClock(Date.now());
    const timer = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  async function verify(value: string) {
    if (busy.current || expired || Date.now() >= sent.expiresAt) return;
    if (value.length !== CODE_LENGTH) {
      inputRef.current?.focus();
      setCodeError(`Enter the ${CODE_LENGTH}-digit code from the email.`);
      return;
    }
    busy.current = true;
    lastTried.current = value;
    setCodeError(undefined);
    setStatus(null);
    setVerifying(true);
    try {
      await api.signupVerify(sent.email, value);
      onVerified();
    } catch (err) {
      if (err instanceof ApiError) {
        setCodeError(err.message);
        // Dead codes can't be retried — clear the field so the next one goes in clean.
        if (/expired|too many|request a code|new code/i.test(err.message)) setCode("");
      } else {
        setCodeError(NETWORK_ERROR);
      }
      busy.current = false;
      setVerifying(false);
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }

  function onCodeChange(raw: string) {
    // Handles typing and pasting ("123 456", "123-456" …) alike.
    const digits = raw.replace(/\D/g, "").slice(0, CODE_LENGTH);
    setCursor(digits.length);
    setCode(digits);
    setCodeError(undefined);
    if (digits.length === CODE_LENGTH && digits !== lastTried.current) void verify(digits);
  }

  async function resend() {
    if (busy.current || cooldown > 0) return;
    busy.current = true;
    setStatus(null);
    setCodeError(undefined);
    setResending(true);
    try {
      const res = await api.signupCode(sent.email);
      const next = sentCode(res, sent.email);
      onResent(next);
      setResendAt(next.resendAt);
      setCursor(0);
      setCode("");
      lastTried.current = null;
      setStatus({ tone: "verified", text: "New code sent. The previous one no longer works." });
      inputRef.current?.focus();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setStatus({ tone: "frozen", text: accountExists(sent.email) });
      } else if (err instanceof ApiError && err.status === 429) {
        setStatus({ tone: "frozen", text: err.message });
        setResendAt(Date.now() + (waitSeconds(err.message) ?? RESEND_COOLDOWN_S) * 1000);
      } else {
        setStatus({
          tone: "frozen",
          text: err instanceof Error ? err.message : "Couldn’t resend. Try again.",
        });
      }
    } finally {
      busy.current = false;
      setClock(Date.now());
      setResending(false);
    }
  }

  const error = expired ? "This code has expired. Request a new one." : codeError;
  const pending = verifying || resending;
  return (
    <form
      method="post"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void verify(code);
      }}
      aria-busy={pending}
    >
      <h1>Check your email</h1>
      <p className={s.lead}>We sent a 6-digit code to</p>
      <div className={s.address}>
        <strong>{sent.email}</strong>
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
      <div className={s.paperScene} aria-hidden="true">
        <div className={s.envelope}>
          <div className={s.flap} />
          <div className={s.letter}>
            <div />
            <div />
            <div />
            <b />
          </div>
          <div className={s.pocket} />
          <div className={s.seal} />
        </div>
      </div>
      {sent.devCode && (
        <p className={s.note}>
          Debug verification code <strong>{sent.devCode}</strong>
        </p>
      )}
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
      {status && (
        <div role="status" className={status.tone === "verified" ? auth.success : auth.failure}>
          {status.text}
        </div>
      )}
      <AuthSubmit busy={verifying} disabled={resending || expired}>
        {verifying ? "Verifying…" : "Verify email"}
      </AuthSubmit>
    </form>
  );
}

type DetailKey = "companyName" | "password" | "confirm" | "terms";
type DetailErrors = Partial<Record<DetailKey, string>>;

function DetailsStep({
  email,
  fullName,
  companyName,
  onCompanyNameChange,
  country,
  onRestart,
}: {
  email: string;
  fullName: string;
  companyName: string;
  onCompanyNameChange: (v: string) => void;
  /** Picked on step 1; the business is created with it. */
  country: string;
  onRestart: (note: ReactNode) => void;
}) {
  const router = useRouter();
  const begin = useSignInTransition();
  const [dark] = useTraderTheme();
  const busy = useRef(false);

  const [editCompany, setEditCompany] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [accept, setAccept] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<DetailErrors>({});
  const [formError, setFormError] = useState<ReactNode>(null);

  const length = Array.from(password).length;
  const clear = (k: DetailKey) =>
    setErrors((fe) => {
      if (!fe[k]) return fe;
      const next = { ...fe };
      delete next[k];
      return next;
    });

  function validate(): DetailErrors {
    const fe: DetailErrors = {};
    if (companyName.trim().length < 2) fe.companyName = "Enter your company’s registered name.";
    if (length < PASSWORD_MIN) fe.password = `Use at least ${PASSWORD_MIN} characters.`;
    else if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES)
      fe.password = "That password is too long.";
    if (!fe.password && confirm !== password) fe.confirm = "Passwords don’t match.";
    if (!accept) fe.terms = "Please accept the Terms and Privacy Policy to continue.";
    return fe;
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy.current) return;
    const form = e.currentTarget;
    setFormError(null);
    const fe = validate();
    setErrors(fe);
    if (Object.keys(fe).length) return focusInvalid(form);
    busy.current = true;

    setSubmitting(true);
    try {
      await api.signupComplete({
        email,
        fullName: fullName.trim(),
        companyName: companyName.trim(),
        country,
        password,
        acceptTerms: true,
      });
      if (!form.isConnected) return;
      setPassword("");
      setConfirm("");
      const destination = "/dashboard/business?welcome=1";
      begin({ dark, destination, from: "/signup" });
      router.replace(destination);
    } catch (err) {
      busy.current = false;
      setSubmitting(false);
      focusInvalid(form);
      if (err instanceof ApiError) {
        if (err.status === 409 && /company/i.test(err.message)) {
          setEditCompany(true);
          setErrors({ companyName: err.message });
        } else if (err.status === 409) {
          setFormError(accountExists(email));
        } else if (err.status === 400) {
          // Verification missing or expired — the only way forward is a new code.
          onRestart(err.message);
        } else if (err.status === 422) {
          const m = err.message;
          if (/^companyName/i.test(m)) {
            setEditCompany(true);
            setErrors({ companyName: m.replace(/^companyName:\s*/i, "") });
          } else if (/^fullName/i.test(m)) onRestart(m.replace(/^fullName:\s*/i, ""));
          else if (/^password/i.test(m)) setErrors({ password: m.replace(/^password:\s*/i, "") });
          else if (/^acceptTerms/i.test(m))
            setErrors({ terms: "Please accept the Terms and Privacy Policy to continue." });
          else setFormError(m);
        } else {
          setFormError(err.message);
        }
      } else {
        setFormError(NETWORK_ERROR);
      }
    }
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate aria-busy={submitting} className={s.secure}>
      <h1>Create your password</h1>
      <div className={s.verified}>
        <Icon name="check" size={34} />
        <div>
          <span className="sr-only">Email confirmed. </span>
          <strong>{companyName}</strong>
          <p>{email}</p>
        </div>
      </div>
      <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
      {editCompany && (
        <Input
          label="Company name"
          className={auth.field}
          name="organization"
          autoComplete="organization"
          leading={<Icon name="building" />}
          required
          maxLength={200}
          readOnly={submitting}
          error={errors.companyName}
          value={companyName}
          onChange={(e) => {
            onCompanyNameChange(e.target.value);
            clear("companyName");
          }}
        />
      )}
      <AuthPassword
        label="Password"
        name="password"
        autoComplete="new-password"
        autoFocus
        required
        readOnly={submitting}
        error={errors.password}
        value={password}
        placeholder="At least 8 characters"
        aria-describedby="password-min"
        enterKeyHint="next"
        onKeyDown={(e) => nextField(e, "[name=confirmPassword]")}
        onChange={(e) => {
          setPassword(e.target.value);
          clear("password");
          clear("confirm");
        }}
      />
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
      <AuthPassword
        label="Confirm password"
        name="confirmPassword"
        autoComplete="new-password"
        required
        readOnly={submitting}
        error={errors.confirm}
        value={confirm}
        placeholder="Re-enter your password"
        onChange={(e) => {
          setConfirm(e.target.value);
          clear("confirm");
        }}
      />
      <Checkbox
        className={s.agreement}
        checked={accept}
        onChange={(v) => {
          if (!busy.current) {
            setAccept(v);
            clear("terms");
          }
        }}
        label={
          <>
            I agree to the{" "}
            <PressLink {...press} href="/terms" target="_blank" rel="noopener">
              Terms
            </PressLink>{" "}
            and{" "}
            <PressLink {...press} href="/privacy" target="_blank" rel="noopener">
              Privacy Policy
            </PressLink>
            .
          </>
        }
      />
      {errors.terms && (
        <p role="alert" className={s.error}>
          {errors.terms}
        </p>
      )}
      {formError && (
        <div role="alert" className={auth.failure}>
          {formError}
        </div>
      )}
      <AuthSubmit busy={submitting}>{submitting ? "Creating account…" : "Create account"}</AuthSubmit>
    </form>
  );
}
