"use client";
import { useState } from "react";
import { Code2, Monitor, RotateCcw, Smartphone } from "lucide-react";
import { DEFAULT_CSS, LAYOUTS, LAYOUT_CODE, TOKEN_HELP, pastelDefaults, pastelHtml, type LayoutOverrides } from "@/lib/pastel";
import { ActionButton, ActionForm, Submit, type Result } from "./client";

type Save = (prev: Result, fd: FormData) => Promise<Result>;

/** Admin → Email layouts: edit each Soft Pastel layout's HTML (with [[tokens]]) and the shared CSS, with a live preview of sample content. */
export function LayoutCodeEditor({ saved, action }: { saved: LayoutOverrides; action: Save }) {
  const [n, setN] = useState(1), [view, setView] = useState<"desktop" | "mobile">("desktop");
  const [codes, setCodes] = useState<Record<string, string>>(() => Object.fromEntries(LAYOUT_CODE.map((c, i) => [String(i + 1), saved.layouts?.[String(i + 1)] ?? c])));
  const [css, setCss] = useState(saved.css || DEFAULT_CSS), [h, setH] = useState(900);
  const code = codes[String(n)], custom = !!saved.layouts?.[String(n)];
  const sample = { ...pastelDefaults({ name: "Army Study", phone: "9588070365", website: "example.com" }), layout: n, phones: ["9588070365", "9351688726"] };
  const html = pastelHtml(sample, { css, layouts: { [String(n)]: code } }).replace(/\{\{\s*([a-z_]+)\s*(?:\|([^}]*))?\}\}/gi, (_m, k: string, fb?: string) => ({ first_name: "Rohit", institute: "Army Study" } as Record<string, string>)[k] || (fb ?? "").trim() || "#");
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}</style></head><body>${html}</body></html>`;
  const mono = "input font-mono text-xs leading-relaxed";

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Layout">
        {LAYOUTS.map((l, i) => (
          <button key={l} type="button" role="tab" aria-selected={n === i + 1} onClick={() => setN(i + 1)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${n === i + 1 ? "bg-ink text-white" : "border border-line bg-white text-copy hover:text-ink"}`}>
            {i + 1}. {l}{saved.layouts?.[String(i + 1)] ? " •" : ""}
          </button>
        ))}
      </div>
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,560px)]">
        <div className="space-y-3">
          <ActionForm action={action} className="space-y-2">
            <input type="hidden" name="layout" value={n} />
            <label className="block">
              <span className="label flex items-center gap-1.5"><Code2 className="h-3.5 w-3.5" />Layout {n} code {custom ? <span className="text-amber-700">(edited)</span> : <span className="text-mute">(built-in)</span>}</span>
              <textarea name="code" className={mono} rows={22} spellCheck={false} value={code} onChange={(e) => setCodes({ ...codes, [String(n)]: e.target.value })} />
            </label>
            <div className="flex flex-wrap gap-2">
              <Submit>Save layout {n}</Submit>
              <button type="button" className="btn" onClick={() => setCodes({ ...codes, [String(n)]: LAYOUT_CODE[n - 1] })}><RotateCcw className="h-3.5 w-3.5" />Load built-in code</button>
              {custom && <ActionButton action={action} fields={{ intent: "reset", layout: n }} confirm={`Put layout ${n} back to the built-in code?`} className="btn-danger">Reset layout {n}</ActionButton>}
            </div>
          </ActionForm>
          <ActionForm action={action} className="space-y-2">
            <input type="hidden" name="intent" value="css" />
            <label className="block"><span className="label">Shared CSS (all layouts: mobile rules, heading colour…)</span>
              <textarea name="css" className={mono} rows={10} spellCheck={false} value={css} onChange={(e) => setCss(e.target.value)} />
            </label>
            <div className="flex flex-wrap gap-2"><Submit>Save CSS</Submit>{saved.css && <ActionButton action={action} fields={{ intent: "reset_css" }} confirm="Put the shared CSS back to the built-in one?" className="btn-danger">Reset CSS</ActionButton>}</div>
          </ActionForm>
          <details className="rounded-xl border border-line bg-white p-3 text-xs">
            <summary className="cursor-pointer font-semibold text-ink">Tokens you can use</summary>
            <dl className="mt-2 grid gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
              {TOKEN_HELP.map(([k, v]) => <div key={k} className="contents"><dt className="font-mono text-xs text-indigo-700">{k}</dt><dd className="text-copy">{v}</dd></div>)}
            </dl>
          </details>
        </div>
        <div className="min-w-0 xl:sticky xl:top-[calc(var(--topbar-h)+12px)] xl:self-start">
          <div className="mb-2 inline-flex rounded-full border border-line bg-white p-0.5" role="group" aria-label="Preview size">
            {([["desktop", "Desktop", Monitor], ["mobile", "Mobile", Smartphone]] as const).map(([k, l, I]) => (
              <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${view === k ? "bg-ink text-white" : "text-copy hover:text-ink"}`}><I className="h-3.5 w-3.5" />{l}</button>
            ))}
          </div>
          <div className="email-canvas mx-auto overflow-hidden rounded-[20px] border border-line bg-[#F6F7FB]" style={{ maxWidth: view === "mobile" ? 375 : 640 }}>
            <iframe title="Layout preview" srcDoc={doc} sandbox="allow-same-origin" className="block w-full border-0" style={{ height: h }}
              onLoad={(e) => { const b = e.currentTarget.contentDocument?.documentElement; if (b) setH(Math.max(300, b.scrollHeight + 8)); }} />
          </div>
          <p className="hint mt-1">The preview uses sample content. After you save, this code is used by designer emails created or saved again; to apply it to existing templates, press &ldquo;Apply new designs&rdquo; in Templates.</p>
        </div>
      </div>
    </div>
  );
}
