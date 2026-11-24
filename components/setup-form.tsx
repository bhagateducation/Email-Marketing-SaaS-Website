"use client";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/client";

/** A form in the setup guide: after it saves, the guide moves on to `next` (or stays and refreshes the list when next is the same step). */
export function StepForm({ action, next, children, className, reset }: { action: React.ComponentProps<typeof ActionForm>["action"]; next: string; children: ReactNode; className?: string; reset?: boolean }) {
  const router = useRouter();
  return <ActionForm action={action} reset={reset} className={className} onOk={() => { router.push(next); router.refresh(); }}>{children}</ActionForm>;
}
