import Link from "next/link";
import type { ComponentProps } from "react";

// Reports can have dozens of expensive date, filter and profile destinations in
// view. Fetch those on navigation. The main menu warms a single intended route.
export default function PanelLink(props: ComponentProps<typeof Link>) {
  return <Link prefetch={false} {...props} />;
}
