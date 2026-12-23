"use client";
import { EmailEditor } from "@/components/email-editor";
import { LoadTemplate } from "@/components/template-gallery";
import { ActionForm, Submit, type Result } from "@/components/client";

type Editor = React.ComponentProps<typeof EmailEditor>;
type Props = { action: (p: Result, fd: FormData) => Promise<Result>; load?: () => Promise<string | null>; t?: { id: number; name: string; subject: string }; editor: Pick<Editor, "upload" | "color" | "brand" | "layouts" | "hint"> };

/** Create or edit a template: name, subject and the email editor. */
export function TemplateForm({ action, load, t, editor }: Props) {
  const form = (html: string) => (
    <ActionForm action={action} reset={!t} className="space-y-3">
      {t && <input type="hidden" name="id" value={t.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="label">Template name<span className="text-red-600"> *</span></span><input name="name" required defaultValue={t?.name} maxLength={120} className="input" /></label>
        <label className="block"><span className="label">Subject<span className="text-red-600"> *</span></span><input name="subject" required defaultValue={t?.subject} maxLength={190} className="input" /></label>
      </div>
      <EmailEditor name="html" defaultValue={html} label="Email content" {...editor} />
      <Submit>{t ? "Save template" : "Create template"}</Submit>
    </ActionForm>
  );
  return load ? <LoadTemplate load={load}>{form}</LoadTemplate> : form("<p>Hi {{first_name|there}},</p>\n<p></p>");
}
