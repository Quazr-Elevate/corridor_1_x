import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Icon } from "@/components/ui/Icon";
import { Logo } from "@/components/ui/Logo";
import { useToast } from "@/components/ui/Toast";
import { formatDay, PASSPORT_PATH, statusMeta } from "@/lib/verification";
import type { VerificationState } from "@/lib/api";
import type { PublicSeller } from "@/lib/publicApi";

interface CardProps {
  buyer: boolean;
  flip: (next: boolean) => void;
  seller: PublicSeller;
  owner: { name: string; place: string; verification: VerificationState };
}

function Faces({ buyer, flip, seller, owner }: CardProps) {
  const reduce = useReducedMotion();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const prepare = () => setReady(true);
    if (window.requestIdleCallback) {
      const id = window.requestIdleCallback(prepare, { timeout: 900 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(prepare, 350);
    return () => window.clearTimeout(timer);
  }, []);
  const { companyCode: code, state, verified } = seller;
  function tilt(event: PointerEvent<HTMLButtonElement>) {
    if (reduce || event.pointerType === "touch") return;
    const el = event.currentTarget;
    const r = el.getBoundingClientRect(),
      x = (event.clientX - r.left) / r.width,
      y = (event.clientY - r.top) / r.height;
    el.style.setProperty("--rx", (0.5 - y) * 10 + "deg");
    el.style.setProperty("--ry", (x - 0.5) * 14 + "deg");
    el.style.setProperty("--lx", x * 105 + "%");
    el.style.setProperty("--ly", y * 95 + "%");
  }
  function reset(event: PointerEvent<HTMLButtonElement>) {
    for (const k of ["--rx", "--ry", "--lx", "--ly"]) event.currentTarget.style.removeProperty(k);
  }
  const id = code || "Not issued";
  const label = buyer
    ? [id, state, verified ? "Verified" : "Not verified", "Flip to My Passport"]
    : [owner.name, owner.place, id, "Flip to Buyer view"];
  return (
    <div className="cardArea">
      <div className="holder">
        <button
          type="button"
          className="deck"
          onPointerMove={tilt}
          onPointerLeave={reset}
          onPointerCancel={reset}
          aria-label={label.filter(Boolean).join(". ")}
          onClick={() => flip(!buyer)}
        >
          <span className="level">
            <span className="turn" aria-hidden="true">
              <span className="front face">
                <Logo variant="bare" href={null} className="stampLine" />
                <AnimatePresence initial={false}>
                  {!buyer && (
                    <motion.span
                      className="card-id"
                      exit={{ opacity: 0 }}
                      transition={{ duration: reduce ? 0 : 0.2 }}
                    >
                      <small>TRADE PASSPORT</small>
                      <strong title={owner.name}>{owner.name}</strong>
                      <span>{owner.place}</span>
                    </motion.span>
                  )}
                </AnimatePresence>
                <span className="bottomline">
                  <span>{code || statusMeta(owner.verification.status).label}</span>
                  <Icon name="refresh" />
                </span>
              </span>
              <span className="rim" />
              <span className="back face" data-ready={buyer || ready}>
                <Logo variant="bare" href={null} className="stampLine" />
                <span className="card-id">
                  <small>COMPANY CODE</small>
                  <strong>{id}</strong>
                  <span>
                    {state && <span>{state} ·&nbsp;</span>}{" "}
                    {verified ? (
                      <>
                        <Icon name="shield" /> Verified
                      </>
                    ) : (
                      "Not verified"
                    )}
                  </span>
                </span>
                <span className="bottomline">
                  <span>BUYER VIEW</span>
                  <Icon name="refresh" />
                </span>
              </span>
            </span>
          </span>
        </button>
      </div>
      <div className="seg selector" role="group" aria-label="Passport visibility">
        <button type="button" aria-pressed={!buyer} onClick={() => flip(false)}>
          <Icon name="passport" />
          My Passport
        </button>
        <button type="button" aria-pressed={buyer} onClick={() => flip(true)}>
          <Icon name="eye" />
          Buyer view
        </button>
      </div>
    </div>
  );
}

export function DigitalPassport(props: CardProps) {
  const { seller, owner, buyer, flip } = props;
  const [large, setLarge] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const source = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const toast = useToast();
  const code = seller.companyCode;
  const status = owner.verification.status;
  const date = formatDay(owner.verification.verifiedAt);
  const [manual, setManual] = useState(false);
  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      toast("Company code copied", "verified");
    } catch {
      setManual(true);
    }
  }
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node || !large) return;
    node.showModal();
    const start = source.current?.querySelector(".holder")?.getBoundingClientRect();
    const holder = node.querySelector(".holder");
    if (start && holder && !reduce) {
      const end = holder.getBoundingClientRect();
      holder.animate(
        [
          {
            transform: `translate(${start.x - end.x + (start.width - end.width) / 2}px, ${start.y - end.y + (start.height - end.height) / 2}px) scale(${start.width / end.width})`,
          },
          { transform: "none" },
        ],
        { duration: 450, easing: "cubic-bezier(.18,.8,.18,1)" },
      );
    }
    return () => node.close();
  }, [large, reduce]);
  const action = buyer ? (
    <button className="wide mild" onClick={() => flip(false)}>
      Return to my Passport <Icon name="arrow-right" />
    </button>
  ) : code ? (
    manual ? (
      <input aria-label="Copy this company code" readOnly onFocus={(e) => e.target.select()} value={code} />
    ) : (
      <button className="wide mild" onClick={copy}>
        <Icon name="copy" />
        Copy company code
      </button>
    )
  ) : (
    <Link className="wide mild" href={PASSPORT_PATH}>
      Business profile <Icon name="arrow-right" />
    </Link>
  );
  return (
    <aside className="credential panel" ref={source}>
      <div className="heading">
        <h2>Digital Passport</h2>
        <button className="round" aria-label="Enlarge Passport" onClick={() => setLarge(true)}>
          <Icon name="external" />
        </button>
      </div>
      <Faces {...props} />
      <div className="passportInfo">
        <div className="notice">
          <i>
            <Icon name={buyer ? "lock" : "shield"} />
          </i>
          <div>
            <b>
              {buyer ? "Identity protected" : seller.verified ? "Business verified" : statusMeta(status).label}
            </b>
            <p>
              {buyer
                ? code
                  ? "Your code replaces your name."
                  : "Your identity is hidden."
                : seller.verified
                  ? date
                    ? "Verified on " + date
                    : "Verification complete"
                  : "See your business profile."}
            </p>
          </div>
        </div>
        {action}
      </div>
      {large && (
        <dialog
          className="zoom"
          aria-label="Digital Passport"
          ref={dialog}
          onCancel={() => setLarge(false)}
          onClick={(e) => {
            if (e.target === e.currentTarget) setLarge(false);
          }}
        >
          <button className="round" aria-label="Close" onClick={() => setLarge(false)}>
            <Icon name="close" />
          </button>
          <Faces {...props} />
          <div className="zoomInfo">
            <span>{seller.verified && date ? "Verified on " + date : statusMeta(status).label}</span>
            {action}
          </div>
        </dialog>
      )}
    </aside>
  );
}
