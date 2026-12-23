import { ChevronRight, Clock, Filter, Mail, Tag } from "@/components/ico";
import type { Bit } from "@/lib/flow";

const ICON = { email: Mail, wait: Clock, check: Filter, do: Tag };
/** An automation drawn as one line of small steps, so its shape is clear without opening it. */
export function FlowLine({ bits, max = 7 }: { bits: Bit[]; max?: number }) {
  if (!bits.length) return <p className="flow-line"><span data-t="start">No steps yet</span></p>;
  return (
    <p className="flow-line">
      {bits.slice(0, max).map((b, i) => { const I = ICON[b.t]; return <span key={i} data-t={b.t}><I aria-hidden />{b.label}</span>; })}
      {bits.length > max && <span data-t="start"><ChevronRight aria-hidden />{bits.length - max} more</span>}
    </p>
  );
}
