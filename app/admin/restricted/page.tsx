import { Restricted } from "@/components/ui";

export const metadata = { title: "No access" };
export default function Page() {
  return <Restricted what="that admin area" />;
}
