"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError, type Me } from "@/lib/api";
import { cn } from "@/lib/cn";
import { canSubmit } from "@/lib/verification";
import { MEDIA } from "@/lib/media";
import { press, PressLink } from "@/components/motion/Press";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { MeContext } from "@/lib/useMe";
import { UnsavedGuardProvider, useUnsavedGuard } from "@/lib/useUnsavedGuard";
import { AmbientPhoto } from "@/components/art/AmbientPhoto";
import { FxProvider } from "@/components/fx/FxContext";
import { EASE, SPRING } from "@/components/motion/tokens";
import { LinkButton } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Kbd } from "@/components/ui/Kbd";
import { XMark } from "@/components/ui/Logo";
import { ToastProvider } from "@/components/ui/Toast";
import { CommandPalette } from "@/components/trader/CommandPalette";
import { buildCommands, navigateTo } from "@/components/trader/commands";
import { initials } from "@/components/trader/format";
import { LensProvider, homePath, useLens } from "@/components/trader/lens";

/**
 * Trader surface (Daybreak or Night Passage) — matches the approved portal (/corridor):
 *   • behind everything: the cream ground, the day-port photograph
 *     multiplied in (30%, blurred), drifting warm light and film grain
 *   • top cluster (inline on mobile, sticky on laptops): the X disc + wordmark,
 *     the Selling/Buying lens on the Corridor home, and a glass pill with
 *     "Search or jump to… ⌘K", the verification state and the avatar
 *   • the glass dock at the bottom: the five places a trader lives
 * Content sits on the cream in relief; glass is only for what floats.
 *
 * `requireAuth` (dashboard) bounces anonymous visitors to /login.
 * Without it (public market), the shell renders signed-out chrome.
 */

const DOCK: ReadonlyArray<{ href: string; label: string; icon: IconName; match: (p: string) => boolean }> = [
  { href: "/dashboard", label: "Corridor", icon: "corridor", match: (p) => p === "/dashboard" || p === "/dashboard/buying" },
  { href: "/products", label: "Market", icon: "grain", match: (p) => p.startsWith("/products") },
  { href: "/dashboard/products", label: "Listings", icon: "sack", match: (p) => p.startsWith("/dashboard/products") },
  { href: "/dashboard/requests", label: "Requests", icon: "match", match: (p) => p.startsWith("/dashboard/requests") },
  { href: "/dashboard/business", label: "Business", icon: "building", match: (p) => p.startsWith("/dashboard/business") || p.startsWith("/dashboard/account") },
];

/** The page measure shared by the top cluster and the content. */
const MEASURE = "mx-auto w-full max-w-[1360px] px-4 sm:px-8 lg:px-10";

export function TraderShell({
  children,
  requireAuth = true,
}: {
  children: ReactNode;
  requireAuth?: boolean;
}) {
  return (
    <UnsavedGuardProvider>
      <ToastProvider>
        <TraderShellInner requireAuth={requireAuth}>{children}</TraderShellInner>
      </ToastProvider>
    </UnsavedGuardProvider>
  );
}

function TraderShellInner({ children, requireAuth }: { children: ReactNode; requireAuth: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMe = useCallback(async () => {
    setError(null);
    try {
      setMe(await api.me());
    } catch (err) {
      setMe(null);
      if (err instanceof ApiError && err.status === 401) {
        if (requireAuth) {
          const next = typeof window !== "undefined" ? window.location.pathname + window.location.search : "/dashboard";
          router.replace(`/login?next=${encodeURIComponent(next)}`);
          return;
        }
      } else {
        setError(err instanceof Error ? err.message : "Could not load your account");
      }
    } finally {
      setLoading(false);
    }
  }, [requireAuth, router]);

  useEffect(() => {
    void fetchMe();
    // Session can expire while the tab sits open — recheck on focus.
    const onVisible = () => {
      if (document.visibilityState === "visible") void fetchMe();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [fetchMe]);

  const fittedPages: Record<string, string> = {
    "/dashboard/business": "business profile",
    "/dashboard/account": "Passport",
    "/dashboard/wallet": "wallet",
    "/dashboard/settings": "settings",
    "/dashboard/products": "listings",
    "/dashboard/requests/matched": "RFQ matches",
  };
  if (/^\/dashboard\/requests\/matched\/[^/]+$/.test(pathname)) fittedPages[pathname] = "quotation";
  if (/^\/dashboard\/requests\/matched\/[^/]+\/trade$/.test(pathname)) fittedPages[pathname] = "negotiation";
  if (/^\/dashboard\/requests\/matched\/[^/]+\/trade\/samples$/.test(pathname)) fittedPages[pathname] = "sample dispatch";
  if (/^\/dashboard\/requests\/matched\/[^/]+\/trade\/contract$/.test(pathname)) fittedPages[pathname] = "purchase contract";
  if (/^\/dashboard\/requests\/matched\/[^/]+\/trade\/production$/.test(pathname)) fittedPages[pathname] = "shipment readiness";
  if (/^\/dashboard\/requests\/matched\/[^/]+\/trade\/loi$/.test(pathname)) fittedPages[pathname] = "letter of intent";
  if (/^\/dashboard\/requests\/matched\/[^/]+\/trade\/terms$/.test(pathname)) fittedPages[pathname] = "term sheet";
  if (/^\/dashboard\/requests\/matched\/[^/]+\/trade\/shipping$/.test(pathname)) fittedPages[pathname] = "shipment tracking";
  if (/^\/dashboard\/requests\/matched\/[^/]+\/trade\/disputes$/.test(pathname)) fittedPages[pathname] = "disputes and claims";
  if (/^\/dashboard\/requests\/matched\/[^/]+\/trade\/payments$/.test(pathname)) fittedPages[pathname] = "payment schedule";
  if (/^\/dashboard\/requests\/matched\/[^/]+\/trade\/tools$/.test(pathname)) fittedPages[pathname] = "trade review";
  if (pathname === "/dashboard/requests" || /^\/dashboard\/requests\/(?!matched$)[^/]+$/.test(pathname))
    fittedPages[pathname] = "buyer requests";
  const signedIn = !!me;
  const showDock = signedIn;
  const [dark] = useTraderTheme();

  return (
    <MeContext.Provider value={{ me, loading, error, refetch: fetchMe }}>
      <FxProvider>
      <LensProvider me={me}>
        {pathname === "/products" || pathname.startsWith("/products/") ? (
          <main data-surface="trader" data-night={dark} className="h-dvh overflow-clip bg-ground text-fg">
            {children}
          </main>
        ) : ((pathname === "/dashboard" || pathname.startsWith("/dashboard/")) && (loading || me)) ? (
          <main data-surface="trader" data-night={dark} className="h-dvh overflow-clip bg-ground text-fg">
            {me ? children : (
              <div role="status" className="grid h-full place-items-center">
                Loading {fittedPages[pathname] ?? "Home"}…
              </div>
            )}
          </main>
        ) : (
        <div data-surface="trader" data-night={dark} className="relative isolate min-h-dvh text-fg">
          <AmbientPhoto media={dark ? MEDIA.portNight : MEDIA.portDay} blobs={!dark} position="fixed" className="-z-10" />
          <TopCluster me={me} loading={loading} pathname={pathname} />
          <main className={cn(MEASURE, "pt-2", showDock ? "pb-40" : "pb-20")}>
            {requireAuth && loading && !me ? (
              <ShellLoading />
            ) : requireAuth && error && !me ? (
              <ShellError message={error} onRetry={fetchMe} />
            ) : (
              children
            )}
          </main>
          {showDock ? (
            <>
              {/* The page fades out under the dock, as it does under the top cluster. */}
              <div
                aria-hidden="true"
                className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-36"
                style={{
                  background:
                    "linear-gradient(to top, var(--c-ground) 18%, color-mix(in srgb,var(--c-ground) 70%,transparent) 55%, transparent)",
                }}
              />
              <Dock pathname={pathname} me={me} />
            </>
          ) : null}
        </div>
        )}
      </LensProvider>
      </FxProvider>
    </MeContext.Provider>
  );
}

// ─── Top cluster ─────────────────────────────────────────────────────

function useSignOut() {
  const router = useRouter();
  const { confirmIfDirty } = useUnsavedGuard();
  return useCallback(
    () =>
      confirmIfDirty(async () => {
        try {
          await api.logout();
        } finally {
          router.replace("/login");
        }
      }),
    [confirmIfDirty, router],
  );
}

function TopCluster({ me, loading, pathname }: { me: Me | null; loading: boolean; pathname: string }) {
  const { confirmIfDirty } = useUnsavedGuard();
  const router = useRouter();
  const { lens } = useLens();
  const home = homePath(me, lens);
  const signOut = useSignOut();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const fittedPages: Record<string, string> = {
    "/dashboard/business": "business profile",
    "/dashboard/account": "Passport",
    "/dashboard/wallet": "wallet",
    "/dashboard/settings": "settings",
    "/dashboard/products": "listings",
    "/dashboard/requests/matched": "RFQ matches",
  };
  const signedIn = !!me;

  // ⌘K / Ctrl+K from anywhere on the trader surface.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = useCallback(
    (href: string) => navigateTo(href, (h) => router.push(h), confirmIfDirty),
    [router, confirmIfDirty],
  );

  const commands = useMemo(
    () => buildCommands({ me, lens, go, signOut }),
    [me, lens, go, signOut],
  );

  return (
    <header className="relative top-0 z-40 min-[900px]:sticky pt-[env(safe-area-inset-top,0px)]">
      {/* Content slides under a fade into the ground, not under a bar. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 hidden h-28 min-[900px]:block"
        style={{
          background:
            "linear-gradient(to bottom, var(--c-ground) 10%, color-mix(in srgb,var(--c-ground) 60%,transparent) 55%, transparent)",
        }}
      />
      <div className={cn(MEASURE, "relative flex items-center justify-between gap-2 py-4 sm:gap-3")}>
        <div className="flex min-w-0 items-center gap-2 sm:gap-5">
          <Link
            href={signedIn ? home : "/"}
            onClick={(e) => {
              e.preventDefault();
              confirmIfDirty(() => router.push(signedIn ? home : "/"));
            }}
            aria-label="Corridor One X — home"
            className="flex shrink-0 items-center gap-2.5 rounded-full pr-1"
          >
            <span className="solid grid size-10 place-items-center rounded-full text-lime">
              <XMark size={17} />
            </span>
            <span className="hidden text-[15px] font-medium tracking-[-0.02em] lg:block">Corridor One X</span>
          </Link>
          {me?.business.tradePosition === "both" && pathname === "/dashboard/buying" ? (
            <Link href="/dashboard" target="_blank" rel="noopener noreferrer" className="relief-sm rounded-full px-4 py-2 text-sm">Selling ↗</Link>
          ) : null}
        </div>

        <div className="glass flex shrink-0 items-center gap-0.5 rounded-full p-1 sm:gap-1">
          <SearchButton onOpen={() => setPaletteOpen(true)} />
          {loading ? null : signedIn && me ? (
            <>
              <VerificationState me={me} />
              <AccountMenu me={me} onSignOut={signOut} />
            </>
          ) : (
            <>
              <LinkButton href="/login" variant="quiet" size="sm" className="h-10 rounded-full">
                Sign in
              </LinkButton>
              <LinkButton href="/signup" size="sm" className="h-10 rounded-full">
                Get verified
              </LinkButton>
            </>
          )}
        </div>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} commands={commands} />
    </header>
  );
}

function SearchButton({ onOpen }: { onOpen: () => void }) {
  const [mod, setMod] = useState("⌘");
  useEffect(() => {
    const mac = /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent);
    if (!mac) setMod("Ctrl");
  }, []);
  return (
    <motion.button {...press}
      type="button"
      onClick={onOpen}
      aria-label="Search or jump to"
      aria-keyshortcuts="Meta+K Control+K"
      aria-haspopup="dialog"
      className="flex h-10 items-center gap-2.5 rounded-full px-3 text-fg-3 transition-colors hover:bg-fg/5 hover:text-fg-2 max-[359px]:hidden md:min-w-[220px]"
    >
      <Icon name="search" size={17} />
      <span className="t-sub hidden flex-1 text-left md:block">Search or jump to…</span>
      <span className="hidden items-center gap-0.5 md:flex" aria-hidden="true">
        <Kbd>{mod}</Kbd>
        <Kbd>K</Kbd>
      </span>
    </motion.button>
  );
}

/**
 * Where verification stands. Wide: a chip ("4/7 to verify", "In review",
 * "Verified"). Phones: the Passport glyph with an amber dot while
 * something is waiting on you — the reference's bell, made real.
 */
function VerificationState({ me }: { me: Me }) {
  const v = me.verification;
  const s = v.status;
  const filled = v.mandatoryTotal - v.missing.length;
  // Everything is in but not yet sent: say so positively ("12/12 to verify"
  // reads like work is still left).
  const readyToSend = s === "draft" && canSubmit(v);
  const yourMove = s === "rejected" || (s !== "verified" && s !== "pending_verification");
  const label =
    s === "verified"
      ? "Verified"
      : s === "pending_verification"
        ? "In review"
        : s === "rejected"
          ? "Needs changes"
          : readyToSend
            ? "Ready to send"
            : `${filled} of ${v.mandatoryTotal} items to verify`;
  const chip =
    s === "verified" ? (
      <Chip tone="verified">Verified</Chip>
    ) : s === "pending_verification" ? (
      <Chip tone="move" icon="clock">
        In review
      </Chip>
    ) : s === "rejected" ? (
      <Chip tone="frozen">Needs changes</Chip>
    ) : readyToSend ? (
      <Chip tone="verified" noIcon>
        Ready to send
      </Chip>
    ) : (
      <Chip tone="move" noIcon>
        {filled}/{v.mandatoryTotal} to verify
      </Chip>
    );
  return (
    <Link
      href="/dashboard/business"
      aria-label={`Business profile — ${label}`}
      className="relative grid h-10 min-w-10 place-items-center rounded-full px-0 text-fg-2 transition-colors hover:bg-fg/5 hover:text-fg sm:px-1.5"
    >
      <span className="hidden sm:inline-flex">{chip}</span>
      <span className="sm:hidden">
        <Icon name={s === "verified" ? "shield" : "passport"} size={18} />
        {yourMove ? (
          <span className="absolute right-2 top-2 size-2 rounded-full bg-amber ring-2 ring-[var(--glass-solid)]" />
        ) : null}
      </span>
    </Link>
  );
}

function AccountMenu({ me, onSignOut }: { me: Me; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useTraderTheme();
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const reduce = useReducedMotion();
  const { confirmIfDirty } = useUnsavedGuard();

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const go = (href: string) => {
    setOpen(false);
    confirmIfDirty(() => router.push(href));
  };

  return (
    <div ref={ref} className="relative">
      <motion.button {...press}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="solid t-code grid size-10 place-items-center rounded-full text-[12px]"
        aria-label="Account menu"
      >
        {initials(me)}
      </motion.button>
      <AnimatePresence>
        {open ? (
          <motion.div
            role="menu"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: 0.35, ease: EASE }}
            className="glass absolute right-0 top-[calc(100%+12px)] w-64 rounded-[22px] p-2"
          >
            <div className="flex items-center gap-3 px-3 pb-3 pt-2">
              <span className="solid t-code grid size-9 shrink-0 place-items-center rounded-full text-[11px]">
                {initials(me)}
              </span>
              <div className="min-w-0">
                <p className="t-headline truncate text-fg">{me.primary.fullName || "Your account"}</p>
                <p className="t-foot truncate text-fg-3">{me.email}</p>
              </div>
            </div>
            <MenuItem icon="passport" onClick={() => go("/dashboard/account")}>
              Passport
            </MenuItem>
            <MenuItem icon="vault" onClick={() => go("/dashboard/wallet")}>
              Wallet &amp; credits
            </MenuItem>
            <MenuItem icon="eye" onClick={() => setDark(!dark)}>
              {dark ? "Switch to Daybreak" : "Switch to Night Passage"}
            </MenuItem>
            <MenuItem icon="settings" onClick={() => go("/dashboard/settings")}>
              Settings &amp; security
            </MenuItem>
            <div className="my-1.5 h-px bg-line" />
            <MenuItem
              icon="logout"
              onClick={() => {
                setOpen(false);
                onSignOut();
              }}
            >
              Sign out
            </MenuItem>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function MenuItem({ icon, onClick, children }: { icon: IconName; onClick: () => void; children: ReactNode }) {
  return (
    <motion.button {...press}
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left text-[14px] text-fg-2 transition-colors hover:bg-fg/5 hover:text-fg"
    >
      <Icon name={icon} size={17} />
      {children}
    </motion.button>
  );
}

// ─── Dock ────────────────────────────────────────────────────────────

function Dock({ pathname, me }: { pathname: string; me: Me | null }) {
  const { lens } = useLens();
  const router = useRouter();
  const reduce = useReducedMotion();
  const { confirmIfDirty } = useUnsavedGuard();
  return (
    <nav
      aria-label="Primary"
      className="glass fixed inset-x-3 z-40 flex justify-between rounded-[26px] p-1.5 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:gap-1"
      style={{ bottom: "max(14px, env(safe-area-inset-bottom))" }}
    >
      {DOCK.map((d) => {
        const active = d.match(pathname);
        const href = d.href === "/dashboard" ? homePath(me, lens) : d.href;
        return (
          <PressLink {...press}
            key={d.href}
            href={href}
            onClick={(e) => {
              e.preventDefault();
              confirmIfDirty(() => router.push(href));
            }}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex h-[56px] flex-1 flex-col items-center justify-center gap-1 rounded-[20px] transition-colors duration-300 sm:w-[84px] sm:flex-none",
              active ? "text-cream" : "text-fg-2 hover:text-fg",
            )}
          >
            {active ? (
              <motion.span
                layoutId="dock-active"
                className="solid absolute inset-0 rounded-[20px]"
                transition={reduce ? { duration: 0 } : SPRING}
              />
            ) : null}
            <Icon name={d.icon} size={19} className="relative" />
            <span className="relative text-[11px] font-medium tracking-[-0.005em]">{d.label}</span>
          </PressLink>
        );
      })}
    </nav>
  );
}

// ─── Loading / error ─────────────────────────────────────────────────

function ShellLoading() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center" aria-busy="true">
      <div className="relief-sm grid size-14 place-items-center rounded-full">
        <svg width="20" height="20" viewBox="0 0 24 24" className="animate-spin text-fg-2" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="2" />
          <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </div>
      <span className="sr-only">Loading your corridor…</span>
    </div>
  );
}

function ShellError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mx-auto flex min-h-[50vh] max-w-md flex-col items-center justify-center text-center">
      <span className="grid size-14 place-items-center rounded-full bg-danger-soft text-danger">
        <Icon name="alert" size={22} />
      </span>
      <p className="t-title3 mt-5">We couldn&rsquo;t reach the corridor</p>
      <p className="t-callout mt-2 text-fg-2">{message}</p>
      <motion.button {...press} type="button" onClick={onRetry} className="t-callout mt-6 font-medium text-fg underline underline-offset-4">
        Try again
      </motion.button>
    </div>
  );
}
