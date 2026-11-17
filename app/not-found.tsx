import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card max-w-sm p-6 text-center">
        <h1 className="text-[17px]">Page not found</h1>
        <p className="mt-1 text-[13px] text-mute">This page does not exist, or you do not have access to it.</p>
        <Link href="/" className="btn-primary mt-4">Go to home</Link>
      </div>
    </main>
  );
}
