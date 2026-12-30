"use client";

import { useEffect, useState, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { api, type ProductRead, type Me } from "@/lib/api";
import { publicApi, type CategoryTemplate } from "@/lib/publicApi";
import { useMe } from "@/lib/useMe";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useResource } from "@/lib/useResource";
import { useDirtyFlag, useUnsavedGuard } from "@/lib/useUnsavedGuard";
import { Icon } from "@/components/ui/Icon";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Pager } from "@/components/listings/Changes";
import { editable, feedback, pending } from "@/components/listings/model";
import { Buyer, Note, Dialog, confirmSheet, type Sheet } from "@/components/editor/Controls";
import { Photos, DocumentRow } from "@/components/editor/Files";
import { inputRows } from "@/components/editor/Fields";
import { Rail, reviewRows, differenceRows, statusRows } from "@/components/editor/Review";
import {
  at,
  EMPTY,
  requirements,
  patch,
  toForm,
  toPayload,
  titles,
  tabs,
  reviewPrice,
  type FormState,
  type Position,
  type Issue,
} from "@/components/editor/model";
import "@/components/seller/seller.css";
import "@/components/editor/editor.css";

const home = "/dashboard/products";
const message = (e: unknown) => (e instanceof Error ? e.message : "Please try again.");
const isRange = (f: FormState) => !!f.priceMin && f.priceMin !== f.priceMax;
function initialPosition(product: ProductRead | null) {
  if (!product) return at(0);
  if (product.status === "under_review" || product.status === "rejected" || feedback(product)) return at(6);
  if (product.pendingRevision) return at(5);
  const part = new URLSearchParams(window.location.search).get("part");
  if (part && /^[0-4]-[0-2]$/.test(part)) {
    const [step, tab] = part.split("-").map(Number);
    return at(step, Math.max(0, Math.min(tab, (tabs[step]?.length || 1) - 1)));
  }
  return at(0);
}
function useCategory(category: string) {
  const [data, set] = useState<CategoryTemplate | null>(null);
  const [error, fail] = useState("");
  const [retry, reload] = useState(0);
  useEffect(() => {
    let active = true;
    publicApi
      .categoryTemplate(category)
      .then((t) => {
        if (active) {
          set(t);
          fail("");
        }
      })
      .catch(() => {
        if (active) fail(category);
      });
    return () => {
      active = false;
    };
  }, [category, retry]);
  return {
    template: data?.category === category ? data : null,
    failed: error === category,
    refresh: () => {
      fail("");
      reload((n) => n + 1);
    },
  };
}

export function ListingForm({ productId }: { productId?: string }) {
  const { me } = useMe();
  if (!me) return null;
  return <Load key={[me.userId, me.businessId, productId].join(":")} me={me} id={productId} />;
}
function Load({ me, id }: { me: Me; id?: string }) {
  const [lot, set] = useState<ProductRead | null>(null);
  const [error, fail] = useState("");
  const [retry, reload] = useState(0);
  useEffect(() => {
    if (!id) return;
    let active = true;
    api
      .getProduct(id)
      .then((p) => {
        if (active) set(p);
      })
      .catch((e) => {
        if (active) fail(message(e));
      });
    return () => {
      active = false;
    };
  }, [id, retry]);
  if (id && !lot)
    return (
      <div className="grid h-full place-content-center gap-4 p-6 text-center" role="status">
        {error || "Loading listing…"}
        {error && (
          <>
            <button
              onClick={() => {
                fail("");
                reload((n) => n + 1);
              }}
            >
              Try again
            </button>
            <a href={home}>My listings</a>
          </>
        )}
      </div>
    );
  return <Editor me={me} initial={lot} />;
}

function Editor({ me, initial }: { me: Me; initial: ProductRead | null }) {
  const router = useRouter();
  const [dark, setDark] = useTraderTheme();
  const toggle = () => setDark(!dark);
  const [panel, setPanel] = useState<Panel | null>(null);
  const { data: wallet } = useResource(api.getWallet);
  const { data: origins } = useResource(api.kybCountries);
  const [product, replace] = useState(initial);
  const [form, setForm] = useState(() => (initial ? toForm(initial) : EMPTY));
  const [range, setRange] = useState(() => isRange(form));
  const [pos, move] = useState(() => initialPosition(initial));
  const [sheet, show] = useState<Sheet | null>(null);
  const [success, celebrate] = useState("");
  const [busy, setBusy] = useState("");
  const inFlight = useRef(false);
  const [notice, tell] = useState("");
  const [size, resize] = useState({ width: 1440, height: 900 });
  const [autoFailed, stopAuto] = useState(false);
  const entry = useRef<HTMLDivElement>(null);
  const { template, failed, refresh } = useCategory(form.category);
  const { confirmIfDirty, isDirty } = useUnsavedGuard();
  const live = !!product && editable(product);
  const locked = product?.status === "under_review";
  const verified = me.verification.status === "verified";
  const approved = product ? toForm({ ...product, pendingRevision: null }) : EMPTY;
  const baseline = product ? toForm(product) : EMPTY;
  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);
  const certs = product?.certificates ?? [];
  const issues = requirements(form, template, certs);
  const invalid = issues.find((x) => x.invalid);
  const hasInvalid = !!invalid;
  const reason =
    !verified && !live
      ? null
      : product &&
        (feedback(product) ||
          (product.status === "rejected" ? "Please check your listing and submit it again." : null));
  const flat = size.width > size.height && size.height <= 550;
  const phone = !flat && size.width <= 900;
  const compact = flat || phone;
  const split = compact || size.height < 700;
  const { step } = pos;
  const tab = step === 3 && !split ? 0 : pos.tab;
  const options = step === 3 && !split ? [] : tabs[step];
  const go = (where: Position) => {
    tell("");
    move(where);
  };
  const leave = (url = home) => confirmIfDirty(() => router.push(url));
  const change = (delta: Partial<FormState>) => {
    stopAuto(false);
    tell("");
    setForm((f) => ({ ...f, ...delta }));
  };
  useDirtyFlag(dirty || (!!busy && busy !== "Saving draft"));
  useLayoutEffect(() => {
    const measure = () => resize({ width: window.innerWidth, height: window.innerHeight });
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => tell(""), 3200);
    return () => clearTimeout(timer);
  }, [notice]);

  // Once a new draft has its own id, refresh and Back must never create a duplicate.
  useEffect(() => {
    if (initial || !product || busy || success || dirty || isDirty || sheet) return;
    const timer = setTimeout(
      () => router.replace(home + "/" + product.id + "?part=" + pos.step + "-" + pos.tab),
      0,
    );
    return () => clearTimeout(timer);
  }, [initial, product, busy, success, dirty, isDirty, sheet, router, pos]);

  function adopt(p: ProductRead) {
    const next = toForm(p);
    replace(p);
    setForm(next);
    setRange(isRange(next));
    stopAuto(false);
  }
  function locate(problem: Issue) {
    go(problem.where);
    tell(problem.message);
  }
  async function saveDraft() {
    if (invalid) {
      locate(invalid);
      return null;
    }
    const saved = product
      ? dirty
        ? await api.updateProduct(product.id, patch(baseline, form))
        : product
      : await api.createProduct(toPayload(form));
    adopt(saved);
    return saved;
  }
  async function run(label: string, task: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(label);
    tell("");
    try {
      await task();
    } catch (e) {
      stopAuto(true);
      show({ title: "Couldn’t finish", body: <p role="alert">{message(e)}</p> });
    } finally {
      inFlight.current = false;
      setBusy("");
    }
  }
  // Save only existing drafts in the background. A late response must never
  // replace characters typed while the request was in flight.
  useEffect(() => {
    if (product?.status !== "draft" || !dirty || hasInvalid || !template || busy || autoFailed || sheet)
      return;
    const timer = setTimeout(() => {
      const delta = patch(toForm(product), form);
      if (!Object.keys(delta).length || inFlight.current) return;
      inFlight.current = true;
      setBusy("Saving draft");
      api
        .updateProduct(product.id, delta)
        .then((p) => {
          replace(p);
          setForm((current) => (current === form ? toForm(p) : current));
        })
        .catch(() => {
          stopAuto(true);
          tell("Draft not saved. Tap Save draft to retry.");
        })
        .finally(() => {
          inFlight.current = false;
          setBusy("");
        });
    }, 1300);
    return () => clearTimeout(timer);
  }, [product, form, dirty, hasInvalid, template, busy, autoFailed, sheet]);

  function save() {
    void run("Saving", async () => {
      if (await saveDraft()) tell("Draft saved");
    });
  }
  function submit() {
    if (issues.length) return locate(issues[0]);
    if (!verified && !live) return go(at(6));
    // A small price adjustment applies immediately but does not clear a pending price on the server.
    if (live && product?.pendingRevision && reviewPrice(approved, baseline) && !reviewPrice(approved, form)) {
      show({
        title: "Price already in review",
        body: (
          <p>
            Discard the pending edits before applying a new immediate price. Discarding affects all proposed
            changes.
          </p>
        ),
      });
      return;
    }
    const review = live && reviewPrice(approved, form);
    confirmSheet(
      show,
      live ? "Save changes?" : "Submit for review?",
      live
        ? review
          ? "This price needs review. Buyers keep seeing the approved price. Stock changes apply immediately."
          : "Eligible pricing and stock updates apply now. Other changes wait for approval."
        : "The listing becomes read-only until you withdraw it or the reviewer responds.",
      live ? "Save" : "Submit",
      () =>
        run(live ? "Saving" : "Submitting", async () => {
          const saved = await saveDraft();
          if (!saved) return;
          if (live) {
            go(at(pending(saved) ? 5 : 0));
            celebrate("Changes saved");
          } else {
            adopt(await api.submitProduct(saved.id));
            go(at(6));
            celebrate("Sent for review");
          }
        }),
      true,
    );
  }
  function discard() {
    if (!product) return;
    confirmSheet(
      show,
      "Discard proposed edits?",
      "This removes pending edits and any unsaved changes. Approved values stay in place.",
      "Discard",
      () =>
        run("Discarding", async () => {
          adopt(await api.discardProductRevision(product.id));
          go(at(0));
          tell("Edits discarded");
        }),
      true,
    );
  }
  function statusAction() {
    if (!product || !locked) return reason ? go(at(0)) : leave("/dashboard/business");
    confirmSheet(
      show,
      "Withdraw listing?",
      "Your listing returns to drafts so you can edit it.",
      "Withdraw",
      () =>
        run("Withdrawing", async () => {
          adopt(await api.withdrawProduct(product.id));
          go(at(0));
        }),
      true,
    );
  }

  const countries = origins?.map((c) => ({ value: c.code, label: c.name })) ?? [
    { value: "IN", label: "India" },
  ];
  const props = { form, show, change };
  const documents = () =>
    template?.certificateTypes.map((type) => (
      <DocumentRow
        key={type.id}
        {...{ type, product, show, run, saveDraft, replace, live }}
        category={form.category}
      />
    )) ?? [];
  const media = <Photos key="photos" {...props} run={run} />;
  const count =
    template?.certificateTypes.filter((t) => certs.some((c) => c.certificateTypeId === t.id)).length ?? 0;
  function rowsForStep(): ReactNode[] {
    if (step <= 2) return inputRows(props, step, tab, template, countries, range, setRange);
    if (step === 3) return split ? (tab ? documents() : [media]) : [media, ...documents()];
    if (step === 4) return reviewRows(form, count, issues, go);
    if (step === 5 && product) return differenceRows(product, form, go);
    return statusRows(form, product, locked, reason, show);
  }
  const rows = rowsForStep();
  const hasComparison = step === 5 && rows.length > 0;
  if (!rows.length)
    rows.push(
      <Note key="empty">
        {step === 5
          ? "No changes to compare."
          : template
            ? "No additional requirements in this category."
            : failed
              ? "Requirements unavailable."
              : "Loading requirements…"}
      </Note>,
    );
  let limit = [3, 4, 3, split ? 3 : 4, 4, 3, 2][step];
  if ((flat && size.height < 406) || (phone && size.height < 645)) limit = Math.min(limit, 2);
  if (step === 2 && tab === 2 && ((phone && size.height < 620) || (flat && size.height < 380))) limit = 1;
  if (step === 1 || step === 3) limit = rows.length;
  const pages = Math.ceil(rows.length / limit);
  const index = step === 3 && !split && pos.tab === 1 ? pos.row + 1 : pos.row;
  const page = Math.min(pages - 1, Math.floor(index / limit));
  const turn = (n: number) => go(at(step, tab, n * limit));
  const last = page === pages - 1;
  const liveReview = live && step === 5;
  const title =
    step !== 6
      ? titles[step]
      : locked
        ? "Under review"
        : reason
          ? "Changes requested"
          : "Verification needed";
  const current = listingLabel();
  function listingLabel() {
    if (locked) return "In review";
    if (step === 6) return reason ? "Needs changes" : "Unverified";
    if (!live) return product?.status === "rejected" ? "Rejected" : "Draft";
    if (product?.status === "paused") return "Paused";
    if (dirty) return "Proposed";
    return product?.pendingRevision ? "In review" : "Published";
  }
  function actionLabel() {
    if (!last) return "Next page";
    if (step === 6) return locked ? "Withdraw to edit" : reason ? "Edit listing" : "Business profile";
    if (liveReview) return dirty ? "Save changes" : "Edit details";
    if (step === 4) {
      if (!verified && !live) return "Verification";
      if (issues.length) return "Finish listing";
      return live ? "Check changes" : "Submit for review";
    }
    if (live) return "Review changes";
    if (step === 2 && tab < 2) return options[tab + 1];
    if (step === 3) return split && !tab ? "Documents" : "Review";
    return "Continue";
  }
  const next = () => {
    if (!last) return turn(page + 1);
    if (step === 6) return statusAction();
    if (step === 5) return dirty ? submit() : go(at(0));
    if (step === 4 && !verified && !live) return go(at(6));
    if (step === 4 && issues.length) return locate(issues[0]);
    if (step === 4 && !live) return submit();
    if (live) return go(at(5));
    if (step === 0 && !tab && form.name.trim().length < 2) return locate(issues[0]);
    const bad = issues.find((i) => i.invalid && i.where.step === step && i.where.tab === tab);
    if (bad) return locate(bad);
    if (tab + 1 < options.length) return go(at(step, tab + 1));
    go(at(step + 1));
  };
  const back = () => {
    if (page) return turn(page - 1);
    if (step >= 5 || (!step && !tab)) return leave();
    if (tab) return go(at(step, tab - 1));
    go(at(step - 1, step === 4 && !split ? 0 : Math.max(0, tabs[step - 1].length - 1)));
  };
  const note = [
    "Category sets the required specs and files.",
    "Use your test report. Tap ••• to add a test method.",
    tab === 0
      ? "Capacity is per month. Check both units."
      : tab === 2
        ? "Choose the delivery terms you offer."
        : live && reviewPrice(approved, form)
          ? "This price needs review. Buyers keep seeing the approved price."
          : "Buyers see prices in " + form.currency + ".",
    tab ? "PDF, JPG, PNG or WebP · Up to 10 MB each" : "Choose a photo to set the cover or change its order.",
    issues.length
      ? issues.length + " required items left. Choose a section to finish."
      : "All required details are complete.",
    "Stock updates now. Reviewed changes stay private until approved.",
    locked
      ? "We’ll notify you when review is complete."
      : reason
        ? "Check the reviewer’s feedback before resubmitting."
        : "You can save a draft before verification.",
  ][step];
  const description = [
    "Name your product and choose its category.",
    "Set the limits for " + form.category.toLowerCase() + ".",
    "Set availability, pricing and delivery terms.",
    "Choose a cover and attach your certificates.",
    "Check what you’re sending for review.",
    "Compare approved and proposed values.",
    "Check your next step.",
  ][step];
  useLayoutEffect(() => {
    if (step !== 1 && step !== 3) return;
    const row = entry.current?.querySelectorAll<HTMLElement>(".rowSlot > *")[index];
    row?.scrollIntoView({ block: index ? "nearest" : "start" });
  }, [step, tab, index, template]);

  // Keep the controls fixed. Hide supplementary guidance if it would crowd the action bar.
  useLayoutEffect(() => {
    const node = entry.current!;
    const fit = () => {
      node.classList.remove("compactHint");
      if (node.scrollHeight > node.clientHeight + 1) node.classList.add("compactHint");
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    observer.observe(node.querySelector("#formRows")!);
    return () => observer.disconnect();
  }, [step, tab, page, note, template, size, rows.length]);
  const pendingEdit = live && !!product?.pendingRevision;
  const saving = busy === "Saving draft";
  return (
    <div
      className="seller-home editor-shell"
      data-mode={dark ? "dark" : "light"}
      onClickCapture={(e) => {
        const link = (e.target as Element).closest("a");
        if (link && link.target !== "_blank" && dirty && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          leave(link.href);
        }
      }}
    >
      <Navigation
        {...{ me, dark, toggle, setPanel }}
        credits={wallet?.balance ?? null}
        alerts={Number(me.verification.status === "rejected")}
      />
      <div
        className="editor-body"
        data-mode={dark ? "dark" : "light"}
        inert={(!!busy && !saving) || !!success}
      >
        <div id="heading">
          <button className="circle" aria-label="Back to My Listings" onClick={() => leave()}>
            <Icon name="arrow-left" />
          </button>
          <h1>{step === 6 ? "Listing status" : product ? "Edit listing" : "Create listing"}</h1>
          <div id="saved" aria-live="polite">
            {busy ? (
              <span>{busy}…</span>
            ) : locked ? (
              <span>In review</span>
            ) : live ? (
              <>
                {pendingEdit && <button onClick={discard}>Discard edits</button>}
                <button onClick={() => go(at(5))}>{dirty ? "Compare" : current}</button>
              </>
            ) : (
              <button onClick={save} disabled={!!product && !dirty}>
                <Icon name={product && !dirty ? "check" : "doc-check"} />
                {product && !dirty ? "Draft saved" : "Save draft"}
              </button>
            )}
          </div>
          <Theme dark={dark} toggle={toggle} />
        </div>
        <div className="editorGrid">
          <Rail {...{ go, issues, compact, step, locked, show }} />
          <section id="work" className="panel" aria-label={title}>
            <div id="entry" ref={entry} className={"state" + step}>
              <div className="titleLine">
                <div>
                  <h2>{title}</h2>
                  <p>{description}</p>
                </div>
                {pages > 1 ? (
                  <Pager total={pages} page={page} go={turn} />
                ) : (
                  <span className="stepNo">
                    {step === 5 ? current : step === 6 ? "Status" : "0" + (step + 1) + " / 05"}
                  </span>
                )}
              </div>
              {!!options.length && (
                <div
                  role="group"
                  aria-label={title}
                  className="tabs"
                  style={{ "--n": options.length, "--idx": tab } as CSSProperties}
                >
                  {options.map((t, i) => (
                    <button
                      key={t}
                      aria-pressed={i === tab}
                      className={i === tab ? "active" : ""}
                      onClick={() => go(at(step, i))}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
              <div id="formRows" key={[step, tab, page].join("-")} className={split ? "split" : ""}>
                {hasComparison && (
                  <div className="diff keys">
                    <span>Field</span>
                    <span>Approved</span>
                    <span>Proposed</span>
                    <i />
                  </div>
                )}
                {rows.slice(page * limit, (page + 1) * limit).map((r, i) => (
                  <div className="rowSlot" key={i}>
                    {r}
                  </div>
                ))}
              </div>
              <Note
                icon={
                  step === 4 && !issues.length ? "check" : step === 3 ? "image" : step >= 5 ? "clock" : "info"
                }
                tone={step === 4 ? (issues.length ? "amber" : "success") : step === 5 ? "blue" : ""}
              >
                {note}
              </Note>
            </div>
            <footer>
              <button className="minor" onClick={back}>
                <Icon name="chevron-left" />
                {!page && step >= 5 ? "My listings" : step === 0 && !tab && !page ? "Cancel" : "Back"}
              </button>
              {failed && step !== 6 ? (
                <button className="cta" onClick={refresh}>
                  Retry requirements
                </button>
              ) : (
                <button
                  className="cta"
                  disabled={!!busy || (!template && step >= 4 && step < 6)}
                  onClick={next}
                >
                  {actionLabel()}
                  <Icon name="arrow-right" />
                </button>
              )}
            </footer>
          </section>
          <aside className="panel" id="buyer" aria-label="Buyer preview">
            <Buyer {...{ form, show, compact }} state={live && dirty ? "Proposed" : current} />
          </aside>
        </div>
        {sheet && <Dialog key={sheet.title} sheet={sheet} close={() => show(null)} />}
        <div id="notice" className={notice ? "show" : ""} role="status">
          {notice}
        </div>
      </div>
      {busy && !saving && (
        <div className="editorBusy" role="status">
          {busy}…
        </div>
      )}
      {success && (
        <div className="editor-body finished" data-mode={dark ? "dark" : "light"}>
          <div id="celebrate" role="status">
            <div>
              <i>
                <Icon name="check" />
              </i>
              <h2>{success}</h2>
              <p>
                {locked
                  ? "We’ll notify you when review is complete."
                  : pendingEdit
                    ? "Proposed changes are in review."
                    : "Your listing has been updated."}
              </p>
              <button autoFocus className="cta" onClick={() => celebrate("")}>
                View listing
              </button>
            </div>
          </div>
        </div>
      )}
      {panel && <SellerPanel {...{ me, panel, setPanel, wallet }} summary={null} alerts={[]} />}
    </div>
  );
}
