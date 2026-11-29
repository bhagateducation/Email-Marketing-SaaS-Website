"use client";
import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { ActionButton, ActionForm, Modal, Submit } from "./client";

type Action = React.ComponentProps<typeof ActionButton>["action"];
export function DeliveryRecovery({ action, id, email, retryable, canCorrect, reviewed = false, uncertain = false }: { action: Action; id: number; email: string; retryable: boolean; canCorrect: boolean; reviewed?: boolean; uncertain?: boolean }) {
  const router = useRouter();
  const act: Action = useCallback(async (prev, fd) => {
    const result = await action(prev, fd);
    if (result?.ok) router.refresh();
    return result;
  }, [action, router]);
  return <div className="flex flex-wrap gap-1 text-left">
    {retryable && <ActionButton action={act} fields={{ op: "resend_one", id }}>Retry</ActionButton>}
    {uncertain && <Modal label="Check delivery" title="Confirm delivery before retrying"><ActionForm action={act} className="space-y-3">
      <input type="hidden" name="op" value="resend_uncertain" /><input type="hidden" name="id" value={id} />
      <p>The connection stopped before delivery could be confirmed. Check the Sent mailbox and ask the recipient before sending another copy. If it was delivered, close this dialog and mark the error reviewed.</p>
      <label className="flex gap-2"><input type="checkbox" name="delivery_checked" required />I checked delivery and confirmed the recipient did not receive this email.</label>
      <Submit>Queue one retry</Submit>
    </ActionForm></Modal>}
    {canCorrect && <Modal label="Correct address" title="Correct recipient address"><ActionForm action={act} className="space-y-3">
      <input type="hidden" name="op" value="correct_recipient" /><input type="hidden" name="id" value={id} />
      <p>Current address: {email}. Saving updates the contact and queues one copy of this email to the corrected address.</p>
      <label className="block">Correct email<input className="input mt-1 w-full" name="email" type="email" maxLength={190} required autoComplete="off" /></label>
      <label className="flex gap-2"><input type="checkbox" name="verified" required />I confirmed this address with the contact.</label>
      <Submit>Save and resend</Submit>
    </ActionForm></Modal>}
    {reviewed ? <span className="chip bg-emerald-50 text-emerald-800">Reviewed</span> : <ActionButton action={act} fields={{ op: "review_one", id }}>Mark reviewed</ActionButton>}
  </div>;
}
