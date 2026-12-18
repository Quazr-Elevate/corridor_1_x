import { useState } from "react";
import { api, type Me } from "@/lib/api";
import { useMe } from "@/lib/useMe";
import { DISPLAY_CURRENCIES, useFx, type DisplayCurrency } from "@/components/fx/FxContext";
import { approxPrice, rateDateLabel } from "@/components/products/format";
import { Glyph } from "@/components/seller/Navigation";
import { Icon } from "@/components/ui/Icon";
import { HoldButton } from "@/components/ui/Controls";
import { useNotice, Fact, Head, Labels, Selector, Tile, errorText } from "./Controls";

export function Preferences({ dark, setDark }: { dark: boolean; setDark: (value: boolean) => void }) {
  const { rates, displayCurrency } = useFx();
  const { refetch } = useMe();
  const [saving, setSaving] = useState<DisplayCurrency | null>(null);
  const toast = useNotice();
  const currency = saving ?? displayCurrency;
  const sample = approxPrice(1000, "USD", currency, rates);
  const date = rateDateLabel(rates?.asOf);
  async function choose(next: DisplayCurrency) {
    if (saving || next === displayCurrency) return;
    setSaving(next);
    try {
      await api.updateMe({ displayCurrency: next });
      await refetch();
      toast("Display currency changed to " + next, "verified");
    } catch {
      toast("Couldn’t save your currency. Your previous choice is still active.", "frozen");
    } finally {
      setSaving(null);
    }
  }
  return (
    <div className="preferencesGrid">
      <div className="panel themes">
        <Head title="Appearance" />
        <div className="choices">
          {[false, true].map((night) => (
            <button
              key={String(night)}
              className={"choice " + (night ? "nightChoice" : "dayChoice")}
              aria-pressed={dark === night}
              onClick={() => setDark(night)}
            >
              <span className="scene">
                <span className="mini">
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
              </span>
              <span className="cap">
                <Glyph name={night ? "moon" : "sun"} />
                {night ? "Night Passage" : "Daybreak"}
                <span className="radio">
                  <Icon name="check" />
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="panel values" aria-busy={!!saving}>
        <Head title="Display currency" />
        <p>Applies to listings and filters. Trade currency stays the same.</p>
        <Selector
          label="Display currency"
          selected={currency}
          items={DISPLAY_CURRENCIES}
          choose={choose}
          disabled={!!saving}
        />
        <div className="sample">
          <Tile name="globe" tone="mint" />
          <Labels
            title="Sample listing"
            sub={
              "USD 1,000" +
              (currency === "USD" ? "" : sample ? " · " + (date || "Indicative") : " · Rate unavailable")
            }
          />
          <strong key={currency} aria-live="polite" title={sample?.title}>
            {currency === "USD" ? "$1,000" : (sample?.text ?? "—")}
          </strong>
        </div>
      </div>
    </div>
  );
}

export function Closure({ me, company, keep }: { me: Me; company: string; keep: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function remove() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api.deleteMe();
      window.location.replace("/");
    } catch (e) {
      setBusy(false);
      setError(errorText(e, "Couldn’t close your account. Try again."));
    }
  }
  return (
    <div className="closeGrid panel">
      <div className="closeHead">
        <Tile name="user" />
        <Labels title="Close your account" sub={(me.primary.fullName || me.email) + " · " + company} />
      </div>
      <div className="facts">
        <Fact name="logout" title="Every device signs out" sub="You lose access to the trader portal." />
        <Fact name="user" title="Personal details are erased" sub="Required business records are retained." />
        <Fact
          name="building"
          title="Your business may close"
          sub="If you’re the last active member, the business and its listings close too."
        />
      </div>
      <div className="holdArea">
        <p>This is permanent. Release early to cancel.</p>
        <div className="duo">
          <button className="pill secondary" disabled={busy} onClick={keep}>
            Keep account
          </button>
          <HoldButton
            icon="trash"
            holdMs={1200}
            loading={busy}
            onCommit={remove}
            tone="danger"
            className="pill hold"
          >
            Hold to close
          </HoldButton>
        </div>
        {error && (
          <small className="errorText" role="alert">
            {error}
          </small>
        )}
      </div>
    </div>
  );
}
