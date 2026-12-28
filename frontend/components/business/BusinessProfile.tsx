"use client";

import { marketReturnPath } from "@/lib/productFilters";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiError, type Me } from "@/lib/api";
import { canSubmit, fieldByKey, MANDATORY_FIELDS } from "@/lib/verification";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useDirtyFlag, useUnsavedGuard } from "@/lib/useUnsavedGuard";
import { countryName } from "@/components/account/countries";
import { Navigation } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { homePath, useLens } from "@/components/trader/lens";
import { Icon } from "@/components/ui/Icon";
import { HoldButton } from "@/components/ui/Controls";
import { useToast } from "@/components/ui/Toast";
import { BrandingSection } from "./BrandingSection";
import { CompanyDetails, CompanyForm, PassportLink } from "./CompanyDetails";
import { DocumentEditor, KybSection } from "./KybSection";
import { Identity, Menu, Progress, type Section } from "./ProfileOverview";
import { ReviewConfirmProvider } from "./ReviewConfirm";
import { ProfileDialog } from "./ProfileDialog";
import { companyValues, useProfile, type Entry, type Company } from "./useProfile";

type Modal = "progress" | "help" | "privacy" | "review" | "send";

export function BusinessProfile({ me, refetch }: { me: Me; refetch: () => Promise<void> }) {
  const router = useRouter();
  const params = useSearchParams();
  const { lens } = useLens();
  const [dark, setDark] = useTraderTheme();
  const toast = useToast();
  const { confirmIfDirty, isDirty } = useUnsavedGuard();
  const welcome = params.get("welcome") === "1";
  const market = welcome ? marketReturnPath(params.get("next")) : null;
  const v = me.verification;
  const rejected = v.status === "rejected";
  const flagged = rejected ? (v.rejectedItems ?? []) : [];
  const first = fieldByKey(flagged[0] || "");
  const needsCompany = MANDATORY_FIELDS.some((f) => v.missing.includes(f.key));
  const [section, setSection] = useState<Section>(first?.section === "documents" ? "Documents" : "Company");
  const [editing, setEditing] = useState(
    needsCompany || first?.section === "company" || (welcome && v.status === "draft"),
  );
  const [brandDirty, setBrandDirty] = useState(false);
  const [draft, setDraft] = useState<Partial<Company>>({});
  const [panel, setPanel] = useState<Panel | null>(null);
  const [modal, setModal] = useState<Modal>();
  const [entry, setEntry] = useState<Entry>();
  const [sending, setSending] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const initial = companyValues(me);
  const value = { ...initial, ...draft };
  const dirty = (Object.keys(value) as (keyof Company)[]).some((k) => value[k].trim() !== initial[k].trim());
  useDirtyFlag(dirty || brandDirty);
  const profile = useProfile(me, value.country);
  const { entries, countries, report, wallet, preview, problem, loading } = profile;
  const name = initial.legalName || "Your business";
  const country = countries.find((c) => c.code === value.country);
  const location = countries.find((c) => c.code === initial.country);
  const countryLabel = country?.name || countryName(value.country) || value.country;
  const savedLocation = [location?.flag, location?.name || countryName(initial.country) || initial.country]
    .filter(Boolean)
    .join(" ");
  const ready = canSubmit(v) && !dirty && !problem && !loading && profile.current;
  const close = () => setModal(undefined);
  const review = () => setModal("review");
  const showProgress = () => setModal("progress");
  const toggle = () => setDark(!dark);

  function change(next: Section, perform?: () => void) {
    const apply = () => {
      close();
      setSection(next);
      perform?.();
    };
    if (brandDirty && next !== section) confirmIfDirty(apply);
    else apply();
  }
  function jump(key: string) {
    const field = fieldByKey(key);
    if (field?.section === "documents" && !preview) {
      change("Documents", () => setEntry(entries.find((e) => e.key === key || "doc:" + e.doc?.id === key)));
    } else {
      change("Company", () => {
        setEditing(true);
        requestAnimationFrame(() =>
          document.getElementById(field?.anchor || "country")?.focus({ preventScroll: true }),
        );
      });
    }
  }

  // Preserve links from the onboarding checklist and the older Passport page.
  const focus = params.get("focus");
  const [anchor, setAnchor] = useState("");
  useEffect(() => {
    const read = () => setAnchor(focus || window.location.hash.slice(1));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [focus]);
  useEffect(() => {
    if (!anchor || anchor === "__guard" || loading || problem) return;
    const field = MANDATORY_FIELDS.find((f) => f.anchor === anchor);
    const target = entries.find((e) => fieldByKey(e.key)?.anchor === anchor || "doc-" + e.doc?.id === anchor);
    const frame = requestAnimationFrame(() => {
      if (field) {
        setSection("Company");
        setEditing(true);
        requestAnimationFrame(() => document.getElementById(anchor)?.focus({ preventScroll: true }));
      } else if (target || anchor === "section-kyb") {
        setSection("Documents");
        setEntry(target);
      } else if (anchor === "branding") setSection("Branding");
      setAnchor("");
    });
    return () => cancelAnimationFrame(frame);
  }, [anchor, entries, loading, problem]);
  useEffect(() => {
    function search(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        setPanel("search");
      }
    }
    window.addEventListener("keydown", search);
    return () => window.removeEventListener("keydown", search);
  }, []);

  async function saved() {
    await refetch();
    setDraft({});
    setEditing(false);
    setSection(v.status === "verified" ? "Company" : "Documents");
  }
  function cancel() {
    if (welcome || needsCompany) confirmIfDirty(() => router.push(market ?? homePath(me, lens)));
    else {
      setEditing(false);
      setDraft({});
    }
  }
  function send() {
    setSubmitError("");
    setModal("send");
  }
  async function submit() {
    if (sending || !ready) return;
    setSending(true);
    try {
      await api.submitForVerification();
      await refetch();
      close();
      toast("Sent for verification", "verified");
      if (market) router.replace(market);
    } catch (e) {
      setSubmitError(e instanceof ApiError ? e.message : "Couldn’t send for verification. Try again.");
      await refetch();
    } finally {
      setSending(false);
    }
  }

  const reviewAction = ready ? (
    <button className="mainAction" onClick={send}>
      {rejected ? "Resubmit for review" : "Submit for review"}
    </button>
  ) : dirty ? (
    <button className="soft" onClick={() => change("Company")}>
      Finish company details
    </button>
  ) : rejected ? (
    <button className="soft" onClick={review}>
      Review note
    </button>
  ) : v.status === "verified" && section !== "Documents" ? (
    <button className="soft" onClick={() => change("Documents")}>
      <Icon name="doc-check" />
      View documents
    </button>
  ) : (
    <button className="soft" onClick={() => setModal("help")}>
      <Icon name="clock" />
      How verification works
    </button>
  );

  const checks = { profile, country: countryLabel, jump, action: reviewAction, help: () => setModal("help") };
  const fallback = problem ? (
    <div role="alert" className="bp-problem">
      <p>{problem}</p>
      <button
        className="soft"
        onClick={() => {
          profile.retry();
          void refetch();
        }}
      >
        Try again
      </button>
    </div>
  ) : loading ? (
    <div className="bp-problem" role="status">
      Loading requirements…
    </div>
  ) : null;
  return (
    <div
      className="seller-home bp"
      data-mode={dark ? "dark" : "light"}
      onClickCapture={(e) => {
        const link = (e.target as Element).closest("a");
        if (!link || link.target === "_blank" || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        if (isDirty) {
          e.preventDefault();
          e.stopPropagation();
          confirmIfDirty(() => {
            setDraft({});
            setPanel(null);
            router.push(link.href);
          });
        }
      }}
    >
      <ReviewConfirmProvider verified={v.status === "verified"}>
        <Navigation
          {...{ me, dark, toggle, setPanel }}
          credits={wallet?.balance ?? null}
          alerts={Number(rejected || v.status === "pending_verification")}
        />
        <Identity
          {...{ me, name, dark, toggle, profile, showProgress }}
          location={savedLocation}
          brand={() => change("Branding")}
        />
        <div className="bp-body">
          <Menu {...{ profile, change }} current={section} privacy={() => setModal("privacy")} />
          <section className="panel detail" aria-label="Profile details">
            <div key={section} className="bp-view">
              {section === "Company" ? (
                editing ? (
                  <CompanyForm
                    {...{ me, value, profile, welcome, saved, cancel, review }}
                    change={(patch) => setDraft((d) => ({ ...d, ...patch }))}
                  />
                ) : (
                  <CompanyDetails
                    {...{ me, review }}
                    location={savedLocation}
                    edit={() => setEditing(true)}
                    brand={() => change("Branding")}
                    documents={() => change("Documents")}
                  />
                )
              ) : section === "Documents" ? (
                fallback || (
                  <KybSection
                    {...{ profile, review }}
                    open={setEntry}
                    company={() => change("Company")}
                    action={reviewAction}
                    save={refetch}
                  />
                )
              ) : (
                <BrandingSection {...{ me, name }} refresh={refetch} onDirty={setBrandDirty} />
              )}
            </div>
          </section>
          <aside className="panel progress">{fallback || <Progress {...checks} />}</aside>
        </div>
        {panel && <SellerPanel {...{ me, panel, setPanel, wallet }} summary={null} alerts={[]} />}
        {entry && !preview && (
          <DocumentEditor
            entry={entry}
            close={() => setEntry(undefined)}
            reason={
              flagged.includes(entry.key) || flagged.includes("doc:" + entry.doc?.id) ? v.rejectedReason : undefined
            }
            saved={async () => {
              await refetch();
              setEntry(undefined);
            }}
          />
        )}
        {modal === "progress" && (
          <ProfileDialog title="Verification progress" close={close}>
            {fallback || <Progress {...checks} modal />}
            {rejected && (
              <button className="textlink" onClick={review}>
                Reviewer’s note <Icon name="chevron-right" />
              </button>
            )}
            <PassportLink />
          </ProfileDialog>
        )}
        {modal === "review" && (
          <ProfileDialog title="Reviewer’s note" close={close}>
            <p>{v.rejectedReason || "Check the highlighted items before sending again."}</p>
            {flagged.map((key, i) => (
              <button className="soft" key={key} onClick={() => jump(key)}>
                {v.rejectedItemLabels?.[i] || fieldByKey(key)?.label || "View details"} <Icon name="chevron-right" />
              </button>
            ))}
            {ready && (
              <button className="mainAction" onClick={send}>
                Resubmit for review
              </button>
            )}
          </ProfileDialog>
        )}
        {modal === "send" && (
          <ProfileDialog
            decision title={rejected ? "Resubmit for review?" : "Submit for review?"}
            close={() => {
              if (!sending) close();
            }}
          >
            <p>Send your saved company details and documents to Corridor for verification.</p>
            {submitError && (
              <p role="alert" className="issueMsg">
                {submitError}
              </p>
            )}
            <div className="actions">
              <button className="quiet" onClick={close} disabled={sending}>
                Cancel
              </button>
              <HoldButton size="md" loading={sending} disabled={!ready} onCommit={submit}>
                Send for review
              </HoldButton>
            </div>
          </ProfileDialog>
        )}
        {(modal === "help" || modal === "privacy") && (
          <ProfileDialog title={modal === "help" ? "How verification works" : "Document privacy"} close={close}>
            {modal === "help" && (
              <p>
                Save your registered company details, then add the documents required for your country. Send them for
                review when your checklist is complete.
              </p>
            )}
            <p>
              Other traders see your company code. Your address and verification files stay private. Only reveal numbers
              when you need to check them.
            </p>
            <p>Your logo and banner are public and optional. Changing either keeps your verification status.</p>
            <PassportLink />
          </ProfileDialog>
        )}
      </ReviewConfirmProvider>
    </div>
  );
}
