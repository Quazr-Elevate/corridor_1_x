"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { api, assetUrl, ApiError, type VerificationDoc } from "@/lib/api";
import { formatDay } from "@/lib/verification";
import { Input } from "@/components/ui/Field";
import { HoldButton } from "@/components/ui/Controls";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { useReviewConfirm } from "./ReviewConfirm";
import { ProfileDialog } from "./ProfileDialog";
import { Pager } from "./ProfileOverview";
import type { Entry, Profile } from "./useProfile";
const MAX_MB = 10;
const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp";

function errorText(e: unknown, fallback: string): string {
  if (e instanceof ApiError && e.status === 429) return "Too many attempts. Wait a moment and try again.";
  return e instanceof Error ? e.message : fallback;
}

function fileProblem(file: File): string | null {
  if (!/\.(pdf|jpe?g|png|webp)$/i.test(file.name) && !/^(application\/pdf|image\/(jpeg|png|webp))$/.test(file.type))
    return "Only PDF, JPG, PNG or WEBP files.";
  if (file.size > MAX_MB * 1024 * 1024) return `${file.name} is larger than ${MAX_MB} MB.`;
  if (file.size === 0) return "That file is empty.";
  return null;
}

const other: Entry = { key: "other", label: "Other document" };

function Row({ entry, open, flagged }: { entry: Entry; open: (e: Entry) => void; flagged: boolean }) {
  const { type, doc, label } = entry;
  const format =
    type &&
    {
      value: "Number",
      file: "File",
      value_and_file: "Number and file",
      value_or_file: "Number or file",
    }[type.inputKind];
  const requirement = type?.isMandatory ? "Required" : "Optional";
  const hint =
    (doc?.hasValue && doc.valueMasked) ||
    doc?.filename ||
    (doc?.hasFile && "File uploaded") ||
    (format ? requirement + " · " + format : requirement);
  return (
    <button type="button" className={`docLine ${flagged ? "issue" : ""}`} onClick={() => open(entry)}>
      <span className="tile">
        <Icon name={type?.inputKind === "value" ? "passport" : "file"} />
      </span>
      <span>
        <b title={label}>{label}</b>
        <small title={hint}>{hint}</small>
      </span>
      {flagged ? (
        <span className="fixCount">Review</span>
      ) : doc ? (
        <span className="okTag">
          <Icon name="check" />
          {doc.status === "approved" ? "Approved" : "Saved"}
        </span>
      ) : (
        <span className="addText">
          <Icon name="plus" />
          Add
        </span>
      )}
      <Icon name="chevron-right" />
    </button>
  );
}

export function KybSection({
  profile,
  open,
  review,
  company,
  action,
  save,
}: {
  profile: Profile;
  open: (e: Entry) => void;
  review: () => void;
  company: () => void;
  action: ReactNode;
  save: () => Promise<void>;
}) {
  const [position, setPosition] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState("");
  const { report, entries, missing, preview } = profile;
  const flagged = (e: Entry) =>
    !preview &&
    (e.doc?.status === "rejected" ||
      (report.status === "rejected" &&
        (report.rejectedItems?.includes(e.key) || report.rejectedItems?.includes("doc:" + e.doc?.id))));
  const corrections = entries.filter((e) => flagged(e) && (e.doc?.status === "rejected" || missing.has(e.key)));
  const ordered = [...entries].sort(
    (a, b) => Number(flagged(b)) - Number(flagged(a)) || Number(!!b.type?.isMandatory) - Number(!!a.type?.isMandatory),
  );
  const list = [...ordered, other];
  const pages = Math.ceil(list.length / 3);
  const index = Math.min(position, pages - 1);
  const toast = useToast();
  const confirm = useReviewConfirm();
  const [busy, setBusy] = useState(false);
  const recommended = ordered.find((e) => missing.has(e.key));
  // Optional corrections must not displace a missing required document.
  const current = recommended ? corrections.find((e) => e.key === recommended.key) : corrections[0];
  const jump = (e: Entry) => (preview ? company() : open(e));

  // Single-number corrections fit the main panel. Multipart entries use
  // the same full editor as new documents so both inputs stay reachable.
  if (current && current.type?.inputKind === "value" && !showAll) {
    const { type, label, doc } = current;
    const approved = entries.find((e) => e.doc?.status === "approved");
    async function correct(event: FormEvent<HTMLFormElement>) {
      event.preventDefault();
      const value = String(new FormData(event.currentTarget).get("value") ?? "").trim();
      if (!value || busy) return;
      if (type?.isMandatory && !(await confirm("your " + label))) return;
      setBusy(true);
      try {
        if (doc) await api.updateKybEntry(doc.id, { value });
        else await api.addKybEntry({ documentTypeId: type?.id, value });
        await save();
        toast("Correction saved", "verified");
      } catch (e) {
        setError(errorText(e, "Couldn’t save the correction."));
      } finally {
        setBusy(false);
      }
    }
    return (
      <form id="correction" key={current.key} onSubmit={correct} className="sheetContent">
        <div className="head">
          <h2>Verification documents</h2>
          <button type="button" className="fixCount" onClick={() => setShowAll(true)}>
            All documents
          </button>
        </div>
        <button type="button" className="notice warning" onClick={() => open(current)}>
          <Icon name="alert" />
          <span>
            <b>{label} needs a correction</b>
            <span className="reason">
              {doc?.rejectionReason || report.rejectedReason || "Check the document and replace the number."}
            </span>
          </span>
        </button>
        <Input
          className="bp-field"
          id="correct-number"
          onInput={() => setError("")}
          name="value"
          autoComplete="off"
          label={"Corrected " + label}
          placeholder={type.valuePlaceholder || "Enter the corrected number"}
          disabled={busy}
          required
        />
        {doc?.valueMasked && (
          <button type="button" className="formHint" onClick={() => open(current)}>
            <Icon name="lock" /> Previous {label} &nbsp; {doc.valueMasked}
          </button>
        )}
        <div className="reviewed">
          {corrections.length === 1 && approved ? (
            <Row entry={approved} flagged={false} open={open} />
          ) : (
            <button type="button" className="textlink" onClick={() => setShowAll(true)}>
              View document list <Icon name="chevron-right" />
            </button>
          )}
        </div>
        {error && <p role="alert" className="issueMsg">{error}</p>}
        <div className="actions">
          <button className="quiet" type="button" onClick={review}>
            Review note
          </button>
          <button className="mainAction" disabled={busy}>
            {busy ? "Saving…" : "Save correction"} <Icon name="arrow-right" />
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="sheetContent docView">
      <div className="bp-intro">
        <div className="head">
          <h2>Verification documents</h2>
          {report.status === "rejected" && (
            <button className="fixCount" onClick={review}>
              Review note
            </button>
          )}
        </div>
        <p>
          {preview
            ? "Save your country to add these documents."
            : report.status === "pending_verification"
              ? "Corridor is checking your documents."
              : report.status === "verified"
                ? "Your business is verified."
                : "Open a document to check what to provide."}
        </p>
      </div>
      <div className="docList">
        {list.slice(index * 3, index * 3 + 3).map((entry) => (
          <Row key={entry.key} entry={entry} flagged={flagged(entry)} open={jump} />
        ))}
      </div>
      {pages > 1 ? (
        <Pager {...{ index, pages, setPage: setPosition }} />
      ) : (
        <span className="formHint">
          <Icon name="lock" /> Numbers stay masked until you reveal them.
        </span>
      )}
      <div className="actions">
        <button className="quiet" onClick={company}>
          <Icon name="arrow-left" />
          Company
        </button>
        {preview || !recommended ? (
          action
        ) : (
          <button className="mainAction" onClick={() => open(recommended)}>
            <span>
              {recommended.doc ? "Review" : "Add"} {recommended.label}
            </span>{" "}
            <Icon name="arrow-right" />
          </button>
        )}
      </div>
    </div>
  );
}

function DocumentFile({ doc }: { doc: VerificationDoc }) {
  const [view, setView] = useState(false);
  const src = assetUrl(doc.url);
  return (
    <>
      <button type="button" className="textlink" onClick={() => setView(true)}>
        <Icon name="file" />
        <span>{doc.filename || "View document"}</span>
        <Icon name="eye" />
      </button>
      {view && (
        <ProfileDialog title={doc.certType} close={() => setView(false)}>
          {doc.mimeType === "application/pdf" ? (
            <iframe src={src} title={doc.certType} className="h-[56dvh] w-full" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={doc.certType} className="max-h-[56dvh] object-contain" />
          )}
          <a className="textlink" target="_blank" rel="noopener noreferrer" href={src}>
            Open file in a new tab <Icon name="external" />
          </a>
        </ProfileDialog>
      )}
    </>
  );
}

export function DocumentEditor({
  entry,
  close,
  saved,
  reason,
}: {
  entry: Entry;
  close: () => void;
  saved: () => Promise<void>;
  reason?: string | null;
}) {
  const { type, doc, label } = entry;
  const [revealed, setRevealed] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [remove, setRemove] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const confirmReview = useReviewConfirm();
  const custom = doc ? doc.isOther : !type;
  const toast = useToast();
  const note = doc?.rejectionReason || reason;
  async function reveal() {
    if (!doc || busy) return;
    if (revealed) return setRevealed("");
    setBusy(true);
    setError("");
    try {
      setRevealed((await api.revealKybValue(doc.id)).value);
    } catch (e) {
      setError(errorText(e, "Couldn’t show the number."));
    } finally {
      setBusy(false);
    }
  }

  async function commit(run: () => Promise<unknown>) {
    if (busy || (type?.isMandatory && !(await confirmReview("your " + label)))) return;
    setError("");
    setBusy(true);
    try {
      await run();
      await saved();
      if (remove) toast("Document removed", "verified");
    } catch (e) {
      setError(errorText(e, "Couldn’t update the document."));
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    const value = String(values.get("value") ?? "").trim();
    const name = String(values.get("name") ?? "").trim();
    if (custom && name.length < 2) return setError("Enter the document’s name.");
    if (type?.needsValue && !value && !doc?.hasValue) return setError("Enter the " + label + " number.");
    if (value && type?.valuePattern) {
      const normalized = value.replace(/\s+/g, "").toUpperCase();
      if (normalized.length > 100) return setError("Use at most 100 characters for the document number.");
      try {
        if (!new RegExp("^(?:" + type.valuePattern + ")$", "u").test(normalized)) {
          const example = type.valuePlaceholder ? " Expected format: " + type.valuePlaceholder + "." : "";
          return setError("Check the " + label + " number." + example);
        }
      } catch {
        // Python-only patterns are validated by the API when the document is saved.
      }
    }
    if (type?.needsFile && !file && !doc?.hasFile) return setError("Upload a copy of " + label + ".");
    if (!value && !file && (!doc || !custom || name === doc.certType)) {
      return setError(doc ? "Make a change before saving." : "Enter a number or upload a copy.");
    }
    // The server still enforces format and cross-document rules.
    const patch = { value: value || undefined, file, customName: custom && name !== doc?.certType ? name : undefined };
    void commit(() =>
      doc ? api.updateKybEntry(doc.id, patch) : api.addKybEntry({ documentTypeId: type?.id, ...patch }),
    );
  }

  return (
    <ProfileDialog
      title={label}
      close={() => {
        if (!busy) close();
      }}
    >
      {note && (
        <div className="notice warning">
          <Icon name="alert" />
          <p>{note}</p>
        </div>
      )}
      {type?.helpText && <p>{type.helpText}</p>}
      {type?.inputKind === "value_and_file" && <p>Both the number and a file are required.</p>}
      {doc?.valueMasked && (
        <div className="numberLine">
          <span>{revealed || doc.valueMasked}</span>
          <button
            type="button"
            onClick={reveal}
            className="circle"
            disabled={busy}
            aria-label={revealed ? "Hide number" : "Show number"}
          >
            <Icon name={revealed ? "eye-off" : "eye"} />
          </button>
        </div>
      )}
      {doc?.url && <DocumentFile doc={doc} />}
      {doc && (
        <small>
          Added {formatDay(doc.uploadedAt)}
          {doc.expiresOn ? " · Expires " + formatDay(doc.expiresOn) : ""}
        </small>
      )}
      {type?.inputKind === "value_or_file" && <p>Enter a number or upload a copy.</p>}
      <form className="doc-form" onSubmit={submit}>
        {custom && (
          <Input
            className="bp-field"
            name="name"
            label="Document name"
            defaultValue={doc?.certType}
            maxLength={150}
            required
          />
        )}
        {type?.inputKind !== "file" && (
          <Input
            className="bp-field"
            name="value"
            autoComplete="off"
            label={doc?.hasValue ? "Replacement number" : "Document number"}
            required={type?.needsValue && !doc?.hasValue}
            placeholder={type?.valuePlaceholder || "Enter number"}
          />
        )}
        {type?.inputKind !== "value" && (
          <label className="fileDrop">
            <Icon name="upload" />
            <b>{file?.name || (doc?.hasFile ? "Replace file" : "Choose file")}</b>
            <small>{type?.needsFile && !doc?.hasFile ? "Required · " : ""}PDF, JPG, PNG or WebP · 10 MB</small>
            <input
              type="file"
              className="sr-only"
              accept={ACCEPT}
              onChange={(e) => {
                const selected = e.target.files?.[0];
                if (!selected) return;
                const issue = fileProblem(selected);
                setError(issue || "");
                setFile(issue ? null : selected);
                e.target.value = "";
              }}
            />
          </label>
        )}
        {error && (
          <p role="alert" className="issueMsg">
            {error}
          </p>
        )}
        <div className="actions">
          {doc ? (
            <button type="button" disabled={busy} className="quiet" onClick={() => setRemove(true)}>
              <Icon name="trash" />
              Remove
            </button>
          ) : (
            <button type="button" className="quiet" disabled={busy} onClick={close}>
              Cancel
            </button>
          )}
          <button type="submit" disabled={busy} className="mainAction">
            {busy ? "Saving…" : "Save document"}
          </button>
        </div>
      </form>
      {remove && doc && (
        <ProfileDialog decision title="Remove document?" close={() => setRemove(false)}>
          <p>This removes {label} from your business profile.</p>
          <div className="actions">
            <button className="quiet" onClick={() => setRemove(false)}>
              Cancel
            </button>
            <HoldButton
              className="danger-hold"
              tone="danger"
              size="md"
              loading={busy}
              onCommit={() => commit(() => api.deleteVerificationDoc(doc.id))}
            >
              Remove
            </HoldButton>
          </div>
          {error && (
            <p role="alert" className="issueMsg">
              {error}
            </p>
          )}
        </ProfileDialog>
      )}
    </ProfileDialog>
  );
}
