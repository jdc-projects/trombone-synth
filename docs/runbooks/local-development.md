# Local development

## Context

First-time setup of a machine. Needs `nvm`, [`uv`](https://docs.astral.sh/uv/), OpenTofu 1.13 and
Docker or Podman with Compose (running).

## Execution

```bash
nvm install && nvm use
npm ci
npm run setup     # git hooks, Python environment, Playwright browser
npm run models    # the deployed models, from public releases; no token needed
npm run dev       # or: npm run build && npm start
```

Without `npm run models` the app runs but every model voice is unavailable. The models render on
the local worker, on the CPU; a melody takes a second or two.

Engraving the test-tune parts also needs LilyPond at the version the parts declare
(`brew install lilypond`); nothing else does.

Sentry is off locally (no DSN), and logs are readable rather than JSON under `npm run dev`.

## Validation

- <http://localhost:8080> lists the melody library.
- `npm run check` passes (the first run pulls tool images and takes longer).

If ports clash, set `PROXY_PORT`, `VALKEY_PORT` (6379), `STORAGE_PORT` (9000) or `DATABASE_PORT`
(5432); web and API use 3000 and 3001. The stack applies the database's migrations each time it
starts. To forget every locally kept render or vote, `docker volume rm trombone-synth_renders` or
`trombone-synth_votes` while the stack is stopped.

## Change the database schema

With the stack running, edit `apps/api/prisma/schema.prisma`, then create the migration and read
the SQL it writes ([rules](../specs/architecture/database.md#schema-and-migrations)):

```bash
cd apps/api
DATABASE_URL=postgresql://trombone_synth:local-votes-only@localhost:5432/trombone_synth \
  npx prisma migrate dev --create-only --name <change>
npx prisma generate
```
