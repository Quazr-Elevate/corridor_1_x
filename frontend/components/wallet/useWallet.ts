import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Wallet, type CreditPlan } from "@/lib/api";
import { batchSize, type Ledger } from "./wallet";

export function useWallet() {
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [plans, setPlans] = useState<CreditPlan[] | null>(null);
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [error, setError] = useState(false);
  const [planError, setPlanError] = useState(false);
  const [ledgerError, setLedgerError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const version = useRef(0);
  const catalogue = useRef(0);
  const fetchData = useCallback(() => {
    const current = ++version.current;
    const planVersion = ++catalogue.current;
    // A catalogue outage must not hide the balance or past transactions.
    void api
      .getWallet()
      .then((value) => {
        if (current === version.current) setWallet(value);
      })
      .catch(() => {
        if (current === version.current) setError(true);
      });
    void api
      .listPlans()
      .then((value) => {
        if (planVersion === catalogue.current) setPlans(value);
      })
      .catch(() => {
        if (planVersion === catalogue.current) setPlanError(true);
      });
    void api
      .getLedger(batchSize)
      .then((value) => {
        if (current === version.current) setLedger(value);
      })
      .catch(() => {
        if (current === version.current) setLedgerError(true);
      });
  }, []);
  const load = useCallback(() => {
    setLoadingMore(false);
    setError(false);
    setPlanError(false);
    setLedgerError(false);
    fetchData();
  }, [fetchData]);
  useEffect(() => {
    fetchData();
    const update = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, [fetchData, load]);
  const settle = useCallback((updated: Wallet, latest: Ledger) => {
    version.current++;
    setLoadingMore(false);
    setError(false);
    setLedgerError(false);
    setWallet(updated);
    setLedger(latest);
  }, []);
  async function more() {
    if (!ledger || loadingMore) return;
    const current = version.current;
    setLoadingMore(true);
    try {
      const next = await api.getLedger(batchSize, ledger.items.length);
      if (version.current !== current) return;
      const merged = new Map([...ledger.items, ...next.items].map((row) => [row.id, row]));
      if (merged.size === ledger.items.length && next.total > merged.size) {
        load();
        return;
      }
      setLedger({ total: next.total, items: [...merged.values()] });
    } catch {
      if (version.current === current) setLedgerError(true);
    } finally {
      if (version.current === current) setLoadingMore(false);
    }
  }
  return { wallet, plans, ledger, error, planError, ledgerError, load, loadingMore, more, settle };
}
