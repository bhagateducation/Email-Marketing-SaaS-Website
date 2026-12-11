// Student search that stays fast at any size: every branch reads an index instead of scanning the workspace's rows.
//   email typed   -> prefix of leads(workspace_id, email)
//   phone typed   -> prefix of leads(workspace_id, phone_key), the number's last 10 digits, so +91 98765-43210 = 9876543210
//   words typed   -> FULLTEXT(name, email): every word must start a word in the name or email ("sharma" finds "Aarav Sharma")
// Pure: no database access, so it is unit-tested.

const like = (s: string) => s.replace(/[\\%_]/g, "\\$&");
/** The last 10 digits of a phone number (what phone_key stores); "" when it has fewer than 4 digits. */
export const phoneKey = (v: string) => { const d = v.replace(/\D/g, ""); return d.length >= 4 ? d.slice(-10) : ""; };

export function searchSql(raw: string, col = "l"): { sql: string; params: unknown[] } | null {
  const q = raw.trim().slice(0, 120);
  if (!q) return null;
  if (q.includes("@")) return { sql: `${col}.email LIKE ?`, params: [`${like(q.toLowerCase())}%`] };
  if (/^[+\d][\d\s()+-]*$/.test(q) && q.replace(/\D/g, "").length >= 4) {
    const d = q.replace(/\D/g, "");
    // A full number (10+ digits) matches exactly on its last 10; a part of one matches numbers starting with it.
    return d.length >= 10 ? { sql: `${col}.phone_key = ?`, params: [d.slice(-10)] } : { sql: `${col}.phone_key LIKE ?`, params: [`${d}%`] };
  }
  const words = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 6);
  // FULLTEXT skips words shorter than 3 letters; those, and a single short word, use the name's own index instead.
  const long = words.filter((w) => w.length >= 3);
  if (!long.length) return { sql: `${col}.name LIKE ?`, params: [`${like(q)}%`] };
  const against = long.map((w) => `+${w}*`).join(" ");
  const short = words.filter((w) => w.length < 3);
  return {
    sql: `MATCH(${col}.name, ${col}.email) AGAINST (? IN BOOLEAN MODE)${short.map(() => ` AND ${col}.name LIKE ?`).join("")}`,
    params: [against, ...short.map((w) => `%${like(w)}%`)],
  };
}
