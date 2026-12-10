"use client";
import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Trash2 } from "lucide-react";
import { ActionButton, ActionForm, Modal, Submit } from "./client";

export const DELETE_ASK = "The email and its error are removed for good and leave the Failed numbers. This cannot be undone.";

type Action = React.ComponentProps<typeof ActionButton>["action"];
export function DeliveryRecovery({ action, id, email, retryable, canCorrect, archived = false, uncertain = false }: { action: Action; id: number; email: string; retryable: boolean; canCorrect: boolean; archived?: boolean; uncertain?: boolean }) {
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
      <p>The connection stopped before delivery could be confirmed. Check the Sent mailbox and ask the recipient before sending another copy. If it was delivered, close this dialog and archive the email.</p>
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
    <ActionButton action={act} fields={{ op: archived ? "restore" : "archive", ids: id }}>{archived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}{archived ? "Restore" : "Archive"}</ActionButton>
    <ActionButton action={act} fields={{ op: "delete", ids: id }} className="btn btn-sm btn-danger" confirm={`Delete the failed email to ${email}? ${DELETE_ASK}`}><Trash2 className="h-3.5 w-3.5" />Delete</ActionButton>
  </div>;
}
