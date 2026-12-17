"use client";
import { useState } from "react";
import { Field, Select } from "@/components/ui";

const PERIODS: [string, string][] = [["today", "Today"], ["3", "Last 3 days"], ["7", "Last 7 days"], ["14", "Last 14 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["custom", "Custom dates"]];

export function AudiencePeriod({ range, from, to }: { range: string; from: string; to: string }) {
  const [value, setValue] = useState(range);
  return <>
    <Select label="When" name="range" value={value} onChange={(event) => setValue(event.target.value)} options={PERIODS} />
    {value === "custom" && <>
      <Field label="From" type="date" name="from" required defaultValue={from} />
      <Field label="Through" type="date" name="to" required defaultValue={to} />
    </>}
  </>;
}
