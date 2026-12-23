"use client";
import { useState } from "react";
import { Search } from "@/components/ico";
import { ActionForm, Submit, type Result } from "@/components/client";
import { FlowLine } from "@/components/flow-line";
import type { Bit } from "@/lib/flow";

export type Starter = { key: string; name: string; trigger: string; bits: Bit[] };

/** Pick a ready-made automation by what starts it. Each one is shown as its steps, and opens as a draft: nothing sends until it is switched on. */
export function NewAutomation({ action, starters }: { action: (p: Result, fd: FormData) => Promise<Result>; starters: Starter[] }) {
  const [q, setQ] = useState(""), [when, setWhen] = useState("");
  const triggers = [...new Set(starters.map((s) => s.trigger))], find = q.trim().toLowerCase();
  const shown = starters.filter((s) => (!when || s.trigger === when) && (!find || (s.name + " " + s.trigger).toLowerCase().includes(find)));
  return (
    <ActionForm action={action} className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-[190px] flex-1"><span className="sr-only">Search ready-made automations</span><Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" /><input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} placeholder="Search" className="input pl-8" /></label>
        <select aria-label="Starts when" value={when} onChange={(e) => setWhen(e.target.value)} className="input w-auto min-w-0 max-w-full flex-1"><option value="">Any starting event</option>{triggers.map((t) => <option key={t}>{t}</option>)}</select>
      </div>
      <fieldset className="pick-grid max-h-[46dvh] overflow-y-auto overscroll-contain p-0.5" aria-label="Start from">
        <label className="pick"><input type="radio" name="template" value="" defaultChecked className="sr-only" /><b>Start from scratch</b><p>An empty automation. You choose what starts it and add the steps.</p></label>
        {starters.map((s) => (
          // Hidden rather than removed, so the picked one stays picked while the list is filtered.
          <label key={s.key} className="pick" hidden={!shown.includes(s)} style={shown.includes(s) ? undefined : { display: "none" }}>
            <input type="radio" name="template" value={s.key} className="sr-only" /><b>{s.name}</b><p>Starts when: {s.trigger}</p><FlowLine bits={s.bits} max={6} />
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
        <label className="block min-w-[200px] flex-1"><span className="label">Name (optional)</span><input name="name" maxLength={160} placeholder="Uses the ready-made name" className="input" /></label>
        <Submit>Create draft</Submit>
      </div>
    </ActionForm>
  );
}
