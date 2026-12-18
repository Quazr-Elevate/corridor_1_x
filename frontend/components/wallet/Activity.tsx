import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import type { LedgerLine } from "@/lib/api";
import { dateTime, day, difference, filtered, filters, labels, type Filter } from "./wallet";
import type { useWallet } from "./useWallet";
import { Pair, Pager, Switch, Tile } from "./Controls";

export function Transaction({ row, masked }: { row: LedgerLine; masked: boolean }) {
  const [label, icon, color] = labels[row.entryType];
  return (
    <>
      <div className="summaryTop">
        <Tile icon={icon} color={color} />
        <h3>{label}</h3>
        <strong className={row.amount > 0 ? "income" : ""}>
          {difference(row)}
          {row.amount !== 0 && (Math.abs(row.amount) === 1 ? " credit" : " credits")}
        </strong>
      </div>
      <div className="summary">
        <Pair label="Date">{dateTime(row.createdAt)}</Pair>
        <Pair label="Reference">
          <span title={row.id}>{row.id.slice(0, 8).toUpperCase()}</span>
        </Pair>
        <Pair label="Before">{masked ? "•••" : row.balanceAfter - row.amount}</Pair>
        <Pair label="After">{masked ? "•••" : row.balanceAfter}</Pair>
      </div>
    </>
  );
}
export function Activity({
  data,
  masked,
  filter,
  choose,
  open,
  showFilters,
  highlight,
}: {
  data: ReturnType<typeof useWallet>;
  masked: boolean;
  filter: Filter;
  choose: (f: Filter) => void;
  open: (row: LedgerLine) => void;
  showFilters: () => void;
  highlight: boolean;
}) {
  const { ledger, loadingMore, ledgerError, more, load } = data;
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(4);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current!;
    const observer = new ResizeObserver(([entry]) => {
      const { height, width } = entry.contentRect;
      if (height > 0) setSize(Math.max(1, Math.min(7, Math.floor(height / (width < 850 ? 53 : 56)))));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const rows = filtered(ledger?.items ?? [], filter);
  const remaining = !!ledger && ledger.total > ledger.items.length;
  const pages = Math.ceil(rows.length / size);
  const index = Math.min(page, Math.max(0, pages - 1));
  const visible = rows.slice(index * size, index * size + size);
  const notice = ledgerError
    ? "Activity unavailable"
    : !ledger || loadingMore
      ? "Loading activity…"
      : remaining
        ? "No matches yet"
        : "No activity yet";
  return (
    <>
      <div className="sectionHead">
        <h2>{filter === "All" ? "Recent activity" : "Credits " + filter.toLowerCase()}</h2>
        <div id="filters">
          <Switch options={filters} current={filter} onChange={choose} label="Activity filters" />
        </div>
        <button
          className={"circle filterButton " + (filter === "All" ? "" : "sage")}
          aria-label="Filter activity"
          onClick={showFilters}
        >
          <Icon name="filter" />
        </button>
        <Pager
          index={index}
          pages={filter === "All" ? Math.ceil((ledger?.total ?? 0) / size) : pages}
          more={filter !== "All" && remaining}
          disabled={loadingMore || ledgerError}
          go={(to) => {
            if (
              (remaining && (to + 1) * size > (ledger?.items.length ?? 0) && filter === "All") ||
              (remaining && to >= pages)
            )
              void more();
            setPage(to);
          }}
        />
      </div>
      <div id="columns" className="entry">
        <span>Transaction</span>
        <span>Date and time</span>
        <span>Change</span>
        <span>Balance</span>
      </div>
      <div
        ref={ref}
        id="rows"
        className={highlight ? "changed" : ""}
        style={{
          gridTemplateRows: visible.length && !ledgerError ? "repeat(" + size + ", minmax(0,1fr))" : "1fr",
        }}
      >
        {visible.length && !ledgerError ? (
          visible.map((row) => {
            const [label, icon, color] = labels[row.entryType];
            return (
              <button className="entry" key={row.id} onClick={() => open(row)}>
                <span className="name">
                  <Tile icon={icon} color={color} />
                  <span>
                    <b>{label}</b>
                    <small>{day(row.createdAt)}</small>
                  </span>
                </span>
                <span className="when">{dateTime(row.createdAt)}</span>
                <span className={"value " + (row.amount > 0 ? "income" : "")}>
                  {difference(row)}
                  <small>{masked ? "•••" : row.balanceAfter} left</small>
                </span>
                <span className="money">{masked ? "•••" : row.balanceAfter}</span>
                <Icon name="chevron-right" />
              </button>
            );
          })
        ) : (
          <div className="rowNotice" role="status">
            {notice}
            {ledgerError ? (
              <button className="textBtn" onClick={load}>
                Retry
              </button>
            ) : remaining && !loadingMore ? (
              <button className="textBtn" onClick={more}>
                Load older activity
              </button>
            ) : null}
          </div>
        )}
      </div>
    </>
  );
}
