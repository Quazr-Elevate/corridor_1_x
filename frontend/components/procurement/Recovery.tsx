"use client";

import { usePageTitle } from "@/components/providers/BrowserAppearance";
import Link from "next/link";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useMe } from "@/lib/useMe";
import { homePath, useLens } from "@/components/trader/lens";
import { Icon } from "@/components/ui/Icon";
import { Logo } from "@/components/ui/Logo";
import { Theme } from "@/components/seller/Navigation";
import "./suite.css";

export function Recovery({ retry, reference }: { retry?: () => void; reference?: string }) {
  const [dark, set] = useTraderTheme();
  const { me } = useMe(),
    { lens } = useLens();
  const home = homePath(me, lens);
  usePageTitle(retry ? "Page unavailable" : "Page not found");
  return (
    <main className="buyer-suite bs-recovery" data-mode={dark ? "dark" : "light"}>
      <header className="bs-header">
        <Logo variant="bare" className="wordmark" href={home} />
        <div className="tools">
          <Theme dark={dark} toggle={() => set(!dark)} />
        </div>
      </header>
      <div className="bs-card bs-empty">
        <Icon name={retry ? "relay" : "route"} size={44} />
        <h1>{retry ? "This view couldn’t load" : "Page not found"}</h1>
        <p>{retry ? "Check your connection and try again." : "Check the link or return to your portal."}</p>
        {reference && <small>Reference · {reference}</small>}
        <div className="spread">
          {retry && (
            <button className="primary" onClick={retry}>
              Try again
            </button>
          )}
          <Link className={retry ? "minor" : "primary"} href={home}>
            Back to home
          </Link>
        </div>
        {!retry && (
          <nav className="recovery-links" aria-label="Other destinations">
            <Link href="/products">Market</Link>
            <Link href="/">Public home</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
          </nav>
        )}
      </div>
    </main>
  );
}
