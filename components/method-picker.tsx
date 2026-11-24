"use client";
import { useState, type ReactNode } from "react";
import { Check, Lock } from "lucide-react";

export type Method = {
  key: string; title: string; tag?: string; desc: string; pros: string[]; cons?: string[];
  /** What opens when this way is chosen: the guide and the connect button. */
  content: ReactNode;
  /** Why it cannot be chosen right now. */
  off?: string;
};

/**
 * "How do you want to connect?": the ways to connect one platform as cards. Pick one and its step-by-step guide opens under the cards.
 * Only one way can be connected at a time (two would send the same numbers twice), so a connected platform shows its own way and the rest wait.
 */
export function MethodPicker({ methods, initial, locked }: { methods: Method[]; initial?: string; locked?: string }) {
  const first = methods.find((m) => !m.off)?.key ?? "";
  const [pick, setPick] = useState(initial && methods.some((m) => m.key === initial && !m.off) ? initial : first);
  const cur = methods.find((m) => m.key === pick);
  return (
    <div className="space-y-3">
      <div className="text-[12.5px] font-semibold text-ink">How do you want to connect?</div>
      <div role="radiogroup" aria-label="Connection method" className="grid gap-2.5 sm:grid-cols-2">
        {methods.map((m) => {
          const on = m.key === pick, off = !!m.off || (!!locked && locked !== m.key);
          return (
            <button key={m.key} type="button" role="radio" aria-checked={on} disabled={off} onClick={() => setPick(m.key)}
              className={`rounded-2xl border p-3 text-left transition ${on ? "border-brand bg-white ring-2 ring-brand/20" : "border-line bg-white hover:border-gray-300"} ${off ? "cursor-not-allowed opacity-55" : ""}`}>
              <span className="flex items-center gap-2">
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${on ? "border-brand bg-brand text-white" : "border-gray-300 text-transparent"}`}>{off ? <Lock className="h-3 w-3 text-gray-400" /> : <Check className="h-3 w-3" strokeWidth={3} />}</span>
                <span className="min-w-0 flex-1 text-[13px] font-semibold text-ink">{m.title}</span>
                {m.tag && <span className="chip bg-emerald-50 text-emerald-800">{m.tag}</span>}
              </span>
              <span className="mt-1.5 block text-[12px] text-copy">{m.desc}</span>
              <ul className="mt-1.5 space-y-0.5 text-[11.5px]">
                {m.pros.map((x) => <li key={x} className="flex gap-1.5 text-emerald-800"><span aria-hidden>+</span><span className="min-w-0 flex-1">{x}</span></li>)}
                {(m.cons ?? []).map((x) => <li key={x} className="flex gap-1.5 text-mute"><span aria-hidden>–</span><span className="min-w-0 flex-1">{x}</span></li>)}
              </ul>
              {m.off && <span className="mt-1.5 block text-[11.5px] font-medium text-amber-800">{m.off}</span>}
            </button>
          );
        })}
      </div>
      {cur && !cur.off && (
        <div className="rounded-2xl border border-line bg-gray-50/60 p-3.5">
          <div className="mb-2 text-[12.5px] font-semibold text-ink">Step by step: {cur.title}</div>
          {cur.content}
        </div>
      )}
      <p className="text-[11.5px] text-mute">Only one connection works at a time, so the numbers are never counted twice. You can switch later: disconnect first, then choose another way.</p>
    </div>
  );
}

/** The ways to connect, shown while one of them is connected: the connected one is marked, the others wait (only one connection works at a time). */
export function ConnectionWays({ ways, current }: { ways: { key: string; title: string; desc: string }[]; current: string }) {
  return (
    <div>
      <div className="mb-1.5 text-[12px] font-semibold text-ink">Ways to connect</div>
      <div className="grid gap-2 sm:grid-cols-2">
        {ways.map((w) => {
          const on = w.key === current;
          return (
            <div key={w.key} className={`rounded-xl border p-2.5 ${on ? "border-emerald-300 bg-emerald-50/60" : "border-line bg-white opacity-70"}`}>
              <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">{on ? <Check className="h-3.5 w-3.5 text-emerald-700" strokeWidth={3} /> : <Lock className="h-3.5 w-3.5 text-gray-400" />}<span className="min-w-0 flex-1">{w.title}</span>{on && <span className="chip bg-emerald-100 text-emerald-800">Connected</span>}</div>
              <div className="mt-0.5 text-[11.5px] text-copy">{w.desc}</div>
              {!on && <div className="mt-1 text-[11.5px] font-medium text-amber-800">Disconnect first to use this way.</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
