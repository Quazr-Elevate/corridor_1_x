import { useState } from "react";
import { Input } from "@/components/ui/Field";
import { HoldButton } from "@/components/ui/Controls";
import { Icon } from "@/components/ui/Icon";
import { Dialog } from "@/components/quotation/Fields";
import { TextPages } from "@/components/negotiation/Conversation";
import { useDirtyFlag } from "@/lib/useUnsavedGuard";
import { type Sample } from "@/lib/trade";
import { position, when, clean, destination, type Model } from "./model";
import { Tag } from "./Journey";

function Address({ address, open }: { address: string; open?: () => void }) {
  const [copy, set] = useState("Copy");
  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(address);
      set("Copied");
    } catch {
      set("Select text");
      open?.();
    }
  }
  return (
    <section className="placeCard">
      <div className="row">
        <b>
          <Icon name="pin" /> Ship to hub
        </b>
        <button className="mini copy" onClick={copyAddress}>
          <Icon name={copy === "Copied" ? "check" : "copy"} />
          {copy}
        </button>
      </div>
      {open ? (
        <button className="address" onClick={open} aria-label="Full hub address">
          <span>{address}</span>
          <Icon name="chevron-right" />
        </button>
      ) : (
        <TextPages text={address} />
      )}
    </section>
  );
}

type Props = {
  row: Sample;
  model: Model;
  requests: () => void;
  history: () => void;
  result: (ok: boolean, message: string) => void;
};
export function Dispatch({ row, model, requests, history, result }: Props) {
  const { data, error, busy, dispatch, refresh } = model;
  const [step, go] = useState<"start" | "enter" | "review">("start");
  const [draft, type] = useState("");
  const [addressOpen, showAddress] = useState(false);
  const address = destination(row);
  const courier = clean(draft);
  const valid = courier.length >= 4 && courier.length <= 100;
  useDirtyFlag(!!courier || busy);
  const stage = position(row);
  const writable = !!data?.writable && !error;
  const open = () => showAddress(true);
  async function confirm() {
    if (!valid || !writable || busy) return;
    const response = await dispatch(row, courier);
    if (response) result(response.success, response.message);
  }
  const label = stage
    ? [
        "",
        "On the way",
        "At the hub",
        row.verdict === "passed" ? "Sample passed" : row.verdict === "failed" ? "Sample did not pass" : "Reviewed",
      ][stage]
    : !writable
      ? data?.suspended
        ? "Trading suspended"
        : "Read only"
      : step === "start"
        ? "Send a sample"
        : step === "enter"
          ? "Record dispatch"
          : "Check dispatch";
  const description =
    stage === 3
      ? row.reviewNote || "The buyer has reviewed this sample."
      : stage === 2
        ? "The hub has received your sample. The buyer’s review is pending."
        : stage === 1
          ? "Corridor One X will confirm when your sample reaches the hub."
          : !writable
            ? "Dispatch is unavailable for this trade."
            : !address
              ? "The hub address is unavailable. Check with Corridor One X before sending."
              : step === "start"
                ? "Use plain packaging. Leave your company name and contact details off the sample."
                : step === "enter"
                  ? "Enter the courier and tracking number after handing over the parcel."
                  : "Only confirm if you have already sent this sample.";
  return (
    <article className="panel action" data-step={step} aria-busy={busy}>
      <div className="dispatchIntro" key={error || label}>
        <div className="row">
          <span className="kicker">{when(row.createdAt)}</span>
          <Tag row={row} />
        </div>
        <h2>{error ? "Refresh needed" : label}</h2>
        <p role={error ? "alert" : undefined}>{error || description}</p>
      </div>
      {error ? (
        <button className="primary" onClick={refresh}>
          Retry
        </button>
      ) : stage > 0 ? (
        <>
          <div className="review">
            <div className="pair">
              <small>Courier reference</small>
              <button onClick={history} className="address" aria-label={`${row.courierRef || "Unavailable"}, shipment history`}>
                <span>{row.courierRef || "Unavailable"}</span>
                <Icon name="chevron-right" />
              </button>
            </div>
            {row.verdict && (
              <div className="row">
                <small>Buyer verdict</small>
                <Tag row={row} />
              </div>
            )}
          </div>
          <div className="actions">
            <button className="secondary" onClick={history}>
              History
            </button>
            <button className="primary" onClick={requests}>
              Requests <Icon name="arrow-right" />
            </button>
          </div>
        </>
      ) : !writable || !address ? (
        <div className="actions">
          <button className="secondary" onClick={history}>
            History
          </button>
          <button className="primary" onClick={requests}>
            Requests
          </button>
        </div>
      ) : step === "start" ? (
        <>
          <Address {...{ address, open }} />
          <div className="bottom">
            <small className="secure">
              <Icon name="lock" />
              Buyer details stay private
            </small>
            <button className="primary" onClick={() => go("enter")}>
              Prepare dispatch <Icon name="arrow-right" />
            </button>
          </div>
        </>
      ) : step === "enter" ? (
        <>
          <div className="form">
            <Input
              label="Courier and tracking number"
              placeholder="e.g. DTDC D1234567"
              autoComplete="off"
              maxLength={100}
              value={draft}
              onChange={(e) => type(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing && valid) go("review");
              }}
            />
            <div className="row">
              <small>{draft && !valid ? "Enter at least 4 characters" : "4–100 characters"}</small>
              <button className="mini" onClick={open}>
                <Icon name="pin" />
                Hub address
              </button>
            </div>
          </div>
          <div className="actions">
            <button
              className="secondary"
              onClick={() => {
                type("");
                go("start");
              }}
            >
              Discard
            </button>
            <button className="primary" disabled={!valid} onClick={() => go("review")}>
              Review <Icon name="arrow-right" />
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="review">
            <button className="row" onClick={open} disabled={busy}>
              <small>Destination</small>
              <b>
                Sample hub <Icon name="chevron-right" />
              </b>
            </button>
            <div className="pair">
              <small>Courier reference</small>
              <b>{courier}</b>
            </div>
          </div>
          <div className="bottom">
            <small className="secure">
              <Icon name="lock" />
              You can’t edit a confirmed dispatch
            </small>
            <div className="actions confirm">
              <button className="secondary" disabled={busy} onClick={() => go("enter")}>
                Edit
              </button>
              <HoldButton className="primary" loading={busy} disabled={!valid} onCommit={confirm}>
                Confirm
              </HoldButton>
            </div>
          </div>
        </>
      )}
      {addressOpen && address && writable && (
        <Dialog title="Hub address" close={() => showAddress(false)}>
          <Address address={address} />
        </Dialog>
      )}
    </article>
  );
}
