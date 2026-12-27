"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { purchases, requestPath, newRequest, quantity, label, type Purchase } from "@/components/buyer/model";
import { Frame, Hero, Icon, Pager, Bar, Wait, photo, useCapacity } from "@/components/procurement/Kit";

export default function Requests() {
  const [rows, R] = useState<Purchase[]>(),
    [error, E] = useState(""),
    [version, V] = useState(0);
  const [section, S] = useState(0),
    [q, Q] = useState(""),
    [index, I] = useState(0),
    [selected, choose] = useState("");
  const { ref, size } = useCapacity(72, 8);
  useEffect(() => {
    const controller = new AbortController();
    purchases(controller.signal, (list) => R(list)).catch(() => {
      if (!controller.signal.aborted) E("Couldn’t load requests.");
    });
    return () => controller.abort();
  }, [version]);
  const list = (rows ?? []).filter(
    (r) =>
      [
        true,
        r.rfq.status === "draft",
        !r.timeline && ["awaiting", "quoted"].includes(r.rfq.tracking),
        !!r.timeline,
      ][section] &&
      [r.rfq.productName, r.rfq.dealCode, r.rfq.destinationPort, r.rfq.deliveryCountry, r.rfq.category, r.rfq.tracking]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase().trim()),
  );
  const pages = Math.ceil(list.length / size),
    page = Math.max(0, Math.min(pages - 1, index));
  const visible = list.slice(page * size, (page + 1) * size),
    current = visible.find((x) => x.rfq.id === selected) ?? visible[0];
  const retry = () => {
    E("");
    V((n) => n + 1);
  };
  return (
    <Frame
      title="Buyer requests"
      home
      tools={
        <Link className="primary" href={newRequest}>
          <Icon name="plus" size={16} />
          New RFQ
        </Link>
      }
    >
      <div className="bs-grid bs-directory">
        <section className="bs-card bs-main">
          <div className="spread">
            <h1>Requests</h1>
            <button className="round" onClick={retry} aria-label="Refresh requests">
              <Icon name="refresh" />
            </button>
          </div>
          <input
            aria-label="Search requests"
            placeholder="Search product, destination or reference"
            value={q}
            onChange={(e) => {
              Q(e.target.value);
              I(0);
            }}
          />
          <Bar
            names={["All", "Drafts", "Open", "Trades"]}
            index={section}
            set={(n) => {
              S(n);
              I(0);
            }}
          />
          <div ref={ref} className="bs-lines">
            {error || !rows ? (
              <Wait error={error} refresh={retry} />
            ) : !visible.length ? (
              <div className="bs-empty">
                <Icon name="inbox" size={32} />
                <h3>{q ? "No matches" : "No requests here"}</h3>
                <Link href={newRequest} className="primary">
                  Start a request
                </Link>
              </div>
            ) : (
              visible.map((r) => (
                <Link
                  className="bs-item"
                  key={r.rfq.id}
                  aria-current={current === r}
                  onPointerEnter={() => choose(r.rfq.id)}
                  onFocus={() => choose(r.rfq.id)}
                  href={requestPath(r)}
                >
                  <i style={{ backgroundImage: "url(" + photo(r.rfq.category) + ")" }} />
                  <div>
                    <b>{r.rfq.productName}</b>
                    <small>
                      {[r.rfq.deliveryCountry, quantity(r.rfq.quantity, r.rfq.unit), r.rfq.dealCode ?? r.rfq.category]
                        .filter(Boolean).join(" · ")}
                    </small>
                  </div>
                  <em>{label(r)}</em>
                  <Icon name="chevron-right" />
                </Link>
              ))
            )}
          </div>
          <Pager page={page} count={pages} set={I} />
        </section>
        <aside className="bs-card bs-summary">
          {current ? (
            <>
              <Hero
                src={photo(current.rfq.category)}
                eyebrow={current.rfq.dealCode ?? "Draft"}
                title={current.rfq.productName}
              />
              <div className="bs-inset">
                <small>{current.rfq.tracking.toUpperCase()}</small>
                <h2>{label(current)}</h2>
                <p>
                  {[
                    quantity(current.rfq.quantity, current.rfq.unit),
                    current.rfq.destinationPort,
                    current.rfq.deliveryCountry,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p>
                  {current.timeline?.nextStep ??
                    (current.rfq.deliveryTo ? "Deliver by " + current.rfq.deliveryTo : "")}
                </p>
                <Link className="primary" href={requestPath(current)}>
                  Open request <Icon name="arrow-right" />
                </Link>
              </div>
            </>
          ) : (
            <Hero src={photo("Rice")} eyebrow="Buying" title="Source a product" />
          )}
        </aside>
      </div>
    </Frame>
  );
}
