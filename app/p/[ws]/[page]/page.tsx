import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CalendarDays, Check, Tag } from "lucide-react";
import { one, run, pj, type Row } from "@/lib/db";
import { act, clientIp, Fail, rateLimit, s, type Result } from "@/lib/auth";
import { money, provider } from "@/lib/billing";
import { activity, claimOffer, offerLive, offerPrice, trigger, upsertLead, type PageContent } from "@/lib/domain";
import { accessFor, fmtDate, isEmail, randomToken } from "@/lib/pure";
import { ActionForm, Submit } from "@/components/client";

type P = { params: Promise<{ ws: string; page: string }>; searchParams: Promise<Record<string, string>> };

async function load(wsSlug: string, pageSlug: string, preview?: string) {
  const row = await one(
    `SELECT p.*, w.name wsname, w.brand, w.timezone, w.status wsstatus, w.trial_ends_at, w.current_period_end, w.cancel_at_period_end, w.grace_ends_at, w.override_until,
            c.name course, c.fee, b.name batch, b.fee batch_fee
     FROM pages p JOIN workspaces w ON w.id=p.workspace_id LEFT JOIN courses c ON c.id=p.course_id LEFT JOIN batches b ON b.id=p.batch_id WHERE w.slug=? AND p.slug=?`,
    [wsSlug, pageSlug],
  );
  if (!row) return null;
  const isPreview = !!preview && preview === row.preview_token;
  // Drafts are reachable only with the private preview token; suspended workspaces serve nothing publicly.
  if (!isPreview && (row.status !== "published" || row.wsstatus === "suspended")) return null;
  const content = pj<PageContent>(isPreview ? row.draft : row.published, {} as PageContent);
  const offer = row.offer_id ? await one("SELECT * FROM offers WHERE id=? AND workspace_id=?", [row.offer_id, row.workspace_id]) : null;
  return { row, content, offer, isPreview };
}

export async function generateMetadata({ params, searchParams }: P): Promise<Metadata> {
  const { ws, page } = await params;
  const d = await load(ws, page, (await searchParams).preview);
  if (!d) return { title: "Page not found" };
  const title = d.content.seoTitle || d.content.headline, description = d.content.seoDescription || d.content.subheadline;
  return { title: { absolute: `${title} · ${d.row.wsname}` }, description, robots: d.isPreview ? { index: false } : undefined, openGraph: { title, description, siteName: d.row.wsname } };
}

export default async function PublicPage({ params, searchParams }: P) {
  const { ws: wsSlug, page: pageSlug } = await params;
  const sp = await searchParams;
  const d = await load(wsSlug, pageSlug, sp.preview);
  if (!d) notFound();
  const { row, content: c, offer, isPreview } = d;
  const brand = pj<{ color?: string; logo?: string; tagline?: string }>(row.brand, {});
  const color = brand.color || "#4f46e5";
  const fee = Number(row.batch_fee ?? row.fee ?? 0);
  const live = offer ? offerLive(offer) : false;
  const soldOut = offer?.max_redemptions != null && offer.claimed_count >= offer.max_redemptions;
  const price = offer && live && !soldOut && offer.type !== "scholarship" ? offerPrice(fee, offer) : fee;
  const isOfferPage = ["offer", "scholarship"].includes(row.type);
  const closed = isOfferPage && (!offer || !live || soldOut);

  // Inline server action: must itself be the "use server" function, so the Fail-to-message wrapper runs inside it.
  async function submit(_p: Result, fd: FormData): Promise<Result> {
    "use server";
    return act(async () => {
    if (isPreview) throw new Fail("This is a preview. Publish the page to accept submissions.");
    await rateLimit(`form:${await clientIp()}`, 12, 600);
    if (s(fd, "company")) return { ok: "Thank you. We will be in touch." }; // honeypot
    // Re-read everything: the page a visitor loaded may have been unpublished or the offer may have ended since.
    const now = await load(wsSlug, pageSlug);
    if (!now) throw new Fail("This page is no longer accepting submissions.");
    const p = now.row, wsId = p.workspace_id as number;
    // p.status is the page status; the workspace billing status is selected as wsstatus.
    if (accessFor({ ...p, status: p.wsstatus } as never) !== "full") throw new Fail("This institute is not accepting enquiries right now. Please contact them directly.");
    const email = s(fd, "email").toLowerCase(), name = s(fd, "name").slice(0, 120);
    if (!name) throw new Fail("Enter your name.");
    if (!isEmail(email)) throw new Fail("Enter a valid email address.");
    const utm: Row = {};
    for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"]) if (s(fd, k)) utm[k] = s(fd, k).slice(0, 120);
    const consent = fd.get("consent") === "on";
    const lead = await upsertLead(wsId, { email, name, phone: s(fd, "phone").slice(0, 30), source: utm.utm_source ? String(utm.utm_source).toLowerCase() : "landing_page", utm, consent, consentText: now.content.consent, courseId: p.course_id });
    await activity(wsId, lead.id, "form.submitted", `Page: ${p.title}`);
    const eventAt = now.content.eventAt ? new Date(now.content.eventAt) : null;
    const ctx = { courseId: p.course_id, batchId: p.batch_id, offerId: p.offer_id, pageId: p.id, eventAt };

    let offerNote = "";
    if (p.type === "scholarship" && now.offer) {
      if (!offerLive(now.offer)) throw new Fail("Applications for this scholarship have closed.");
      const statement = s(fd, "statement").slice(0, 3000);
      if (statement.length < 20) throw new Fail("Tell us a little more about why you are applying (at least 20 characters).");
      await run("INSERT IGNORE INTO scholarship_applications (workspace_id, offer_id, lead_id, statement) VALUES (?,?,?,?)", [wsId, now.offer.id, lead.id, statement]);
      offerNote = " Your scholarship application is with our team for review.";
    } else if (now.offer) {
      const res = await claimOffer(wsId, now.offer.id, lead.id);
      if (res === "unavailable" && p.type === "offer") throw new Fail("Sorry, this offer has ended or all places have been claimed.");
      if (res !== "unavailable") offerNote = ` Your offer${now.offer.code ? ` (code ${now.offer.code})` : ""} is reserved.`;
    }
    if (lead.created) await trigger(wsId, "lead.created", lead.id, ctx);
    if (p.type === "demo") {
      await run("UPDATE leads SET status='demo' WHERE id=? AND status IN ('new','contacted','qualified')", [lead.id]);
      await trigger(wsId, "demo.booked", lead.id, { ...ctx, key: `pg${p.id}` });
    }
    const baseFee = Number(p.batch_fee ?? p.fee ?? 0);
    if (now.content.checkout && p.course_id && baseFee > 0 && p.type !== "scholarship") {
      // The amount is computed here on the server from the course and the claimed offer, never taken from the form.
      const claimed = now.offer && (await one("SELECT 1 FROM offer_claims WHERE offer_id=? AND lead_id=? AND status<>'expired'", [now.offer.id, lead.id]));
      const amount = claimed && offerLive(now.offer!) ? offerPrice(baseFee, now.offer) : baseFee;
      const token = randomToken(24);
      const pay = await provider().createPayment({ token, amount, currency: "INR", description: `${p.course} · ${p.wsname}`, wsId });
      await run("INSERT INTO checkout_sessions (token, kind, workspace_id, amount, provider_ref, url, data) VALUES (?, 'student', ?,?,?,?,?)", [token, wsId, amount, pay.ref, pay.url, JSON.stringify({ leadId: lead.id, courseId: p.course_id, batchId: p.batch_id, offerId: claimed ? now.offer!.id : null })]);
      redirect(pay.url);
    }
    return { ok: `Thank you, ${name.split(" ")[0]}. We have your details and will be in touch.${offerNote}` };
    })();
  }

  return (
    <div className="min-h-screen bg-page">
      {isPreview && <div className="bg-amber-400 px-3 py-1.5 text-center text-[12.5px] font-semibold text-amber-950">Draft preview. Visitors cannot see this version until you publish.</div>}
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-2.5 px-4 py-3">
          {brand.logo ? <img src={brand.logo} alt="" className="h-8 w-8 rounded-lg object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ background: color }}>{String(row.wsname).slice(0, 1)}</span>}
          <div className="min-w-0"><div className="truncate text-[14px] font-bold text-ink">{row.wsname}</div>{brand.tagline && <div className="truncate text-[11.5px] text-mute">{brand.tagline}</div>}</div>
        </div>
      </header>
      <main className="mx-auto grid max-w-5xl gap-6 px-4 py-8 lg:grid-cols-[1.15fr_1fr] lg:py-12">
        <div className="fade-in min-w-0">
          {row.course && <span className="chip border border-line bg-white text-copy">{row.course}{row.batch ? ` · ${row.batch}` : ""}</span>}
          <h1 className="mt-3 break-words text-[30px] font-extrabold leading-tight tracking-tight sm:text-[38px]">{c.headline}</h1>
          {c.subheadline && <p className="mt-3 text-[16px] leading-relaxed">{c.subheadline}</p>}
          <div className="mt-4 flex flex-wrap gap-2 text-[13px]">
            {c.eventAt && <span className="chip bg-white py-1 text-ink shadow-soft"><CalendarDays className="h-3.5 w-3.5" style={{ color }} />{fmtDate(c.eventAt, row.timezone, true)}</span>}
            {fee > 0 && row.type !== "demo" && <span className="chip bg-white py-1 text-ink shadow-soft">Fee: {price < fee && <s className="text-mute">{money(fee)}</s>} <b>{money(price)}</b></span>}
            {offer && live && !soldOut && <span className="chip py-1 text-white" style={{ background: color }}><Tag className="h-3.5 w-3.5" />{offer.name}{offer.ends_at ? ` · ends ${fmtDate(offer.ends_at, row.timezone)}` : ""}</span>}
          </div>
          {c.highlights?.length > 0 && <ul className="mt-5 space-y-2 text-[14.5px]">{c.highlights.map((h) => <li key={h} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0" style={{ color }} />{h}</li>)}</ul>}
          {/* Body was sanitised when it was saved. */}
          <div className="prose-lite mt-5 break-words text-[14.5px] leading-relaxed" dangerouslySetInnerHTML={{ __html: c.body ?? "" }} />
          {offer?.eligibility && <p className="mt-3 rounded-lg border border-line bg-white p-3 text-[13px]"><b className="text-ink">Eligibility:</b> {offer.eligibility}</p>}
        </div>
        <div className="card h-fit p-5 lg:sticky lg:top-6">
          {closed ? (
            <div className="py-6 text-center"><h2 className="text-[16px]">{soldOut ? "All places have been claimed" : "This offer has ended"}</h2><p className="mt-1 text-[13px] text-mute">Contact {row.wsname} to ask about current offers.</p></div>
          ) : (
            <>
              <h2 className="text-[17px]">{c.cta}</h2>
              <ActionForm action={submit} className="mt-3 space-y-3">
                <label className="block"><span className="label">Full name</span><input name="name" required maxLength={120} autoComplete="name" className="input h-10" /></label>
                <label className="block"><span className="label">Email</span><input name="email" type="email" required autoComplete="email" className="input h-10" /></label>
                {c.askPhone && <label className="block"><span className="label">Phone</span><input name="phone" type="tel" maxLength={30} autoComplete="tel" className="input h-10" /></label>}
                {row.type === "scholarship" && <label className="block"><span className="label">Why are you applying?</span><textarea name="statement" required rows={4} maxLength={3000} className="input" /></label>}
                <input type="text" name="company" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
                {["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"].map((k) => <input key={k} type="hidden" name={k} value={sp[k] ?? ""} />)}
                {c.consent && <label className="flex items-start gap-2 text-[12.5px]"><input type="checkbox" name="consent" className="mt-0.5 h-4 w-4" /><span>{c.consent}</span></label>}
                <Submit className="btn btn-lg w-full border-transparent text-white">{c.checkout && fee > 0 && row.type !== "scholarship" ? `${c.cta} and pay ${money(price)}` : c.cta}</Submit>
                <style>{`form .btn-lg{background:${color}}`}</style>
              </ActionForm>
            </>
          )}
        </div>
      </main>
      <footer className="pb-8 text-center text-[11.5px] text-mute">© {new Date().getFullYear()} {row.wsname}</footer>
    </div>
  );
}
