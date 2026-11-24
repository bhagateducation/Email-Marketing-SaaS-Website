import { escapeHtml } from "./pure.ts";
import { SOCIALS, type Foot } from "./kinds.ts";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const safeHref = (u: unknown) => { const v = String(u ?? "").trim(); return /^(https?:\/\/|mailto:|tel:)/i.test(v) ? escapeHtml(v) : ""; };
/**
 * The footer every institute email carries (it cannot be switched off): logo, name, tagline, contact line, links, copyright and,
 * under the card, social icons. All of it is managed in Settings → Email footer. Marketing email also gets the unsubscribe link and open pixel.
 */
export function footerHtml(ws: Row | null, brand: Row, d: { footer?: string; foot?: Foot }, accent: string, name: string, marketing: boolean, track: string, appUrl: string) {
  const f = d.foot ?? {}, year = new Date().getFullYear();
  const site = safeHref(brand.website && !/^https?:/i.test(brand.website) ? `https://${brand.website}` : brand.website);
  const tagline = String(f.tagline ?? brand.tagline ?? "").trim();
  const contact = f.contact === false ? [] : [brand.phone ? `<span style="white-space:nowrap">&#9742; ${escapeHtml(brand.phone)}</span>` : "", brand.email ? `<a href="mailto:${escapeHtml(brand.email)}" style="color:#374151;white-space:nowrap">&#9993; ${escapeHtml(brand.email)}</a>` : "", site ? `<a href="${site}" style="color:#374151;white-space:nowrap">&#127760; ${escapeHtml(String(brand.website).replace(/^https?:\/\//i, "").replace(/\/$/, ""))}</a>` : ""].filter(Boolean);
  const links = (f.links ?? []).map((l) => ({ label: escapeHtml(l.label), href: safeHref(l.url) })).filter((l) => l.label && l.href);
  const copy = escapeHtml((f.copy?.trim() || "© {year} {name}. All rights reserved.").replace(/\{year\}/g, String(year)).replace(/\{name\}/g, String(ws?.name ?? ""))).replace(/^&copy;/, "©");
  const note = String(f.note ?? "").trim() ? String(f.note).trim().split(/\n+/).map((x) => `<p style="margin:6px 0 0;font-size:12.5px;line-height:1.55;color:#4b5563">${escapeHtml(x)}</p>`).join("") : "";
  const logo = brand.logo ? `<img src="${(String(brand.logo).startsWith("/") ? appUrl + brand.logo : brand.logo)}" alt="${name}" height="64" style="height:64px;max-width:200px;display:inline-block">` : "";
  const title = site ? `<a href="${site}" style="color:${accent};text-decoration:underline">${name}</a>` : `<span style="color:${accent}">${name}</span>`;
  const inside = `<div style="border-top:3px solid ${accent};margin-top:26px;padding:22px 8px 4px;text-align:center">${logo ? `<div style="margin:0 0 10px">${logo}</div>` : ""}
    <div style="font-size:17px;font-weight:700;line-height:1.3">${title}</div>${tagline ? `<div style="font-size:13px;color:#6b7280;margin-top:4px">${escapeHtml(tagline)}</div>` : ""}
    ${contact.length ? `<div style="font-size:13px;color:#374151;margin-top:12px;line-height:1.9">${contact.join(" &nbsp; ")}</div>` : ""}
    ${links.length ? `<div style="font-size:12px;margin-top:10px;line-height:1.9">${links.map((l) => `<a href="${l.href}" style="color:#2563eb">${l.label}</a>`).join(" &nbsp;&bull;&nbsp; ")}</div>` : ""}
    ${note}${d.footer ? `<div style="font-size:12.5px;color:#4b5563;margin-top:10px">${d.footer}</div>` : ""}
    ${brand.address ? `<p style="margin:8px 0 0;font-size:12px;color:#6b7280">${escapeHtml(brand.address)}</p>` : ""}
    <p style="margin:12px 0 0;font-size:12px;color:#6b7280">${copy}</p>
    ${marketing ? `<p style="font-size:12px;color:#6b7280;margin:8px 0 0">You are receiving this because you asked ${name} for information. <a href="${appUrl}/u/${track}" style="color:#6b7280">Unsubscribe</a></p><img src="${appUrl}/t/o/${track}" width="1" height="1" alt="">` : ""}</div>`;
  const icons = (f.socials ?? []).map((x) => ({ k: SOCIALS.some(([k]) => k === x.k) ? x.k : "website", href: safeHref(x.url) })).filter((x) => x.href)
    .map((x) => `<a href="${x.href}" style="display:inline-block;margin:0 7px;text-decoration:none"><img src="${appUrl}/email-icons/${x.k}.png" width="38" height="38" alt="${SOCIALS.find(([k]) => k === x.k)?.[1] ?? "Link"}" style="display:block;border:0;border-radius:9px"></a>`);
  return { inside, outside: icons.length ? `<div style="max-width:600px;margin:0 auto;padding:20px 0 4px;text-align:center">${icons.join("")}</div>` : "" };
}

