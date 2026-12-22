"use client";
import { useEffect, useRef, useState } from "react";

const fmt = new Intl.NumberFormat("en-IN");

/**
 * A number that runs from its old value to its new one when a live refresh brings a new figure, and flashes green when it
 * went up or red when it went down. The first paint shows the real value (no count-up from zero, so nothing is wrong if the
 * script is slow), and people who asked for less motion get the new value at once.
 */
export function Count({ value, prefix = "", suffix = "", className }: { value: number; prefix?: string; suffix?: string; className?: string }) {
  const [shown, setShown] = useState(value);
  const [dir, setDir] = useState<"up" | "down" | undefined>();
  const from = useRef(value), frame = useRef(0), flash = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    from.current = value;
    setDir(value > start ? "up" : "down");
    clearTimeout(flash.current);
    flash.current = setTimeout(() => setDir(undefined), 1400);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || Math.abs(value - start) < 1) { setShown(value); return; }
    const t0 = performance.now(), ms = Math.min(1100, 450 + Math.abs(value - start) * 2);
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      setShown(k === 1 ? value : start + (value - start) * e);
      if (k < 1) frame.current = requestAnimationFrame(step);
    };
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [value]);
  useEffect(() => () => clearTimeout(flash.current), []);
  return <span className={"count " + (className ?? "")} data-dir={dir} aria-label={prefix + fmt.format(value) + suffix}><span aria-hidden>{prefix}{fmt.format(Math.round(shown))}{suffix}</span></span>;
}
