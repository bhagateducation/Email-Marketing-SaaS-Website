"use client";
import { useState } from "react";
import { saveOffer } from "@/app/actions/content";
import { RecordForm } from "@/components/record-editor";
import { Field, Select } from "@/components/ui";

const TYPES: [string, string][] = [
  ["percent", "Percentage discount"], ["fixed", "Fixed amount off"],
  ["early_bird", "Early bird"], ["scholarship", "Scholarship by application"],
];
type OfferValues = {
  id: number; name: string; type: string; value: number; code: string | null; course_id: number | null;
  max_redemptions: number | null; starts_at: string; ends_at: string; eligibility: string | null;
};

/** Only send editable values per row. Date inputs use the workspace time zone, even when the browser is elsewhere. */
export function OfferForm({ slug, tz, courses, offer }: {
  slug: string; tz: string; courses: [number, string][]; offer?: OfferValues;
}) {
  const [type, setType] = useState(offer?.type ?? "percent");
  const fixed = type === "fixed";
  return (
    <RecordForm action={saveOffer.bind(null, slug)} submit={offer ? "Save changes" : "Create offer"}>
      {offer && <input type="hidden" name="id" value={offer.id} />}
      <Field label="Offer name" name="name" required defaultValue={offer?.name} maxLength={160} />
      <Select label="Course" name="course_id" blank="Any course" defaultValue={offer?.course_id ?? ""} options={courses} />
      <Select label="Type" name="type" value={type} onChange={(event) => setType(event.target.value)} options={TYPES} />
      <Field label={fixed ? "Discount (₹)" : "Discount (%)"} name="value" type="number" inputMode="numeric" min={1} max={fixed ? undefined : 100} required defaultValue={offer?.value} />
      <Field label="Coupon code" name="code" defaultValue={offer?.code ?? ""} maxLength={40} pattern="[a-zA-Z0-9]+" title="Use letters and numbers only." hint="Optional. Use letters and numbers." />
      <Field label="Redemption limit" name="max_redemptions" type="number" inputMode="numeric" min={1} defaultValue={offer?.max_redemptions ?? ""} placeholder="Unlimited" />
      <Field label={`Starts (${tz})`} name="starts_at" type="datetime-local" defaultValue={offer?.starts_at} />
      <Field label={`Ends (${tz})`} name="ends_at" type="datetime-local" required={type === "early_bird"} defaultValue={offer?.ends_at} />
      <Field label="Eligibility" name="eligibility" defaultValue={offer?.eligibility ?? ""} maxLength={250} wrap="sm:col-span-2" hint="Shown on the offer page. For example, scored 85% or above in Class 12." />
    </RecordForm>
  );
}
