import { ShoppingCart } from "@/components/ico";
import { money } from "@/lib/billing";
import type { ClickSales } from "@/lib/email-sales";
import { Card, Empty, Table } from "@/components/ui";

const NAMES = ["1st email", "2nd email", "3rd email", "4th email or later"];

/** Which email brought the sale: the first one the student got, the second, the third... */
export function ClickSalesCard({ sales, sub, className }: { sales: ClickSales; sub: string; className?: string }) {
  const n = (v: number) => v.toLocaleString("en-IN");
  return (
    <Card title="Which email brought the sale" icon={<ShoppingCart />} sub={sub} pad={false} className={className}
      info={<ul><li>Counts only students who clicked a link in an email and paid within 7 days after that click. Refunded and free orders are left out.</li><li>Each purchase is counted once, for the last email the student clicked before paying.</li><li><b>1st email</b>: it was the first email that student got. <b>2nd</b>, <b>3rd</b>: they had already got one or two. After a purchase the count starts again.</li></ul>}>
      {sales.purchases === 0 ? <Empty title="No sales after a click yet" desc="When a student clicks an email and pays within 7 days, it shows here." /> : (
        <Table numbered={false} head={["Bought after", "Purchases", "Share", "Revenue"]}>
          {sales.steps.map((s) => (
            <tr key={s.attempt}>
              <td className="font-semibold text-ink">{NAMES[s.attempt - 1]}</td>
              <td className="tabular-nums">{n(s.purchases)}</td>
              <td className="tabular-nums">{Math.round((s.purchases / sales.purchases) * 100)}%</td>
              <td className="tabular-nums font-semibold text-emerald-700">{money(s.revenue)}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}
