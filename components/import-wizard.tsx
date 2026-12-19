"use client";
import { useMemo, useState } from "react";
import { parseCsv } from "@/lib/csv";
import { ActionForm, Submit, type Result } from "./client";
import { LabelIcon } from "./icons";
import { Note } from "./ui";

const FIELDS: [string, string, RegExp][] = [
  ["email", "Email (required)", /e-?mail/i], ["name", "Name", /name|student/i], ["phone", "Phone", /phone|mobile|contact|whats/i],
  ["source", "Source", /source|channel/i], ["tags", "Tags", /tag|label/i], ["status", "Status", /status|stage/i],
];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function ImportWizard({ action, courses }: { action: (p: Result, fd: FormData) => Promise<Result>; courses: [number, string][] }) {
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [map, setMap] = useState<Record<string, number>>({});
  const rows = useMemo(() => (file ? parseCsv(file.text) : []), [file]);
  const header = rows[0] ?? [];
  const data = rows.slice(1);

  async function pick(f: File | undefined) {
    if (!f) return;
    const text = await f.text();
    const head = parseCsv(text)[0] ?? [];
    // Guess the mapping from the header names; the user can change any of it.
    setMap(Object.fromEntries(FIELDS.map(([k, , re]) => [k, head.findIndex((h) => re.test(h))])));
    setFile({ name: f.name, text });
  }
  const stats = useMemo(() => {
    const seen = new Set<string>();
    let valid = 0, invalid = 0, dup = 0;
    for (const r of data) {
      const e = (r[map.email] ?? "").trim().toLowerCase();
      if (!EMAIL.test(e)) invalid++;
      else if (seen.has(e)) dup++;
      else { seen.add(e); valid++; }
    }
    return { valid, invalid, dup };
  }, [data, map.email]);

  if (!file) {
    return (
      <label className="flex cursor-pointer flex-col items-center rounded-xl focus-within:ring-2 focus-within:ring-brand border border-dashed border-line bg-gray-50/60 px-4 py-9 text-center hover:border-brand">
        <span className="text-[13px] font-semibold text-ink">Choose a CSV file</span>
        <span className="text-[11.5px] text-mute">First row: column headings · up to 5,000 rows</span>
        <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
        <span className="btn btn-sm mt-3">Browse</span>
      </label>
    );
  }
  return (
    <ActionForm action={action} className="@container/import min-w-0 max-w-full space-y-3">
      <input type="hidden" name="csv" value={file.text} />
      <input type="hidden" name="filename" value={file.name} />
      <input type="hidden" name="mapping" value={JSON.stringify(map)} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
        <span className="min-w-0 [overflow-wrap:anywhere]"><b className="text-ink">{file.name}</b> · {data.length.toLocaleString("en-IN")} rows</span>
        <button type="button" className="btn btn-sm" onClick={() => setFile(null)}>Choose another file</button>
      </div>
      <div>
        <h3 className="mb-1.5 text-[12.5px]">1. Match your columns</h3>
        <div className="grid grid-cols-1 gap-2 @[340px]/import:grid-cols-2 @[560px]/import:grid-cols-3 [&>*]:min-w-0">
          {FIELDS.map(([k, label]) => (
            <label key={k} className="block">
              <span className="label">{label}</span>
              <select className="input" value={map[k] ?? -1} onChange={(e) => setMap({ ...map, [k]: Number(e.target.value) })}>
                <option value={-1}>Not in file</option>
                {header.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
              </select>
            </label>
          ))}
        </div>
      </div>
      <div>
        <h3 className="mb-1.5 text-[12.5px]">2. Preview</h3>
        <div className="mb-2 flex flex-wrap gap-1.5 text-[12px]">
          <span className="chip bg-emerald-50 text-emerald-700">{stats.valid} will be imported</span>
          <span className="chip bg-amber-50 text-amber-800">{stats.dup} duplicates in file</span>
          <span className="chip bg-red-50 text-red-700">{stats.invalid} invalid email</span>
        </div>
        <div className="max-w-full overflow-x-auto overscroll-x-contain rounded-lg border border-line" role="region" aria-label="CSV preview" tabIndex={0}>
          <table className="tbl">
            <thead><tr>{FIELDS.filter(([k]) => map[k] >= 0).map(([k, l]) => <th key={k}>{l.replace(" (required)", "")}</th>)}</tr></thead>
            <tbody>
              {data.slice(0, 5).map((r, i) => (
                <tr key={i}>{FIELDS.filter(([k]) => map[k] >= 0).map(([k]) => <td key={k} className={`min-w-28 max-w-[200px] [overflow-wrap:anywhere] ${k === "email" && !EMAIL.test((r[map.email] ?? "").trim()) ? "text-red-700" : ""}`}>{r[map[k]] || "—"}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2 @[520px]/import:grid-cols-2 [&>*]:min-w-0">
        <label className="block"><span className="label"><LabelIcon text="Course interest for all rows" />Course interest for all rows</span>
          <select name="course_id" className="input"><option value="">None</option>{courses.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
        </label>
      </div>
      <label className="flex items-start gap-2 text-[12.5px]">
        <input type="checkbox" name="consent" className="mt-0.5 h-3.5 w-3.5 accent-indigo-600" />
        <span>Everyone in this file agreed to receive marketing email from us. Leave unticked to import without consent; those leads will not be emailed.</span>
      </label>
      <div className="flex flex-wrap items-center gap-2"><Submit>{`Import ${stats.valid.toLocaleString("en-IN")} leads`}</Submit><Note title="Import">Existing leads with the same email are updated, not duplicated. Rows that cannot be imported are listed in a downloadable report.</Note></div>
    </ActionForm>
  );
}
