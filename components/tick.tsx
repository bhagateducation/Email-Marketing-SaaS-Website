// The panel's one "done / included / OK" mark: an open green ring with a brush-stroke tick that breaks out of it.
// Plain inline SVG, sized by the caller's h-/w- classes (default 1em), so it costs no image request.
export function Tick({ className = "h-4 w-4", color = "#1d7a4c", label }: { className?: string; color?: string; label?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={`shrink-0 ${className}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
      {/* ring with a gap at the top right where the tick leaves it */}
      <circle cx="46" cy="54" r="37" fill="none" stroke={color} strokeWidth="9" pathLength="100" strokeDasharray="84 16" transform="rotate(-28 46 54)" />
      <path fill={color} d="M20 44c9 1.5 16 6 21.5 16.5C52 39 70 18 97 6c-9 9-15.5 17-19 22.5C64 47 52 67 43.5 90c-1 2.5-4 2.5-5-.2C35 73 29 60 23 55.5c-1.6-3-2.6-7-3-11.5Z" />
    </svg>
  );
}

/** The same tick as an icon in a coloured tile: takes the tile's text colour and size. */
export const TickIcon = ({ className }: { className?: string }) => <Tick className={className} color="currentColor" />;
