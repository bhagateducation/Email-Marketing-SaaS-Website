"use client";
// Framer Motion pieces for the public website only (the panel uses CSS animation so it stays light).
import { animate, motion, useInView, useReducedMotion, useScroll, useSpring } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** Fades and slides in when scrolled into view. */
export function Reveal({ children, delay = 0, y = 18, className }: { children: ReactNode; delay?: number; y?: number; className?: string }) {
  const still = useReducedMotion();
  return (
    <motion.div className={className} initial={still ? false : { opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.55, delay, ease: [0.2, 0.7, 0.2, 1] }}>
      {children}
    </motion.div>
  );
}

/** Children appear one after another. */
export function Stagger({ children, className, gap = 0.07 }: { children: ReactNode; className?: string; gap?: number }) {
  const still = useReducedMotion();
  return (
    <motion.div className={className} initial={still ? false : "hidden"} whileInView="show" viewport={{ once: true, margin: "-60px" }} variants={{ hidden: {}, show: { transition: { staggerChildren: gap } } }}>
      {children}
    </motion.div>
  );
}
export function Item({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div className={className} variants={{ hidden: { opacity: 0, y: 16, scale: 0.98 }, show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.45, ease: [0.2, 0.7, 0.2, 1] } } }} whileHover={{ y: -6, transition: { type: "spring", stiffness: 300, damping: 20 } }}>
      {children}
    </motion.div>
  );
}

/** Gently floats up and down, for cards around the hero picture. */
export function Float({ children, className, delay = 0, distance = 8 }: { children: ReactNode; className?: string; delay?: number; distance?: number }) {
  const still = useReducedMotion();
  return (
    <motion.div className={className} initial={{ opacity: 0, scale: 0.9 }} animate={still ? { opacity: 1, scale: 1 } : { opacity: 1, scale: 1, y: [0, -distance, 0] }}
      transition={{ opacity: { duration: 0.5, delay }, scale: { duration: 0.5, delay }, y: { duration: 4, repeat: Infinity, ease: "easeInOut", delay } }}>
      {children}
    </motion.div>
  );
}

/** Card that tilts toward the pointer in 3D and settles back with a spring. Flat for touch and reduced motion. */
export function Tilt({ children, className, max = 7 }: { children: ReactNode; className?: string; max?: number }) {
  const still = useReducedMotion();
  const rx = useSpring(0, { stiffness: 160, damping: 18 }), ry = useSpring(0, { stiffness: 160, damping: 18 });
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (still || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    ry.set(((e.clientX - r.left) / r.width - 0.5) * max * 2);
    rx.set(-((e.clientY - r.top) / r.height - 0.5) * max * 2);
  };
  return (
    <motion.div className={className} style={{ rotateX: rx, rotateY: ry, transformPerspective: 1100 }} onPointerMove={move} onPointerLeave={() => { rx.set(0); ry.set(0); }}>
      {children}
    </motion.div>
  );
}

/** Endless sideways scroll of its children (the strip is drawn twice so it loops without a gap). Pauses on hover. */
export function Marquee({ children, className, seconds = 28 }: { children: ReactNode; className?: string; seconds?: number }) {
  return (
    <div className={`marquee group relative overflow-hidden ${className ?? ""}`}>
      <div className="marquee-track flex w-max gap-10 group-hover:[animation-play-state:paused]" style={{ animationDuration: `${seconds}s` }}>
        <div className="flex shrink-0 items-center gap-10">{children}</div>
        <div className="flex shrink-0 items-center gap-10" aria-hidden>{children}</div>
      </div>
    </div>
  );
}

/** Number that counts up from 0 the first time it scrolls into view. Keeps any prefix or suffix ("₹", "+", "×"). */
export function CountIn({ value, className }: { value: string; className?: string }) {
  const m = value.match(/[\d,.]+/);
  const target = m ? Number(m[0].replace(/,/g, "")) : NaN;
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, margin: "-40px" });
  const still = useReducedMotion();
  const [shown, setShown] = useState(Number.isFinite(target) && !still ? value.replace(m![0], "0") : value);
  useEffect(() => {
    if (!seen || still || !Number.isFinite(target)) return setShown(value);
    const dec = (m![0].split(".")[1] ?? "").length;
    const c = animate(0, target, { duration: 1.1, ease: [0.2, 0.7, 0.2, 1], onUpdate: (v) => setShown(value.replace(m![0], v.toLocaleString("en-IN", { minimumFractionDigits: dec, maximumFractionDigits: dec }))) });
    return () => c.stop();
  }, [seen]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref} className={className}>{shown}</span>;
}

/** Thin bar at the top of the public site that fills as you scroll the page. */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const x = useSpring(scrollYProgress, { stiffness: 120, damping: 24 });
  return <motion.div aria-hidden style={{ scaleX: x }} className="fixed inset-x-0 top-0 z-50 h-[3px] origin-left bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-400" />;
}

/** Bars that grow up one after another once visible (hero preview chart). */
export function GrowBars({ values, className }: { values: number[]; className?: string }) {
  const still = useReducedMotion();
  return (
    <div className={className} aria-hidden>
      {values.map((h, i) => (
        <motion.span key={i} className="flex-1 origin-bottom rounded-t-md bg-gradient-to-t from-indigo-500 to-emerald-400" style={{ height: `${h}%` }}
          initial={still ? false : { scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true }} transition={{ duration: 0.6, delay: 0.3 + i * 0.05, ease: [0.2, 0.7, 0.2, 1] }} />
      ))}
    </div>
  );
}
