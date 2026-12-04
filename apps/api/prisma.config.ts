import { defineConfig } from 'prisma/config';

// DATABASE_URL is needed only by the commands that reach a database (`migrate deploy`); the
// schema still validates, formats and generates without one.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env['DATABASE_URL'] ?? '' },
});
