"use server";
import { revalidatePath } from "next/cache";
import { one, run } from "@/lib/db";
import { act, adminCtx, audit, Fail, s, wsAction, type Result } from "@/lib/auth";
import { UNLIMITED } from "@/lib/billing";
import { fmtMb, setStorageOverride, storageAll } from "@/lib/storage";
import { deleteYear, readRetention, saveRetention } from "@/lib/retention";
import { forgetIntegrationEvents } from "@/lib/memo";
import { r2Delete, r2Ready, r2Test, r2Where } from "@/lib/r2";
import { archiveYearToCloud, cloudCopyCovers, moveAssetsToCloud } from "@/lib/cloud-archive";

/** Client: delete one uploaded file of their own to free space. */
export const deleteFile = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "storage.delete_file", { allowReadonly: true });
  const hash = s(fd, "hash");
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Fail("File not found.");
  const was = await one("SELECT in_r2 FROM assets WHERE hash=? AND workspace_id=?", [hash, ctx.ws.id]);
  const r = await run("DELETE FROM assets WHERE hash=? AND workspace_id=?", [hash, ctx.ws.id]);
  if (!r.affectedRows) throw new Fail("File not found.");
  // The image is gone from the panel either way; a cloud copy that cannot be removed right now is only unused space there.
  if (Number(was?.in_r2) === 1 && r2Ready()) await r2Delete(`assets/${hash}`).catch(() => {});
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "storage.file_deleted", target: hash });
  await storageAll(true);
  revalidatePath(`/w/${slug}/storage`);
  return { ok: "File deleted. Emails or pages that used it now show no image." };
});

/** Owner: set a client's storage. mode = plan (follow the plan) | unlimited | custom (size in GB). */
export const setClientStorage = act(async (wsId: number, _p: Result, fd: FormData) => {
  const { user } = await adminCtx("clients.manage");
  const reason = s(fd, "reason").slice(0, 250);
  if (reason.length < 5) throw new Fail("Enter a reason (at least 5 characters). It is stored in the audit log.");
  if (!(await one("SELECT id FROM workspaces WHERE id=?", [wsId]))) throw new Fail("Client not found.");
  const mode = s(fd, "mode");
  let mb: number | null = null;
  if (mode === "unlimited") mb = UNLIMITED;
  else if (mode === "custom") {
    const gb = Number(s(fd, "gb"));
    if (!Number.isFinite(gb) || gb < 0.1 || gb > 10000) throw new Fail("Enter a size between 0.1 and 10,000 GB.");
    mb = Math.round(gb * 1024);
  } else if (mode !== "plan") throw new Fail("Choose how much storage to give.");
  await setStorageOverride(wsId, mb);
  await audit({ actor: user.id, type: "platform", ws: wsId, action: "storage.limit_set", reason, meta: { mb } });
  revalidatePath("/admin/storage");
  revalidatePath(`/admin/clients/${wsId}`);
  return { ok: mb == null ? "Storage now follows the client's plan." : `Storage set to ${fmtMb(mb)}.` };
});

/** What a client may clear to free space. Old rows only (30 days or more), never anything reports or sending depend on. */
const CLEAN: Record<string, { sql: string; what: string }> = {
  // Keeps the log row, opens, clicks and report numbers; only the saved email text goes.
  bodies: { sql: "UPDATE messages SET html=NULL WHERE workspace_id=? AND html IS NOT NULL AND status IN ('sent','bounced','skipped') AND created_at < ?", what: "saved email text" },
  emails: { sql: "DELETE FROM messages WHERE workspace_id=? AND status IN ('sent','failed','bounced','skipped') AND created_at < ?", what: "emails from the log" },
  // Only calls that created nothing: sales and signups (processed / logged) are what the analytics are built from.
  events: { sql: "DELETE FROM inbound_events WHERE workspace_id=? AND status IN ('duplicate','rejected','ignored') AND created_at < ?", what: "failed app events" },
  imports: { sql: "DELETE FROM imports WHERE workspace_id=? AND created_at < ?", what: "import history entries" },
};

/** Client: clear old logs to free space. Works in small batches so the database is never locked for long. */
export const cleanData = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "storage.clean", { allowReadonly: true });
  const kind = s(fd, "kind"), days = Number(s(fd, "days")), c = CLEAN[kind];
  if (!c) throw new Fail("Choose what to clear.");
  if (![30, 90, 180, 365].includes(days)) throw new Fail("Choose how old the items must be (30 days or more).");
  const cutoff = new Date(Date.now() - days * 864e5);
  let rows = 0, last = 0;
  for (let i = 0; i < 40; i++) { // up to 200,000 rows per click
    last = (await run(`${c.sql} LIMIT 5000`, [ctx.ws.id, cutoff])).affectedRows;
    rows += last;
    if (last < 5000) break;
  }
  if (kind === "events" && rows) forgetIntegrationEvents(ctx.ws.id);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "storage.cleaned", target: kind, meta: { days, rows } });
  await storageAll(true);
  revalidatePath(`/w/${slug}/storage`);
  return { ok: rows ? `Cleared ${rows.toLocaleString("en-IN")} ${c.what} older than ${days} days.${last === 5000 ? " More remain: run it again." : ""}` : `Nothing older than ${days} days to clear.` };
});

/** Client: delete one past year of the email log or app events (after downloading it). Up to 200,000 rows per click, in batches. */
export const deleteYearData = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "storage.delete_year", { allowReadonly: true });
  const kind = s(fd, "kind"), year = Number(s(fd, "year"));
  if (kind !== "emails" && kind !== "events") throw new Fail("Choose what to delete.");
  if (!Number.isInteger(year) || year >= new Date().getUTCFullYear()) throw new Fail("Only past years can be deleted.");
  if (s(fd, "confirm") !== String(year)) throw new Fail(`Type ${year} to confirm.`);
  // With cloud storage connected, a year is deleted only after a complete copy of it is saved there, unless the person says they already hold their own copy.
  if (r2Ready() && s(fd, "nocopy") !== "1" && !(await cloudCopyCovers(ctx.ws.id, kind, year)))
    throw new Fail(`Save ${year} to cloud storage first (the Cloud button next to it), or tick "I already downloaded it".`);
  const { rows, more } = await deleteYear(ctx.ws.id, kind, year);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "storage.year_deleted", target: kind, meta: { year, rows } });
  await storageAll(true);
  revalidatePath(`/w/${slug}/storage`);
  return { ok: rows ? `Deleted ${rows.toLocaleString("en-IN")} rows from ${year}.${more ? " More remain: run it again." : ""}` : `Nothing from ${year} to delete.` };
});

/** Client: automatic clean-up ages (days, 0 = keep). The daily sweep applies them. */
export const saveRetentionPolicy = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "storage.retention");
  const r = readRetention({ bodies: s(fd, "bodies"), emails: s(fd, "emails"), events: s(fd, "events") });
  await saveRetention(ctx.ws.id, r);
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "storage.retention_saved", meta: r });
  revalidatePath(`/w/${slug}/storage`);
  return { ok: r.bodies || r.emails || r.events ? "Automatic clean-up saved. It runs once a night, a little at a time." : "Automatic clean-up is off: everything is kept." };
});

/** Client: saves one past year of the email log or app events to cloud storage as a compressed CSV. Nothing is deleted here. */
export const archiveYearCloud = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "storage.archive_cloud", { allowReadonly: true });
  const kind = s(fd, "kind"), year = Number(s(fd, "year"));
  if (kind !== "emails" && kind !== "events") throw new Fail("Choose what to save.");
  if (!Number.isInteger(year) || year < 2000 || year >= new Date().getUTCFullYear()) throw new Fail("Only past years can be saved to cloud storage.");
  if (!r2Ready()) throw new Fail("Cloud storage is not connected yet. Ask the platform owner to connect it.");
  let r: { rows: number; bytes: number };
  try { r = await archiveYearToCloud(ctx.ws.id, kind, year); }
  catch (e) { throw new Fail(e instanceof Error && /already being saved/.test(e.message) ? e.message : "Could not save to cloud storage. Nothing was deleted. Try again in a moment."); }
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "storage.archive_cloud", target: kind, meta: { year, rows: r.rows, bytes: r.bytes } });
  revalidatePath(`/w/${slug}/storage`);
  return { ok: `${year} saved to cloud storage: ${r.rows.toLocaleString("en-IN")} rows, ${fmtMb(r.bytes / 1048576)}. You can now delete it here to free space.` };
});

/** Owner: checks the cloud storage connection by writing, reading and deleting a tiny file. */
export const testCloud = act(async (_p: Result, _fd: FormData) => {
  const { user } = await adminCtx("clients.manage");
  const w = r2Where();
  if (!w) throw new Fail("Cloud storage is not connected. Add the four R2 settings in Hostinger and restart the app.");
  const t = await r2Test();
  await audit({ actor: user.id, type: "platform", action: "storage.cloud_tested", meta: { ok: t.ok } });
  if (!t.ok) throw new Fail(`Cloud storage test failed: ${t.error}`);
  revalidatePath("/admin/storage");
  return { ok: `Connected to bucket "${w.bucket}". Write, read and delete all worked (${t.ms} ms).` };
});

/** Owner: moves images saved in the database to cloud storage, a batch per click (each is checked before it leaves the database). */
export const moveImagesToCloud = act(async (_p: Result, _fd: FormData) => {
  const { user } = await adminCtx("clients.manage");
  if (!r2Ready()) throw new Fail("Cloud storage is not connected.");
  const r = await moveAssetsToCloud(100, 20_000);
  await audit({ actor: user.id, type: "platform", action: "storage.images_moved", meta: { moved: r.moved, failed: r.failed, remaining: r.remaining } });
  await storageAll(true);
  revalidatePath("/admin/storage");
  if (r.error) throw new Fail(`Moved ${r.moved}, then stopped: ${r.error}${r.remaining ? ` ${r.remaining} images are still in the database.` : ""}`);
  return { ok: r.moved ? `Moved ${r.moved} images (${fmtMb(r.bytes / 1048576)}) to cloud storage.${r.remaining ? ` ${r.remaining} left: press the button again.` : " All images are now in cloud storage."}` : "No images left in the database." };
});
