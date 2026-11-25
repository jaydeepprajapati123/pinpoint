"use client";

import "./globals.css";

/** Last-resort error screen when the root layout itself fails; it replaces <html>. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-white px-6 text-center font-sans text-zinc-900">
        <h1 className="text-xl font-semibold">Pinpoint couldn&apos;t load</h1>
        <p className="max-w-sm text-sm text-zinc-500">
          Something went wrong while starting the app. Check your connection and try again.
          {error.digest && <span className="mt-2 block font-mono text-xs">Error ID: {error.digest}</span>}
        </p>
        <button
          type="button"
          onClick={reset}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
        >
          Try again
        </button>
      </body>
    </html>
  );
}
