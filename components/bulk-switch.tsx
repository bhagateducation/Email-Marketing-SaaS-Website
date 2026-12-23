"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast, type Result } from "@/components/client";

/** "Switch all on / off" for one group of automations. */
export function BulkSwitch({ action, ids, op, name }: { action: (p: Result, fd: FormData) => Promise<Result>; ids: number[]; op: "on" | "off"; name: string }) {
  const [busy, start] = useTransition(), router = useRouter();
  const run = () => {
    if (!confirm(op === "on" ? `Switch on all ${ids.length} automations under “${name}”? Each one will email students for new events.` : `Switch off all ${ids.length} automations under “${name}”? Their waiting emails are cancelled.`)) return;
    start(async () => { const fd = new FormData(); fd.set("op", op); for (const id of ids) fd.append("ids", String(id)); toast(await action(undefined, fd)); router.refresh(); });
  };
  return <button type="button" role="menuitem" disabled={busy} onClick={run}>Switch all {op}</button>;
}
