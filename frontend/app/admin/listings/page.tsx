"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  adminApi,
  docFileUrl,
  errorMessage,
  type AdminListingDetail,
  type AdminListingRow,
  type RevisionChange,
} from "@/lib/adminApi";
import { assetUrl, type ProductCertificate, type ProductRead, type ProductSpec } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Chip, type ChipTone } from "@/components/ui/Chip";
import { Checkbox, HoldButton, Segmented } from "@/components/ui/Controls";
import { Icon } from "@/components/ui/Icon";
import { EmptyState, Notice, Skeleton } from "@/components/ui/Surface";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { RejectSheet } from "@/components/admin/RejectSheet";
import { useTower } from "@/components/shell/TowerShell";
import { Work, Views, Records } from "@/components/admin/Work";
import { fmtAgo, fmtBytes, refId } from "@/components/admin/format";
import { formatQty, priceRangeFigure, specValue } from "@/components/products/format";

const STATUS: Record<ProductRead["status"], { label: string; tone: ChipTone }> = {
  draft: { label: "Draft", tone: "quiet" },
  under_review: { label: "In review", tone: "move" },
  published: { label: "Published", tone: "verified" },
  rejected: { label: "Rejected", tone: "frozen" },
  paused: { label: "Paused", tone: "quiet" },
};

const REJECT_REASONS = [
  "A photo shows a company name, logo or contact details. Replace it.",
  "The description contains contact details. Remove them.",
  "The specifications don’t match the grade stated.",
  "The price range is not realistic for this product. Check the unit and currency.",
  "A document is unreadable or expired. Upload a current copy.",
] as const;

const OVERRIDE_REASONS = [
  "Checked: the flagged words are ordinary trade terms, not contact details.",
  "Checked: the name is a product or variety name, not the seller's.",
] as const;

const FIELD_LABEL: Record<string, string> = {
  name: "Product name",
  category: "Category",
  variety: "Variety",
  description: "Description",
  grade: "Grade",
  hsCode: "HS code",
  originCountry: "Country of origin",
  originState: "State of origin",
  packaging: "Packaging",
  unit: "Unit",
  capacityPerMonth: "Monthly capacity",
  capacityUnit: "Capacity unit",
  leadTimeDays: "Lead time (days)",
  incoterms: "Incoterms",
  portOfLoading: "Port of loading",
  photos: "Photos",
  specs: "Specifications",
};

type Queue = "pending" | "all";

/**
 * Listing review. The queue holds new submissions and edits to published
 * listings. Approving publishes (or applies the edits); rejecting needs a
 * reason the seller will read.
 */
export default function ListingReviewPage() {
  const requests = useRef(0),
    cases = useRef(0);
  const [reading, setReading] = useState(false);
  const toast = useToast();
  const [queue, setQueue] = useState<Queue>("pending");
  const [rows, setRows] = useState<AdminListingRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminListingDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [overriding, setOverriding] = useState(false);
  // A certificate waiting for the reviewer's "no name, logo or address" before buyers can download it.
  const [releasing, setReleasing] = useState<ProductCertificate | null>(null);
  const [checked, setChecked] = useState(false);
  // Certificates opened in this visit; the server checks the audit log too.
  const [openedCerts, setOpenedCerts] = useState<ReadonlySet<string>>(() => new Set());
  const markOpened = useCallback((id: string) => setOpenedCerts((s) => new Set(s).add(id)), []);
  const { can } = useTower();

  const followQueue = useCallback((first?: AdminListingRow) => {
    setSelectedId(first?.id ?? null);
    setDetail(null);
    setDetailError(null);
    setReading(false);
  }, []);

  const load = useCallback(async (which: Queue) => {
    const v = ++requests.current;
    setError(null);
    try {
      const res = await adminApi.listings({ queue: which });
      if (v !== requests.current) return;
      setRows(res.items);
      setSelectedId((cur) => (cur && res.items.some((r) => r.id === cur) ? cur : (res.items[0]?.id ?? null)));
    } catch (e) {
      if (v === requests.current) {
        setRows([]);
        setError(errorMessage(e, "Couldn’t load the listings."));
      }
    }
  }, []);

  useEffect(() => {
    setRows(null);
    void load(queue);
  }, [queue, load]);

  const loadDetail = useCallback(async (id: string) => {
    const version = ++cases.current;
    setDetailError(null);
    try {
      const result = await adminApi.listing(id);
      if (version === cases.current) setDetail(result);
    } catch (e) {
      if (version === cases.current) setDetailError(errorMessage(e, "Couldn’t load this listing."));
    }
  }, []);

  useEffect(() => {
    setDetail(null);
    if (selectedId) void loadDetail(selectedId);
    else cases.current++;
  }, [selectedId, loadDetail]);

  const decide = async (call: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try {
      await call();
      toast(message, "verified");
      const version = cases.current;
      await load(queue);
      if (selectedId && version === cases.current) await loadDetail(selectedId);
    } finally {
      setBusy(false);
    }
  };

  const approve = async () => {
    if (!detail) return;
    try {
      await decide(
        () => adminApi.approveListing(detail.listing.id),
        detail.reviewKind === "revision" ? "Changes approved" : "Listing published",
      );
    } catch (e) {
      toast(errorMessage(e, "Approve failed."));
    }
  };

  // A listing whose only open item is a new document is decided document by document below.
  const waiting = detail?.reviewKind === "new" || detail?.reviewKind === "revision";
  const documentsWaiting = detail?.reviewKind === "documents";
  // Flagged text blocks a plain approval; only a super admin can send it out, with a reason.
  const flagged = !!detail?.leakFlags.length;

  return (
    <Work title="Listing reviews">
      {error && (
        <Notice tone="frozen" action={<Button onClick={() => void load(queue)}>Retry</Button>}>
          {error}
        </Notice>
      )}
      <div className="op-split" data-open={reading && !!selectedId}>
        <Records
          items={rows}
          empty="No listings in this queue."
          disabled={busy}
          filter={{ label: "Category", get: (r) => r.category }}
          selected={(r) => r.id === selectedId}
          onSelectionLost={followQueue}
          match={(r) =>
            [r.name, r.seller.legalName, r.seller.companyCode, r.category, r.reviewKind, r.status, r.id].join(" ")
          }
          heading={
            <Segmented
              label="Which listings"
              value={queue}
              size="sm"
              options={[
                { value: "pending", label: "Waiting" },
                { value: "all", label: "All listings" },
              ]}
              onChange={(q) => {
                if (busy || queue === q) return;
                setSelectedId(null);
                setReading(false);
                setQueue(q);
              }}
            />
          }
          render={(r) => (
            <button
              disabled={busy}
              className="op-line"
              onClick={() => {
                if (selectedId !== r.id) setDetail(null);
                setSelectedId(r.id);
                setReading(true);
              }}
            >
              {r.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={assetUrl(r.photo)} alt="" className="size-10 rounded-control object-cover" />
              ) : (
                <i className="op-glyph">
                  <Icon name="image" />
                </i>
              )}
              <span className="op-gap">
                <b>{r.name}</b>
                <small>
                  {r.seller.legalName ?? "Unnamed business"} · {r.category}
                </small>
              </span>
              <span>
                <Chip tone={r.reviewKind ? "move" : STATUS[r.status].tone} size="sm" noIcon>
                  {r.reviewKind === "revision"
                    ? "Edit"
                    : r.reviewKind === "new"
                      ? "New"
                      : r.reviewKind === "documents"
                        ? "Documents"
                        : STATUS[r.status].label}
                </Chip>
                {r.waitingSince && <small>{fmtAgo(r.waitingSince)}</small>}
              </span>
            </button>
          )}
        />
        <div className="op-read">
          <button className="ct-secondary op-back" onClick={() => setReading(false)}>
            ← Listings
          </button>
          <section key={selectedId} aria-label="Listing" className="op-stack op-paper op-detail op-scroll">
            {detailError ? (
              <Notice tone="frozen" title="Couldn’t load this listing">
                {detailError}
              </Notice>
            ) : !selectedId ? (
              <EmptyState icon="sack" title="Pick a listing" className="py-16">
                Choose one from the queue to review it.
              </EmptyState>
            ) : !detail || detail.listing.id !== selectedId ? (
              <div className="space-y-4">
                <Skeleton className="h-8 w-2/3 rounded-full" />
                <Skeleton className="h-40 w-full rounded-card" />
                <Skeleton className="h-40 w-full rounded-card" />
              </div>
            ) : (
              <ListingDetail
                detail={detail}
                busy={busy}
                onOpenCertificate={markOpened}
                onCertificate={(cert, visibility) => {
                  if (visibility === "downloadable") {
                    setChecked(false);
                    setReleasing(cert);
                    return;
                  }
                  decide(
                    () => adminApi.setCertificateVisibility(detail.listing.id, cert.id, visibility),
                    "Document set to internal",
                  ).catch((e) => toast(errorMessage(e, "Couldn’t change the document.")));
                }}
                footer={
                  waiting ? (
                    <div className="mt-8 flex flex-wrap items-center justify-end gap-3 border-t border-line pt-6">
                      <Button variant="danger" onClick={() => setRejecting(true)} disabled={busy}>
                        Reject…
                      </Button>
                      {flagged ? (
                        can("listings.override") ? (
                          <Button variant="secondary" onClick={() => setOverriding(true)} disabled={busy}>
                            Approve with a reason…
                          </Button>
                        ) : (
                          <span className="t-sub text-fg-3">Flagged text: reject so the seller can fix it.</span>
                        )
                      ) : (
                        <HoldButton tone="commit" onCommit={approve} loading={busy}>
                          {detail.reviewKind === "revision" ? "Approve changes" : "Approve and publish"}
                        </HoldButton>
                      )}
                    </div>
                  ) : documentsWaiting ? (
                    <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
                      <p className="t-sub text-fg-3">
                        A document was added after the listing went live. Set each new one to internal or downloadable
                        in Documents.
                      </p>
                      <Button variant="danger" onClick={() => setRejecting(true)} disabled={busy}>
                        Take down…
                      </Button>
                    </div>
                  ) : detail.listing.status === "published" || detail.listing.status === "paused" ? (
                    <div className="mt-8 flex justify-end border-t border-line pt-6">
                      <Button variant="danger" onClick={() => setRejecting(true)} disabled={busy}>
                        Take down…
                      </Button>
                    </div>
                  ) : null
                }
              />
            )}
          </section>
        </div>
      </div>
      <RejectSheet
        open={rejecting}
        onClose={() => setRejecting(false)}
        title={
          detail?.reviewKind === "revision"
            ? "Reject these changes"
            : detail?.reviewKind === "new"
              ? "Reject this listing"
              : "Take this listing down"
        }
        description={
          detail?.reviewKind === "revision"
            ? "The published version stays in the market. The seller sees your reason."
            : "The seller sees your reason and can fix the listing and submit it again."
        }
        quickReasons={REJECT_REASONS}
        submitLabel={detail?.reviewKind ? "Reject" : "Take down"}
        onSubmit={async (reason) => {
          if (!detail) return;
          await decide(() => adminApi.rejectListing(detail.listing.id, reason), "Seller notified in their listing");
        }}
      />

      <Sheet
        className="ct-sheet"
        open={!!releasing}
        onClose={() => setReleasing(null)}
        title="Let buyers download this document"
        description="Lab reports and certificates often print the exporter’s name. Open the file and check every page first."
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="quiet" onClick={() => setReleasing(null)}>
              Cancel
            </Button>
            <Button
              disabled={!checked || busy || !releasing || !openedCerts.has(releasing.id)}
              onClick={async () => {
                if (!detail || !releasing) return;
                const cert = releasing;
                setReleasing(null);
                await decide(
                  () => adminApi.setCertificateVisibility(detail.listing.id, cert.id, "downloadable", true),
                  "Buyers can now download it",
                ).catch((e) => toast(errorMessage(e, "Couldn’t change the document.")));
              }}
            >
              Allow download
            </Button>
          </div>
        }
      >
        {releasing ? (
          <a
            href={docFileUrl(releasing.url)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => markOpened(releasing.id)}
            className="relief-sm mb-4 flex items-center gap-3 rounded-control px-4 py-3 text-fg transition-colors hover:bg-fg/5"
          >
            <Icon name="doc-check" size={18} className="shrink-0 text-fg-3" />
            <span className="min-w-0 flex-1">
              <span className="t-body block truncate">Open {releasing.name}</span>
              <span className="t-sub block text-fg-3">
                {openedCerts.has(releasing.id)
                  ? "Opened — check every page."
                  : "Required before buyers can download it. Opening is logged."}
              </span>
            </span>
            <Icon
              name={openedCerts.has(releasing.id) ? "check" : "arrow-up-right"}
              size={16}
              className="shrink-0 text-fg-3"
            />
          </a>
        ) : null}
        <Checkbox
          checked={checked}
          onChange={setChecked}
          label="I opened this file and it shows no company name, logo, address or contact details."
        />
      </Sheet>

      <RejectSheet
        open={overriding}
        onClose={() => setOverriding(false)}
        title="Approve flagged text"
        description="The filter found text that may reveal the seller. Approve only if you have checked it. Your reason is kept in the audit log."
        quickReasons={OVERRIDE_REASONS}
        submitLabel="Approve"
        onSubmit={async (reason) => {
          if (!detail) return;
          await decide(
            () => adminApi.approveListing(detail.listing.id, reason),
            detail.reviewKind === "revision" ? "Changes approved" : "Listing published",
          );
        }}
      />
    </Work>
  );
}

function ListingDetail({
  detail,
  busy,
  onCertificate,
  onOpenCertificate,
  footer,
}: {
  detail: AdminListingDetail;
  busy: boolean;
  onCertificate: (cert: ProductCertificate, visibility: "internal" | "downloadable") => void;
  onOpenCertificate: (certificateId: string) => void;
  footer: React.ReactNode;
}) {
  const p = detail.listing;
  const awaitingDecision = detail.reviewKind === "new" || detail.reviewKind === "revision";
  const rows: Array<[string, string | null]> = [
    ["Category", p.category],
    ["Grade", p.grade],
    ["Variety", p.variety],
    ["HS code", p.hsCode],
    ["Origin", [p.originState, p.originCountry].filter(Boolean).join(", ") || null],
    ["Packaging", p.packaging],
    ["Volume", formatQty(p.quantity, p.unit)],
    ["Minimum order", formatQty(p.moq, p.unit)],
    ["Monthly capacity", formatQty(p.capacityPerMonth, p.capacityUnit || p.unit)],
    ["Lead time", p.leadTimeDays === null ? null : `${p.leadTimeDays} days`],
    ["Price range", p.priceMin ? priceRangeFigure(p.priceMin, p.priceMax, p.unit, p.currency) : null],
    ["Price valid until", p.priceValidUntil],
    ["Incoterms", p.incoterms.join(" · ") || null],
    ["Port of loading", p.portOfLoading],
  ];
  return (
    <div className="op-stack">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="t-code text-fg-3">{refId("LST", p.id)}</p>
          <h2 className="t-title2 mt-1 break-words text-fg">{p.name}</h2>
          <p className="t-sub mt-1 text-fg-3">
            {detail.seller.companyCode ? <span className="t-code mr-2">{detail.seller.companyCode}</span> : null}
            {detail.seller.legalName ?? "Unnamed business"}
            {detail.seller.state ? ` · ${detail.seller.state}` : ""}
            {detail.seller.verified ? "" : " · business not verified"}
          </p>
        </div>
        <Chip tone={STATUS[p.status].tone} noIcon>
          {STATUS[p.status].label}
        </Chip>
      </div>

      <Views
        label="Listing review"
        initial={detail.reviewKind === "documents" ? "Documents" : "Product"}
        views={[
          {
            name: "Product",
            body: (
              <div>
                {" "}
                {detail.leakFlags.length ? (
                  // Worded as a call to act only while there is something to approve;
                  // on a published or rejected listing it is context for the reader.
                  <Notice
                    tone={awaitingDecision ? "move" : "info"}
                    title={awaitingDecision ? "Check this text before approving" : "Reviewer flags"}
                    className="mt-6"
                  >
                    <ul className="space-y-1">
                      {detail.leakFlags.map((f) => (
                        <li key={f.field}>
                          <span className="t-code">{f.field}</span>: {f.reasons.join(", ")}
                        </li>
                      ))}
                    </ul>
                  </Notice>
                ) : null}
                {detail.reviewKind === "revision" ? (
                  <div className="mt-6">
                    <p className="t-label text-fg-3">Proposed changes</p>
                    <ul className="mt-3 space-y-3">
                      {detail.changes.map((c) => (
                        <ChangeRow key={c.field} change={c} />
                      ))}
                    </ul>
                    <p className="t-sub mt-3 text-fg-3">Everything below is the published version buyers see now.</p>
                  </div>
                ) : null}
                {p.rejectionReason ? (
                  <Notice tone="frozen" title="Last rejection" className="mt-6">
                    {p.rejectionReason}
                  </Notice>
                ) : null}
                {p.photos.length ? (
                  <ul className="mt-6 grid grid-cols-3 gap-3 sm:grid-cols-5">
                    {p.photos.map((rel) => (
                      <li key={rel}>
                        <a href={assetUrl(rel)} target="_blank" rel="noopener noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={assetUrl(rel)}
                            alt="Listing photo"
                            className="aspect-square w-full rounded-control object-cover"
                          />
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="t-sub mt-6 text-fg-3">No photos.</p>
                )}
                <dl className="mt-6 grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
                  {rows.map(([label, value]) => (
                    <div key={label} className="flex items-baseline justify-between gap-4 border-b border-line pb-2">
                      <dt className="t-sub text-fg-3">{label}</dt>
                      <dd className={cn("t-body text-right", value ? "text-fg" : "text-fg-3")}>
                        {value ?? "Not filled"}
                      </dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-6">
                  <p className="t-label text-fg-3">Description</p>
                  <p className="t-body mt-2 whitespace-pre-line break-words text-fg-2">{p.description ?? "None."}</p>
                </div>
                <div className="mt-6">
                  <p className="t-label text-fg-3">Specifications</p>
                  <SpecList specs={p.specs} />
                </div>
              </div>
            ),
          },
          {
            name: "Documents",
            body: (
              <div className="mt-1">
                <p className="t-label text-fg-3">Documents</p>
                {p.certificates.length === 0 ? (
                  <p className="t-sub mt-2 text-fg-3">None uploaded.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {p.certificates.map((c) => (
                      <li key={c.id} className="relief-sm flex flex-wrap items-center gap-3 rounded-control px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="t-body truncate text-fg">{c.name}</p>
                          <a
                            href={docFileUrl(c.url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Opening the file is logged"
                            onClick={() => onOpenCertificate(c.id)}
                            className="t-sub block truncate text-fg-3 underline underline-offset-4"
                          >
                            {c.filename} · {fmtBytes(c.sizeBytes)}
                          </a>
                        </div>
                        <Segmented
                          label={`Who can see ${c.name}`}
                          size="sm"
                          value={c.visibility}
                          onChange={(v) => !busy && onCertificate(c, v)}
                          options={[
                            { value: "internal", label: "Internal" },
                            { value: "downloadable", label: "Buyers can download" },
                          ]}
                        />
                      </li>
                    ))}
                  </ul>
                )}
                <p className="t-sub mt-3 text-fg-3">
                  A downloadable document is shown to verified buyers by its type, without the filename. Check it
                  doesn’t name the seller before you allow it.
                </p>
              </div>
            ),
          },
          {
            name: "Decision",
            available: !!footer,
            body: (
              <div>
                {detail.leakFlags.length ? (
                  <Notice tone="frozen">Check flagged details in Product before deciding.</Notice>
                ) : (
                  <p className="t-body">Check the product and documents before deciding.</p>
                )}
                {footer}
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}

function SpecList({ specs }: { specs: ProductSpec[] }) {
  if (!specs.length) return <p className="t-sub mt-2 text-fg-3">None stated.</p>;
  return (
    <dl className="mt-2 divide-y divide-line">
      {specs.map((s) => (
        <div key={s.parameterId} className="flex items-baseline justify-between gap-4 py-2">
          <dt className="t-body text-fg-2">
            {s.name}
            {s.testMethod ? <span className="t-foot ml-2 text-fg-3">{s.testMethod}</span> : null}
          </dt>
          <dd className="t-code tabular text-fg">{specValue(s.value, s.unit, s.operator)}</dd>
        </div>
      ))}
    </dl>
  );
}

function show(value: unknown): React.ReactNode {
  if (value === null || value === undefined || value === "") return <span className="text-fg-3">Empty</span>;
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-fg-3">None</span>;
    if (typeof value[0] === "object") {
      return (value as ProductSpec[]).map((s) => `${s.name} ${specValue(s.value, s.unit, s.operator)}`).join(" · ");
    }
    return (value as string[]).every((v) => v.startsWith("/uploads/"))
      ? `${value.length} ${value.length === 1 ? "photo" : "photos"}`
      : (value as string[]).join(" · ");
  }
  return String(value);
}

function ChangeRow({ change: c }: { change: RevisionChange }) {
  const photos = c.field === "photos" && Array.isArray(c.proposed) ? (c.proposed as string[]) : null;
  return (
    <li className="well rounded-control p-4">
      <p className="t-label text-fg-3">{FIELD_LABEL[c.field] ?? c.field}</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <p className="t-foot text-fg-3">Published</p>
          <p className="t-body mt-0.5 break-words text-fg-2">{show(c.current)}</p>
        </div>
        <div className="min-w-0">
          <p className="t-foot text-amber">Proposed</p>
          <p className="t-body mt-0.5 break-words text-fg">{show(c.proposed)}</p>
          {photos ? (
            <ul className="mt-2 flex flex-wrap gap-2">
              {photos.map((rel) => (
                <li key={rel}>
                  <a href={assetUrl(rel)} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={assetUrl(rel)} alt="Proposed photo" className="size-16 rounded-control object-cover" />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </li>
  );
}
