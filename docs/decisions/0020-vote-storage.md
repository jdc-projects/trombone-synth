# 0020: Vote totals in Postgres, through Prisma

**State:** decided.

## Context

The blind listening test keeps how often each clip was picked over each other one. The totals
cannot be rebuilt, must survive restarts and restores, and are incremented by several API replicas
at once, so an increment must never be lost. The app already runs Valkey (render jobs and limits,
on a volume that is not backed up) and RustFS (kept renders). The homelab runs Postgres through
CloudNativePG for every other app that needs a database, with backups, hibernation and monitoring
already built around it.

## Decision

A CloudNativePG Postgres cluster of the app's own, on the homelab's pattern, with Prisma 7 for the
schema, migrations and client ([database](../specs/architecture/database.md)). Votes are counted by
one `INSERT … ON CONFLICT … DO UPDATE` statement.

## Options

| Option                           | Pros                                                                  | Cons                                                                                     |
| -------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Postgres (CloudNativePG), Prisma | Atomic increments; the homelab's backups and monitoring; typed client | A new stateful service; Prisma adds about 230 MB to the API image for its CLI and client |
| Postgres, plain `pg` and SQL     | Smallest image; no generated code                                     | Migrations, drift checks and types by hand                                               |
| Valkey                           | Already deployed; `HINCRBY` is atomic                                 | Its volume is not backed up; it holds short-lived state, which totals are not            |
| RustFS objects                   | Already deployed and kept for good                                    | No atomic increment: concurrent votes would overwrite each other                         |
| SQLite on a volume               | No server                                                             | One writer: the API runs as several replicas                                             |
