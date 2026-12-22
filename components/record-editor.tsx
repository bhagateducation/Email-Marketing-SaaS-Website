"use client";
import { useRef, type ReactNode } from "react";
import { Pencil, Plus } from "@/components/ico";
import { ActionForm, Modal, Submit, type Result } from "@/components/client";

/** One compact edit control for table rows. The accessible name identifies the row even on phones. */
export function RecordEditor({ title, record, children, autoOpen }: {
  title: string; record?: string; children: ReactNode; autoOpen?: boolean;
}) {
  const edit = record !== undefined;
  return (
    <Modal wide resetOnClose autoOpen={autoOpen} title={title}
      triggerLabel={edit ? `${title} ${record}` : undefined}
      className={edit ? "btn btn-sm max-sm:size-9 max-sm:p-0" : "btn-primary"}
      label={edit
        ? <><Pencil className="size-3.5" aria-hidden /><span className="max-sm:hidden">Edit</span></>
        : <><Plus className="size-4" aria-hidden />{title}</>}>
      {children}
    </Modal>
  );
}

/** ActionForm retains values on failure. Close only on a successful action or an explicit dismissal. */
export function RecordForm({ action, submit, children }: {
  action: (prev: Result, fd: FormData) => Promise<Result>; submit: string; children: ReactNode;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const close = () => cancel.current?.closest("dialog")?.close();
  return (
    <ActionForm action={action} onOk={close} className="grid min-w-0 grid-cols-1 gap-4 [overflow-wrap:anywhere] [&_input]:min-w-0 [&_input]:max-w-full [&_select]:min-w-0 [&_select]:max-w-full">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">{children}</div>
      <div className="sticky -bottom-4 z-10 order-last -mx-4 -mb-4 flex justify-end gap-2 border-t border-line bg-surface px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <button ref={cancel} type="button" className="btn" onClick={close}>Cancel</button>
        <Submit className="btn-primary h-auto min-h-10 min-w-0 whitespace-normal py-1 max-sm:flex-1">{submit}</Submit>
      </div>
    </ActionForm>
  );
}
