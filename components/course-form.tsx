"use client";
import { RecordForm } from "@/components/record-editor";
import { Area, Check, Field, Select } from "@/components/ui";
import { KINDS } from "@/lib/kinds";
import { saveCourse } from "@/app/actions/content";

export type CourseValues = { id: number; name: string; fee: number; purchase_url: string | null; kind: string | null; description: string | null; active: boolean };

/** Add or edit a course. A client component so that each row of the Courses table sends only its values to the browser, not a whole form. */
export function CourseForm({ slug, c }: { slug: string; c?: CourseValues }) {
  return (
    <RecordForm action={saveCourse.bind(null, slug)} submit={c ? "Save changes" : "Add course"}>
      {c && <input type="hidden" name="id" value={c.id} />}
      <Field label="Course name" name="name" required defaultValue={c?.name} maxLength={160} wrap="sm:col-span-2" />
      <Field label="Fee (₹)" name="fee" type="number" min={0} inputMode="numeric" defaultValue={c?.fee ?? 0} hint="Shown on landing pages and used for offer pricing." />
      <Select label="Product type" name="kind" defaultValue={c?.kind ?? ""} blank="Automatic (from the name)" options={KINDS} hint="Decides which tile and which automations this belongs to." />
      <Field label="Category" name="category" defaultValue={String(c?.description ?? "").match(/^Category:[ \t]*(.+)$/m)?.[1] ?? ""} maxLength={80} placeholder="Science, Commerce, Foundation" hint="Groups this course in Analytics. Leave empty to group it automatically from its name." />
      <Field label="Purchase link in your app" name="purchase_url" type="url" maxLength={500} defaultValue={c?.purchase_url ?? ""} placeholder="https://" hint="Where students buy this course (your AppX course link). Used by landing pages and the {{purchase_link}} email field." />
      <Area label="Description" name="description" defaultValue={String(c?.description ?? "").replace(/^Category:.*\n?/m, "")} rows={3} wrap="sm:col-span-2" />
      {c && <div className="sm:col-span-2"><Check toggle name="active" defaultChecked={!!c.active} label="Active in forms, filters and automatic emails" /></div>}
    </RecordForm>
  );
}
