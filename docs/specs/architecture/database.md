# Database

Postgres keeps the blind listening test's votes and a record of the renders kept in RustFS, and
nothing else. Of votes only totals are stored: how
often each clip was picked over each other clip of the same passage. A clip is named by what made
it: its source, the model release (empty for the sampled trombone), the voice and
the tune. Clips from different releases never share a count. There is no record of a single vote,
a session, an address or a time, so there is no personal data.

The record of kept renders has a row for each render RustFS keeps: its model tag, its hash and
when it was written, nothing about who asked for it ([API](api.md#state),
[0023](../../decisions/0023-kept-render-record.md)). RustFS is the truth; the record can always be
made again from it, as the API does when it starts.

A vote is counted by one statement,
`INSERT … ON CONFLICT … DO UPDATE SET votes = vote_totals.votes + 1`, so votes arriving together
are all counted. Every check on a vote happens before it is counted, since a total cannot be
filtered afterwards.

## Where it runs

| Environment           | Postgres                                                                           |
| --------------------- | ---------------------------------------------------------------------------------- |
| Homelab               | A CloudNativePG cluster of two instances (`infra/iac/database.tf`)                 |
| Local stack and CI    | The official image of the same version, in `infra/compose.yaml`                    |
| API integration tests | Their own copy from the compose file, on a free port, with every migration applied |

The cluster comes from the homelab's shared `postgres` module, as every app's database does:

- Its volume uses a backed-up storage class. The homelab's nightly Velero backup hibernates the
  cluster (the `cnpg.io/hibernation` annotation), snapshots the volume and starts it again; the
  cluster's own resource is left out of Velero. CloudNativePG can also take a volume snapshot on
  demand, which a [restore](../../runbooks/database-restore.md) starts from.
- CloudNativePG generates the credentials into the `trombone-synth-db-app` secret. The API and the
  migration job read its `uri` as `DATABASE_URL`, so the password never passes through OpenTofu or
  the repository.
- A pod monitor exposes CloudNativePG's metrics ([observability](../operations/observability.md)).
- A network policy admits only the API, the listening pool job (which records the renders it
  keeps), the migration job, the cluster's own instances (also to each other's status endpoint,
  which their liveness checks ask before the API server), the CloudNativePG operator and
  Prometheus, to the live cluster and to the copy a restore makes.

## Schema and migrations

Prisma owns the schema (`apps/api/prisma/schema.prisma`, configured by `apps/api/prisma.config.ts`).

- The schema and every migration are committed. A migration is append-only once it is on `trunk`,
  and is reviewed as SQL.
- The client is generated at build time into `apps/api/src/.generated/`, which git ignores; Turbo
  generates it before the API is built, linted, type-checked or tested.
- Lint runs `prisma validate` and `prisma format --check`. The integration tests apply every
  migration to an empty database and fail when `prisma migrate diff` finds any difference between
  it and the schema.
- The deploy applies migrations with `prisma migrate deploy` in a Kubernetes job, from the new API
  image, before the API is rolled out. A new image gives the job a new name, so each image's
  migrations run once. A failed migration fails the deploy and leaves the running API on the old
  release. The running API never migrates.
- To change the schema, edit it and create its migration against the local stack's database
  ([local development](../../runbooks/local-development.md#change-the-database-schema)), then read
  the SQL. `migrate dev` is never run against anything but that database.
- A migration must suit the API both before and after it, since the old release serves until the
  new one is ready.

## When it is unavailable

Without the database only voting stops. The API's health check reports the database (`up`,
`down`, or `none` when it has no `DATABASE_URL`) but stays ready either way. The state comes from
the latest reading, taken at most every 5 s in the background, so a probe never waits on an
unreachable database. A query fails within 2 s while the database cannot be reached, and voting
says it is unavailable. The nightly backup makes it unavailable for an hour or so each night.
