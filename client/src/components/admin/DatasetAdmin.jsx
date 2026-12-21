import { useCallback, useEffect, useState } from "react";
import { LuDownload, LuUpload } from "react-icons/lu";
import { downloadDataset, fetchDatasetRows, fetchDatasets } from "../../api/admin";
import DataImportDialog from "./DataImportDialog";
import { DATASETS } from "./datasets";
import { primary, secondary } from "./ui";

function save(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const cell = (value) => (Array.isArray(value) ? value.join("; ") : value ?? "");

// import and export for one AutoDoctor table
export default function DatasetAdmin({ set, onError }) {
  const info = DATASETS[set];
  const [stats, setStats] = useState(null);
  const [rows, setRows] = useState([]);
  const [file, setFile] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const fail = useCallback(
    (e) => {
      onError(e);
      setError(e.message);
    },
    [onError],
  );
  const load = useCallback(
    () => Promise.all([fetchDatasets(), fetchDatasetRows(set)]).then(([all, data]) => {
      setStats(all.find((d) => d.set === set));
      setRows(data);
    }).catch(fail),
    [set, fail],
  );
  useEffect(() => {
    load();
  }, [load]);

  const get = (what, name) => downloadDataset(set, what).then((blob) => save(blob, name)).catch(fail);
  const day = new Date().toISOString().slice(0, 10);

  return (
    <section className="space-y-4 rounded-[28px] bg-white p-4 md:p-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">{info.title}</h1>
          <p className="mt-1 text-sm text-muted">{info.about}</p>
        </div>
        <span className="font-display text-5xl font-extrabold leading-none">{stats?.total ?? "–"}</span>
      </div>

      {stats?.sample > 0 && (
        <p className="rounded-2xl bg-[#FCEBD0] px-4 py-2 text-sm">
          {stats.sample} of {stats.total} rows are sample data. Import your real file to replace them (a row with the
          same key is updated; the rest are added).
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-2xl bg-primaryTint px-4 py-2 text-sm">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-2xl bg-[#FDECEE] px-4 py-2 text-sm">
          {error}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 md:flex">
        <label className={`${primary} col-span-2 cursor-pointer md:col-span-1`}>
          <LuUpload aria-hidden="true" /> Import file
          <input
            type="file"
            accept=".csv,.json"
            className="sr-only"
            onChange={(e) => {
              setFile(e.target.files?.[0] || null);
              setNotice("");
              setError("");
              e.target.value = "";
            }}
          />
        </label>
        <button onClick={() => get("csv", `${set}-${day}.csv`)} className={secondary}>
          <LuDownload aria-hidden="true" /> Export CSV
        </button>
        <button onClick={() => get("json", `${set}-${day}.json`)} className={secondary}>
          <LuDownload aria-hidden="true" /> Export JSON
        </button>
      </div>

      <div className="space-y-1 text-sm text-muted">
        <p>
          Import takes CSV or JSON with these columns: <span className="text-ink">{info.columns}</span>. You see what
          will change before anything is saved. Rows are saved as real data unless the file says placeholder is true.
        </p>
        <button onClick={() => get("template", `${set}-template.csv`)} className="block min-h-11 font-semibold text-ink underline">
          Download a CSV template
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-line">
        <div className="flex items-center justify-between gap-2 border-b border-line bg-paper px-3 py-2">
          <h2 className="text-sm font-bold">Imported rows</h2>
          <span className="text-xs text-muted">Showing {rows.length}{stats?.total > rows.length ? ` of ${stats.total}` : ""}</span>
        </div>
        <div className="max-h-[28rem] overflow-auto">
          <table className="min-w-full table-auto text-left text-xs">
            <thead className="sticky top-0 bg-white text-muted">
              <tr>{info.headers.map((header) => <th key={header} className="whitespace-nowrap border-b border-line px-3 py-2 font-semibold">{header}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row, index) => <tr key={row.id || `${row.name}-${index}`} className="border-b border-line align-top last:border-0">{info.headers.map((header) => <td key={header} className="max-w-64 whitespace-normal break-words px-3 py-2 leading-relaxed [overflow-wrap:anywhere]">{String(cell(row[header])).slice(0, 180)}</td>)}</tr>)}
              {!rows.length && <tr><td colSpan={info.headers.length} className="px-3 py-6 text-center text-muted">No rows found.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {file && (
        <DataImportDialog
          set={set}
          file={file}
          onClose={() => setFile(null)}
          onError={fail}
          onDone={(r) => {
            setFile(null);
            setError("");
            setNotice(`Imported: ${r.added} new, ${r.updated} updated, ${r.unchanged} unchanged${r.skipped.length ? `, ${r.skipped.length} skipped` : ""}.`);
            load();
          }}
        />
      )}
    </section>
  );
}
