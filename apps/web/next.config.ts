import path from 'node:path';

import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  reactCompiler: true,
  poweredByHeader: false,
  // Loaded by Node, not bundled, so its instrumentation can hook the modules the server requires.
  serverExternalPackages: ['@trombone-synth/observability'],
};

export default nextConfig;
