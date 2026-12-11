// Reads a request body with a hard size limit. No other imports, so the MCP server and the tests can use it directly.
// A Content-Length header is only a promise: a sender that leaves it out (chunked) or lies about it can no longer make the
// server hold an unbounded body in memory, because reading stops at the limit.
export class TooLarge extends Error {}

/** The request body as text, or TooLarge as soon as it passes `max` bytes. */
export async function readBody(req: Request, max: number): Promise<string> {
  const declared = Number(req.headers.get("content-length") ?? NaN);
  if (Number.isFinite(declared) && declared > max) throw new TooLarge();
  if (!req.body) return "";
  const reader = req.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel().catch(() => {}); throw new TooLarge(); }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return new TextDecoder().decode(all);
}
