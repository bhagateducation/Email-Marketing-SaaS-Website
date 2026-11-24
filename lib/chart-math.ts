// Axis maths shared by the charts (pure, so it can be tested).
export const short = (v: number, money?: boolean) => { const a = Math.abs(v), s = a >= 1e7 ? `${+(v / 1e7).toFixed(1)}Cr` : a >= 1e5 ? `${+(v / 1e5).toFixed(1)}L` : a >= 1e3 ? `${+(v / 1e3).toFixed(1)}k` : `${+v.toFixed(1)}`; return money ? `₹${s}` : s; };

/** Round axis steps (1, 2, 2.5, 5 × 10ⁿ) so the top of the chart is a number a person would pick. */
export function nice(max: number, integer: boolean, n = 4) {
  if (!(max > 0)) return { top: n, step: 1 };
  const raw = max / n, mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag;
  let step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  if (integer && step < 1) step = 1;
  return { top: Math.ceil(max / step - 1e-9) * step, step };
}
