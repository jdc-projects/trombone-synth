'use client';

import { captureException } from '@sentry/browser';
import { useEffect } from 'react';

// Errors caught by a boundary never reach the global handler, so they are reported here.
export default function GlobalError({
  error,
  reset,
}: Readonly<{ error: Error; reset: () => void }>) {
  useEffect(() => {
    captureException(error);
  }, [error]);

  return (
    <html lang="en-GB">
      <body>
        <main>
          <h1>Something went wrong</h1>
          <button type="button" onClick={reset}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
