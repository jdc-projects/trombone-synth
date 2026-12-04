# Model evaluation

The results are published in the README and on the app's "How it works" page. One command,
`npm run evaluate`, renders everything locally from the deployed models and rewrites the README's
tables and the page's data (`apps/web/src/content/evaluation.json`), with every released model's
training run; the commentary beside them is written by hand, in both places.

The published results must be of the released models: a test fails when `models.lock.json` names
other releases, for any variant. The other studies use each model's default variant, the one the
app offers first. A variant's difference from the default is reported as a difference only when it
is larger than the noise between runs, and the write-up says whether it can be heard. Changing a
released model therefore means running the evaluation again and rewriting the commentary, the
README's training figures and total spend to match.

| Study                          | Method                                                                                                                                                                                                                       | Reports                                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Resynthesis                    | Extract curves from audio no model trained on (each voice's validation takes, and for my voices the test tunes), render, compare                                                                                             | Spectral distance, pitch error (cents), loudness error (dB), per voice                              |
| MIDI renders vs the real thing | Render each test tune's MIDI through the sampled trombone, Model B and each Model A voice; compare with the real recording in the matching voice after time alignment (dynamic time warping)                                 | Spectral distance, ranking sources against each other and the sampled baseline                      |
| Professional vs Open           | Same MIDI through both models, for every library melody                                                                                                                                                                      | Pitch error on held and on moving pitch, loudness error, distance between them                      |
| Variants                       | Every [variant](../architecture/model.md#variants) of each model on resynthesis of the validation takes (and for my model the test tunes) and on its MIDI renders against my recordings; the second seed repeats the default | Spectral distance per variant, and the second seed's gap from the default as the noise between runs |
| Listening test                 | Blind pairs of clips in the app, for anyone who can reach it ([listening test](../architecture/listening-test.md))                                                                                                           | Which of two sounds more like a real trombone: the sampled trombone and every model variant         |
| Experiment log                 | Every training run                                                                                                                                                                                                           | Settings, hardware, duration, cost, result                                                          |

Audio is presented side by side: in the app, the test tunes' renders beside my recordings; and
every render the evaluation makes is kept in `data/evaluation/renders/`. The write-up is honest
about gaps. MIDI renders use the same conversion code as the app, and the sampled trombone the same
renderer and sound bank. Metric definitions are fixed in code and stated with the results.
