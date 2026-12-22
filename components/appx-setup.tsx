"use client";

import { ListChecks } from "@/components/ico";
import { CopyButton, Modal } from "./client";
import type { AppxEvent } from "@/lib/appx-map";

// Render the key table only when the user opens the event. The initial payload
// contains only the compact mapping data, not a form and copy button per key.
export function AppxSetup({ event, label, url, hint, benefit, fields, secured }: {
  event: AppxEvent; label: string; url: string; hint: string; benefit: string; fields: [string, string][]; secured: boolean;
}) {
  const required = (key: string) => {
    if (event === "video-watched") return key === "videoTitle";
    if (event === "course-published" || event.includes("-class-")) return key === "title";
    return /^(userEmail|email)$/.test(key) || (event === "purchase" && key === "itemName");
  };
  return <Modal wide label={<><ListChecks className="size-4" />Setup</>} triggerLabel={`Setup for ${label}`} title={label}>
    <p className="text-ink">{hint}</p>
    <p className="mt-1 text-mute">{benefit}</p>
    <div className="my-3 rounded-lg border border-line p-3">
      <div className="mb-2 flex items-center justify-between gap-2"><strong>Webhook URL</strong><CopyButton text={url} label="Copy URL" /></div>
      <code className="block break-all text-xs">{url}</code>
    </div>
    <p>In Appx, choose <b>{label}</b> and <b>Key-Value Based</b>.</p>
    {secured && <p className="mt-1">Add the <code>X-Webhook-Secret</code> header using the value under Security.</p>}
    {event === "video-watched" && <p className="mt-1">Provide an email or a phone number matching exactly one existing student. Map Timestamp to prevent duplicate views.</p>}
    {event === "refund" && <p className="mt-1">Use the original transaction ID to match the purchase. Map User Phone to <code>userPhone</code>.</p>}
    <div className="mt-3 rounded-lg border border-line text-xs">
      <div className="grid grid-cols-[1fr_1fr_6rem] gap-2 bg-page px-3 py-2 font-semibold"><span>Key name</span><span>Appx field</span></div>
      {fields.map(([key, field]) => <div key={key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6rem] items-center gap-2 border-t border-line px-3 py-1.5">
        <span className="min-w-0"><code className="break-all text-ink">{key}</code>{required(key) && <span className="block text-brand">Required</span>}</span>
        <span className="break-words">{field}</span><CopyButton text={key} label="Copy" />
      </div>)}
    </div>
  </Modal>;
}
