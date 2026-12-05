import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';

import './globals.css';
import { SiteHeader } from '../components/site-header';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: { default: 'Trombone Synth', template: '%s · Trombone Synth' },
  description: 'Hear a melody played on a modelled trombone, open or muted.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f3ee' },
    { media: '(prefers-color-scheme: dark)', color: '#11100e' },
  ],
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  // Rendered per request so the environment is read at run time, not at build time.
  await connection();

  return (
    <html
      lang="en-GB"
      data-sentry-dsn={process.env['SENTRY_DSN']}
      data-sentry-release={process.env['APP_VERSION']}
      data-sentry-environment={process.env['SENTRY_ENVIRONMENT']}
    >
      <body className="min-h-dvh font-sans">
        <SiteHeader />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
