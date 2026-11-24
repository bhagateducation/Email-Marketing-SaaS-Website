import { ShieldCheck } from "lucide-react";

/** The owner sign-in frame, shared by sign-in and the owner password reset. */
export function OwnerCard({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-10">
      <div className="card w-full max-w-[380px] p-6 shadow-xl">
        <div className="flex flex-col items-center gap-2 text-center sm:flex-row sm:gap-3 sm:text-left">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-ink text-white"><ShieldCheck className="h-5 w-5" /></span>
          <div><div className="text-[12px] font-semibold text-mute">Owner panel</div><h1 className="text-[20px] font-bold leading-tight">{title}</h1></div>
        </div>
        <p className="mt-2 text-center text-[12.5px] text-mute sm:text-left">{desc}</p>
        {children}
      </div>
    </main>
  );
}
