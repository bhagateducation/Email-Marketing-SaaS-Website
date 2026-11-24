import { Pause, Pencil, Play } from "lucide-react";
import { ActionButton, ActionForm, Modal, Submit } from "@/components/client";
import { Field } from "@/components/ui";

type Act = React.ComponentProps<typeof ActionForm>["action"];

/**
 * Pause, start and change the daily budget of one campaign, ad set, ad group or ad, right from the report row.
 * on / off say what it is doing now: only a running item can be paused and only a paused one can be started.
 */
export function AdControls({ action, platform, kind, id, name, on, off, budget, currency, group }: { action: Act; platform: "meta" | "google"; kind: string; id: string; name: string; on: boolean; off: boolean; budget?: number; currency?: string; group?: string }) {
  const fields = { id, name, kind, ...(group ? { group } : {}) };
  const start = platform === "meta" ? "ACTIVE" : "ENABLED";
  return (
    <div className="flex items-center justify-end gap-1">
      {on && <ActionButton action={action} fields={{ ...fields, intent: `${platform}_status`, status: "PAUSED" }} className="btn btn-sm" confirm={`Pause "${name}"? It stops spending right away.`}><Pause className="h-3.5 w-3.5" />Pause</ActionButton>}
      {off && <ActionButton action={action} fields={{ ...fields, intent: `${platform}_status`, status: start }} className="btn btn-sm" confirm={`Start "${name}" again? It begins spending your budget.`}><Play className="h-3.5 w-3.5" />Start</ActionButton>}
      {budget != null && (on || off) && (
        <Modal label={<><Pencil className="h-3.5 w-3.5" />Budget</>} title={`Daily budget: ${name}`}>
          <ActionForm action={action} className="space-y-3">
            <input type="hidden" name="intent" value={`${platform}_budget`} /><input type="hidden" name="id" value={id} /><input type="hidden" name="name" value={name} />
            <Field label={`Daily budget${currency ? ` (${currency})` : ""}`} name="amount" type="number" min={1} step="any" required defaultValue={budget || undefined} hint="The most this is allowed to spend in a day. The change applies immediately and is written to your audit log." />
            <Submit>Save budget</Submit>
          </ActionForm>
        </Modal>
      )}
    </div>
  );
}
