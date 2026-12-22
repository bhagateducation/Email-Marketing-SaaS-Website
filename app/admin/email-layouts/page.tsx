import { LayoutTemplate } from "@/components/ico";
import { adminCtx } from "@/lib/auth";
import { layoutOverrides } from "@/lib/email-layouts";
import { PageHeader } from "@/components/ui";
import { LayoutCodeEditor } from "@/components/layout-code-editor";
import { saveEmailLayouts } from "@/app/actions/admin";

export const metadata = { title: "Email layouts" };

export default async function EmailLayouts() {
  await adminCtx("site.manage");
  return (
    <>
      <PageHeader icon={<LayoutTemplate />} tone="pink" title="Email layouts" desc="The code of the 10 Soft Pastel designer layouts and their shared CSS. Changes apply to every client's designer." />
      <LayoutCodeEditor saved={await layoutOverrides()} action={saveEmailLayouts} />
    </>
  );
}
