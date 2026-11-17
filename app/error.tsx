"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="card max-w-sm p-6 text-center" role="alert">
        <h1 className="text-[17px]">Something went wrong</h1>
        <p className="mt-1 text-[13px] text-mute">The error has been logged. Please try again.</p>
        <button onClick={reset} className="btn-primary mt-4">Try again</button>
      </div>
    </main>
  );
}
