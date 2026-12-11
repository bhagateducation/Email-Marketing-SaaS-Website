import { getSetting, pj, q, run, setSetting, type Row } from "./db";
import { decrypt, encrypt, onCurrentKey } from "./mail";

/** Where secrets are stored encrypted: mailbox passwords, ad account tokens, webhook secrets, and the owner's Google and Meta app keys. */
// plain: values saved before they were encrypted (webhook secrets); they are sealed the first time this runs.
const WS_FIELDS: { col: "sender" | "ads" | "integration"; path: string[]; plain?: boolean }[] = [
  { col: "integration", path: ["secret"], plain: true }, { col: "integration", path: ["hook", "secret"], plain: true }, { col: "integration", path: ["razorpay", "secret"], plain: true },
  { col: "sender", path: ["smtp_pass"] },
  { col: "ads", path: ["meta", "token"] }, { col: "ads", path: ["metaPending", "token"] },
  { col: "ads", path: ["google", "refresh"] }, { col: "ads", path: ["googlePending", "refresh"] },
];
const SETTING_FIELDS: [string, string[]][] = [["google_ads_app", ["clientSecret", "developerToken"]], ["meta_app", ["secret"]]];

/**
 * Rewrites every stored secret that is not yet on the current key (after APP_SECRET changed, or from before the v2 key) with the current key.
 * Values no key can open are left as they are and counted. Safe to run at every start: secrets already on the current key are not touched.
 */
export async function reencryptSecrets() {
  let moved = 0, unreadable = 0;
  const fix = (v: unknown, plain = false) => {
    if (typeof v !== "string" || !v || onCurrentKey(v)) return v;
    if (plain && !v.startsWith("v2.")) { moved++; return encrypt(v); }
    try { const out = encrypt(decrypt(v)); moved++; return out; } catch { unreadable++; return v; }
  };
  for (const w of await q("SELECT id, sender, ads, integration FROM workspaces WHERE sender LIKE '%smtp_pass%' OR ads IS NOT NULL OR integration LIKE '%secret%'")) {
    for (const col of ["sender", "ads", "integration"] as const) {
      const raw = w[col] as string | null, obj = pj<Row>(raw, {});
      const before = moved;
      for (const f of WS_FIELDS.filter((x) => x.col === col)) {
        const parent = f.path.slice(0, -1).reduce<Row | undefined>((o, k) => (o && typeof o[k] === "object" ? o[k] : undefined), obj), leaf = f.path[f.path.length - 1];
        if (parent && leaf in parent) parent[leaf] = fix(parent[leaf], f.plain);
      }
      // Only if something changed, and only if nobody saved the row meanwhile.
      if (moved > before) await run(`UPDATE workspaces SET ${col}=? WHERE id=? AND ${col}=?`, [JSON.stringify(obj), w.id, raw]);
    }
  }
  for (const [k, fields] of SETTING_FIELDS) {
    const cur = await getSetting<Row>(k, {}), before = moved;
    for (const f of fields) if (f in cur) cur[f] = fix(cur[f]);
    if (moved > before) await setSetting(k, cur);
  }
  return { moved, unreadable };
}
