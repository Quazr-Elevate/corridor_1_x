"use client";

import { usePageTitle } from "@/components/providers/BrowserAppearance";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { ADMIN_ROLE_LABEL, adminApi, type AdminMe, type AdminPermission, type DashboardStats } from "@/lib/adminApi";
import { Appearance, Brand } from "@/components/auth/TraderAuth";
import { useStaffTheme } from "@/lib/useTraderTheme";
import { Sheet } from "@/components/ui/Sheet";
import { UnsavedGuardProvider, useUnsavedGuard } from "@/lib/useUnsavedGuard";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ToastProvider } from "@/components/ui/Toast";
import "./workspace.css";
import "@/components/admin/work.css";

interface TowerCtx {
  tools: HTMLDivElement | null;
  setSubmissionCount: (count: number | null) => void;

  email: string | null;
  me: AdminMe | null;
  /** Whether the signed-in admin's role grants ``perm`` (hide what it doesn't). */
  can: (perm: AdminPermission) => boolean;
  stats: DashboardStats | null;
  refreshStats: () => Promise<void>;
}

const TowerContext = createContext<TowerCtx>({
  tools: null,
  setSubmissionCount: () => {},
  email: null,
  me: null,
  can: () => false,
  stats: null,
  refreshStats: async () => {},
});

export const useTower = () => useContext(TowerContext);
export function TowerShell({ children }: { children: ReactNode }) {
  return (
    <UnsavedGuardProvider>
      <ToastProvider>
        <TowerShellInner>{children}</TowerShellInner>
      </ToastProvider>
    </UnsavedGuardProvider>
  );
}

/** Apply the tower surface to <html> so portals (sheets, toasts) match. */
function useTowerSurface(dark: boolean) {
  useEffect(() => {
    const el = document.documentElement;
    const prev = el.dataset.surface;
    el.dataset.surface = dark ? "tower" : "trader";
    return () => {
      if (prev) el.dataset.surface = prev;
      else delete el.dataset.surface;
    };
  }, [dark]);
}

function TowerShellInner({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { confirmIfDirty } = useUnsavedGuard();
  const [me, setMe] = useState<AdminMe | null>(null);
  const email = me?.email ?? null;
  const can = useCallback((perm: AdminPermission) => !!me?.permissions.includes(perm), [me]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const ready = me !== null;
  const [dark, setDark] = useStaffTheme();
  useTowerSurface(dark);
  const [tools, setTools] = useState<HTMLDivElement | null>(null);
  const [submissionCount, setSubmissionCount] = useState<number | null>(null);
  const [compact, setCompact] = useState<boolean | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const close = useCallback(() => setMenu(null), []);

  const statsRequest = useRef(0);
  const refreshStats = useCallback(async () => {
    const request = ++statsRequest.current;
    try {
      const result = await adminApi.stats();
      if (request === statsRequest.current) setStats(result);
    } catch {
      /* counts are decorative — the pages surface their own errors */
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    adminApi
      .me()
      .then((m) => {
        if (cancelled) return;
        // A temporary password has to be replaced before anything else.
        if (m.mustChangePassword) {
          router.replace("/admin/login");
          return;
        }
        setMe(m);
      })
      .catch(() => router.replace("/admin/login"));
    return () => {
      cancelled = true;
    };
  }, [router]);

  useEffect(() => {
    document.querySelector(".ct-main")?.scrollTo(0, 0);
  }, [pathname]);

  // Keep the queue counts fresh as the operator moves between lanes.
  useEffect(() => {
    if (ready) void refreshStats();
  }, [pathname, ready, refreshStats]);

  const signOut = () =>
    confirmIfDirty(async () => {
      try {
        await adminApi.logout();
      } finally {
        router.replace("/admin/login");
      }
    });

  const groups = GROUPS.map((g) => ({ ...g, links: g.links.filter((item) => can(item.perm)) })).filter(
    (g) => g.links.length,
  );
  const current = groups.find((g) => g.links.some((l) => matches(pathname, l.href)));
  const page = current?.links.find((link) => matches(pathname, link.href));
  const label = pathname.startsWith("/admin/users/") ? "Account details" : page?.label;
  usePageTitle(label && label + " · Control Tower");
  const isQueue = pathname === "/admin/verify";
  const blocked = !current && GROUPS.some((g) => g.links.some((l) => matches(pathname, l.href)));
  const selected = groups.find((g) => g.name === menu);
  const extra = groups.length > 5;
  const navigate = (e: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    confirmIfDirty(() => {
      close();
      router.push(href);
    });
  };
  const item = (g: Group, dock: boolean) => {
    const active = g.name === current?.name;
    // The badge always counts submissions. The application queue also includes document updates.
    const count = g.name === "Reviews" && can("kyb.review")
      ? (submissionCount ?? stats?.pendingVerificationBusinesses)
      : 0;
    const label = dock && g.name === "Trade desk" ? "Trade" : g.name;
    const content = (
      <>
        <Icon name={g.icon} size={19} />
        <span>{label}</span>
        {!!count && <em> {count > 99 ? "99+" : count}</em>}
      </>
    );
    const first = g.links[0];
    const props = {
      className: "ct-nav",
      title: count ? g.name + " · " + count + (count === 1 ? " pending submission" : " pending submissions") : g.name,
      "aria-label": count ? `${label} ${count > 99 ? "99+" : count} pending ${count === 1 ? "submission" : "submissions"}` : g.name,
      "aria-current": active ? ("page" as const) : undefined,
    };
    if (g.links.length > 1 && g.name !== "Reviews")
      return (
        <button key={g.name} {...props} onClick={() => setMenu(g.name)}>
          {content}
        </button>
      );
    return (
      <Link key={g.name} {...props} href={first.href} onClick={(e) => navigate(e, first.href)}>
        {content}
      </Link>
    );
  };
  const links = menu === "More" ? groups.slice(4).flatMap((g) => g.links) : selected?.links;
  const account = menu === "Account";
  return (
    <TowerContext.Provider value={{ email, me, can, stats, refreshStats, tools, setSubmissionCount }}>
      <div className="ct-shell" data-surface={dark ? "tower" : "trader"} data-compact={compact ?? "auto"}>
        <header className="ct-header">
          <Brand />
          <span className="ct-path">
            Control Tower <Icon name="chevron-right" size={14} /> <strong>{current?.name}</strong>
          </span>
          <div className="ct-actions">
            <div className="ct-tools" ref={setTools} />
            <Appearance dark={dark} setDark={setDark} className="ct-theme" />
            {me && (
              <button className="ct-avatar" aria-haspopup="dialog" onClick={() => setMenu("Account")}>
                <span className="sr-only">Staff account, </span>
                {(me.fullName || me.email)
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((n) => Array.from(n)[0])
                  .join("")
                  .toUpperCase()}
              </button>
            )}
          </div>
        </header>
        <div className="ct-work">
          <nav className="ct-rail" aria-label="Staff workspace">
            <div className="ct-cap">
              <span>Workspace</span>
              <button
                className="ct-icon"
                aria-label="Toggle sidebar"
                onClick={() => setCompact((v) => !(v ?? window.innerWidth < 1100))}
              >
                <Icon name="menu" />
              </button>
            </div>
            {groups.map((g) => item(g, false))}
            <Port />
          </nav>
          <main className="ct-main">
            {!ready ? (
              <TowerLoading />
            ) : isQueue && !can("kyb.review") ? (
              <div className="ct-message">Your role does not have access to business reviews.</div>
            ) : blocked ? (
              <div className="ct-message">This page is unavailable for your staff role.</div>
            ) : (
              children
            )}
          </main>
        </div>
        <nav className="ct-dock" aria-label="Mobile staff workspace">
          {groups.slice(0, extra ? 4 : 5).map((g) => item(g, true))}
          {extra && (
            <button
              className="ct-nav"
              aria-current={current && groups.slice(4).includes(current) ? "page" : undefined}
              onClick={() => setMenu("More")}
            >
              <Icon name="more" />
              <span>More</span>
            </button>
          )}
        </nav>
        <Sheet
          drawer
          open={!!menu}
          title={account ? me?.fullName || "Staff account" : menu}
          onClose={close}
          size={links && links.length > 4 ? "md" : "sm"}
          className="ct-sheet"
        >
          {account && me ? (
            <>
              <p className="break-all text-sm">
                {ADMIN_ROLE_LABEL[me.role]} · {me.email}
              </p>
              <button
                className="ct-choice"
                onClick={() => {
                  close();
                  signOut();
                }}
              >
                <Icon name="logout" /> Sign out
              </button>
            </>
          ) : (
            <div className={links && links.length > 4 ? "op-options" : undefined}>
              {links?.map((l) => (
                <Link key={l.href} className="ct-choice" href={l.href} onClick={(e) => navigate(e, l.href)}>
                  {l.label}
                  <Icon name={matches(pathname, l.href) ? "check" : "chevron-right"} />
                </Link>
              ))}
            </div>
          )}
        </Sheet>
      </div>
    </TowerContext.Provider>
  );
}

interface Group {
  name: string;
  icon: IconName;
  links: { href: string; label: string; perm: AdminPermission }[];
}
const GROUPS: Group[] = [
  {
    name: "Overview",
    icon: "grid",
    links: [{ href: "/admin", label: "Operations dashboard", perm: "dashboard.view" }],
  },
  {
    name: "Reviews",
    icon: "inbox",
    links: [
      { href: "/admin/verify", label: "Business applications", perm: "kyb.review" },
      { href: "/admin/listings", label: "Listing reviews", perm: "listings.review" },
    ],
  },
  {
    name: "Trade desk",
    icon: "match",
    links: [
      { href: "/admin/rfqs", label: "RFQ matching", perm: "rfqs.triage" },
      { href: "/admin/execution", label: "Trade execution", perm: "execution.view" },
    ],
  },
  { name: "Finance", icon: "vault", links: [{ href: "/admin/finance", label: "Finance", perm: "releases.view" }] },
  { name: "Directory", icon: "users", links: [{ href: "/admin/users", label: "Directory", perm: "users.view" }] },
  {
    name: "Settings",
    icon: "settings",
    links: [
      { href: "/admin/credits", label: "Credits & plans", perm: "credits.manage" },
      { href: "/admin/trade-controls", label: "Trade controls", perm: "rfqs.triage" },
      { href: "/admin/kyb-types", label: "Document requirements", perm: "catalog.view" },
      { href: "/admin/listing-templates", label: "Listing templates", perm: "catalog.view" },
      { href: "/admin/admins", label: "Staff management", perm: "admins.manage" },
    ],
  },
];
function matches(path: string, href: string) {
  return path === href || (href !== "/admin" && path.startsWith(href + "/"));
}
function Port() {
  const ist = useClock("Asia/Kolkata"),
    gst = useClock("Asia/Dubai");
  return (
    <div className="ct-port">
      <b>India ⇄ UAE</b>
      <span>
        {ist} IST · {gst} GST
      </span>
    </div>
  );
}

function useClock(tz: string) {
  const [t, setT] = useState("");
  useEffect(() => {
    const fmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz });
    const tick = () => setT(fmt.format(new Date()));
    tick();
    const id = window.setInterval(tick, 15_000);
    return () => window.clearInterval(id);
  }, [tz]);
  return t;
}

function TowerLoading() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center" aria-busy="true">
      <svg width="22" height="22" viewBox="0 0 24 24" className="animate-spin text-fg-3" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="2" />
        <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <span className="sr-only">Opening the tower…</span>
    </div>
  );
}
