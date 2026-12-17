"use client";
import { saveLead } from "@/app/actions/leads";
import { RecordForm } from "@/components/record-editor";
import { Check, Field, Select } from "@/components/ui";

type LeadValues = {
  id: number; name: string; email: string; phone: string | null; course_id: number | null;
  course: string | null; status: string; tags: string | null;
};

/** Keep course choices shared across rows. An inactive course must stay selected when editing other fields. */
export function LeadForm({ slug, courses, statuses, lead }: {
  slug: string; courses: [number, string][]; statuses: string[]; lead?: LeadValues;
}) {
  const options = lead?.course_id && !courses.some(([id]) => id === lead.course_id)
    ? [...courses, [lead.course_id, `${lead.course || "Current course"} (inactive)`] as [number, string]]
    : courses;
  return (
    <RecordForm action={saveLead.bind(null, slug)} submit={lead ? "Save changes" : "Add lead"}>
      {lead ? (
        <>
          <input type="hidden" name="id" value={lead.id} />
          <p className="break-words text-mute sm:col-span-2">{lead.email}</p>
        </>
      ) : <Field label="Email" name="email" type="email" required wrap="sm:col-span-2" />}
      <Field label="Name" name="name" defaultValue={lead?.name ?? ""} maxLength={120} />
      <Field label="Phone" name="phone" type="tel" defaultValue={lead?.phone ?? ""} maxLength={30} />
      <Select label="Course interest" name="course_id" blank="None" defaultValue={lead?.course_id ?? ""} options={options} />
      <Select label="Status" name="status" defaultValue={lead?.status ?? "new"} options={statuses} />
      <Field label="Tags" name="tags" maxLength={490} defaultValue={lead?.tags ?? ""} hint="Separate tags with commas." wrap="sm:col-span-2" />
      {!lead && <div className="sm:col-span-2"><Check toggle name="consent" label="This person agreed to receive marketing email from us." /></div>}
    </RecordForm>
  );
}
