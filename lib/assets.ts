import { createHash } from "node:crypto";
import { run } from "./db";
import { Fail } from "./auth";
import { limitsFor, usageFor } from "./billing";
import { addFileBytes, fmtMb } from "./storage";

// Uploaded logos and icons live in the database (the app folder is replaced on every deploy) and are served from /a/<hash>.
const TYPES: [string, (b: Buffer) => boolean][] = [
  ["image/png", (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ["image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/webp", (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP"],
  ["image/x-icon", (b) => b.readUInt32BE(0) === 0x00000100],
];
const MAX = 512 * 1024;

/** Stores an uploaded image and returns its public path, or null when no file was chosen. SVG is refused: it can carry scripts. */
export async function saveImage(file: FormDataEntryValue | null, wsId: number | null): Promise<string | null> {
  if (!file || typeof file === "string" || file.size === 0) return null;
  if (file.size > MAX) throw new Fail("Images must be 500 KB or smaller.");
  const data = Buffer.from(await file.arrayBuffer());
  const mime = data.length >= 12 ? TYPES.find(([, ok]) => ok(data))?.[0] : undefined;
  if (!mime) throw new Fail("Upload a PNG, JPG, WebP or ICO image.");
  if (wsId) {
    const [lim, use] = await Promise.all([limitsFor(wsId), usageFor(wsId)]);
    if (use.storage + data.length / 1048576 > lim.storage) throw new Fail(`Storage is full (${fmtMb(use.storage)} of ${fmtMb(lim.storage)}). Free some space or upgrade your plan.`);
  }
  const hash = createHash("sha256").update(data).digest("hex");
  const r = await run("INSERT IGNORE INTO assets (workspace_id, hash, mime, data) VALUES (?,?,?,?)", [wsId, hash, mime, data]);
  if (wsId && r.affectedRows) addFileBytes(wsId, data.length);
  return `/a/${hash}`;
}

/** Accepts an uploaded image path or an https link. */
export const imageRef = (v: string) => (!v || /^\/a\/[0-9a-f]{64}$/.test(v) || /^https:\/\/\S+$/.test(v) ? v : null);
