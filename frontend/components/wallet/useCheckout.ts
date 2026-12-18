import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, type CreditPlan, type Wallet } from "@/lib/api";
import { batchSize, type Ledger } from "./wallet";

type Checkout = new (options: {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  handler: () => void;
  modal: { ondismiss: () => void };
}) => { open: () => void; close?: () => void };
type Phase = "opening" | "hosted" | "confirming" | "waiting" | "success" | "error";
let script: Promise<Checkout> | undefined;
function loadCheckout() {
  const installed = () => (window as Window & { Razorpay?: Checkout }).Razorpay;
  const current = installed();
  if (current) return Promise.resolve(current);
  if (script) return script;
  script = new Promise<Checkout>((resolve, reject) => {
    const tag = document.createElement("script");
    const fail = () => {
      clearTimeout(timeout);
      tag.remove();
      script = undefined;
      reject(new Error("Checkout unavailable"));
    };
    const timeout = setTimeout(fail, 15000);
    tag.src = "https://checkout.razorpay.com/v1/checkout.js";
    tag.onload = () => {
      clearTimeout(timeout);
      const sdk = installed();
      if (sdk) resolve(sdk);
      else fail();
    };
    tag.onerror = fail;
    document.body.append(tag);
  });
  return script;
}

// A browser callback is not proof of payment. Only a posted purchase with
// this order's reference can complete the flow, even if the balance changed.
export function useCheckout(identity: string, settle: (w: Wallet, l: Ledger) => void) {
  const storageKey = "cor1x:wallet:pending:" + identity;
  const [pending, setPending] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });
  const [phase, setPhase] = useState<Phase | null>(pending ? "confirming" : null);
  const [message, setMessage] = useState("");
  const [added, setAdded] = useState(0);

  const keys = useRef(new Map<string, string>());
  const active = useRef(false);
  const mounted = useRef(true);
  const hosted = useRef<InstanceType<Checkout> | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      hosted.current?.close?.();
    };
  }, [storageKey]);
  const confirm = useCallback(
    (id: string) => {
      try {
        sessionStorage.setItem(storageKey, id);
      } catch {
        /* Keep checking in memory. */
      }
      setPending(id);
      setPhase("confirming");
    },
    [storageKey],
  );

  useEffect(() => {
    if (!pending || phase !== "confirming") return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const intervals = [1000, 1600, 2600, 4000, 6500];
    async function check(index: number) {
      try {
        const latest = await api.getLedger(batchSize);
        if (cancelled) return;
        const matching = (item: Ledger["items"][number]) =>
          item.referenceType === "purchase" &&
          item.referenceId === pending &&
          (item.entryType === "TOP_UP" || item.entryType === "PLAN_PURCHASE");
        let line = latest.items.find(matching);
        // A returning trader may have more recent activity than one page.
        // Search older pages once per check cycle, not on every poll.
        if (!line && index === intervals.length) {
          for (let offset = latest.items.length; offset > 0 && offset < latest.total; offset += batchSize) {
            const older = await api.getLedger(batchSize, offset);
            if (cancelled) return;
            line = older.items.find(matching);
            if (line || !older.items.length) break;
          }
        }
        if (line) {
          const updated = await api.getWallet();
          if (cancelled) return;
          try {
            sessionStorage.removeItem(storageKey);
          } catch {
            /* No persistent storage. */
          }
          settle(updated, latest);
          setAdded(line.amount);
          setPending(null);
          setPhase("success");
          return;
        }
      } catch {
        /* Payment webhooks can arrive while a connection is recovering. */
      }
      if (cancelled) return;
      if (index === intervals.length) setPhase("waiting");
      else timer = setTimeout(() => void check(index + 1), intervals[index]);
    }
    void check(0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pending, phase, storageKey, settle]);

  function dismiss() {
    if (!active.current) setPhase(null);
  }
  function retry() {
    if (pending) confirm(pending);
  }
  async function pay(plan: CreditPlan) {
    if (active.current || pending) return;
    active.current = true;
    setPhase("opening");
    const fail = (text: string) => {
      active.current = false;
      setMessage(text);
      setPhase("error");
    };
    try {
      let key = keys.current.get(plan.code);
      if (!key) {
        key = crypto.randomUUID();
        keys.current.set(plan.code, key);
      }
      const order = await api.createPurchase(plan.code, key);
      if (!mounted.current) return;
      if (order.status === "failed") {
        keys.current.delete(plan.code);
        return fail("The order failed. Review your plan and try again.");
      }
      if (order.status === "paid") {
        keys.current.delete(plan.code);
        active.current = false;
        confirm(order.id);
        return;
      }
      if (
        order.planCode !== plan.code ||
        order.amountMinor !== plan.priceMinor ||
        order.currency !== plan.currency ||
        order.credits !== plan.credits
      ) {
        keys.current.delete(plan.code);
        return fail("The offer changed. Check the updated price and credits before paying.");
      }
      if (order.provider !== "razorpay" || !order.checkoutKey || !order.providerOrderId) {
        return fail("Checkout is unavailable for this order. Try again later.");
      }
      const Razorpay = await loadCheckout();
      if (!mounted.current) return;
      let finished = false;
      const release = () => {
        finished = true;
        active.current = false;
        hosted.current = null;
      };
      const instance = new Razorpay({
        key: order.checkoutKey,
        order_id: order.providerOrderId,
        amount: order.amountMinor,
        currency: order.currency,
        name: "Corridor One X",
        description: plan.name,
        handler: () => {
          if (finished || !mounted.current) return;
          release();
          keys.current.delete(plan.code);
          confirm(order.id);
        },
        modal: {
          ondismiss: () => {
            if (finished || !mounted.current) return;
            release();
            setPhase(null);
          },
        },
      });
      // Remove the native dialog from the top layer before opening the provider iframe.
      hosted.current = instance;
      setPhase("hosted");
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (mounted.current) instance.open();
    } catch (err) {
      hosted.current = null;
      if (mounted.current)
        fail(err instanceof ApiError ? err.message : "Checkout couldn’t open. Please try again.");
    }
  }
  return { pay, phase, pending, added, message, dismiss, retry };
}
