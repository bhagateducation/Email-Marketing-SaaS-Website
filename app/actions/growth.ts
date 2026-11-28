"use server";
import { revalidatePath } from "next/cache";
import { run } from "@/lib/db";
import { act, audit, Fail, n, s, wsAction, type Result } from "@/lib/auth";
import { AD_CHANNELS } from "@/lib/insights";
import { clearAnalyticsCache } from "@/lib/analytics";

/** One ad-spend entry, used for ROAS, cost per lead and cost per buyer in analytics. */
/** Analytics "Refresh data": drops the cached numbers so the page recounts every app event now instead of within the next minute. */
export const refreshAnalytics = act(async (slug: string) => {
  const ctx = await wsAction(slug, "reports.view", "analytics.refresh");
  clearAnalyticsCache(ctx.ws.id);
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: "Analytics recounted with the latest data." };
});

export const saveAdSpend = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "campaigns.manage", "ads.save", { premium: true });
  const intent = s(fd, "intent");
  if (intent === "delete") {
    await run("DELETE FROM ad_spend WHERE id=? AND workspace_id=?", [n(fd, "id"), ctx.ws.id]);
    clearAnalyticsCache(ctx.ws.id);
    revalidatePath(`/w/${slug}`, "layout");
    return { ok: "Entry deleted" };
  }
  const day = s(fd, "spent_on"), channel = s(fd, "channel"), amount = n(fd, "amount") ?? 0, leads = n(fd, "leads");
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) throw new Fail("Choose the date of the spend.");
  if (!AD_CHANNELS.includes(channel)) throw new Fail("Choose a channel.");
  if (!(amount > 0) || amount > 1e9) throw new Fail("Enter the amount spent in rupees.");
  if (leads != null && (leads < 0 || leads > 1e7)) throw new Fail("Leads must be a positive number.");
  const editId = n(fd, "id");
  if (editId) { // only hand-entered rows can be edited; synced Meta and Google rows are rewritten by the next sync
    const r = await run("UPDATE ad_spend SET spent_on=?, channel=?, course=?, amount=?, leads=?, note=? WHERE id=? AND workspace_id=? AND source='manual'", [day, channel, s(fd, "course").slice(0, 160), Math.round(amount), leads, s(fd, "note").slice(0, 255) || null, editId, ctx.ws.id]);
    if (!r.affectedRows) throw new Fail("This entry cannot be edited. Spend synced from Meta or Google is changed there.");
    await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "ads.spend_edited", target: channel });
    clearAnalyticsCache(ctx.ws.id);
    revalidatePath(`/w/${slug}`, "layout");
    return { ok: "Entry saved" };
  }
  await run("INSERT INTO ad_spend (workspace_id, spent_on, channel, course, amount, leads, note, created_by) VALUES (?,?,?,?,?,?,?,?)",
    [ctx.ws.id, day, channel, s(fd, "course").slice(0, 160), Math.round(amount), leads, s(fd, "note").slice(0, 255) || null, ctx.user.id]);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "ads.spend_added", target: channel });
  clearAnalyticsCache(ctx.ws.id);
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: "Spend added" };
});

export const saveGoal = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "campaigns.manage", "goal.save", { premium: true });
  const monthly = Math.max(0, Math.min(1e10, n(fd, "monthly") ?? 0));
  await run("UPDATE workspaces SET goals=? WHERE id=?", [JSON.stringify({ monthly: Math.round(monthly) }), ctx.ws.id]);
  revalidatePath(`/w/${slug}/appx-analytics`);
  revalidatePath(`/w/${slug}/growth`);
  return { ok: monthly ? "Monthly goal saved" : "Goal cleared" };
});

/**
 * Pause, start or change the daily budget of a Meta or Google Ads campaign, ad set, ad group or ad, from the panel.
 * Every change is checked against the connected account, written to the audit log, and shows at once.
 */
export const adsManage = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "ads.manage", { premium: true });
  const intent = s(fd, "intent"), id = s(fd, "id"), label = s(fd, "name").slice(0, 120);
  const amount = Number(s(fd, "amount"));
  // A blank, negative or mistyped budget must never reach Meta or Google (real money is spent from it).
  if (intent.endsWith("_budget") && !(amount >= 1 && amount <= 1_000_000)) throw new Fail("Enter a daily budget between ₹1 and ₹10,00,000.");
  const done = async (what: string) => {
    await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: `ads.${intent}`, target: `${label || id}: ${what}` });
    revalidatePath(`/w/${slug}`, "layout");
    return { ok: what };
  };
  if (intent === "meta_status" || intent === "meta_budget") {
    const { metaManage } = await import("@/lib/ads");
    const { clearMetaCache } = await import("@/lib/meta-live");
    const status = s(fd, "status") === "ACTIVE" ? "ACTIVE" : "PAUSED";
    try { await metaManage(ctx.ws.id, intent === "meta_status" ? { id, status } : { id, dailyBudget: amount }); } catch (e) { throw new Fail(`Meta said: ${(e as Error).message}`); }
    clearMetaCache(ctx.ws.id);
    return done(intent === "meta_status" ? (status === "ACTIVE" ? "Started on Meta." : "Paused on Meta.") : `Daily budget is now ${amount.toLocaleString("en-IN")}.`);
  }
  if (intent === "google_status" || intent === "google_budget") {
    const { readAds, googleApiSync } = await import("@/lib/ads");
    const { decrypt } = await import("@/lib/mail");
    const { googleApp, setGoogleStatus, setGoogleBudget } = await import("@/lib/google-api");
    const g = readAds(ctx.ws.ads).google, app = await googleApp();
    if (!g || g.via !== "api" || !g.refresh || !g.customer || !app) throw new Fail("Connect Google Ads with “Continue with Google” to manage it from here.");
    const c = { app, refresh: decrypt(g.refresh), customer: g.customer, login: g.login || app.loginCustomerId };
    const kind = (["campaign", "adGroup", "ad"] as const).find((k) => k === s(fd, "kind")) ?? "campaign", status = s(fd, "status") === "ENABLED" ? "ENABLED" : "PAUSED";
    try {
      if (intent === "google_status") await setGoogleStatus(c, kind, id, status, s(fd, "group"));
      else await setGoogleBudget(c, id, amount);
    } catch (e) { throw new Fail(`Google Ads said: ${(e as Error).message}`); }
    googleApiSync(ctx.ws.id).catch(() => {}); // refresh the report in the background so the new status shows
    return done(intent === "google_status" ? (status === "ENABLED" ? "Started on Google Ads." : "Paused on Google Ads.") : `Daily budget is now ${amount.toLocaleString("en-IN")}.`);
  }
  throw new Fail("Unknown action.");
});

/** Connect, test, sync or disconnect Meta Ads and Google Ads. */
export const adsAction = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "ads.connect", { premium: true });
  const { readAds, saveAds, metaAccountId, metaTest, metaSync, newGoogleToken, encrypt } = await import("@/lib/ads");
  const cfg = readAds(ctx.ws.ads), intent = s(fd, "intent");
  if ((intent === "meta_connect" || intent === "meta_pick") && cfg.meta) throw new Fail(`Meta is already connected with ${cfg.meta.via === "facebook" ? "Facebook login" : "a System User token"}. Only one connection works at a time: disconnect it first to use another way.`);
  if (intent === "meta_connect") {
    const account = metaAccountId(s(fd, "account")), token = s(fd, "token");
    if (!account) throw new Fail("Enter your ad account ID (the number after act_ in Ads Manager).");
    if (token.length < 30) throw new Fail("Paste the System User access token.");
    let info;
    try { info = await metaTest(account, token); } catch (e) { throw new Fail(`Meta did not accept this: ${(e as Error).message}`); }
    cfg.meta = { account, token: encrypt(token), name: info.name, currency: info.currency, via: "token" };
    await saveAds(ctx.ws.id, cfg, ["meta", "metaPending"]);
    await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "ads.meta_connected", target: account });
    let rows = 0;
    try { rows = await metaSync(ctx.ws.id); } catch (e) { throw new Fail(`Connected to ${info.name}, but the first sync failed: ${(e as Error).message}`); }
    revalidatePath(`/w/${slug}`, "layout");
    return { ok: `Connected to ${info.name}. Imported ${rows} days of campaign spend.` };
  }
  if (intent === "meta_sync") {
    if (!cfg.meta) throw new Fail("Connect Meta first.");
    let rows = 0;
    try { rows = await metaSync(ctx.ws.id); } catch (e) { throw new Fail(`Sync failed: ${(e as Error).message}`); }
    revalidatePath(`/w/${slug}`, "layout");
    return { ok: `Synced ${rows} rows from Meta.` };
  }
  if (intent === "meta_boost") {
    if (!cfg.meta) throw new Fail("Connect Meta first.");
    const pixel = s(fd, "pixel").replace(/\D/g, "");
    const capi = fd.get("capi") === "1";
    if (capi && !pixel) throw new Fail("Enter your Pixel (dataset) ID to send purchases to Meta.");
    const { META_AUDIENCES } = await import("@/lib/ads");
    const sync = Object.keys(META_AUDIENCES).filter((k) => fd.get(`aud:${k}`) === "1");
    cfg.meta = { ...cfg.meta, pixel, capi, sync };
    await saveAds(ctx.ws.id, cfg, ["meta", "metaPending"]);
    await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "ads.meta_boost_saved", target: `capi:${capi} audiences:${sync.length}` });
    revalidatePath(`/w/${slug}`, "layout");
    return { ok: `Saved. ${capi ? "New purchases and leads go to Meta. " : ""}${sync.length ? `${sync.length} audience${sync.length > 1 ? "s" : ""} sync daily; press Sync audiences now for the first copy.` : ""}`.trim() };
  }
  if (intent === "meta_audiences") {
    if (!cfg.meta?.sync?.length) throw new Fail("Choose at least one audience and save first.");
    const { metaAudienceSync } = await import("@/lib/ads");
    const aud = await metaAudienceSync(ctx.ws.id);
    const bad = Object.values(aud).find((a) => a.error);
    revalidatePath(`/w/${slug}`, "layout");
    if (bad) throw new Fail(`Some audiences failed: ${bad.error}`);
    return { ok: `Audiences copied to Meta: ${Object.values(aud).map((a) => a.count ?? 0).reduce((x, y) => x + y, 0)} people.` };
  }
  if (intent === "meta_pick") {
    // Second half of "Continue with Facebook": your business chose an ad account (and maybe a Pixel) from the list.
    if (!cfg.metaPending) throw new Fail("The Facebook login expired. Press Continue with Facebook again.");
    const { decrypt } = await import("@/lib/mail");
    const account = metaAccountId(s(fd, "account")), pixel = s(fd, "pixel").replace(/\D/g, "");
    if (!account) throw new Fail("Choose an ad account.");
    const token = decrypt(cfg.metaPending.token);
    let info;
    try { info = await metaTest(account, token); } catch (e) { throw new Fail(`Meta did not allow this account: ${(e as Error).message}`); }
    cfg.meta = { ...cfg.meta, account, token: cfg.metaPending.token, name: info.name, currency: info.currency, via: "facebook", expires: cfg.metaPending.expires, lastError: undefined,
      pixel: pixel || cfg.meta?.pixel, capi: pixel ? true : cfg.meta?.capi };
    delete cfg.metaPending;
    await saveAds(ctx.ws.id, cfg, ["meta", "metaPending"]);
    await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "ads.meta_connected", target: account });
    let rows = 0;
    try { rows = await metaSync(ctx.ws.id); } catch (e) { throw new Fail(`Connected to ${info.name}, but the first sync failed: ${(e as Error).message}`); }
    revalidatePath(`/w/${slug}`, "layout");
    return { ok: `Connected to ${info.name}. Imported ${rows} days of campaign spend.${pixel ? " Purchases from your app now go to your Pixel." : ""}` };
  }
  if (intent === "meta_cancel") { delete cfg.metaPending; await saveAds(ctx.ws.id, cfg, ["meta", "metaPending"]); revalidatePath(`/w/${slug}`, "layout"); return { ok: "Cancelled." }; }
  if (intent === "meta_disconnect") { delete cfg.meta; delete cfg.metaPending; await saveAds(ctx.ws.id, cfg, ["meta", "metaPending"]); revalidatePath(`/w/${slug}`, "layout"); return { ok: "Meta disconnected. Imported spend is kept." }; }
  if ((intent === "google_pick" || intent === "google_link") && cfg.google) throw new Fail(`Google Ads is already connected with ${cfg.google.via === "api" ? "Google login" : "a script"}. Only one connection works at a time: disconnect it first to use another way.`);
  if (intent === "google_pick") {
    // Second half of "Continue with Google": the business chose an ad account from the list.
    if (!cfg.googlePending) throw new Fail("The Google login expired. Press Continue with Google again.");
    const { decrypt } = await import("@/lib/mail");
    const { googleApp, listAccounts } = await import("@/lib/google-api");
    const { googleApiSync } = await import("@/lib/ads");
    const app = await googleApp();
    if (!app) throw new Fail("Google login is not set up on this platform yet.");
    const [customer, login] = s(fd, "account").split("|");
    if (!/^\d{6,12}$/.test(customer)) throw new Fail("Choose an ad account.");
    const refresh = decrypt(cfg.googlePending.refresh);
    const found = (await listAccounts(app, refresh).catch(() => [])).find((a) => a.id === customer);
    if (!found) throw new Fail("Google did not allow this account for your login.");
    cfg.google = { via: "api", refresh: cfg.googlePending.refresh, customer, login: login || found.login, name: found.name, currency: found.currency, account: customer };
    delete cfg.googlePending;
    await saveAds(ctx.ws.id, cfg, ["google", "googlePending"]);
    await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "ads.google_connected", target: customer });
    let rows = 0;
    try { rows = await googleApiSync(ctx.ws.id); } catch (e) { throw new Fail(`Connected to ${found.name}, but the first sync failed: ${(e as Error).message}`); }
    revalidatePath(`/w/${slug}`, "layout");
    return { ok: `Connected to ${found.name}. Imported ${rows} campaign-days.` };
  }
  if (intent === "google_sync") {
    const { googleApiSync } = await import("@/lib/ads");
    if (cfg.google?.via !== "api") throw new Fail("Connect Google Ads with “Continue with Google” first.");
    let rows = 0;
    try { rows = await googleApiSync(ctx.ws.id); } catch (e) { throw new Fail(`Sync failed: ${(e as Error).message}`); }
    revalidatePath(`/w/${slug}`, "layout");
    return { ok: `Google Ads report refreshed (${rows} campaign-days).` };
  }
  if (intent === "google_cancel") { delete cfg.googlePending; await saveAds(ctx.ws.id, cfg, ["google", "googlePending"]); revalidatePath(`/w/${slug}`, "layout"); return { ok: "Cancelled." }; }
  if (intent === "google_link") { cfg.google = { token: newGoogleToken() }; await saveAds(ctx.ws.id, cfg, ["google", "googlePending"]); revalidatePath(`/w/${slug}`, "layout"); return { ok: "Your Google Ads script is ready to copy." }; }
  if (intent === "google_disconnect") { delete cfg.google; delete cfg.googlePending; await saveAds(ctx.ws.id, cfg, ["google", "googlePending"]); revalidatePath(`/w/${slug}`, "layout"); return { ok: "Google Ads link removed. The old script will stop working." }; }
  throw new Fail("Unknown action.");
});
