# 0021: No daily render cap

**State:** decided.

## Context

The API allowed at most 100 endpoint renders a UTC day, for everyone together, as well as 6 a
minute per client. [0017](0017-gpu-inference.md) leaned on that cap when it chose the GPU: it bounded
serving to well under a dollar a day. The listening test renders about a hundred clips each time
the released models change, and a shared cap that a few visitors can use up would leave the app
silent for everyone until the next day.

## Decision

No daily cap. The per-client limit stays, the app's own renders (the listening test's clips) skip
it, and every render is kept. The hard bound on serving spend is the endpoint's maximum of two
workers: about $28 a day if both were kept busy around the clock, which only a sustained flood
from many addresses could do.

## Options

| Option                    | Pros                                              | Cons                                                                          |
| ------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------- |
| No daily cap              | The app never stops for everyone because of a few | Spend is bounded only by the two workers, not by the API                      |
| Keep the cap for visitors | A hard daily bound on what visitors cost          | A few visitors can still stop rendering for everyone; a number to keep tuning |
| Stop serving at a balance | Ties serving to the budget's floor                | The API would need the Runpod key and to poll the balance                     |
