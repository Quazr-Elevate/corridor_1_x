import { motion } from "framer-motion";
import { useState } from "react";
import { Select } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { amount, day, periods, remaining, type Group, type Period, type Sales, type Summary } from "@/lib/sellerHome";

type Props = {
  dark: boolean; summary: Summary; series?: Sales; setPeriod: (period: Period) => void; show: (key: Group) => void;
};

function SalesChart({ summary, series }: Pick<Props, "summary" | "series">) {
  const [picked, setPicked] = useState<number | null>(null);
  const values = series?.amountsMinor ?? [];
  const peak = Math.max(0, ...values);
  if (!series || !peak) return <div className="empty"><Icon name="chart" size={28} />No sales this period</div>;
  const selected = picked ?? values.indexOf(peak);
  const unit = 10 ** Math.floor(Math.log10(peak / 3));
  const step = Math.ceil(peak / (unit * 3)) * unit;
  const label = (i: number) => summary.period === "12m"
    ? new Date(summary.dates[i]).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })
    : day(summary.dates[i]);
  return (
    <div className="trend" aria-label={`Sales in ${series.currency}`}>
      {[3,2,1,0].map(n => <span key={n} className="gridline" style={{ bottom: n * 100 / 3 + "%" }}>
        <span>{n === 0 ? "0" : amount(step * n, series.currency, true)}</span>
      </span>)}
      {values.map((v, i) => (
        <button key={i} aria-label={`${label(i)}, ${amount(v, series.currency)}`} aria-pressed={i === selected}
          onPointerEnter={() => setPicked(i)} onFocus={() => setPicked(i)} onClick={() => setPicked(i)}>
          <span className="bar" style={{ height: 100 * v / (3 * step) + "%" }}>
            {i === selected && <b className="tooltip">{amount(v, series.currency, v > 99999999)}</b>}
          </span>
          <small>{label(i)}</small>
        </button>
      ))}
    </div>
  );
}

// Four independent segments keep the style guide's raised dial and gaps.
function Dial({ sent, missed }: { sent: number; missed: number }) {
  const pct = sent + missed ? Math.round(100 * sent / (sent + missed)) : null;
  return (
    <div className="dial" title={`${sent} quoted on time · ${missed} missed`}>
      <svg aria-hidden="true" viewBox="0 0 100 100" fill="none" strokeWidth="4" strokeLinecap="round">
        {[0,1,2,3].map(i => {
          const filled = Math.max(0, Math.min(1, (pct ?? 0) / 25 - i));
          return <g key={i} transform={`rotate(${136 + i * 68} 50 50)`}>
            <circle cx="50" cy="50" r="43" stroke="var(--rule)" pathLength="360" strokeDasharray="61 360" />
            {pct !== null && filled < 1 && <circle cx="50" cy="50" r="43" stroke="var(--red)" pathLength="360"
              transform={`rotate(${filled * 61 + (filled ? 6 : 0)} 50 50)`}
              strokeDasharray={`${Math.max(0, (1 - filled) * 61 - (filled ? 6 : 0))} 360`} />}
            {filled > 0 && <circle cx="50" cy="50" r="43" stroke="currentColor" pathLength="360"
              strokeDasharray={`${filled * 61} 360`} />}
          </g>;
        })}
      </svg>
      <b>{pct === null ? "—" : pct + "%"}</b><small>On time</small>
    </div>
  );
}

function Deadlines({ summary, show }: Pick<Props, "summary" | "show">) {
  const q = summary.queues;
  return (
    <div className="deadlines">
      <Dial sent={summary.onTime} missed={q.missed.total} />
      <div>
        {(["due", "missed"] as const).map(key => {
          const { total, items: [first] } = q[key];
          const date = first?.deadline;
          return (
            <button key={key} className={key} onClick={() => show(key)}>
              <span><Icon name={key === "due" ? "clock" : "alert"} size={16} />
                {key === "due" ? "Due in 24h" : "Missed"}<b className="count">{total}</b></span>
              <small>{date ? `${first.product} · ${key === "due" ? remaining(date, summary.asOf) : day(date)}`
                : key === "due" ? "No upcoming deadlines" : "None this period"}</small>
              <Icon name="chevron-right" size={15} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Performance({ dark, summary, series, setPeriod, show }: Props) {
  const [pipeline, setPipeline] = useState(false);
  const { period, matched, quoted, negotiated, contracted } = summary;
  const stages = { Matched: matched, Quoted: quoted, Negotiated: negotiated, Contracted: contracted };
  const keys = Object.keys(periods) as Period[];
  return (
    <section className="paper performance" aria-label="Performance">
      <div className="sales">
        <div className="title-row">
          <h2>Sales trend</h2>
          <div className="segment ranges" aria-label="Sales and RFQ period" role="group">
            {keys.map(k => <button key={k} onClick={() => setPeriod(k)} aria-pressed={k === period}>
              {k === period && <motion.span layoutId="seller-range" className="slider"
                transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
              {k.toUpperCase()}
            </button>)}
          </div>
          <Select
            floating
            night={dark}
            className="range-picker"
            aria-label="Sales and RFQ period"
            value={period}
            options={keys.map(value => ({ value, label: periods[value] }))}
            onChange={e => setPeriod(e.target.value as Period)}
          />
        </div>
        <SalesChart summary={summary} series={series} key={period + series?.currency} />
      </div>
      <div className="responses">
        <div className="title-row">
          <h2>{pipeline ? "Quote pipeline" : "RFQ deadlines"}</h2>
          <button aria-label={pipeline ? "Show RFQ deadlines" : "Show quote pipeline"} onClick={() => setPipeline(!pipeline)}>
            <Icon name={pipeline ? "clock" : "chart"} size={15} /><span>{pipeline ? "Deadlines" : "Pipeline"}</span>
          </button>
        </div>
        {pipeline ? <div className="pipeline">
          {Object.entries(stages).map(([label, value]) =>
            <div key={label}><span>{label}</span><i><span style={{width: (matched ? value * 100 / matched : 0) + "%"}} /></i>{value}</div>)}
        </div> : <Deadlines {...{ summary, show }} />}
      </div>
    </section>
  );
}
