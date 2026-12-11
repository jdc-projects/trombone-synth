# 0023: A record of kept renders in Postgres

**State:** decided.

## Context

A model render already kept in RustFS costs nothing to hear: the API answers `completed` at once,
with no endpoint job ([API](../specs/architecture/api.md#state)). The listening pool job keeps
renders of five library tunes in every deployed variant, so those are always there. The page
cannot tell: choosing a model source asks the API nothing, so it offers **Render** and a wait for a
render that is already made, and the melody list cannot say which melodies are rendered. A render's
name is a hash of the worker image, voice, variant and curves, which only the API works out, so any
answer comes from the API. RustFS can answer for one render at a time; Valkey's job records of kept
renders last 24 hours and exist only once someone has asked for the render.

## Decision

A table in the app's Postgres ([database](../specs/architecture/database.md)) records each render
kept in RustFS, by model tag and hash, with when it was written. It is written when a render is
kept and brought in line with RustFS when the API starts; RustFS stays the truth, and confirms a
render the record calls kept before the page relies on it. Two lookups use it, neither able to
start a job ([API](../specs/architecture/api.md#endpoints)).

## Options

| Option                                  | Pros                                                                                         | Cons                                                                                                                       |
| --------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Postgres record, RustFS confirming      | One query says which library melodies are rendered; backed up; outages cost only the markers | A second account of what RustFS keeps, to keep in line: its expiry and a full volume remove renders without telling it     |
| A lookup asking RustFS alone            | Always right; no new state                                                                   | One request per render: cannot mark the melody list without one per melody, voice and variant                              |
| Valkey's job records                    | Already written for each kept render served                                                  | Written only once a render is asked for and kept 24 hours, so the pool's renders read as not rendered a day after a deploy |
| A rendered flag in the melody list      | No request beyond the list                                                                   | Library only, not uploads; still needs one of the others to work it out                                                    |
| Postgres written as each job progresses | Status of running renders too                                                                | A write a second per render for what Valkey already holds; renders would depend on Postgres                                |
