import type { Metadata } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';

import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'Trombone Synth',
  description: 'Hear a melody played on a modelled trombone, open or muted.',
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  // Rendered per request so the environment is read at run time, not at build time.
  await connection();

  return (
    <html lang="en-GB" data-sentry-dsn={process.env['SENTRY_DSN']}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
