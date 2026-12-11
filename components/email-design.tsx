import { LabelIcon } from "@/components/icons";
import { Area, Card, Check, Field, Select } from "@/components/ui";
import { ActionForm, Submit } from "@/components/client";
import { saveEmailDesign, saveEmailFooter, uploadEmailImage } from "@/app/actions/email";
import { FooterEditor } from "@/components/footer-editor";
import { EmailToolbar } from "@/components/email-toolbar";
import { previewHtml } from "@/lib/mail";
import type { Row } from "@/lib/db";
import type { wsCtx } from "@/lib/auth";

type WsBrand = Awaited<ReturnType<typeof wsCtx>>["brand"];
import { Link2, Palette } from "lucide-react";

/** How every email looks (header, colours, signature) and its footer, each with a live preview. Lives under Email settings. */
export function EmailDesignCards({ slug, ws, brand }: { slug: string; ws: Row; brand: WsBrand }) {
  return (
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="Email design" icon={<Palette />} className="lg:col-span-2" info={<><p>The look of every email you send: campaigns, automatic emails and tests.</p><ul><li><b>Header</b>: your logo, a colour band with your name, or just your name.</li><li><b>Signature</b>: added under every email. Put <code>{"{{no_signature}}"}</code> in an email to leave it out once.</li><li><b>Footer</b>: social links, address or a note, above the unsubscribe link.</li></ul><p>Use the toolbar to add images, buttons and coloured boxes.</p></>}>
          <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
            <ActionForm action={saveEmailDesign.bind(null, slug)} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <Select label="Header" name="header" defaultValue={brand.mail?.header ?? "name"} options={[["name", "Icon and name"], ["logo", "Icon, name and large logo"], ["band", "Colour band"], ["none", "Icon only"]]} />
                <label className="block"><span className="label"><LabelIcon text="Accent colour" />Accent colour</span><input type="color" name="accent" defaultValue={brand.mail?.accent ?? brand.color ?? "#4f46e5"} className="h-8 w-full cursor-pointer rounded-lg border border-line" /></label>
                <label className="block"><span className="label"><LabelIcon text="Background colour" />Background</span><input type="color" name="bg" defaultValue={brand.mail?.bg ?? "#f5f6fb"} className="h-8 w-full cursor-pointer rounded-lg border border-line" /></label>
              </div>
              <div data-email-editor><span className="label" id="sig-label"><LabelIcon text="Email signature" />Signature</span><EmailToolbar upload={uploadEmailImage.bind(null, slug)} color={brand.mail?.accent ?? brand.color} />
                <textarea name="signature" aria-labelledby="sig-label" rows={4} className="input h-auto py-2 font-mono text-[12px]" defaultValue={brand.mail?.signature ?? `<p style="margin:0">Warm regards,<br><b>Team ${ws.name}</b><br>📞 ${brand.phone ?? "Your phone"}</p>`} /></div>
              <div data-email-editor><span className="label" id="footer-label"><LabelIcon text="Footer note" />Footer</span><EmailToolbar upload={uploadEmailImage.bind(null, slug)} color={brand.mail?.accent ?? brand.color} />
                <textarea name="footer" aria-labelledby="footer-label" rows={3} className="input h-auto py-2 font-mono text-[12px]" defaultValue={brand.mail?.footer ?? ""} placeholder='<p>Follow us: <a href="https://instagram.com/...">Instagram</a> · <a href="https://youtube.com/...">YouTube</a></p>' /></div>
              <Submit>Save email design</Submit>
            </ActionForm>
            <div>
              <span className="label"><LabelIcon text="Preview (saved design)" />Preview (saved design)</span>
              <div className="email-canvas overflow-hidden rounded-xl border border-line" dangerouslySetInnerHTML={{ __html: previewHtml(`<h2 style="color:${brand.mail?.accent ?? brand.color ?? "#4f46e5"};font-size:22px;margin:0 0 8px">A new batch starts Monday</h2><p>Hi there,</p><p>This is how your emails look to students, with your header, signature and footer.</p>`, ws) }} />
            </div>
          </div>
        </Card>
        <Card title="Email footer" icon={<Link2 />} className="lg:col-span-2" info={<><p>The footer is added to <b>every</b> email your students get, and cannot be switched off.</p><ul><li><b>Links</b> such as Privacy Policy, Refund Policy and Terms show under the contact line.</li><li><b>Social icons</b> show under the email, as colour icons.</li><li>Phone, email and website are your business details, shared with your profile.</li></ul></>}>
          <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
            <ActionForm action={saveEmailFooter.bind(null, slug)} className="space-y-3">
              <Field label="Tagline" name="tagline" defaultValue={brand.mail?.foot?.tagline ?? brand.tagline ?? ""} maxLength={120} placeholder="A short line about your business" />
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Phone" name="phone" defaultValue={brand.phone ?? ""} maxLength={30} />
                <Field label="Contact email" name="email" type="email" defaultValue={brand.email ?? ""} />
                <Field label="Website" name="website" defaultValue={brand.website ?? ""} placeholder="www.example.in" />
              </div>
              <Check toggle name="contact" value="1" defaultChecked={brand.mail?.foot?.contact !== false} label="Show phone, email and website in the footer" />
              <FooterEditor foot={brand.mail?.foot ?? {}} />
              <Area label="Extra text" name="note" defaultValue={brand.mail?.foot?.note ?? ""} rows={2} maxLength={500} hint="Optional lines under the links, for example a notice or office timing." />
              <Field label="Copyright line" name="copy" defaultValue={brand.mail?.foot?.copy ?? ""} maxLength={160} placeholder="© {year} {name}. All rights reserved." hint="{year} and {name} fill in by themselves." />
              <Submit>Save email footer</Submit>
            </ActionForm>
            <div>
              <span className="label"><LabelIcon text="Preview (saved footer)" />Preview (saved footer)</span>
              <div className="email-canvas overflow-hidden rounded-xl border border-line" dangerouslySetInnerHTML={{ __html: previewHtml(`<p>Hi there,</p><p>This is how the bottom of every email looks.</p>`, ws) }} />
            </div>
          </div>
        </Card>
      </div>
  );
}
