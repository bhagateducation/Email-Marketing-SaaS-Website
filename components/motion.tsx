"use client";
// Framer Motion pieces for the public website only (the panel uses CSS animation so it stays light).
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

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
    <motion.div className={className} variants={{ hidden: { opacity: 0, y: 16, scale: 0.98 }, show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.45, ease: [0.2, 0.7, 0.2, 1] } } }} whileHover={{ y: -4 }}>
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
