import { one, q, run, updateWsJson } from "./db";
import { activeHalt, readMailPrefs, type Halt } from "./pure";
import { requeue, STUCK } from "./batch";
import { enqueue } from "./jobs";

/** The note on emails held by the account-wide switch, so switching on again releases exactly those (not emails held one by one). */
export const HALT_NOTE = "Paused: all sending is paused";

async function writeHalt(wsId: number, halt: Halt | null) {
  // Only the switch changes; report settings saved at the same moment are kept.
  await updateWsJson(wsId, "mailprefs", (raw) => { if (halt) raw.halt = halt; else delete raw.halt; });
}

/**
 * Switches all email off for one business, in one go. pause: every waiting email is held and campaigns stop adding recipients; switching on sends them.
 * stop: every waiting email is cancelled ("Start again" on a batch brings it back). Emails created while the switch is off are held or cancelled
 * when their turn comes (deliver() checks). minutes = switch back on by itself after that long; null = only by hand.
 */
export async function haltSending(wsId: number, mode: Halt["mode"], minutes: number | null) {
  const camps = (await q("SELECT id FROM campaigns WHERE workspace_id=? AND status='sending'", [wsId])).map((r) => Number(r.id));
  if (camps.length) await run(`UPDATE campaigns SET status=?${mode === "stop" ? ", sent_at=UTC_TIMESTAMP()" : ""} WHERE workspace_id=? AND id IN (?)`, [mode === "pause" ? "paused" : "sent", wsId, camps]);
  const r = mode === "pause"
    ? await run("UPDATE messages m SET m.status='paused', m.error=? WHERE m.workspace_id=? AND (m.status='queued' OR (" + STUCK + "))", [HALT_NOTE, wsId])
    : await run("UPDATE messages m SET m.status='skipped', m.error='Stopped by you' WHERE m.workspace_id=? AND (m.status IN ('queued','paused') OR (" + STUCK + "))", [wsId]);
  // A pause on top of a pause keeps the campaigns the first one held.
  const prev = readMailPrefs((await one("SELECT mailprefs FROM workspaces WHERE id=?", [wsId]))?.mailprefs).halt;
  const held = mode === "pause" ? [...new Set([...(prev?.mode === "pause" ? prev.camps : []), ...camps])] : [];
  await writeHalt(wsId, { mode, until: minutes ? new Date(Date.now() + minutes * 60_000).toISOString() : null, at: new Date().toISOString(), camps: held });
  return Number(r.affectedRows);
}

/** Switches email back on: emails held by the switch go out again and the campaigns it paused carry on. Emails a stop cancelled stay cancelled. */
export async function resumeSending(wsId: number) {
  const h = readMailPrefs((await one("SELECT mailprefs FROM workspaces WHERE id=?", [wsId]))?.mailprefs).halt;
  await writeHalt(wsId, null); // first, so deliver() no longer holds anything
  if (h?.mode !== "pause") return 0;
  const c = await requeue("m.workspace_id=? AND m.status='paused' AND m.error=?", [wsId, HALT_NOTE]);
  if (h.camps.length) {
    await run("UPDATE campaigns SET status='sending' WHERE workspace_id=? AND status='paused' AND id IN (?)", [wsId, h.camps]);
    for (const id of h.camps) {
      const c = await one("SELECT schedule_version FROM campaigns WHERE id=? AND workspace_id=?", [id, wsId]);
      if (c) await enqueue("campaign.send", { id, version: c.schedule_version }, { wsId, dedupe: `camp:${id}:v${c.schedule_version}:h${Date.now()}` });
    }
  }
  return c;
}

/** Once a minute: a timed switch whose time ran out turns sending back on. */
export async function haltSweep() {
  for (const w of await q("SELECT id, mailprefs FROM workspaces WHERE mailprefs LIKE '%\"halt\"%'")) {
    const h = readMailPrefs(w.mailprefs).halt;
    if (h && !activeHalt(h)) await resumeSending(Number(w.id));
  }
}
