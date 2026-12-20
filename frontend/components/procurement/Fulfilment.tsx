import { Vessel } from "@/components/buyer/Insights";
import { useState } from "react";
import { money, trade } from "@/lib/trade";
import { KIND, STATUS, dueLabel } from "@/components/trade/DealPayments";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { Bar, Facts, Hero, Icon, Pager, Wait, useCapacity, useRead, type Pair } from "./Kit";
import type { Context } from "./Workspace";

export function Journey({ code }: Context) {
  const data = useRead(code, () => trade.timeline(code));
  const [tab, T] = useState(0);
  const [dark] = useTraderTheme();
  const t = data.data;
  if (!t) return <Wait {...data} />;
  return (
    <>
      <Hero
        src={
          t.status === "SHIPPED"
            ? "/media/seller/voyage-" + (dark ? "dark" : "light") + ".webp"
            : "/media/seller/freight.webp"
        }
        motion={t.status === "SHIPPED" && <Vessel dark={dark} />}
        title={t.vessel || t.status.replaceAll("_", " ")}
        eyebrow={code}
      />
      <Bar names={["Tracking", "Timeline"]} index={tab} set={T} />
      <Facts
        key={tab}
        items={
          tab
            ? t.steps.map((s) => [
                s.label,
                s.state + (s.reachedAt ? " · " + new Date(s.reachedAt).toLocaleDateString() : ""),
              ])
            : [
                ["Next step", t.nextStep],
                ["Status", t.status.replaceAll("_", " ")],
                ["Vessel", t.vessel],
                ["ETA", t.eta],
                ["Bill of lading", t.blNumber],
              ]
        }
      />
      <footer>
        <a className="minor" href="#shipping">
          Shipping files
        </a>
        <a className="primary" href="#delivery">
          Check delivery
        </a>
      </footer>
    </>
  );
}
export function Shipping({ code }: Context) {
  const files = useRead(code, () => trade.shippingDocuments(code));
  const [i, I] = useState(0);
  const { size, ref } = useCapacity(60);
  if (!files.data) return <Wait {...files} />;
  return (
    <>
      <div className="spread">
        <h2>Shipping files</h2>
        <Icon name="file" size={25} />
      </div>
      <div className="bs-lines" ref={ref}>
        {files.data.length ? (
          files.data.slice(i * size, (i + 1) * size).map((f) => (
            <a
              className="bs-item"
              key={f.id}
              href={trade.shippingDocumentUrl(code, f.id)}
              target="_blank"
              rel="noreferrer"
            >
              <Icon name="doc-check" size={24} />
              <div>
                <b>{f.kind.replaceAll("_", " ")}</b>
                <small>
                  {f.number} · {new Date(f.createdAt).toLocaleDateString()}
                </small>
              </div>
              <Icon name="external" />
            </a>
          ))
        ) : (
          <div className="bs-empty">
            <Icon name="lock" size={36} />
            <p>No documents released yet.</p>
          </div>
        )}
      </div>
      <Pager page={i} count={Math.ceil(files.data.length / size)} set={I} />
      <a className="minor" href="#journey">
        Track shipment
      </a>
    </>
  );
}
export function Payments({ code }: Context) {
  const feed = useRead(code, () => trade.listMilestones(code));
  const [i, I] = useState(0);
  if (!feed.data) return <Wait {...feed} />;
  const list = feed.data.slice().sort((a, b) => a.sequence - b.sequence);
  if (!list.length)
    return (
      <div className="bs-empty">
        <Icon name="vault" size={42} />
        <h2>Payment schedule</h2>
        <p>Milestones appear once the contract takes effect.</p>
      </div>
    );
  const open = list.findIndex((m) => m.status === "open");
  const index = i ? i - 1 : Math.max(0, open),
    m = list[index] ?? list[0];
  const details: Pair[] = [
    ["Milestone", KIND[m.kind]],
    ["Status", STATUS[m.status].label],
    ["Schedule", dueLabel(m, "buyer")],
    ["Currency", m.currency],
  ];
  return (
    <>
      <div className="spread">
        <h2>Payments</h2>
        <Pager count={list.length} page={index} set={(n) => I(n + 1)} />
      </div>
      <div className="bs-bill">
        <small>
          {KIND[m.kind]} · {STATUS[m.status].label}
        </small>
        <h2>{money(m.amountMinor, m.currency)}</h2>
        <small>{dueLabel(m, "buyer")}</small>
      </div>
      <div className="bs-track">
        {list.map((a, n) => (
          <button
            aria-label={KIND[a.kind] + " " + a.sequence}
            aria-current={n === index}
            key={a.sequence}
            data-status={a.status}
            onClick={() => I(n + 1)}
          />
        ))}
      </div>
      <Facts items={details} />
      <a href="#contract" className="minor">
        View sales contract
      </a>
    </>
  );
}
