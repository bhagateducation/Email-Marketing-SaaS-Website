import { redirect } from "next/navigation";

// The live report moved to its own menu item.
export default async function LiveAds({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = new URLSearchParams(Object.entries(await searchParams).filter((e): e is [string, string] => !!e[1])).toString();
  redirect(`/w/${(await params).slug}/meta-ads${sp ? `?${sp}` : ""}`);
}
