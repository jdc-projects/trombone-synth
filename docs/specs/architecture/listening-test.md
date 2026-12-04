# Listening test

A blind test of output sound: anyone who can reach the app hears two clips of the same passage,
not knowing what made them, and picks the one that sounds more like a real trombone. The clips
come from the sampled trombone and every deployed variant of both open voices. Real recordings are
not in it. Votes are kept only as totals ([database](database.md)).

## The clip pool

Every clip is cut from a render of a whole library melody, so every source plays the same notes at
the same times, and a passage is the same timestamps in each.

| Part     | What                                                                                                                                                                                                                 |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tunes    | Slide Showcase (slides), Legato Phrase (legato), Ode to Joy (a familiar tune), Clockwork and Low Tide (the test tunes)                                                                                               |
| Sources  | The sampled trombone, rendered as the browser renders it; the professional voice and my open voice in every deployed variant, the second seed included. Mutes are left out: nothing else plays muted to compare with |
| Passages | Up to three a tune, about 9 s each (7–11 s), from the start of a note to the end of a later one, never overlapping; a tune shorter than that is one passage. Eleven in all                                           |
| Clips    | Each passage cut from each source, faded in and out, and matched in loudness ([BS.1770](https://www.itu.int/rec/R-REC-BS.1770) integrated loudness) to -20 LUFS, or lower so that no clip peaks above -1 dBFS        |
| Format   | Mono 16-bit FLAC at 48 kHz, the rate every source renders at                                                                                                                                                         |

The model renders go through the API's own render path, asked for as the app asks for them, so
they are kept with the app's renders and a render already made is not paid for again. They do not
count against any client's rate limit.

### Where it lives

A pool is named by a key: a hash of everything that makes it (the tunes' MIDI, the sources and
their model releases, the sound bank, the worker image, the versions of the synthesizer and the
FLAC codec, and the pool's format version). The API
computes the same key from what it has deployed, so it finds the pool for its models without being
told. A pool is kept in RustFS under `listening/<key>/`: one `<clip id>.flac` for each clip and
`pool.json`, written last, which records each clip's passage and what made it. A clip's id is 24
hex digits that say nothing about its source; the mapping is not secret, only kept out of sight.

A pool can always be built again from the models, so it is not backed up. When a new pool is
built, the one before it is kept, for API replicas still on the models it was built for, and older
ones are deleted. A pool left half built is deleted once nothing has written to it for a day. A
clip's id is a hash of the pool's key and what made the clip, so a build run again writes over
what an earlier attempt left.

### Building it

A Kubernetes job, from the API's image, builds the pool for the deployed models
([0022](../../decisions/0022-listening-pool-job.md)). A new API or worker image gives the job a new
name, so each deploy runs it once, after every Runpod worker runs the new worker image; it does
nothing when the pool for those models is already built. The deploy does not wait for it: until
the pool is there, the test says it is not ready. A job that fails after its retries raises the
cluster's `KubeJobFailed` alert.

Rendering about fifty melodies costs about $0.35 on the GPU endpoint; nothing is rendered again
while the models stay the same.

Locally, the stack builds the pool once the API is up, on the local worker, and never when
`RUNPOD_ENDPOINT_URL` points it at another endpoint, which would spend money. It builds Legato
Phrase only unless `LISTENING_TUNES` lists others, as the local worker renders on the CPU. Started
with a command (such as `npm run test:load`), it builds the pool before the command runs; the
browser suites, which start it without one, turn it off with `LISTENING_POOL=off`.
