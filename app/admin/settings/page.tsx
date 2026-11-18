import { adminCtx } from "@/lib/auth";
import { Settings as SettingsIcon } from "lucide-react";
import { getSetting } from "@/lib/db";
import { Area, Card, Field, PageHeader } from "@/components/ui";
import { ActionForm, Submit } from "@/components/client";
import { saveSite } from "@/app/actions/admin";

export const metadata = { title: "Site settings" };

export default async function SiteSettings() {
  await adminCtx("site.manage");
  const seo = await getSetting("seo", { title: "", description: "", ogImage: "" });
  const grace = await getSetting("grace_days", 5);
  return (
    <>
      <PageHeader icon={<SettingsIcon />} tone="gray" title="Site settings" desc="Search and social sharing for the public website, and billing policy." />
      <Card className="max-w-2xl">
        <ActionForm action={saveSite} className="space-y-3">
          <Field label="Search title" name="title" defaultValue={seo.title} maxLength={70} hint="Shown after the product name in browser tabs and search results." />
          <Area label="Search and social description" name="description" defaultValue={seo.description} rows={3} maxLength={200} />
          <Field label="Social share image" name="ogImage" type="url" defaultValue={seo.ogImage} placeholder="https://" hint="1200 × 630 image used when the site is shared." />
          <Field label="Payment grace period (days)" name="grace_days" type="number" min={0} max={30} defaultValue={grace} hint="After a failed renewal, full access continues this long before the workspace becomes read-only." />
          <Submit>Save</Submit>
        </ActionForm>
      </Card>
    </>
  );
}
