// A ticking countdown for emails: an animated GIF of HH : MM : SS that plays one frame per second for a minute from the
// moment the email is opened (email cannot run code, so this is how a live timer works in Gmail, Outlook and phones).
// Plain GIF89a written by hand (4 colours, LZW), so no image library is needed.

const PALETTE = [[0x0f, 0x17, 0x2a], [0x1e, 0x29, 0x3b], [0xff, 0xff, 0xff], [0xfb, 0xbf, 0x24]]; // background, box, digit, colon
const DW = 28, DH = 50, T = 6, PAD = 10, BW = 2 * DW + 3 * PAD, BH = DH + 28, CW = 20, M = 10;
export const GIF_W = 3 * BW + 2 * CW + 2 * M, GIF_H = BH + 2 * M;

// Segments a b c d e f g of a 7-segment digit.
const SEG = ["abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg"];

function frame(h: number, m: number, s: number) {
  const px = new Uint8Array(GIF_W * GIF_H); // colour 0 everywhere
  const rect = (x: number, y: number, w: number, hh: number, c: number) => { for (let j = y; j < y + hh; j++) px.fill(c, j * GIF_W + x, j * GIF_W + x + w); };
  const digit = (x: number, y: number, d: number) => {
    const on = SEG[d], half = (DH - T) / 2;
    if (on.includes("a")) rect(x, y, DW, T, 2);
    if (on.includes("g")) rect(x, y + half, DW, T, 2);
    if (on.includes("d")) rect(x, y + DH - T, DW, T, 2);
    if (on.includes("f")) rect(x, y, T, half + T, 2);
    if (on.includes("b")) rect(x + DW - T, y, T, half + T, 2);
    if (on.includes("e")) rect(x, y + half, T, DH - half, 2);
    if (on.includes("c")) rect(x + DW - T, y + half, T, DH - half, 2);
  };
  [h, m, s].forEach((v, i) => {
    const bx = M + i * (BW + CW);
    rect(bx, M, BW, BH, 1);
    digit(bx + PAD, M + 14, Math.floor(v / 10) % 10); digit(bx + 2 * PAD + DW, M + 14, v % 10);
    if (i < 2) { const cx = bx + BW + (CW - T) / 2; rect(cx, M + 14 + 12, T, T, 3); rect(cx, M + 14 + DH - 18, T, T, 3); }
  });
  return px;
}

/** GIF LZW (minimum code size 2), packed in 255-byte sub-blocks. Follows the encoder in omggif. */
function lzw(px: Uint8Array, out: number[]) {
  const min = 2, clear = 1 << min, eoi = clear + 1;
  let size = min + 1, next = eoi + 1, cur = 0, bits = 0;
  const bytes: number[] = [], table = new Map<number, number>();
  const emit = (c: number) => { cur |= c << bits; bits += size; while (bits >= 8) { bytes.push(cur & 0xff); cur >>>= 8; bits -= 8; } };
  emit(clear);
  let code = px[0];
  for (let i = 1; i < px.length; i++) {
    const k = px[i], key = (code << 8) | k, hit = table.get(key);
    if (hit !== undefined) { code = hit; continue; }
    emit(code);
    if (next === 4096) { emit(clear); size = min + 1; next = eoi + 1; table.clear(); }
    else { if (next >= 1 << size) size++; table.set(key, next++); }
    code = k;
  }
  emit(code); emit(eoi);
  if (bits > 0) bytes.push(cur & 0xff);
  out.push(min);
  for (let i = 0; i < bytes.length; i += 255) { const part = bytes.slice(i, i + 255); out.push(part.length, ...part); }
  out.push(0);
}

/** The GIF for a deadline: 60 one-second frames counting down from now (one frame of 00:00:00 once it has passed). */
export function countdownGif(endMs: number, nowMs = Date.now()) {
  const out: number[] = [..."GIF89a"].map((c) => c.charCodeAt(0));
  out.push(GIF_W & 255, GIF_W >> 8, GIF_H & 255, GIF_H >> 8, 0x81, 0, 0); // global table of 4 colours
  for (const c of PALETTE) out.push(...c);
  let left = Math.max(0, Math.floor((endMs - nowMs) / 1000));
  const frames = left > 0 ? Math.min(60, left + 1) : 1;
  for (let f = 0; f < frames; f++, left = Math.max(0, left - 1)) {
    const t = Math.min(left, 99 * 3600 + 59 * 60 + 59);
    out.push(0x21, 0xf9, 4, 0, 100, 0, 0, 0); // 1 second per frame
    out.push(0x2c, 0, 0, 0, 0, GIF_W & 255, GIF_W >> 8, GIF_H & 255, GIF_H >> 8, 0);
    lzw(frame(Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60), out);
  }
  out.push(0x3b);
  return Buffer.from(out);
}
