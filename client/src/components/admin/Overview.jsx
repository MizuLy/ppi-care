import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchAiUsage, fetchDatasets, fetchStats } from "../../api/admin";
import { DATASETS } from "./datasets";

const when = (date) => (date ? `Last change ${new Date(date).toLocaleDateString()}` : "Nothing imported yet");
const PLUGS = { GBT_DC: "GB/T", CCS2: "CCS2", Unknown: "Unknown" };

// one bar per group, longest first
function Bars({ counts, total, label = (k) => k }) {
  return (
    <ul className="space-y-2">
      {Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .map(([key, n]) => (
          <li key={key} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-2 text-sm">
            <span className="truncate">{label(key)}</span>
            <span className="h-2.5 overflow-hidden rounded-full bg-paper">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${total ? (n / total) * 100 : 0}%` }} />
            </span>
            <span className="text-right font-semibold">{n}</span>
          </li>
        ))}
    </ul>
  );
}

function Card({ to, title, total, note, updatedAt, children }) {
  return (
    <article className="space-y-4 rounded-[28px] bg-white p-5">
      <Link to={to} className="flex items-end justify-between gap-3 text-ink no-underline">
        <span>
          <span className="block font-display text-lg font-bold">{title}</span>
          <span className="block text-sm text-muted">{when(updatedAt)}</span>
        </span>
        <span className="font-display text-5xl font-extrabold leading-none">{total}</span>
      </Link>
      {note && <p className="rounded-2xl bg-paper px-4 py-2 text-sm">{note}</p>}
      {children}
    </article>
  );
}

export default function Overview({ onError }) {
  const [stats, setStats] = useState(null);
  const [datasets, setDatasets] = useState([]);
  const [aiUsage, setAiUsage] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetchDatasets()
      .then((d) => active && setDatasets(d))
      .catch(() => {}); // the station cards report any error
    fetchStats()
      .then((s) => active && setStats(s))
      .catch((e) => {
        if (!active) return;
        onError(e);
        setError(e.message);
      });
    fetchAiUsage().then((s) => active && setAiUsage(s)).catch(() => {});
    return () => {
      active = false;
    };
  }, [onError]);

  if (error) return <p role="alert" className="rounded-2xl bg-[#FDECEE] px-4 py-2 text-sm">{error}</p>;
  if (!stats) return <p className="text-sm text-muted">Loading…</p>;
  const { ev, gas } = stats;

  return (
    <div className="grid items-start gap-3 md:grid-cols-2">
      <Card to="/admin/ev" title="EV stations" total={ev.total} updatedAt={ev.updatedAt} note={`${ev.open24h} open 24 hours`}>
        <Bars counts={ev.byPlug} total={ev.total} label={(k) => PLUGS[k] || k} />
      </Card>
      <Card
        to="/admin/gas"
        title="Gas stations"
        total={gas.total}
        updatedAt={gas.updatedAt}
        note={gas.needsReview ? `${gas.needsReview} waiting for review, hidden from the map` : null}
      >
        <Bars counts={gas.byBrand} total={gas.total} />
      </Card>
      <div className="grid gap-3 sm:grid-cols-3 md:col-span-2">
        {datasets.map((d) => (
          <Link key={d.set} to={`/admin/${d.set}`} className="rounded-[28px] bg-white p-5 text-ink no-underline hover:bg-primaryTint">
            <span className="block text-sm text-muted">{DATASETS[d.set]?.title}</span>
            <span className="block font-display text-4xl font-extrabold">{d.total}</span>
            <span className="block text-sm text-muted">{d.sample ? `${d.sample} sample rows` : "All real data"}</span>
          </Link>
        ))}
      </div>
      {aiUsage && (
        <article className="space-y-2 rounded-[28px] bg-white p-5 md:col-span-2">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="font-display text-lg font-bold">AutoDoctor AI today</p>
              <p className="text-sm text-muted">Internal estimate from Gemini token usage</p>
            </div>
            <p className="font-display text-4xl font-extrabold">${aiUsage.estimatedUsd.toFixed(2)}</p>
          </div>
          <p className="text-sm text-muted">
            {aiUsage.requests} user {aiUsage.requests === 1 ? "request" : "requests"} · {aiUsage.calls} Gemini calls · {aiUsage.totalTokens.toLocaleString()} tokens
          </p>
        </article>
      )}
    </div>
  );
}
