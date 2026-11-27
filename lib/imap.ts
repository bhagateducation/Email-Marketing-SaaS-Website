import tls from "node:tls";

/**
 * A very small IMAP client over TLS: just what the bounce reader needs (log in, search the inbox, read a message, move it to Trash).
 * shortcut: no IDLE, no compression, one command at a time; swap for the imapflow package if more mailbox features are ever needed.
 */
export class Imap {
  private sock: tls.TLSSocket | null = null;
  private buf = Buffer.alloc(0);
  private tagN = 0;
  private wait: { tag: string | null; done: (b: Buffer) => void; fail: (e: Error) => void } | null = null;
  caps = new Set<string>();

  async connect(host: string, port = 993) {
    await new Promise<void>((res, rej) => {
      const s = tls.connect({ host, port, servername: host }, () => res());
      s.once("error", rej);
      s.setTimeout(30_000, () => s.destroy(new Error("The mail server did not answer in time.")));
      s.on("data", (d: Buffer) => { this.buf = Buffer.concat([this.buf, d]); this.drain(); });
      s.on("error", (e) => { this.wait?.fail(e); this.wait = null; });
      s.on("close", () => { this.wait?.fail(new Error("The mail server closed the connection.")); this.wait = null; });
      this.sock = s;
    });
    const hello = await this.until(null);
    this.readCaps(hello.toString("latin1"));
  }

  /** Finds the end of the response being waited for. A literal {n} is skipped as raw bytes, so message text can never end it early. */
  private drain() {
    if (!this.wait) return;
    let p = 0;
    for (;;) {
      const nl = this.buf.indexOf("\r\n", p);
      if (nl < 0) return;
      const line = this.buf.subarray(p, nl).toString("latin1");
      const lit = /\{(\d+)\}$/.exec(line);
      if (lit) { const end = nl + 2 + Number(lit[1]); if (this.buf.length < end) return; p = end; continue; }
      const t = this.wait.tag;
      if (t === null ? line.startsWith("* ") : line.startsWith(`${t} `)) {
        const out = this.buf.subarray(0, nl + 2);
        this.buf = this.buf.subarray(nl + 2);
        const w = this.wait; this.wait = null;
        if (t !== null && !/^\S+ OK/i.test(line)) w.fail(new Error(line.replace(/^\S+ (NO|BAD) ?/i, "").slice(0, 200) || "The mail server refused the command."));
        else w.done(out);
        return;
      }
      p = nl + 2;
    }
  }

  private until(tag: string | null) {
    return new Promise<Buffer>((done, fail) => { this.wait = { tag, done, fail }; this.drain(); });
  }

  private readCaps(s: string) {
    const m = /CAPABILITY ([^\]\r\n]+)/i.exec(s);
    if (m) this.caps = new Set(m[1].toUpperCase().split(/\s+/));
  }

  /** Sends one command and returns the whole answer. */
  async cmd(text: string) {
    if (!this.sock) throw new Error("Not connected.");
    const tag = `A${++this.tagN}`;
    const p = this.until(tag);
    this.sock.write(`${tag} ${text}\r\n`);
    return p;
  }

  static quote(s: string) {
    if (/[\r\n]/.test(s)) throw new Error("Line breaks are not allowed here.");
    return `"${s.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
  }

  async login(user: string, pass: string) {
    const r = await this.cmd(`LOGIN ${Imap.quote(user)} ${Imap.quote(pass)}`);
    this.readCaps(r.toString("latin1"));
    if (!this.caps.size) this.readCaps((await this.cmd("CAPABILITY")).toString("latin1"));
  }

  async select(box = "INBOX") { await this.cmd(`SELECT ${Imap.quote(box)}`); }

  async search(criteria: string) {
    const r = (await this.cmd(`UID SEARCH ${criteria}`)).toString("latin1");
    return (/^\* SEARCH([ \d]*)$/im.exec(r)?.[1] ?? "").trim().split(/\s+/).filter(Boolean).map(Number);
  }

  /** The first `max` bytes of one message (headers and body), without marking it read. */
  async fetch(uid: number, max = 200_000) {
    const r = await this.cmd(`UID FETCH ${uid} (BODY.PEEK[]<0.${max}>)`);
    const s = r.toString("latin1"), m = /BODY\[\](?:<0>)? \{(\d+)\}\r\n/.exec(s);
    if (!m) return "";
    const start = Buffer.byteLength(s.slice(0, m.index + m[0].length), "latin1");
    return r.subarray(start, start + Number(m[1])).toString("utf8");
  }

  /** The Trash folder: the one marked \Trash, else the usual names. */
  async trash() {
    const r = (await this.cmd('LIST "" "*"')).toString("latin1");
    const rows = [...r.matchAll(/^\* LIST \(([^)]*)\) (?:"[^"]*"|NIL) (.+)$/gim)].map((m) => ({ flags: m[1], name: m[2].trim().replace(/^"(.*)"$/, "$1") }));
    return rows.find((x) => /\\Trash/i.test(x.flags))?.name ?? rows.find((x) => /^(INBOX[./])?(Trash|Deleted Items|Bin)$/i.test(x.name))?.name ?? null;
  }

  /** Moves one message to Trash (recoverable there). Without MOVE support it is only marked read, never deleted. */
  async toTrash(uid: number, trash: string | null) {
    if (trash && this.caps.has("MOVE")) return this.cmd(`UID MOVE ${uid} ${Imap.quote(trash)}`).then(() => true);
    await this.cmd(`UID STORE ${uid} +FLAGS.SILENT (\\Seen)`);
    return false;
  }

  async close() {
    try { if (this.sock && !this.sock.destroyed) await Promise.race([this.cmd("LOGOUT"), new Promise((r) => setTimeout(r, 2000))]); } catch { /* closing anyway */ }
    this.sock?.destroy();
    this.sock = null;
  }
}

/** IMAP date for SEARCH SINCE, e.g. 24-Nov-2026. */
export const imapDate = (d: Date) => `${d.getUTCDate()}-${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]}-${d.getUTCFullYear()}`;
