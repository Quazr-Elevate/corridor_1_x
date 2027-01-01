import { useState } from "react";
import { assetUrl, type Me } from "@/lib/api";
import { formatDay, statusMeta, verificationCounts } from "@/lib/verification";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Theme } from "@/components/seller/Navigation";
import type { Profile } from "./useProfile";

export const sections = ["Company", "Documents", "Branding"] as const;
export type Section = (typeof sections)[number];

export function initials(value: string) {
  return value
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

export function Identity({
  me,
  name,
  location,
  dark,
  toggle,
  profile,
  showProgress,
  brand,
}: {
  me: Me;
  name: string;
  location: string;
  dark: boolean;
  toggle: () => void;
  profile: Profile;
  showProgress: () => void;
  brand: () => void;
}) {
  const { status } = me.verification;
  const { filled, total } = verificationCounts(profile.report);
  const verified = status === "verified",
    rejected = status === "rejected";
  const label = status === "draft" ? "In progress" : statusMeta(status).label;
  const photo = assetUrl(me.branding?.bannerUrl);
  const logo = assetUrl(me.branding?.logoUrl);
  return (
    <section className="bp-identity" aria-label="Business identity">
      <div className="photo" style={photo ? { backgroundImage: `url(${JSON.stringify(photo)})` } : undefined} />
      <button className="brandMark" onClick={brand} aria-label={logo ? "Edit business logo" : `${initials(name)}, edit business logo`}>
        {logo ? (
          <span className="logo-image" style={{ backgroundImage: `url(${JSON.stringify(logo)})` }} />
        ) : (
          initials(name)
        )}
        <i>
          <Icon name="image" />
        </i>
      </button>
      <div className="nameBox">
        <div className="identity-line">
          <h1 title={name}>{name}</h1>
          <button onClick={showProgress} className={`badge ${status}`}>
            <Icon name={verified ? "shield" : rejected ? "alert" : "clock"} />
            {label}
          </button>
        </div>
        <div className="place">
          {location}
          <i />
          {(verified && me.companyCode) || "Business profile"}
        </div>
      </div>
      <div className="coverTools">
        <Theme {...{ dark, toggle }} />
        <button className="glass editCover" onClick={brand} aria-label="Edit branding">
          <Icon name="image" />
          <span>Edit branding</span>
        </button>
      </div>
      <button className="mobileProgress" onClick={showProgress}>
        <span>
          {profile.preview
            ? "Country preview"
            : rejected
              ? "Review feedback"
              : verified
                ? "Business verified"
                : "Profile progress"}
        </span>
        <span>
          {filled} of {total} <Icon name="chevron-right" />
        </span>
        <span className="meter">
          <i style={{ width: `${(100 * filled) / total}%` }} />
        </span>
      </button>
    </section>
  );
}

const icons: IconName[] = ["building", "file", "image"];

export function Menu({
  current,
  change,
  profile,
  privacy,
}: {
  current: Section;
  change: (section: Section) => void;
  profile: Profile;
  privacy: () => void;
}) {
  const keys = profile.report.missing;
  const required = keys.filter((k) => k.startsWith("kyb:")).length;
  const corrections = profile.entries.filter((e) => e.doc?.status === "rejected").length;
  const count = keys.length - required;
  const notes = [
    count ? `${count} ${count === 1 ? "item" : "items"} left` : "Complete",
    profile.loading || profile.problem
      ? "Check requirements"
      : corrections
        ? `${corrections} to fix`
        : required
          ? `${required} required`
          : "Complete",
    "Optional",
  ];
  return (
    <aside aria-label="Business profile sections" className="panel profileMenu">
      <h2>Business profile</h2>
      <div
        className="tabs"
        role="group"
        aria-label="Profile sections"
        style={{ "--pos": sections.indexOf(current) } as React.CSSProperties}
      >
        {sections.map((name, i) => (
          <button
            type="button"
            key={name}
            onClick={() => change(name)}
            className={`section-btn ${i === 1 && corrections ? "issue" : ""}`}
            data-go={name.toLowerCase()}
            aria-pressed={name === current}
          >
            <span className="tile">
              <Icon name={icons[i]} />
            </span>
            <span>
              <b>
                {name}
                {!i && <span className="full"> details</span>}
              </b>
              <small>{notes[i]}</small>
            </span>
            <Icon name={i === 1 && corrections ? "alert" : "chevron-right"} />
          </button>
        ))}
      </div>
      <div className="privacy">
        <div aria-hidden="true" className="folio" />
        <b>
          <Icon name="lock" /> Private by default
        </b>
        <p>Only you and the verification team can see your documents.</p>
        <button onClick={privacy} className="textlink">
          How we protect your data <Icon name="chevron-right" />
        </button>
      </div>
    </aside>
  );
}

function Dial({
  total,
  filled,
  verified,
  rejected,
}: {
  total: number;
  filled: number;
  verified: boolean;
  rejected: boolean;
}) {
  const angle = 300 / total;
  return (
    <div className="bp-dial" role="img" aria-label={`${filled} of ${total} items complete`}>
      <svg className="day-progress" viewBox="0 0 140 140" fill="none" strokeWidth="7" strokeLinecap="round" aria-hidden="true">
        <circle cx="70" cy="70" r="62" stroke={rejected ? "var(--danger)" : "var(--groove)"} />
        {filled > 0 && (
          <circle cx="70" cy="70" r="62" pathLength={total} transform="rotate(135 70 70)"
            stroke="var(--meter)" strokeDasharray={`${filled} ${total}`} />
        )}
      </svg>
      <svg className="night-progress" viewBox="0 0 140 140" fill="none" strokeWidth="6.4" strokeLinecap="round" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <circle
            key={i}
            cx="70"
            cy="70"
            r="60"
            pathLength="360"
            transform={`rotate(${123 + i * angle} 70 70)`}
            stroke={i < filled ? "var(--meter)" : rejected ? "var(--danger)" : "var(--groove)"}
            strokeDasharray={`${angle - Math.min(6, angle / 4)} 360`}
          />
        ))}
      </svg>
      <span className="innerDial">
        {verified ? (
          <Icon name="shield" />
        ) : (
          <>
            <strong>
              {filled}
              <span>/{total}</span>
            </strong>
            <small>Complete</small>
          </>
        )}
      </span>
    </div>
  );
}

export function Progress({
  profile,
  country,
  jump,
  action,
  help,
  modal = false,
}: {
  profile: Profile;
  country: string;
  jump: (key: string) => void;
  action: React.ReactNode;
  help: () => void;
  modal?: boolean;
}) {
  const [page, setPage] = useState(0);
  const { report, missing, checklist, preview } = profile;
  const { filled, total } = verificationCounts(report);
  const verified = !preview && report.status === "verified";
  const rejected = !preview && report.status === "rejected";
  const pending = !preview && report.status === "pending_verification";
  const pages = Math.ceil(checklist.length / 5);
  const index = Math.min(page, pages - 1);
  const heading = preview
    ? "Country preview"
    : verified
      ? "Business verified"
      : pending
        ? "Under review"
        : rejected
          ? "Changes requested"
          : missing.size
            ? `${missing.size} ${missing.size === 1 ? "item" : "items"} left`
            : "Ready to submit";
  const date = formatDay(verified ? report.verifiedAt : report.submittedAt);
  return (
    <>
      {!modal && (
        <div className="head">
          <h2>Verification</h2>
          <button className="circle" aria-label="About verification" onClick={help}>
            <Icon name="info" />
          </button>
        </div>
      )}
      <div className="dialBox">
        <Dial {...{ total, filled, verified, rejected }} />
        <div className="dialNotes">
          <b>{heading}</b>
          <small>
            {verified && date
              ? "Verified on " + date
              : pending && date
                ? "Sent on " + date
                : rejected
                  ? "See reviewer’s note"
                  : "Required for " + country}
          </small>
        </div>
      </div>
      <div className="checklist">
        {checklist.slice(index * 5, index * 5 + 5).map(({ key, label }) => {
          const issue = rejected && report.rejectedItems?.includes(key);
          const done = !missing.has(key);
          return (
            <button key={key} className={issue ? "flagged" : ""} onClick={() => jump(key)}>
              <i className={issue ? "bp-attention" : done ? "success" : ""}>
                {issue ? <Icon name="alert" /> : done && <Icon name="check" />}
              </i>
              <span title={label}>{label}</span>
              {issue ? <small>Review</small> : <Icon name="chevron-right" />}
            </button>
          );
        })}
      </div>
      {pages > 1 && <Pager {...{ index, pages, setPage }} />}
      {action}
    </>
  );
}

export function Pager({ index, pages, setPage }: { index: number; pages: number; setPage: (n: number) => void }) {
  return (
    <div className="bp-pages">
      <button aria-label="Previous page" disabled={!index} onClick={() => setPage(index - 1)}>
        <Icon name="chevron-left" />
      </button>
      <span>
        {index + 1} / {pages}
      </span>
      <button aria-label="Next page" disabled={index + 1 >= pages} onClick={() => setPage(index + 1)}>
        <Icon name="chevron-right" />
      </button>
    </div>
  );
}
