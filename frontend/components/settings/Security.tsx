import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError, type SecurityDevice, type SecurityOverview, type AuthEventRow } from "@/lib/api";
import { Icon } from "@/components/ui/Icon";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { useNotice, Head, Info, Labels, Load, Pager, Sheet, Tag, Tile, errorText, type Resource } from "./Controls";

const shortEvents: Record<string, string> = {
  password_changed: "Changed",
  password_reset: "Reset",
  session_signed_out: "Signed out",
  sessions_revoked: "Signed out",
  session_replaced: "Replaced",
  unlocked: "Unlocked",
};
const events: Record<string, string> = {
  login_succeeded: "Signed in",
  login_failed: "Wrong password",
  locked: "Account locked",
  locked_support: "Locked by security policy",
  unlocked: "Unlocked by support",
  session_replaced: "Oldest session replaced",
  session_signed_out: "Device signed out",
  sessions_revoked: "All sessions ended",
  password_changed: "Password changed",
  password_reset: "Password reset",
};
function deviceInfo(agent: string | null) {
  const ua = agent || "";
  const browser = /Edg[A-Za-z]*\//.test(ua)
    ? "Edge"
    : /Chrome|CriOS/.test(ua)
      ? "Chrome"
      : /Firefox|FxiOS/.test(ua)
        ? "Firefox"
        : /Safari/.test(ua)
          ? "Safari"
          : "Browser";
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Windows/.test(ua)
            ? "Windows"
            : /Linux/.test(ua)
              ? "Linux"
              : "";
  return {
    mobile: /Android|iPhone|iPad|Mobile/.test(ua),
    browser,
    os: os || "Device",
    name: os ? browser + " on " + os : ua ? browser : "Unknown device",
  };
}
function when(date: string) {
  return new Date(date).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
function Password({ email, close, changed }: { email: string; close: () => void; changed: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const currentPassword = String(form.get("current-password") || "");
    const newPassword = String(form.get("new-password") || "");
    if (!currentPassword) return setError("Enter your current password.");
    if ([...newPassword].length < 8) return setError("Use at least 8 characters.");
    if (new TextEncoder().encode(newPassword).length > 72)
      return setError("Choose a shorter password (up to 72 bytes).");
    if (newPassword === currentPassword) return setError("Choose a different password.");
    if (newPassword !== form.get("confirm")) return setError("The two new passwords don’t match.");
    setBusy(true);
    setError("");
    try {
      await api.changePassword({ currentPassword, newPassword });
      changed();
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 401
          ? "Check your current password or sign in again."
          : errorText(e, "Couldn’t change your password. Try again."),
      );
      setBusy(false);
    }
  }
  return (
    <Sheet
      drawer title="Change password"
      {...{ close, busy, error }}
      footer={
        <button className="pill cta" type="submit" form="changePassword" disabled={busy}>
          <Icon name="key" />
          {busy ? "Updating…" : "Update password"}
        </button>
      }
    >
      <form
        id="changePassword"
        className="settingForm passwordFields"
        method="post"
        noValidate
        onSubmit={save}
        onChange={() => setError("")}
      >
        <input type="email" hidden name="username" value={email} readOnly autoComplete="username" />
        <PasswordInput
          label="Current password"
          name="current-password"
          autoComplete="current-password"
          maxLength={200}
        />
        <PasswordInput
          label="New password"
          name="new-password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          maxLength={200}
        />
        <PasswordInput label="Confirm password" name="confirm" autoComplete="new-password" maxLength={200} />
      </form>
      <small>Changing your password signs out all other devices.</small>
    </Sheet>
  );
}

type Target = SecurityDevice | "everywhere";
function EndSession({ target, close, ended }: { target: Target; close: () => void; ended: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const all = target === "everywhere";
  const title = all ? "Sign out everywhere?" : target.current ? "Sign out here?" : "Sign out remotely?";
  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (all) await api.logoutAll();
      else if (target.current) await api.logout();
      else if (target.id) {
        await api.signOutDevice(target.id);
        ended();
        return;
      } else throw new Error();
      window.location.replace("/login");
    } catch (e) {
      setBusy(false);
      setError(errorText(e, "Couldn’t sign out. Try again."));
    }
  }
  return (
    <Sheet
      {...{ title, close, busy, error }}
      footer={
        <>
          <button className="pill secondary" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button className="pill cautionBtn" disabled={busy} onClick={confirm}>
            {busy ? "Signing out…" : "Sign out"}
          </button>
        </>
      }
    >
      <p>
        {all
          ? "This ends every session, including this device."
          : target.current
            ? "You’ll need to sign back in on this device."
            : "This ends the session for " + deviceInfo(target.userAgent).name + ". This device stays signed in."}
      </p>
    </Sheet>
  );
}
function eventSize() {
  if (typeof window === "undefined") return 2;
  const h = innerHeight;
  return innerWidth <= 900 ? (h >= 820 ? 3 : 2) : h >= 850 ? 4 : h >= 690 ? 3 : 2;
}
type Props = {
  data: Resource<SecurityOverview>;
  email: string;
  password: boolean;
  openPassword: () => void;
  closePassword: () => void;
};
export function Security({ data, email, password, openPassword, closePassword }: Props) {
  const [device, setDevice] = useState<SecurityDevice | null>(null);
  const [event, setEvent] = useState<AuthEventRow | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [page, setPage] = useState(0);
  const [logPage, setLogPage] = useState(0);
  const [limit, setLimit] = useState(eventSize);
  const toast = useNotice();
  useEffect(() => {
    const resize = () => setLimit(eventSize());
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const info = data.data;
  const devices = info?.devices ?? [];
  const recent = info?.recent ?? [];
  const devicePages = Math.ceil(devices.length / 2);
  const logPages = Math.ceil(recent.length / limit);
  const activePage = Math.min(page, Math.max(0, devicePages - 1));
  const activeLog = Math.min(logPage, Math.max(0, logPages - 1));
  const selected = deviceInfo(device?.userAgent ?? null);
  const change = () => {
    setEvent(null);
    openPassword();
  };
  function refresh(message: string) {
    setTarget(null);
    closePassword();
    setPage(0);
    setLogPage(0);
    data.reload();
    toast(message, "verified");
  }
  return (
    <div className="securityGrid">
      {info ? (
        <>
          <div className="panel deviceBlock">
            <Head
              title={
                <>
                  Devices{" "}
                  <em>
                    {devices.length} / {info.maxDevices}
                  </em>
                </>
              }
            >
              <button className="pill secondary" onClick={change}>
                <Icon name="key" />
                Change password
              </button>
            </Head>
            <div className="devices" key={activePage}>
              {devices.slice(activePage * 2, activePage * 2 + 2).map((d) => {
                const item = deviceInfo(d.userAgent);
                return (
                  <button
                    key={d.id || d.createdAt}
                    className="device"
                    onClick={() => setDevice(d)}
                    aria-label={item.name + (d.current ? ", this device" : ", last seen " + when(d.lastSeenAt))}
                  >
                    <span className={"object " + (item.mobile ? "phone" : "laptop")} />
                    <span className="details">
                      {d.current ? (
                        <Tag name="check">This device</Tag>
                      ) : (
                        <Tag tone="plain">{when(d.lastSeenAt)}</Tag>
                      )}
                      <Labels title={item.os} sub={item.browser} />
                    </span>
                    <Icon name="chevron-right" />
                  </button>
                );
              })}
              {!devices.length && <p>No signed-in devices found.</p>}
            </div>
            <Pager title="devices" index={activePage} count={devicePages} onChange={setPage} />
          </div>
          <div className="panel logs">
            <Head title="Recent sign-ins">
              <Pager title="sign-ins" count={logPages} index={activeLog} onChange={setLogPage} />
            </Head>
            <div className="logItems" key={activeLog}>
              {recent.slice(activeLog * limit, activeLog * limit + limit).map((entry, i) => {
                const item = deviceInfo(entry.userAgent);
                const ok = entry.event === "login_succeeded",
                  bad = /failed|^locked/.test(entry.event);
                return (
                  <button
                    key={i}
                    title={events[entry.event]}
                    aria-label={
                      (events[entry.event] || "Account activity") + ", " + item.name + ", " + when(entry.createdAt)
                    }
                    className="row event"
                    onClick={() => setEvent(entry)}
                  >
                    <Tile name={item.mobile ? "phone" : "globe"} />
                    <Labels title={item.name} sub={when(entry.createdAt)} />
                    <Tag tone={bad ? "red" : ok ? "mint" : "slate"}>
                      {bad
                        ? entry.event === "login_failed"
                          ? "Failed"
                          : "Locked"
                        : ok
                          ? "Signed in"
                          : shortEvents[entry.event] || "Activity"}
                    </Tag>
                    <Icon name="chevron-right" />
                  </button>
                );
              })}
              {!recent.length && <p>No recent sign-ins.</p>}
            </div>
          </div>
        </>
      ) : (
        <div className="loadSecurity">
          <Load {...data} label="devices" />
          <button className="pill secondary" onClick={change}>
            Change password
          </button>
        </div>
      )}
      <div className="panel exitBar">
        <button className="row" aria-label="Sign out everywhere" onClick={() => setTarget("everywhere")}>
          <Tile name="logout" />
          <Labels title="Sign out everywhere" sub="Includes this device" />
          <Icon name="chevron-right" />
        </button>
      </div>
      {device && (
        <Sheet
          drawer title={selected.name}
          close={() => setDevice(null)}
          footer={
            <>
              <button className="pill secondary" onClick={() => setDevice(null)}>
                Back
              </button>
              {(device.current || device.id) && (
                <button
                  className="pill cautionBtn"
                  onClick={() => {
                    setTarget(device);
                    setDevice(null);
                  }}
                >
                  Sign out
                </button>
              )}
            </>
          }
        >
          <div className="deviceHero">
            <div className={"object " + (selected.mobile ? "phone" : "laptop")} />
          </div>
          <Info title="Signed in">{when(device.createdAt)}</Info>
          <Info title="Last active">{when(device.lastSeenAt)}</Info>
          {device.ipPrefix && <Info title="Network prefix">{device.ipPrefix}</Info>}
          <Info title="Expires">{when(device.expiresAt)}</Info>
          {info && (
            <small className="policy">
              Sessions end after {info.idleTimeoutMinutes} minutes of inactivity or {info.maxSessionDays} days.
              Signing in at the limit signs out the least recently used device.
            </small>
          )}
        </Sheet>
      )}
      {event && (
        <Sheet
          drawer title={events[event.event] || "Account activity"}
          close={() => setEvent(null)}
          footer={
            <button className="pill secondary" onClick={change}>
              Change password
            </button>
          }
        >
          <Info title="Device">{deviceInfo(event.userAgent).name}</Info>
          <Info title="Time">{when(event.createdAt)}</Info>
          {event.ipPrefix && <Info title="Network prefix">{event.ipPrefix}</Info>}
        </Sheet>
      )}
      {password && (
        <Password
          email={email}
          close={closePassword}
          changed={() => refresh("Password changed. Other devices signed out.")}
        />
      )}
      {target && (
        <EndSession target={target} close={() => setTarget(null)} ended={() => refresh("Device signed out")} />
      )}
    </div>
  );
}
