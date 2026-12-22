import { Suspense } from "react";
import { PageDirectory } from "./directory";
import { HELP } from "@/components/help";
import { LayoutTemplate as LayoutTemplateIcon, Plus } from "@/components/ico";
import { wsPage } from "@/lib/auth";
import { q } from "@/lib/db";
import { limitsFor, usageFor, fmtLimit } from "@/lib/billing";
import { PAGE_TYPES } from "@/lib/domain";
import { Card, Field, PageHeader, Select } from "@/components/ui";
import { ActionForm, Modal, Submit } from "@/components/client";
import { createPage } from "@/app/actions/content";

export const metadata = { title: "Landing pages" };

export default async function Pages({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ status?: string; page?: string }> }) {
  const { slug } = await params;
  const ctx = await wsPage(slug, "pages.manage");
  const id = ctx.ws.id;
  const sp = await searchParams;
  const status = sp.status === "published" || sp.status === "draft" ? sp.status : "";
  const page = Math.max(1, Math.min(1_000_000, Math.floor(Number(sp.page) || 1)));
  const opt = async (t: string) => (await q(`SELECT id, name FROM ${t} WHERE workspace_id=? ORDER BY name`, [id])).map((r) => [r.id, r.name] as [number, string]);
  const [courses, batches, offers, lim, use] = await Promise.all([opt("courses"), opt("batches"), opt("offers"), limitsFor(id), usageFor(id)]);

  return (
    <>
      <PageHeader info={HELP.pages} icon={<LayoutTemplateIcon />} tone="blue" title="Landing pages" desc={`${use.pages} of ${fmtLimit(lim.pages)} published pages used`}>
        <Modal label={<><Plus className="h-3.5 w-3.5" />New page</>} title="New landing page" className="btn-primary">
          <ActionForm action={createPage.bind(null, slug)} className="grid gap-3 sm:grid-cols-2">
            <Select label="Page type" name="type" required options={Object.entries(PAGE_TYPES)} />
            <Select label="Course" name="course_id" blank="None" options={courses} />
            <Field label="Title" name="title" required maxLength={180} wrap="sm:col-span-2" placeholder="Foundation Course: January batch" />
            <Select label="Batch" name="batch_id" blank="None" options={batches} hint="Sets the date for reminders." />
            <Select label="Offer" name="offer_id" blank="None" options={offers} hint="Required for offer and scholarship pages." />
            <div className="sm:col-span-2"><Submit>Create draft</Submit></div>
          </ActionForm>
        </Modal>
      </PageHeader>
      <Suspense key={status + page} fallback={<Card title="Landing pages"><p role="status" className="text-sm text-mute">Loading pages…</p></Card>}>
        <PageDirectory id={id} slug={slug} tz={ctx.ws.timezone} status={status} page={page} />
      </Suspense>
    </>
  );
}
