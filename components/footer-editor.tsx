"use client";
import { useState } from "react";
import { Link2, Plus, Trash2 } from "lucide-react";
import { SOCIALS, type Foot } from "@/lib/kinds";

/** Rows for the email footer: text links (label + address) and social icons (platform + address). Submitted as repeated fields. */
export function FooterEditor({ foot }: { foot: Foot }) {
  const [links, setLinks] = useState(() => (foot.links?.length ? foot.links : [{ label: "", url: "" }]));
  const [socials, setSocials] = useState(() => (foot.socials?.length ? foot.socials : [{ k: "facebook", url: "" }]));
  const MAX = 8;
  return (
    <div className="space-y-4">
      <div>
        <span className="label"><Link2 className="h-3.5 w-3.5" strokeWidth={2.3} />Footer links <span className="font-normal text-mute">(Privacy Policy, Refund Policy, Terms...)</span></span>
        <div className="space-y-1.5">
          {links.map((l, i) => (
            <div key={i} className="flex gap-1.5">
              <input name="link_label" defaultValue={l.label} placeholder="Name, for example Privacy Policy" maxLength={40} className="input min-w-0 flex-[2]" aria-label="Link name" />
              <input name="link_url" defaultValue={l.url} placeholder="https://" className="input min-w-0 flex-[3]" aria-label="Link address" />
              <button type="button" className="btn btn-sm shrink-0" aria-label="Remove link" onClick={() => setLinks(links.length > 1 ? links.filter((_, j) => j !== i) : [{ label: "", url: "" }])}><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>
        {links.length < MAX && <button type="button" className="btn btn-sm mt-1.5" onClick={() => setLinks([...links, { label: "", url: "" }])}><Plus className="h-3.5 w-3.5" />Add link</button>}
      </div>
      <div>
        <span className="label">Social media icons</span>
        <div className="space-y-1.5">
          {socials.map((x, i) => (
            <div key={i} className="flex gap-1.5">
              <select name="social_k" defaultValue={x.k} className="input min-w-0 flex-[2]" aria-label="Platform">{SOCIALS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <input name="social_url" defaultValue={x.url} placeholder="https://" className="input min-w-0 flex-[3]" aria-label="Page address" />
              <button type="button" className="btn btn-sm shrink-0" aria-label="Remove icon" onClick={() => setSocials(socials.length > 1 ? socials.filter((_, j) => j !== i) : [{ k: "facebook", url: "" }])}><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>
        {socials.length < MAX && <button type="button" className="btn btn-sm mt-1.5" onClick={() => setSocials([...socials, { k: "instagram", url: "" }])}><Plus className="h-3.5 w-3.5" />Add icon</button>}
      </div>
    </div>
  );
}
