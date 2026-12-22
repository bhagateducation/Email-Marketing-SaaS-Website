"use client";
import { useState } from "react";
import { Link2, Plus, Trash2 } from "@/components/ico";
import { SOCIALS, type Foot } from "@/lib/kinds";

/** Rows for the email footer: text links (label + address) and social icons (platform + address). Submitted as repeated fields. */
export function FooterEditor({ foot }: { foot: Foot }) {
  const [links, setLinks] = useState(() => (foot.links?.length ? foot.links : [{ label: "", url: "" }]));
  const [socials, setSocials] = useState(() => (foot.socials?.length ? foot.socials : [{ k: "facebook", url: "" }]));
  const MAX = 8;
  return (
    <div className="@container/footer min-w-0 space-y-4">
      <div>
        <span className="label flex-wrap"><Link2 className="h-3.5 w-3.5" strokeWidth={2.3} />Footer links <span className="font-normal text-mute">(Privacy Policy, Refund Policy, Terms...)</span></span>
        <div className="space-y-1.5">
          {links.map((l, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 @[440px]/footer:flex">
              <input name="link_label" value={l.label} onChange={(e) => setLinks(links.map((row, j) => i === j ? { ...row, label: e.target.value } : row))} placeholder="Link name" maxLength={40} className="input min-w-0 flex-[2]" aria-label={`Link name ${i+1}`} />
              <input name="link_url" value={l.url} onChange={(e) => setLinks(links.map((row, j) => i === j ? { ...row, url: e.target.value } : row))} inputMode="url" placeholder="https://" className="input col-span-2 min-w-0 flex-[3]" aria-label={`Link address ${i+1}`} />
              <button type="button" className="btn col-start-2 row-start-1 shrink-0 px-3" aria-label={`Remove link ${i+1}`} onClick={() => setLinks(links.length > 1 ? links.filter((_, j) => j !== i) : [{ label: "", url: "" }])}><Trash2 className="size-4" /></button>
            </div>
          ))}
        </div>
        {links.length < MAX && <button type="button" className="btn btn-sm mt-1.5" onClick={() => setLinks([...links, { label: "", url: "" }])}><Plus className="h-3.5 w-3.5" />Add link</button>}
      </div>
      <div>
        <span className="label">Social media icons</span>
        <div className="space-y-1.5">
          {socials.map((x, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 @[440px]/footer:flex">
              <select name="social_k" value={x.k} onChange={(e) => setSocials(socials.map((row, j) => i === j ? { ...row, k: e.target.value } : row))} className="input min-w-0 flex-[2]" aria-label={`Platform ${i+1}`}>{SOCIALS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <input name="social_url" value={x.url} onChange={(e) => setSocials(socials.map((row, j) => i === j ? { ...row, url: e.target.value } : row))} inputMode="url" placeholder="https://" className="input col-span-2 min-w-0 flex-[3]" aria-label={`Page address ${i+1}`} />
              <button type="button" className="btn col-start-2 row-start-1 shrink-0 px-3" aria-label={`Remove icon ${i+1}`} onClick={() => setSocials(socials.length > 1 ? socials.filter((_, j) => j !== i) : [{ k: "facebook", url: "" }])}><Trash2 className="size-4" /></button>
            </div>
          ))}
        </div>
        {socials.length < MAX && <button type="button" className="btn btn-sm mt-1.5" onClick={() => setSocials([...socials, { k: "instagram", url: "" }])}><Plus className="h-3.5 w-3.5" />Add icon</button>}
      </div>
    </div>
  );
}
